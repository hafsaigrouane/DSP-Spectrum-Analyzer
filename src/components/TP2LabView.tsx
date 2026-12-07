import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileSpreadsheet,
  Info,
  Mic,
  MicOff,
  Square,
  Volume2,
} from 'lucide-react';
import {
  computeFourierSynthesis,
  computeLowPassFilter,
  computeRadix2FFT,
  downloadSpectrumExcelFile,
  evaluateTypicalWave,
  getHarmonicTemplate,
  getTheoreticalHarmonicAmp,
  HarmonicTerm,
  LowPassFilterConfig,
  LpfFilterFamily,
  LpfFilterMode,
  measureWindowCorrectedPeak,
  snapNiceTimeWindowSec,
  WaveformType,
  WindowType,
} from '../dsp/engine';
import {
  MicRecorderSession,
  MicRecordingError,
  playContinuousBuffer,
  playHarmonicAudio,
  startVoiceRecording,
  stopDspAudio,
} from '../dsp/audio';
import {
  TP2_FFT_QUESTIONS,
  TP2_LPF_QUESTIONS,
  TP2_SYNTH_QUESTIONS,
  TPQuestion,
} from '../data/presets';
import { Lang, TRANSLATIONS } from '../i18n/translations';
import { TP2SubTab } from './SignalChainNetwork';
import { ChartSeries, HighlightedStem, SignalChart } from './SignalChart';
import { LabQuizSection } from './LabQuizSection';

export interface TP2FFTConfig {
  waveform: Exclude<WaveformType, 'formula'>;
  f0: number;
  amplitude: number;
  fs: number;
  sampleCount: number;
  windowType: WindowType;
}

export interface TP2SynthesisState {
  f0: number;
  fs: number;
  targetWave: 'sine' | 'square' | 'sawtooth' | 'triangle' | 'voice';
  harmonicCount: number;
  harmonics: HarmonicTerm[];
  voiceTargetSamples?: number[];
  voiceSampleRate?: number;
}

interface TP2LabViewProps {
  lang: Lang;
  activeTab: TP2SubTab;
  onChangeTab: (tab: TP2SubTab) => void;
  fftConfig: TP2FFTConfig;
  onChangeFft: (patch: Partial<TP2FFTConfig>) => void;
  synthState: TP2SynthesisState;
  onChangeSynth: (next: TP2SynthesisState) => void;
  lpfConfig: LowPassFilterConfig;
  onChangeLpf: (patch: Partial<LowPassFilterConfig>) => void;
  phaseShiftSec: number;
}

interface HarmonicComparisonRow {
  k: number;
  freq: number;
  theoretical: number;
  rawFft: number;
  correctedFft: number;
  errorPct: number;
}

function getFamilyDisplayName(lang: Lang, family: LpfFilterFamily): string {
  switch (family) {
    case 'butterworth':
      return 'Butterworth';
    case 'chebyshev1':
      return 'Chebyshev I';
    case 'bessel':
      return 'Bessel';
    case 'elliptic':
      return lang === 'fr' ? 'Elliptique (Cauer)' : 'Elliptic (Cauer)';
  }
}

function buildLpfInterpretation(
  lang: Lang,
  waveform: Exclude<WaveformType, 'formula'>,
  f0: number,
  fc: number,
  order: number,
  filterType: LpfFilterFamily,
  filterMode: LpfFilterMode,
  rmsRatio: number,
  f0GainDb: number
): string {
  const ratio = fc / Math.max(0.1, f0);
  const slopeDb = order * 20;
  const pct = (rmsRatio * 100).toFixed(1);
  const famLabel = getFamilyDisplayName(lang, filterType);

  if (filterMode === 'ideal') {
    const passedK = Math.floor(fc / Math.max(0.1, f0));
    if (lang === 'en') {
      if (fc < f0) {
        return `Ideal brick-wall LPF (fc = ${fc} Hz < f₀ = ${f0} Hz): every spectral line above fc is completely zeroed (gain 0), leaving 0% RMS energy.`;
      }
      if (waveform === 'sine') {
        return `Ideal brick-wall LPF (fc = ${fc} Hz ≥ f₀ = ${f0} Hz): the pure sinusoid sits in the flat passband (gain = 1, zero phase shift, ${pct}% RMS retained).`;
      }
      return `Ideal brick-wall LPF (fc = ${fc} Hz): harmonics k·f₀ ≤ ${fc} Hz pass untouched (up to k = ${passedK}) while all higher components vanish cleanly (${pct}% RMS retained).`;
    }
    if (fc < f0) {
      return `Filtre idéal (fc = ${fc} Hz < f₀ = ${f0} Hz) : toute composante au-delà de fc est totalement annulée (gain nul), la sortie devient strictement nulle.`;
    }
    if (waveform === 'sine') {
      return `Filtre idéal (fc = ${fc} Hz ≥ f₀ = ${f0} Hz) : la sinusoïde est dans la bande passante (gain exact = 1, aucun déphasage, ${pct} % d’énergie conservée).`;
    }
    return `Filtre idéal (fc = ${fc} Hz) : toutes les harmoniques k·f₀ ≤ ${fc} Hz passent sans aucune distorsion (jusqu’au rang k ≈ ${passedK}) et celles > fc sont coupées net (${pct} % d’énergie conservée).`;
  }

  const familyNote =
    lang === 'en'
      ? filterType === 'chebyshev1'
        ? 'steep transition with 1 dB passband ripple'
        : filterType === 'bessel'
          ? 'maximally flat group delay preserving pulse corners'
          : filterType === 'elliptic'
            ? 'ultra-sharp skirt with stopband transmission zeros'
            : 'maximally flat passband magnitude'
      : filterType === 'chebyshev1'
        ? 'transition raide avec ondulation de 1 dB en bande passante'
        : filterType === 'bessel'
          ? 'phase quasi linéaire préservant la forme temporelle'
          : filterType === 'elliptic'
            ? 'coupure très raide grâce aux zéros d’atténuation'
            : 'réponse plate maximale sans ondulation';

  if (lang === 'en') {
    if (ratio < 0.5) {
      return `${famLabel} order ${order} (${familyNote}): cutoff fc = ${fc} Hz lies well below f₀ = ${f0} Hz. The fundamental is attenuated by ${Math.abs(f0GainDb).toFixed(1)} dB (-${slopeDb} dB/dec asymptote), leaving ${pct}% RMS energy.`;
    }
    if (ratio <= 2.3) {
      if (waveform === 'sine') {
        return `${famLabel} order ${order}: fc = ${fc} Hz is close to f₀ = ${f0} Hz (${f0GainDb.toFixed(1)} dB). The pure sinusoid passes with moderate reduction and phase shift (${pct}% RMS retained).`;
      }
      return `${famLabel} order ${order} (${familyNote}): fc = ${fc} Hz isolates f₀ = ${f0} Hz while attenuating higher harmonics (≥ 2f₀ / 3f₀), smoothing the ${waveform} into a quasi-sine (${pct}% RMS retained).`;
    }
    if (ratio <= 7) {
      const passedK = Math.floor(fc / f0);
      return `${famLabel} order ${order} (${familyNote}): harmonics up to ~${passedK} pass while sharp transitions soften (${pct}% RMS retained).`;
    }
    return `${famLabel} order ${order} (fc = ${fc} Hz ≫ f₀ = ${f0} Hz): wide bandwidth preserves almost all harmonics (${pct}% RMS retained).`;
  }

  if (ratio < 0.5) {
    return `Filtre réel ${famLabel} d’ordre ${order} (${familyNote}) : fc = ${fc} Hz est très sous f₀ = ${f0} Hz. La fondamentale est atténuée de ${Math.abs(f0GainDb).toFixed(1)} dB (-${slopeDb} dB/déc), il ne reste que ${pct} % d’énergie efficace.`;
  }
  if (ratio <= 2.3) {
    if (waveform === 'sine') {
      return `Filtre réel ${famLabel} d’ordre ${order} : fc = ${fc} Hz est proche de f₀ = ${f0} Hz (${f0GainDb.toFixed(1)} dB). La sinusoïde est atténuée et déphasée (${pct} % d’énergie conservée).`;
    }
    return `Filtre réel ${famLabel} d’ordre ${order} (${familyNote}) : à fc = ${fc} Hz, la fondamentale f₀ = ${f0} Hz est conservée et les harmoniques ≥ 2f₀ / 3f₀ sont atténuées, donnant une quasi-sinusoïde (${pct} % d’énergie conservée).`;
  }
  if (ratio <= 7) {
    const passedK = Math.floor(fc / f0);
    return `Filtre réel ${famLabel} d’ordre ${order} (${familyNote}) : les harmoniques jusqu’au rang ~${passedK} traversent le filtre tandis que les fronts raides s’arrondissent (${pct} % d’énergie conservée).`;
  }
  return `Filtre réel ${famLabel} d’ordre ${order} (fc = ${fc} Hz ≫ f₀ = ${f0} Hz) : large bande passante conservant fidèlement la forme d’onde d’origine (${pct} % d’énergie conservée).`;
}

export const TP2LabView: React.FC<TP2LabViewProps> = ({
  lang,
  activeTab,
  onChangeTab,
  fftConfig,
  onChangeFft,
  synthState,
  onChangeSynth,
  lpfConfig,
  onChangeLpf,
  phaseShiftSec,
}) => {
  const t = TRANSLATIONS[lang];

  const [playingId, setPlayingId] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const recorderRef = useRef<MicRecorderSession | null>(null);

  useEffect(() => {
    return () => {
      recorderRef.current?.cancel();
      stopDspAudio();
    };
  }, []);

  const lpfFamily: LpfFilterFamily = lpfConfig.filterType ?? 'butterworth';
  const lpfMode: LpfFilterMode = lpfConfig.filterMode ?? 'real';

  // -------- TAB 1: EXACT N-POINT FFT COMPUTATION --------
  const fftData = useMemo(() => {
    const N = Math.max(64, Math.min(32768, Math.round(fftConfig.sampleCount)));
    const rawDuration = Math.min(0.8, 5 / Math.max(1, fftConfig.f0));
    const duration = snapNiceTimeWindowSec(rawDuration);
    const displayPts = 360;
    const tMs = new Array<number>(displayPts);
    const yTime = new Array<number>(displayPts);
    for (let i = 0; i < displayPts; i++) {
      const ti = (i / (displayPts - 1)) * duration;
      tMs[i] = ti * 1000;
      yTime[i] = evaluateTypicalWave(
        fftConfig.waveform,
        ti + phaseShiftSec,
        fftConfig.f0,
        fftConfig.amplitude,
        0
      );
    }

    const buf = new Array<number>(N);
    for (let i = 0; i < N; i++) {
      buf[i] = evaluateTypicalWave(
        fftConfig.waveform,
        i / fftConfig.fs,
        fftConfig.f0,
        fftConfig.amplitude,
        0
      );
    }
    const spec = computeRadix2FFT(buf, fftConfig.fs, fftConfig.windowType);

    const peaks: HighlightedStem[] = [];
    const comparisonRows: HarmonicComparisonRow[] = [];

    for (let k = 1; k <= 9; k++) {
      const fHarm = k * fftConfig.f0;
      if (fHarm > fftConfig.fs / 2) break;
      if (fftConfig.waveform === 'sine' && k > 1) break;
      if ((fftConfig.waveform === 'square' || fftConfig.waveform === 'triangle') && k % 2 === 0) {
        continue;
      }

      const measured = measureWindowCorrectedPeak(
        spec.freqs,
        spec.mags,
        fHarm,
        fftConfig.windowType
      );
      const theo = getTheoreticalHarmonicAmp(fftConfig.waveform, k, fftConfig.amplitude);
      const errorPct = theo > 1e-6 ? (Math.abs(measured.correctedAmp - theo) / theo) * 100 : 0;

      comparisonRows.push({
        k,
        freq: fHarm,
        theoretical: theo,
        rawFft: measured.rawAmp,
        correctedFft: measured.correctedAmp,
        errorPct,
      });

      if (peaks.length < 6) {
        peaks.push({
          x: measured.binFreq,
          y: measured.rawAmp,
          color: k === 1 ? '#1F7A5C' : '#D6336C',
          label: k === 1 ? `f₀=${fHarm}Hz` : `${k}f₀`,
        });
      }
    }

    return {
      tMs,
      yTime,
      spec,
      peaks,
      comparisonRows,
      durationMs: duration * 1000,
    };
  }, [fftConfig, phaseShiftSec]);

  // -------- TAB 2: FOURIER SYNTHESIS (UP TO 50 HARMONICS + VOICE) --------
  const maxAllowedRank = Math.max(
    1,
    Math.min(50, Math.floor(synthState.fs / 2 / Math.max(1, synthState.f0)))
  );
  const clampedHarmonicCount = Math.min(synthState.harmonicCount, maxAllowedRank);

  const activeHarmonics = useMemo(() => {
    return synthState.harmonics.map((h) =>
      h.k <= clampedHarmonicCount ? h : { ...h, amp: 0 }
    );
  }, [synthState.harmonics, clampedHarmonicCount]);

  const synthResult = useMemo(() => {
    const res = computeFourierSynthesis({
      f0: synthState.f0,
      fs: synthState.fs,
      targetWave: synthState.targetWave,
      harmonics: activeHarmonics,
      voiceTargetSamples: synthState.voiceTargetSamples,
      voiceSampleRate: synthState.voiceSampleRate,
    });
    if (phaseShiftSec > 0 && synthState.targetWave !== 'voice') {
      const shiftedSynth = res.t.map((ti) => {
        let sum = 0;
        for (const h of activeHarmonics) {
          if (Math.abs(h.amp) > 1e-6) {
            sum +=
              h.amp *
              Math.sin(
                2 * Math.PI * h.k * synthState.f0 * (ti + phaseShiftSec) +
                  (h.phaseDeg * Math.PI) / 180
              );
          }
        }
        return sum;
      });
      const shiftedTarget = res.t.map((ti) =>
        evaluateTypicalWave(
          synthState.targetWave as Exclude<WaveformType, 'formula'>,
          ti + phaseShiftSec,
          synthState.f0,
          1,
          0
        )
      );
      return { ...res, synthesized: shiftedSynth, idealTarget: shiftedTarget };
    }
    return res;
  }, [synthState, activeHarmonics, phaseShiftSec]);

  const synthPeakStems: HighlightedStem[] = useMemo(() => {
    return activeHarmonics
      .filter(
        (h) =>
          h.k <= clampedHarmonicCount &&
          Math.abs(h.amp) > 1e-4 &&
          h.k * synthState.f0 <= synthState.fs / 2
      )
      .slice(0, 10)
      .map((h) => ({
        x: h.k * synthState.f0,
        y: h.amp,
        color: '#D6336C',
        label: h.k <= 5 ? `${h.k}f₀` : undefined,
      }));
  }, [activeHarmonics, clampedHarmonicCount, synthState.f0, synthState.fs]);

  // -------- TAB 3: MULTI-FAMILY REAL / IDEAL LPF COMPUTATION --------
  const lpfResult = useMemo(() => computeLowPassFilter(lpfConfig), [lpfConfig]);

  const lpfMaxSpecPeak = useMemo(() => {
    let mx = 0.5;
    for (let i = 0; i < lpfResult.inputMag.length; i++) {
      if (lpfResult.inputMag[i] > mx) mx = lpfResult.inputMag[i];
    }
    return mx;
  }, [lpfResult.inputMag]);

  const lpfInterpretation = useMemo(
    () =>
      buildLpfInterpretation(
        lang,
        lpfConfig.waveform,
        lpfConfig.f0,
        lpfConfig.fc,
        lpfConfig.order,
        lpfFamily,
        lpfMode,
        lpfResult.outputRmsRatio,
        lpfResult.fundamentalGainDb
      ),
    [lang, lpfConfig, lpfFamily, lpfMode, lpfResult.outputRmsRatio, lpfResult.fundamentalGainDb]
  );

  const waveButtons: { id: Exclude<WaveformType, 'formula'>; label: string }[] = [
    { id: 'sine', label: t.tp1.waveforms.sine },
    { id: 'triangle', label: t.tp1.waveforms.triangle },
    { id: 'square', label: t.tp1.waveforms.square },
    { id: 'sawtooth', label: t.tp1.waveforms.sawtooth },
  ];

  const handleToggleVoiceRecord = async () => {
    setMicError(null);
    if (isRecording && recorderRef.current) {
      setIsRecording(false);
      setMicLevel(0);
      try {
        const analysis = await recorderRef.current.stop();
        recorderRef.current = null;
        const voiceFs = Math.max(synthState.fs, 10000);
        const newMaxRank = Math.max(
          1,
          Math.min(50, Math.floor(voiceFs / 2 / Math.max(1, analysis.f0)))
        );
        onChangeSynth({
          ...synthState,
          targetWave: 'voice',
          f0: analysis.f0,
          fs: voiceFs,
          harmonicCount: Math.min(18, newMaxRank),
          harmonics: analysis.harmonics,
          voiceTargetSamples: analysis.voiceTargetSamples,
          voiceSampleRate: analysis.sampleRate,
        });
      } catch (err) {
        recorderRef.current = null;
        if (err instanceof MicRecordingError && err.code === 'NO_AUDIO_CAPTURED') {
          setMicError(
            lang === 'fr'
              ? 'Aucun son détecté : maintenez l’enregistrement au moins 1 à 2 secondes en parlant près du micro.'
              : 'No audio detected: hold recording for at least 1–2 seconds while speaking near the mic.'
          );
        } else {
          setMicError(t.tp2.synthesis.voiceNoMicError);
        }
      }
      return;
    }

    try {
      stopDspAudio();
      setPlayingId(null);
      const session = await startVoiceRecording((rms) => setMicLevel(rms));
      recorderRef.current = session;
      setIsRecording(true);
    } catch (err) {
      setIsRecording(false);
      setMicLevel(0);
      if (err instanceof MicRecordingError) {
        if (err.code === 'NO_DEVICE') {
          setMicError(
            lang === 'fr'
              ? 'Aucun microphone détecté sur cet appareil.'
              : 'No microphone hardware was detected on this device.'
          );
        } else if (err.code === 'DEVICE_BUSY') {
          setMicError(
            lang === 'fr'
              ? 'Le microphone est utilisé par une autre application (fermez Zoom/Teams/Discord et réessayez).'
              : 'The microphone is currently busy in another app. Close it and try again.'
          );
        } else if (err.code === 'PERMISSION_DENIED') {
          setMicError(
            lang === 'fr'
              ? 'Accès microphone bloqué par le navigateur ou le cadre de prévisualisation : autorisez le micro dans la barre d’adresse ou rechargez la page.'
              : 'Microphone access blocked by the browser or preview frame: allow mic permission in the address bar and reload.'
          );
        } else {
          setMicError(t.tp2.synthesis.voiceNoMicError);
        }
      } else {
        setMicError(t.tp2.synthesis.voiceNoMicError);
      }
    }
  };

  const handlePlayFft = () => {
    if (playingId === 'fft') {
      stopDspAudio();
      setPlayingId(null);
      return;
    }
    setPlayingId('fft');
    playHarmonicAudio({
      f0: fftConfig.f0,
      harmonics: getHarmonicTemplate(fftConfig.waveform, fftConfig.amplitude, 25),
      onEnded: () => setPlayingId(null),
    });
  };

  const handlePlaySynth = () => {
    if (playingId === 'synth-out') {
      stopDspAudio();
      setPlayingId(null);
      return;
    }
    setPlayingId('synth-out');
    playHarmonicAudio({
      f0: synthState.f0,
      harmonics: activeHarmonics,
      onEnded: () => setPlayingId(null),
    });
  };

  const handlePlayRawVoice = () => {
    if (playingId === 'voice-raw') {
      stopDspAudio();
      setPlayingId(null);
      return;
    }
    const samples = synthState.voiceTargetSamples;
    const sr = synthState.voiceSampleRate ?? 44100;
    if (!samples || samples.length < 2) return;

    const targetLen = Math.round(sr * 1.4);
    const looped = new Float32Array(targetLen);
    for (let i = 0; i < targetLen; i++) {
      looped[i] = samples[i % samples.length];
    }
    setPlayingId('voice-raw');
    playContinuousBuffer(looped, sr, () => setPlayingId(null));
  };

  const handlePlayLpf = (kind: 'in' | 'out') => {
    const id = kind === 'in' ? 'lpf-in' : 'lpf-out';
    if (playingId === id) {
      stopDspAudio();
      setPlayingId(null);
      return;
    }
    setPlayingId(id);
    playHarmonicAudio({
      f0: lpfConfig.f0,
      harmonics: getHarmonicTemplate(lpfConfig.waveform, lpfConfig.amplitude, 25),
      lpf:
        kind === 'out'
          ? {
              fc: lpfConfig.fc,
              fs: lpfConfig.fs,
              order: lpfConfig.order,
              filterType: lpfFamily,
              filterMode: lpfMode,
            }
          : undefined,
      onEnded: () => setPlayingId(null),
    });
  };

  const handleApplyTp2Question = (q: TPQuestion) => {
    if (!q.tp2Action) return;
    const act = q.tp2Action;
    onChangeTab(act.subTab);
    if (act.subTab === 'fft') {
      onChangeFft({
        waveform: act.waveform ?? 'square',
        f0: act.f0 ?? 10,
        fs: act.fs ?? 1000,
        sampleCount: act.sampleCount ?? 10000,
      });
    } else if (act.subTab === 'synthesis') {
      const w = act.waveform ?? 'square';
      onChangeSynth({
        ...synthState,
        targetWave: w,
        f0: act.f0 ?? 10,
        harmonicCount: act.harmonicCount ?? 5,
        harmonics: getHarmonicTemplate(w, 1, 50),
      });
    } else if (act.subTab === 'lpf') {
      onChangeLpf({
        waveform: act.waveform ?? 'square',
        f0: act.f0 ?? 10,
        fc: act.fc ?? 20,
        order: act.order ?? lpfConfig.order,
        filterType: act.filterType ?? lpfFamily,
        filterMode: act.filterMode ?? lpfMode,
      });
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Header & 3 Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-[#311B24]">{t.tp2.headerTitle}</h1>
          <p className="text-xs sm:text-sm text-[#73545B] mt-0.5">{t.tp2.headerSub}</p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#FFECE8] border border-[#F0D5CE]">
          {(
            [
              {
                id: 'fft',
                label: t.tp2.tabs.fft,
                activeCls: 'bg-[#E6F7EF] text-[#14533D] border border-[#82CEA9]',
              },
              {
                id: 'synthesis',
                label: t.tp2.tabs.synthesis,
                activeCls: 'bg-[#FFE3EC] text-[#9B1C48] border border-[#F2B5CA]',
              },
              {
                id: 'lpf',
                label: t.tp2.tabs.lpf,
                activeCls: 'bg-[#FFE0D6] text-[#8F2D14] border border-[#F3B09C]',
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                stopDspAudio();
                setPlayingId(null);
                onChangeTab(tab.id);
              }}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === tab.id ? tab.activeCls : 'text-[#73545B] hover:text-[#311B24]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* COMPONENT 1: FFT */}
      {activeTab === 'fft' && (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-1 lg:grid-cols-[345px_1fr] gap-5 items-start">
            <aside className="rounded-2xl bg-white border border-[#F0D5CE] p-4 sm:p-5 flex flex-col gap-4 shadow-[0_1px_4px_rgba(214,51,108,0.04)]">
              <h2 className="text-sm font-semibold text-[#311B24]">{t.tp2.fft.controlsTitle}</h2>

              <div className="grid grid-cols-2 gap-1.5">
                {waveButtons.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => onChangeFft({ waveform: w.id })}
                    className={`px-2.5 py-2 text-xs font-medium rounded-lg border cursor-pointer ${
                      fftConfig.waveform === w.id
                        ? 'bg-[#E6F7EF] border-[#4CAF84] text-[#14533D] font-semibold'
                        : 'bg-[#FFF8F6] border-[#F0D5CE] text-[#311B24] hover:bg-[#FFECE8]'
                    }`}
                  >
                    {w.label}
                  </button>
                ))}
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-[#73545B]">{t.tp1.f0Label}</span>
                  <span className="font-mono-tabular font-semibold">{fftConfig.f0} Hz</span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={100}
                  step={5}
                  value={fftConfig.f0}
                  onChange={(e) => onChangeFft({ f0: Number(e.target.value) })}
                  className="w-full dsp-slider mint"
                />
                <div className="text-[11px] text-[#73545B] mt-2 mb-1">{t.tp2.fft.quickF0}</div>
                <div className="flex flex-wrap gap-1.5">
                  {[10, 20, 40, 60].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => onChangeFft({ f0: v })}
                      className={`px-2.5 py-1 text-xs font-mono-tabular rounded-md border cursor-pointer ${
                        fftConfig.f0 === v
                          ? 'bg-[#E6F7EF] border-[#4CAF84] text-[#14533D] font-semibold'
                          : 'bg-[#FFF8F6] border-[#F0D5CE] text-[#73545B]'
                      }`}
                    >
                      {v} Hz
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-[#73545B]">{t.tp1.ampLabel}</span>
                  <span className="font-mono-tabular font-semibold">
                    {fftConfig.amplitude.toFixed(1)} V
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={5}
                  step={0.1}
                  value={fftConfig.amplitude}
                  onChange={(e) => onChangeFft({ amplitude: Number(e.target.value) })}
                  className="w-full dsp-slider mint"
                />
              </div>

              {/* Fe and N controls + Δf = Fe/N */}
              <div className="rounded-xl bg-[#FFF8F6] border border-[#F0D5CE] p-3 flex flex-col gap-2.5">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[#73545B]">{t.tp2.fft.quickFe}</span>
                    <span className="font-mono-tabular font-semibold">{fftConfig.fs} Hz</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[500, 1000, 2000, 5000].map((fsVal) => (
                      <button
                        key={fsVal}
                        type="button"
                        onClick={() => onChangeFft({ fs: fsVal })}
                        className={`px-2 py-1 text-[11px] font-mono-tabular rounded-md border cursor-pointer ${
                          fftConfig.fs === fsVal
                            ? 'bg-[#E6F7EF] border-[#4CAF84] text-[#14533D] font-semibold'
                            : 'bg-white border-[#F0D5CE] text-[#73545B]'
                        }`}
                      >
                        {fsVal} Hz
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] text-[#73545B] block mb-1">
                      {t.tp2.fft.nLabel}
                    </label>
                    <select
                      value={fftConfig.sampleCount}
                      onChange={(e) => onChangeFft({ sampleCount: Number(e.target.value) })}
                      className="w-full rounded-lg border border-[#E8C5BD] bg-white px-2 py-1.5 text-xs font-mono-tabular"
                    >
                      {[512, 1000, 2048, 5000, 10000, 16384].map((n) => (
                        <option key={n} value={n}>
                          N = {n.toLocaleString('fr-FR')}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] text-[#73545B] block mb-1">
                      {t.tp2.fft.windowLabel}
                    </label>
                    <select
                      value={fftConfig.windowType}
                      onChange={(e) => onChangeFft({ windowType: e.target.value as WindowType })}
                      className="w-full rounded-lg border border-[#E8C5BD] bg-white px-2 py-1.5 text-xs"
                    >
                      <option value="hann">{t.tp1.windows.hann}</option>
                      <option value="rect">{t.tp1.windows.rect}</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-[#F0D5CE] text-xs font-mono-tabular">
                  <span className="text-[#73545B]">{t.tp2.fft.dfLabel}</span>
                  <strong className="text-[#1F7A5C]">{fftData.spec.deltaF.toFixed(2)} Hz</strong>
                </div>
              </div>

              <button
                type="button"
                onClick={handlePlayFft}
                className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                  playingId === 'fft'
                    ? 'bg-[#D6336C] border-[#9B1C48] text-white'
                    : 'bg-[#FFE3EC] hover:bg-[#FFD0DF] border-[#F2B5CA] text-[#9B1C48]'
                }`}
              >
                {playingId === 'fft' ? (
                  <Square className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{playingId === 'fft' ? t.actions.stopAudio : t.actions.listenSignal}</span>
              </button>
            </aside>

            <div className="flex flex-col gap-4">
              <SignalChart
                title={t.tp2.fft.timeTitle}
                subtitle={t.tp2.fft.timeSub}
                xLabel={t.chart.timeAxis}
                yLabel={t.chart.ampAxis}
                series={[
                  {
                    id: 'tp2FftTime',
                    label: t.chart.inputSig,
                    x: fftData.tMs,
                    y: fftData.yTime,
                    color: '#1F7A5C',
                    type: 'line',
                    lineWidth: 2.2,
                  },
                ]}
                xMin={0}
                xMax={fftData.durationMs}
                height={225}
                xFormatter={(v) => `${Math.round(v)} ms`}
                yFormatter={(v) => `${Math.round(v)}`}
                hoverXFormatter={(v) => `${v.toFixed(1)} ms`}
                hoverYFormatter={(v) => v.toFixed(2)}
              />

              <SignalChart
                title={t.tp2.fft.specTitle}
                subtitle={t.tp2.fft.specSub}
                xLabel={t.chart.freqAxis}
                yLabel={t.chart.ampAxis}
                series={[
                  {
                    id: 'tp2FftSpec',
                    label: t.chart.originalSpec,
                    x: fftData.spec.freqs,
                    y: fftData.spec.mags,
                    color: '#D6336C',
                    type: 'line',
                    lineWidth: 2,
                    fillUnder: 'rgba(255, 227, 236, 0.5)',
                  },
                ]}
                highlightedStems={fftData.peaks}
                xMin={0}
                xMax={Math.min(fftConfig.fs / 2, Math.max(150, fftConfig.f0 * 9))}
                yMin={0}
                height={255}
                xFormatter={(v) => `${Math.round(v)} Hz`}
                yFormatter={(v) => `${Math.round(v)}`}
                hoverXFormatter={(v) => `${Math.round(v)} Hz`}
                hoverYFormatter={(v) => v.toFixed(3)}
                footerAction={
                  <button
                    type="button"
                    onClick={() =>
                      downloadSpectrumExcelFile(
                        `tp2_fft_${fftConfig.waveform}_${fftConfig.f0}Hz_N${fftConfig.sampleCount}`,
                        fftData.spec.freqs,
                        fftData.spec.mags,
                        undefined,
                        'FFT |X(f)|'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#D6336C] hover:bg-[#B82558] text-white transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.actions.exportExcel}</span>
                  </button>
                }
              />

              {/* Theoretical vs FFT Measured Harmonic Amplitudes Comparison Table */}
              <div className="rounded-2xl bg-white border border-[#F0D5CE] p-4 shadow-[0_1px_4px_rgba(214,51,108,0.04)]">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                  <h3 className="text-xs font-semibold text-[#311B24]">{t.tp2.fft.peaksTitle}</h3>
                  <span className="text-[11px] font-mono-tabular text-[#73545B]">
                    Fe = {fftConfig.fs} Hz · N = {fftConfig.sampleCount.toLocaleString('fr-FR')} · Δf ={' '}
                    {fftData.spec.deltaF.toFixed(2)} Hz
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs font-mono-tabular">
                    <thead>
                      <tr className="border-b border-[#F5E1DC] text-[#73545B]">
                        <th className="py-1.5 pr-3 font-medium">{t.tp2.fft.colRank}</th>
                        <th className="py-1.5 pr-3 font-medium">{t.tp2.fft.colFreq}</th>
                        <th className="py-1.5 pr-3 font-medium">{t.tp2.fft.colTheo}</th>
                        <th className="py-1.5 pr-3 font-medium">{t.tp2.fft.colRaw}</th>
                        <th className="py-1.5 pr-3 font-medium">{t.tp2.fft.colCorr}</th>
                        <th className="py-1.5 font-medium">{t.tp2.fft.colErr}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {fftData.comparisonRows.map((row) => (
                        <tr key={row.k} className="border-b border-[#FFF7F5]">
                          <td className="py-1.5 pr-3 font-semibold text-[#1F7A5C]">k = {row.k}</td>
                          <td className="py-1.5 pr-3">{row.freq} Hz</td>
                          <td className="py-1.5 pr-3">{row.theoretical.toFixed(4)} V</td>
                          <td className="py-1.5 pr-3">{row.rawFft.toFixed(4)} V</td>
                          <td className="py-1.5 pr-3 font-semibold text-[#D6336C]">
                            {row.correctedFft.toFixed(4)} V
                          </td>
                          <td className="py-1.5 text-[#73545B]">{row.errorPct.toFixed(2)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          <LabQuizSection
            lang={lang}
            title={t.tp2.fft.questionsTitle}
            subtitle={t.tp2.fft.questionsSub}
            questions={TP2_FFT_QUESTIONS}
            onApplyQuestion={handleApplyTp2Question}
          />
        </div>
      )}

      {/* COMPONENT 2: SYNTHESIS (+ VOICE RECORDING & AUDIO OUTPUT) */}
      {activeTab === 'synthesis' && (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-5 items-start">
            <aside className="rounded-2xl bg-white border border-[#F0D5CE] p-4 sm:p-5 flex flex-col gap-4 shadow-[0_1px_4px_rgba(214,51,108,0.04)]">
              <h2 className="text-sm font-semibold text-[#311B24]">
                {t.tp2.synthesis.controlsTitle}
              </h2>

              {/* 4 classic waveforms + 5th Voice option */}
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium text-[#73545B]">
                  {t.tp2.synthesis.templatesLabel}
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { id: 'sine' as const, label: 'Sinus (20 Hz)', f0: 20 },
                    { id: 'square' as const, label: 'Carré (10 Hz)', f0: 10 },
                    { id: 'sawtooth' as const, label: 'Dent de scie (60 Hz)', f0: 60 },
                    { id: 'triangle' as const, label: 'Triangle (10 Hz)', f0: 10 },
                  ].map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() =>
                        onChangeSynth({
                          ...synthState,
                          targetWave: tpl.id,
                          f0: tpl.f0,
                          harmonics: getHarmonicTemplate(tpl.id, 1, 50),
                        })
                      }
                      className={`px-2.5 py-2 text-xs font-medium rounded-lg border cursor-pointer ${
                        synthState.targetWave === tpl.id
                          ? 'bg-[#FFE3EC] border-[#D6336C] text-[#9B1C48] font-semibold'
                          : 'bg-[#FFF8F6] border-[#F0D5CE] text-[#311B24]'
                      }`}
                    >
                      {tpl.label}
                    </button>
                  ))}

                  {/* 5th option: My Voice (Mic) */}
                  <button
                    type="button"
                    onClick={() => {
                      if (synthState.voiceTargetSamples && synthState.voiceTargetSamples.length > 0) {
                        onChangeSynth({
                          ...synthState,
                          targetWave: 'voice',
                        });
                      } else {
                        void handleToggleVoiceRecord();
                      }
                    }}
                    className={`col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
                      synthState.targetWave === 'voice'
                        ? 'bg-[#D6336C] border-[#9B1C48] text-white'
                        : 'bg-[#FFE3EC]/70 hover:bg-[#FFE3EC] border-[#F2B5CA] text-[#9B1C48]'
                    }`}
                  >
                    <Mic className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.tp2.synthesis.voiceOptionLabel}</span>
                  </button>
                </div>
              </div>

              {/* Voice Microphone Capture Panel */}
              <div className="rounded-xl bg-[#FFF8F6] border border-[#F0D5CE] p-3 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => void handleToggleVoiceRecord()}
                  className={`w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                    isRecording
                      ? 'bg-[#EE6C4D] border-[#C84B2C] text-white'
                      : 'bg-white hover:bg-[#FFE3EC] border-[#D6336C] text-[#9B1C48]'
                  }`}
                >
                  {isRecording ? (
                    <>
                      <MicOff className="w-3.5 h-3.5 shrink-0" />
                      <span>{t.tp2.synthesis.voiceStopBtn}</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-3.5 h-3.5 shrink-0" />
                      <span>{t.tp2.synthesis.voiceRecordBtn}</span>
                    </>
                  )}
                </button>

                {isRecording && (
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[11px] font-medium text-[#C84B2C]">
                      {t.tp2.synthesis.voiceRecordingLabel}
                    </span>
                    <div className="h-2 w-full rounded-full bg-[#F5E1DC] overflow-hidden">
                      <div
                        className="h-full bg-[#D6336C] transition-all duration-75"
                        style={{ width: `${Math.round(micLevel * 100)}%` }}
                      />
                    </div>
                  </div>
                )}

                {micError && <p className="text-[11px] text-[#C84B2C]">{micError}</p>}

                {synthState.targetWave === 'voice' && synthState.voiceTargetSamples && !isRecording && (
                  <div className="text-[11px] font-mono-tabular text-[#14533D] bg-[#E6F7EF] border border-[#82CEA9] rounded-lg px-2.5 py-1.5">
                    {t.tp2.synthesis.voiceReadyPrefix}{' '}
                    <strong>{synthState.f0} Hz</strong>
                  </div>
                )}
              </div>

              {/* Step-by-step Max Harmonic Rank K_max */}
              <div className="rounded-xl bg-[#FFE3EC]/55 border border-[#F2B5CA] p-3 flex flex-col gap-1.5">
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-[#9B1C48]">
                    {t.tp2.synthesis.harmonicCountLabel}
                  </span>
                  <span className="font-mono-tabular font-bold text-[#9B1C48]">
                    {clampedHarmonicCount} / {maxAllowedRank}
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={maxAllowedRank}
                  step={1}
                  value={clampedHarmonicCount}
                  onChange={(e) =>
                    onChangeSynth({ ...synthState, harmonicCount: Number(e.target.value) })
                  }
                  className="w-full dsp-slider pink"
                />
                <div className="flex justify-between text-[11px] font-mono-tabular text-[#9B1C48]">
                  <span>{t.tp2.synthesis.nonZeroLabel}:</span>
                  <strong>{synthResult.nonZeroCount}</strong>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[#73545B]">{t.tp2.synthesis.f0Label}</span>
                    <span className="font-mono-tabular font-semibold">{synthState.f0} Hz</span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={400}
                    step={5}
                    value={synthState.f0}
                    onChange={(e) => onChangeSynth({ ...synthState, f0: Number(e.target.value) })}
                    className="w-full dsp-slider pink"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[#73545B] block mb-1">
                    {t.tp2.synthesis.fsLabel}
                  </label>
                  <select
                    value={synthState.fs}
                    onChange={(e) => onChangeSynth({ ...synthState, fs: Number(e.target.value) })}
                    className="w-full rounded-lg border border-[#E8C5BD] bg-[#FFF8F6] px-2 py-1 text-xs font-mono-tabular"
                  >
                    {[1000, 2000, 5000, 10000, 16000].map((fsVal) => (
                      <option key={fsVal} value={fsVal}>
                        {fsVal} Hz
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-[#73545B]">
                  {t.tp2.synthesis.harmonicsTitle} (k = 1..{clampedHarmonicCount})
                </span>
                <div className="flex flex-col gap-2 max-h-60 overflow-y-auto pr-1">
                  {synthState.harmonics.slice(0, maxAllowedRank).map((h) => {
                    const isActive = h.k <= clampedHarmonicCount;
                    return (
                      <div
                        key={h.k}
                        className={`flex items-center gap-2 ${isActive ? '' : 'opacity-35'}`}
                      >
                        <span className="w-24 text-[11px] font-mono-tabular text-[#73545B] shrink-0">
                          A{h.k} ({h.k * synthState.f0}Hz·{h.phaseDeg}°)
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={1.5}
                          step={0.01}
                          disabled={!isActive}
                          value={h.amp}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            onChangeSynth({
                              ...synthState,
                              harmonics: synthState.harmonics.map((it) =>
                                it.k === h.k ? { ...it, amp: val } : it
                              ),
                            });
                          }}
                          className="flex-1 dsp-slider pink"
                        />
                        <span className="w-12 text-right text-[11px] font-mono-tabular">
                          {h.amp.toFixed(2)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </aside>

            <div className="flex flex-col gap-4">
              <div className="rounded-2xl bg-[#FFE3EC]/60 border border-[#F2B5CA] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#9B1C48]">
                <span className="font-semibold font-mono-tabular">
                  s(t) = Σ (k=1..{clampedHarmonicCount}) Aₖ·sin(2π·k·{synthState.f0}t + φₖ)
                </span>
                <div className="flex flex-wrap items-center gap-2 font-mono-tabular">
                  <span>
                    {t.tp2.synthesis.nonZeroLabel}: <strong>{synthResult.nonZeroCount}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {t.tp2.synthesis.rmseLabel}: <strong>{synthResult.rmsError.toFixed(3)}</strong>
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {synthState.targetWave === 'voice' && synthState.voiceTargetSamples && (
                    <button
                      type="button"
                      onClick={handlePlayRawVoice}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                        playingId === 'voice-raw'
                          ? 'bg-[#1F7A5C] border-[#14533D] text-white'
                          : 'bg-white hover:bg-[#E6F7EF] border-[#82CEA9] text-[#14533D]'
                      }`}
                    >
                      {playingId === 'voice-raw' ? (
                        <Square className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>
                        {playingId === 'voice-raw'
                          ? t.actions.stopAudio
                          : t.tp2.synthesis.voiceListenOriginal}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handlePlaySynth}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                      playingId === 'synth-out'
                        ? 'bg-[#D6336C] border-[#9B1C48] text-white'
                        : 'bg-white hover:bg-[#FFF0F4] border-[#D6336C] text-[#9B1C48]'
                    }`}
                  >
                    {playingId === 'synth-out' ? (
                      <Square className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>
                      {playingId === 'synth-out'
                        ? t.actions.stopAudio
                        : t.tp2.synthesis.voiceListenSynth}
                    </span>
                  </button>
                </div>
              </div>

              <SignalChart
                title={t.tp2.synthesis.timeTitle}
                subtitle={t.tp2.synthesis.timeSub}
                xLabel={t.chart.timeAxis}
                yLabel={t.chart.ampAxis}
                series={[
                  {
                    id: 'synthCurve',
                    label: t.chart.synthesized,
                    x: synthResult.t.map((v) => v * 1000),
                    y: synthResult.synthesized,
                    color: '#1F7A5C',
                    type: 'line',
                    lineWidth: 2.3,
                  },
                  {
                    id: 'idealTarget',
                    label: t.chart.target,
                    x: synthResult.t.map((v) => v * 1000),
                    y: synthResult.idealTarget,
                    color: '#EE6C4D',
                    type: 'dashed',
                    lineWidth: 1.5,
                  },
                ]}
                xMin={0}
                xMax={(synthResult.t[synthResult.t.length - 1] ?? 0.1) * 1000}
                height={240}
                xFormatter={(v) => `${Math.round(v)} ms`}
                yFormatter={(v) => `${Math.round(v)}`}
                hoverXFormatter={(v) => `${v.toFixed(1)} ms`}
                hoverYFormatter={(v) => v.toFixed(2)}
              />

              <SignalChart
                title={t.tp2.synthesis.specTitle}
                subtitle={t.tp2.synthesis.specSub}
                xLabel={t.chart.freqAxis}
                yLabel={t.chart.ampAxis}
                series={[
                  {
                    id: 'synthSpec',
                    label: t.chart.originalSpec,
                    x: synthResult.freqs,
                    y: synthResult.mags,
                    color: '#D6336C',
                    type: 'line',
                    lineWidth: 2,
                    fillUnder: 'rgba(255, 227, 236, 0.5)',
                  },
                ]}
                highlightedStems={synthPeakStems}
                xMin={0}
                xMax={Math.min(
                  synthState.fs / 2,
                  Math.max(120, synthState.f0 * Math.min(maxAllowedRank, clampedHarmonicCount + 2))
                )}
                yMin={0}
                height={240}
                xFormatter={(v) => `${Math.round(v)} Hz`}
                yFormatter={(v) => `${Math.round(v)}`}
                hoverXFormatter={(v) => `${Math.round(v)} Hz`}
                hoverYFormatter={(v) => v.toFixed(3)}
                footerAction={
                  <button
                    type="button"
                    onClick={() =>
                      downloadSpectrumExcelFile(
                        `tp2_synthese_${synthState.targetWave}_${synthState.f0}Hz`,
                        synthResult.freqs,
                        synthResult.mags,
                        undefined,
                        'Synthesized |S(f)|'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#D6336C] hover:bg-[#B82558] text-white transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.actions.exportExcel}</span>
                  </button>
                }
              />

              {/* Gibbs Phenomenon Pedagogical Card */}
              <div className="rounded-2xl bg-[#FFF8F6] border border-[#F0D5CE] p-4 flex items-start gap-2.5 text-xs text-[#311B24]">
                <Info className="w-4 h-4 text-[#D6336C] shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-[#9B1C48] mb-0.5">
                    {t.tp2.synthesis.gibbsTitle}
                  </div>
                  <p className="text-[#73545B] leading-relaxed">{t.tp2.synthesis.gibbsBody}</p>
                </div>
              </div>
            </div>
          </div>

          <LabQuizSection
            lang={lang}
            title={t.tp2.synthesis.questionsTitle}
            subtitle={t.tp2.synthesis.questionsSub}
            questions={TP2_SYNTH_QUESTIONS}
            onApplyQuestion={handleApplyTp2Question}
          />
        </div>
      )}

      {/* COMPONENT 3: LPF (REAL/IDEAL + 4 FAMILIES + FREE ORDER 1..10) */}
      {activeTab === 'lpf' && (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-1 lg:grid-cols-[345px_1fr] gap-5 items-start">
            <aside className="rounded-2xl bg-white border border-[#F0D5CE] p-4 sm:p-5 flex flex-col gap-4 shadow-[0_1px_4px_rgba(214,51,108,0.04)]">
              <h2 className="text-sm font-semibold text-[#311B24]">{t.tp2.lpf.controlsTitle}</h2>

              {/* Waveform selector */}
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium text-[#73545B]">
                  {t.tp2.lpf.waveLabel}
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {waveButtons.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => onChangeLpf({ waveform: w.id })}
                      className={`px-2.5 py-2 text-xs font-medium rounded-lg border cursor-pointer ${
                        lpfConfig.waveform === w.id
                          ? 'bg-[#FFE3EC] border-[#D6336C] text-[#9B1C48] font-semibold'
                          : 'bg-[#FFF8F6] border-[#F0D5CE] text-[#311B24]'
                      }`}
                    >
                      {w.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Filter Model: Real vs Ideal (for all 4 signals) */}
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium text-[#73545B]">
                  {t.tp2.lpf.modeLabel}
                </span>
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#FFECE8] border border-[#F0D5CE]">
                  {(
                    [
                      { id: 'real', label: t.tp2.lpf.modes.real },
                      { id: 'ideal', label: t.tp2.lpf.modes.ideal },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onChangeLpf({ filterMode: m.id })}
                      className={`px-2 py-1.5 text-[11px] font-semibold rounded-lg transition-colors cursor-pointer ${
                        lpfMode === m.id
                          ? 'bg-white text-[#9B1C48] shadow-xs'
                          : 'text-[#73545B] hover:text-[#311B24]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 4 Classic Filter Families (Butterworth, Chebyshev I, Bessel, Elliptic) */}
              {lpfMode === 'real' && (
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-[#73545B]">
                    {t.tp2.lpf.familyLabel}
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'butterworth', label: t.tp2.lpf.families.butterworth },
                        { id: 'chebyshev1', label: t.tp2.lpf.families.chebyshev1 },
                        { id: 'bessel', label: t.tp2.lpf.families.bessel },
                        { id: 'elliptic', label: t.tp2.lpf.families.elliptic },
                      ] as { id: LpfFilterFamily; label: string }[]
                    ).map((fam) => (
                      <button
                        key={fam.id}
                        type="button"
                        onClick={() => onChangeLpf({ filterType: fam.id })}
                        className={`px-2 py-1.5 text-[11px] font-medium rounded-lg border text-left transition-colors cursor-pointer ${
                          lpfFamily === fam.id
                            ? 'bg-[#E6F7EF] border-[#4CAF84] text-[#14533D] font-semibold'
                            : 'bg-[#FFF8F6] border-[#F0D5CE] text-[#311B24] hover:bg-[#FFECE8]'
                        }`}
                      >
                        {fam.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#73545B]">{t.tp1.f0Label}</span>
                  <span className="font-mono-tabular font-semibold">{lpfConfig.f0} Hz</span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={60}
                  step={5}
                  value={lpfConfig.f0}
                  onChange={(e) => onChangeLpf({ f0: Number(e.target.value) })}
                  className="w-full dsp-slider mint"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-semibold text-[#C84B2C]">{t.tp2.lpf.fcLabel}</span>
                  <span className="font-mono-tabular font-bold text-[#C84B2C]">{lpfConfig.fc} Hz</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={250}
                  step={1}
                  value={lpfConfig.fc}
                  onChange={(e) => onChangeLpf({ fc: Number(e.target.value) })}
                  className="w-full dsp-slider salmon"
                />
                <div className="text-[11px] text-[#73545B] mt-2 mb-1">{t.tp2.lpf.quickFc}</div>
                <div className="flex flex-wrap gap-1.5">
                  {[1, 10, 20, 100, 200].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => onChangeLpf({ fc: v })}
                      className={`px-2.5 py-1 text-xs font-mono-tabular rounded-md border cursor-pointer ${
                        lpfConfig.fc === v
                          ? 'bg-[#FFE0D6] border-[#EE6C4D] text-[#8F2D14] font-semibold'
                          : 'bg-[#FFF8F6] border-[#F0D5CE] text-[#73545B]'
                      }`}
                    >
                      {v} Hz
                    </button>
                  ))}
                </div>
              </div>

              {/* Free Order Slider 1 -> 10 */}
              <div
                className={`rounded-xl border p-3 flex flex-col gap-1.5 ${
                  lpfMode === 'ideal'
                    ? 'bg-[#FFF8F6] border-[#F0D5CE] opacity-55'
                    : 'bg-[#FFE3EC]/45 border-[#F2B5CA]'
                }`}
              >
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-[#9B1C48]">{t.tp2.lpf.orderLabel}</span>
                  <span className="font-mono-tabular font-bold text-[#9B1C48]">
                    {lpfMode === 'ideal' ? '∞ (Idéal)' : `N = ${lpfConfig.order}`}
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={10}
                  step={1}
                  disabled={lpfMode === 'ideal'}
                  value={lpfConfig.order}
                  onChange={(e) => onChangeLpf({ order: Number(e.target.value) })}
                  className="w-full dsp-slider pink"
                />
                {lpfMode === 'real' && (
                  <div className="flex justify-between text-[10px] font-mono-tabular text-[#73545B]">
                    <span>1</span>
                    <span>-{lpfConfig.order * 20} dB/déc</span>
                    <span>10</span>
                  </div>
                )}
              </div>

              {/* Audio Listen Input & Output */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => handlePlayLpf('in')}
                  className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                    playingId === 'lpf-in'
                      ? 'bg-[#1F7A5C] border-[#14533D] text-white'
                      : 'bg-[#E6F7EF] hover:bg-[#D2F0E2] border-[#82CEA9] text-[#14533D]'
                  }`}
                >
                  {playingId === 'lpf-in' ? (
                    <Square className="w-3 h-3 shrink-0" />
                  ) : (
                    <Volume2 className="w-3 h-3 shrink-0" />
                  )}
                  <span>{playingId === 'lpf-in' ? t.actions.stopAudio : t.tp2.lpf.listenInput}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePlayLpf('out')}
                  className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                    playingId === 'lpf-out'
                      ? 'bg-[#D6336C] border-[#9B1C48] text-white'
                      : 'bg-[#FFE3EC] hover:bg-[#FFD0DF] border-[#F2B5CA] text-[#9B1C48]'
                  }`}
                >
                  {playingId === 'lpf-out' ? (
                    <Square className="w-3 h-3 shrink-0" />
                  ) : (
                    <Volume2 className="w-3 h-3 shrink-0" />
                  )}
                  <span>{playingId === 'lpf-out' ? t.actions.stopAudio : t.tp2.lpf.listenOutput}</span>
                </button>
              </div>

              <div className="rounded-xl bg-[#FFE0D6]/55 border border-[#F3B09C] p-3 text-xs font-mono-tabular text-[#8F2D14]">
                {t.tp2.lpf.rmsRatioLabel}:{' '}
                <strong>{(lpfResult.outputRmsRatio * 100).toFixed(1)}%</strong>
              </div>

              {/* Automatic Pedagogical Interpretation */}
              <div className="rounded-xl bg-[#FFF8F6] border border-[#F0D5CE] p-3 flex flex-col gap-1">
                <div className="text-xs font-semibold text-[#1F7A5C]">
                  {t.tp2.lpf.autoInterpTitle}
                </div>
                <p className="text-xs text-[#311B24] leading-relaxed">{lpfInterpretation}</p>
              </div>
            </aside>

            {/* 2x2 LabVIEW-style Input vs Output Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <SignalChart
                title={t.tp2.lpf.inputTimeTitle}
                xLabel={t.chart.timeAxis}
                yLabel={t.chart.ampAxis}
                series={[
                  {
                    id: 'lpfInTime',
                    label: t.chart.inputSig,
                    x: lpfResult.t.map((v) => v * 1000),
                    y: lpfResult.inputTime,
                    color: '#1F7A5C',
                    type: 'line',
                    lineWidth: 2,
                  },
                ]}
                xMin={0}
                xMax={(lpfResult.t[lpfResult.t.length - 1] ?? 0.5) * 1000}
                height={215}
                xFormatter={(v) => `${Math.round(v)} ms`}
                yFormatter={(v) => `${Math.round(v)}`}
                hoverXFormatter={(v) => `${v.toFixed(1)} ms`}
                hoverYFormatter={(v) => v.toFixed(2)}
              />

              <SignalChart
                title={t.tp2.lpf.outputTimeTitle}
                xLabel={t.chart.timeAxis}
                yLabel={t.chart.ampAxis}
                series={[
                  {
                    id: 'lpfOutTime',
                    label: t.chart.outputSig,
                    x: lpfResult.t.map((v) => v * 1000),
                    y: lpfResult.outputTime,
                    color: '#EE6C4D',
                    type: 'line',
                    lineWidth: 2.2,
                  },
                ]}
                xMin={0}
                xMax={(lpfResult.t[lpfResult.t.length - 1] ?? 0.5) * 1000}
                yMin={-Math.ceil(lpfConfig.amplitude * 1.2)}
                yMax={Math.ceil(lpfConfig.amplitude * 1.2)}
                height={215}
                xFormatter={(v) => `${Math.round(v)} ms`}
                yFormatter={(v) => `${Math.round(v)}`}
                hoverXFormatter={(v) => `${v.toFixed(1)} ms`}
                hoverYFormatter={(v) => v.toFixed(2)}
              />

              <SignalChart
                title={t.tp2.lpf.inputSpecTitle}
                xLabel={t.chart.freqAxis}
                yLabel={t.chart.ampAxis}
                series={[
                  {
                    id: 'lpfInSpec',
                    label: '|X(f)|',
                    x: lpfResult.freqs,
                    y: lpfResult.inputMag,
                    color: '#1F7A5C',
                    type: 'line',
                    lineWidth: 2,
                    fillUnder: 'rgba(215, 243, 231, 0.45)',
                  },
                ]}
                xMin={0}
                xMax={Math.min(lpfConfig.fs / 2, Math.max(220, lpfConfig.f0 * 12))}
                yMin={0}
                yMax={Math.ceil(lpfMaxSpecPeak * 1.15)}
                height={220}
                xFormatter={(v) => `${Math.round(v)} Hz`}
                yFormatter={(v) => `${Math.round(v)}`}
                hoverXFormatter={(v) => `${Math.round(v)} Hz`}
                hoverYFormatter={(v) => v.toFixed(3)}
              />

              <SignalChart
                title={t.tp2.lpf.outputSpecTitle}
                xLabel={t.chart.freqAxis}
                yLabel={t.chart.ampAxis}
                series={[
                  {
                    id: 'lpfOutSpec',
                    label: '|Y(f)|',
                    x: lpfResult.freqs,
                    y: lpfResult.outputMag,
                    color: '#EE6C4D',
                    type: 'line',
                    lineWidth: 2.1,
                    fillUnder: 'rgba(255, 224, 214, 0.5)',
                  },
                  {
                    id: 'lpfGain',
                    label: '|H(f)|',
                    x: lpfResult.freqs,
                    y: lpfResult.filterGain.map((g) => g * lpfMaxSpecPeak),
                    color: '#D6336C',
                    type: 'dashed',
                    lineWidth: 1.7,
                  },
                ]}
                markers={[{ x: lpfConfig.fc, label: `fc=${lpfConfig.fc}Hz`, color: '#D6336C' }]}
                xMin={0}
                xMax={Math.min(lpfConfig.fs / 2, Math.max(220, lpfConfig.f0 * 12))}
                yMin={0}
                yMax={Math.ceil(lpfMaxSpecPeak * 1.15)}
                height={220}
                xFormatter={(v) => `${Math.round(v)} Hz`}
                yFormatter={(v) => `${Math.round(v)}`}
                hoverXFormatter={(v) => `${Math.round(v)} Hz`}
                hoverYFormatter={(v) => v.toFixed(3)}
                footerAction={
                  <button
                    type="button"
                    onClick={() =>
                      downloadSpectrumExcelFile(
                        `tp2_lpf_${lpfMode}_${lpfFamily}_N${lpfConfig.order}_fc${lpfConfig.fc}Hz`,
                        lpfResult.freqs,
                        lpfResult.inputMag,
                        lpfResult.outputMag,
                        'Input |X(f)|',
                        'Filtered |Y(f)|'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#D6336C] hover:bg-[#B82558] text-white transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.actions.exportExcel}</span>
                  </button>
                }
              />
            </div>
          </div>

          <LabQuizSection
            lang={lang}
            title={t.tp2.lpf.questionsTitle}
            subtitle={t.tp2.lpf.questionsSub}
            questions={TP2_LPF_QUESTIONS}
            onApplyQuestion={handleApplyTp2Question}
          />
        </div>
      )}
    </div>
  );
};
