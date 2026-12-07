import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileSpreadsheet,
  Pause,
  PhoneCall,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import {
  downloadSpectrumExcelFile,
  evaluateTypicalWave,
  SamplingSimulationConfig,
  SamplingSimulationResult,
  WaveformType,
  WindowType,
} from '../dsp/engine';
import { parseMathExpression } from '../dsp/mathParser';
import { playSampledSignalAudio, stopDspAudio } from '../dsp/audio';
import { TP1_QUESTIONS, TPQuestion } from '../data/presets';
import { Lang, TRANSLATIONS } from '../i18n/translations';
import {
  AliasArrow,
  ChartSeries,
  HighlightedStem,
  SignalChart,
  VerticalMarker,
} from './SignalChart';
import { LabQuizSection } from './LabQuizSection';
import { WaterfallSlice, WaterfallStripChart } from './WaterfallStripChart';

export interface ToneItem {
  enabled: boolean;
  freq: number;
  amp: number;
}

interface TP1LabViewProps {
  lang: Lang;
  config: SamplingSimulationConfig;
  result: SamplingSimulationResult;
  onChange: (patch: Partial<SamplingSimulationConfig>) => void;
  tones: ToneItem[];
  onChangeTones: (next: ToneItem[]) => void;
  isSweeping: boolean;
  onToggleSweep: () => void;
  onResetSweep: () => void;
  liveWave: boolean;
  onToggleLiveWave: () => void;
  phaseShiftSec: number;
}

function formatFreq(hz: number): string {
  if (hz >= 1000) {
    const khz = hz / 1000;
    return `${Number.isInteger(khz) ? khz.toFixed(0) : khz.toFixed(1)} kHz`;
  }
  return `${Math.round(hz)} Hz`;
}

function formatAxisFreqInteger(hz: number): string {
  const rounded = Math.round(hz);
  if (Math.abs(rounded) >= 1000 && rounded % 1000 === 0) {
    return `${rounded / 1000}k`;
  }
  return `${rounded}`;
}

const TP1_OFFICIAL_SIGNALS: {
  id: string;
  label: string;
  formula: string;
  tones: ToneItem[];
}[] = [
  {
    id: 'x1',
    label: 'x₁(t)',
    formula: 'cos(2*pi*1000*t)',
    tones: [
      { enabled: true, freq: 1000, amp: 1 },
      { enabled: false, freq: 2000, amp: 2 },
      { enabled: false, freq: 8000, amp: 5 },
    ],
  },
  {
    id: 'x2',
    label: 'x₂(t)',
    formula: 'cos(2*pi*1000*t) + 2*cos(2*pi*2000*t)',
    tones: [
      { enabled: true, freq: 1000, amp: 1 },
      { enabled: true, freq: 2000, amp: 2 },
      { enabled: false, freq: 8000, amp: 5 },
    ],
  },
  {
    id: 'x3',
    label: 'x₃(t)',
    formula: 'cos(2*pi*1000*t) + 2*cos(2*pi*2000*t) + 5*cos(2*pi*8000*t)',
    tones: [
      { enabled: true, freq: 1000, amp: 1 },
      { enabled: true, freq: 2000, amp: 2 },
      { enabled: true, freq: 8000, amp: 5 },
    ],
  },
];

const TELECOM_AUDIO_PRESETS: {
  id: 'ring' | 'dtmf' | 'dial' | 'amBeep' | 'melody' | 'chord';
  formula: string;
  recommendedFe: number;
  durationSec?: number;
}[] = [
  {
    id: 'ring',
    formula: '(cos(2*pi*880*t) + cos(2*pi*960*t)) * cos(2*pi*16*t)',
    recommendedFe: 8000,
  },
  {
    id: 'dtmf',
    formula: 'cos(2*pi*697*t) + cos(2*pi*1209*t)',
    recommendedFe: 8000,
  },
  {
    id: 'dial',
    formula: 'cos(2*pi*350*t) + cos(2*pi*440*t)',
    recommendedFe: 4000,
  },
  {
    id: 'amBeep',
    formula: 'cos(2*pi*1500*t) * (0.5 + 0.5*cos(2*pi*25*t))',
    recommendedFe: 8000,
  },
  {
    id: 'melody',
    formula: 'melody(t)',
    recommendedFe: 8000,
    durationSec: 2.2,
  },
  {
    id: 'chord',
    formula: '0.8*cos(2*pi*523*t) + 0.7*cos(2*pi*659*t) + 0.6*cos(2*pi*784*t) + 0.5*cos(2*pi*1047*t)',
    recommendedFe: 8000,
    durationSec: 1.6,
  },
];

export const TP1LabView: React.FC<TP1LabViewProps> = ({
  lang,
  config,
  result,
  onChange,
  tones,
  onChangeTones,
  isSweeping,
  onToggleSweep,
  onResetSweep,
  liveWave,
  onToggleLiveWave,
}) => {
  const t = TRANSLATIONS[lang];
  const [inputMode, setInputMode] = useState<'builder' | 'formula' | 'typical'>(
    config.waveform === 'formula' ? 'builder' : 'typical'
  );
  const [spectrumMode, setSpectrumMode] = useState<'periodic' | 'unilateral'>('periodic');
  const [playingMode, setPlayingMode] = useState<'analog' | 'sampled' | null>(null);
  const [waterfallSlices, setWaterfallSlices] = useState<WaterfallSlice[]>([]);
  const lastCapturedRef = useRef<{ sig: string; fe: number }>({ sig: '', fe: -1 });
  const resetNextRef = useRef(false);

  const isHighFreqMode = config.waveform === 'formula' || config.f0 >= 250;

  useEffect(() => {
    const sig = `${config.waveform}|${config.formula}|${config.f0}|${config.amplitude}|${config.dcOffset}|${config.antiAliasingEnabled}`;
    const minDelta = isHighFreqMode ? 120 : 10;
    const prevInfo = lastCapturedRef.current;

    if (prevInfo.sig !== sig || resetNextRef.current) {
      resetNextRef.current = false;
      lastCapturedRef.current = { sig, fe: config.fe };
      setWaterfallSlices([
        {
          fe: config.fe,
          nyquist: config.fe / 2,
          freqs: result.unilateralFreqs,
          mags: result.unilateralSampledMag,
          antiAliased: config.antiAliasingEnabled,
        },
      ]);
      return;
    }

    if (Math.abs(config.fe - prevInfo.fe) >= minDelta) {
      const jumpUpThreshold = isHighFreqMode ? 6000 : 300;
      const isCycleStart = config.fe - prevInfo.fe > jumpUpThreshold;
      lastCapturedRef.current = { sig, fe: config.fe };
      setWaterfallSlices((prev) => {
        const next: WaterfallSlice[] = [
          ...prev,
          {
            fe: config.fe,
            nyquist: config.fe / 2,
            freqs: result.unilateralFreqs,
            mags: result.unilateralSampledMag,
            antiAliased: config.antiAliasingEnabled,
            isCycleStart,
          },
        ];
        return next.length > 160 ? next.slice(next.length - 160) : next;
      });
    }
  }, [
    config.waveform,
    config.formula,
    config.f0,
    config.amplitude,
    config.dcOffset,
    config.antiAliasingEnabled,
    config.fe,
    isHighFreqMode,
    result.unilateralFreqs,
    result.unilateralSampledMag,
  ]);

  const handleClearWaterfall = () => {
    lastCapturedRef.current.fe = config.fe;
    setWaterfallSlices([
      {
        fe: config.fe,
        nyquist: config.fe / 2,
        freqs: result.unilateralFreqs,
        mags: result.unilateralSampledMag,
        antiAliased: config.antiAliasingEnabled,
      },
    ]);
  };

  const waterfallMaxFreq = useMemo(() => {
    const baseMax = Math.max(20, result.fMax || config.f0 || 100);
    const withMargin = baseMax * 1.12;
    if (withMargin >= 5000) {
      return Math.ceil(withMargin / 1000) * 1000;
    }
    if (withMargin >= 1000) {
      return Math.ceil(withMargin / 500) * 500;
    }
    if (withMargin >= 200) {
      return Math.ceil(withMargin / 100) * 100;
    }
    return Math.ceil(withMargin / 10) * 10;
  }, [result.fMax, config.f0]);

  const waterfallMaxAmp = useMemo(() => {
    const tonePeak = result.basebandTones.reduce((mx, item) => Math.max(mx, item.amp), 0);
    return Math.max(1, tonePeak, config.amplitude);
  }, [result.basebandTones, config.amplitude]);

  const applyTonesToFormula = (nextTones: ToneItem[]) => {
    onChangeTones(nextTones);
    const active = nextTones.filter((item) => item.enabled && item.amp > 0);
    const expr =
      active.length > 0
        ? active.map((item) => `${item.amp === 1 ? '' : `${item.amp}*`}cos(2*pi*${item.freq}*t)`).join(' + ')
        : '0';
    onChange({
      waveform: 'formula',
      formula: expr,
    });
  };

  const applyOfficialSignal = (sig: (typeof TP1_OFFICIAL_SIGNALS)[number]) => {
    onChangeTones(sig.tones);
    onChange({
      waveform: 'formula',
      formula: sig.formula,
    });
    if (inputMode === 'typical') {
      setInputMode('builder');
    }
  };

  const applyTelecomAudioPreset = (preset: (typeof TELECOM_AUDIO_PRESETS)[number]) => {
    const isSame =
      config.waveform === 'formula' &&
      config.formula.replace(/\s+/g, '') === preset.formula.replace(/\s+/g, '');

    if (isSame && playingMode === 'analog') {
      stopDspAudio();
      setPlayingMode(null);
      return;
    }

    setInputMode('formula');
    onChange({
      waveform: 'formula',
      formula: preset.formula,
      fe: preset.recommendedFe,
      antiAliasingEnabled: false,
    });

    const parsed = parseMathExpression(preset.formula);
    if (parsed.fn) {
      const fn = parsed.fn;
      setPlayingMode('analog');
      playSampledSignalAudio({
        evalAtTime: (ti) => fn(ti),
        durationSec: preset.durationSec ?? 1.5,
        onEnded: () => setPlayingMode(null),
      });
    }
  };

  const handlePlayAudio = (mode: 'analog' | 'sampled') => {
    if (playingMode === mode) {
      stopDspAudio();
      setPlayingMode(null);
      return;
    }

    const parsed = config.waveform === 'formula' ? parseMathExpression(config.formula) : null;
    const rawFn = (ti: number): number => {
      if (config.waveform === 'formula') {
        return parsed?.fn ? parsed.fn(ti) : 0;
      }
      return evaluateTypicalWave(config.waveform, ti, config.f0, config.amplitude, config.dcOffset);
    };

    const isLowFreq = config.waveform !== 'formula' && config.f0 < 70;
    const pitchScale = isLowFreq ? Math.ceil(160 / Math.max(1, config.f0)) : 1;
    const isMelody = config.waveform === 'formula' && config.formula.toLowerCase().includes('melody');
    const playDuration = isMelody ? 2.2 : 1.5;

    setPlayingMode(mode);
    if (mode === 'analog') {
      playSampledSignalAudio({
        evalAtTime: rawFn,
        pitchScale,
        durationSec: playDuration,
        onEnded: () => setPlayingMode(null),
      });
    } else {
      const feSafe = Math.max(1, config.fe);
      const filteredTones = result.basebandTones.filter((item) => item.freq <= feSafe / 2 + 1e-6);
      let lastTSample = -1;
      let lastCachedVal = 0;

      playSampledSignalAudio({
        evalAtTime: (ti: number) => {
          const tSample = Math.floor(ti * feSafe) / feSafe;
          if (config.antiAliasingEnabled) {
            if (isMelody) {
              if (tSample === lastTSample) return lastCachedVal;
              const fc = feSafe / 2;
              const taps = 12;
              const osr = 3;
              let sum = 0;
              for (let m = -taps; m <= taps; m++) {
                const tau = m / (feSafe * osr);
                const u = 2 * fc * tau;
                const sinc = Math.abs(u) < 1e-7 ? 1 : Math.sin(Math.PI * u) / (Math.PI * u);
                const win = 0.5 * (1 + Math.cos((Math.PI * m) / (taps + 1)));
                sum += rawFn(tSample - tau) * sinc * win * ((2 * fc) / (feSafe * osr));
              }
              lastTSample = tSample;
              lastCachedVal = sum;
              return sum;
            }
            if (filteredTones.length > 0) {
              let sum = 0;
              for (const item of filteredTones) {
                sum += item.amp * Math.cos(2 * Math.PI * item.freq * tSample);
              }
              return sum;
            }
          }
          return rawFn(tSample);
        },
        pitchScale,
        durationSec: playDuration,
        onEnded: () => setPlayingMode(null),
      });
    }
  };

  const timeMsRef = useMemo(() => result.tRef.map((v) => v * 1000), [result.tRef]);
  const timeMsSampled = useMemo(() => result.tSampled.map((v) => v * 1000), [result.tSampled]);

  const timeSeries: ChartSeries[] = useMemo(() => {
    const arr: ChartSeries[] = [
      {
        id: 'analog',
        label: t.chart.analog,
        x: timeMsRef,
        y: result.xAnalog,
        color: '#1F7A5C',
        type: 'line',
        lineWidth: 2.2,
      },
    ];
    if (config.antiAliasingEnabled) {
      arr.push({
        id: 'antialias',
        label: t.chart.antiAliased,
        x: timeMsRef,
        y: result.xAntiAliased,
        color: '#D6336C',
        type: 'line',
        lineWidth: 2.2,
      });
    }
    if (result.shannonStatus === 'aliasing' && !config.antiAliasingEnabled) {
      arr.push({
        id: 'reconstructed',
        label: t.chart.reconstructed,
        x: timeMsRef,
        y: result.xReconstructed,
        color: '#311B24',
        type: 'dashed',
        lineWidth: 1.7,
      });
    }
    arr.push({
      id: 'sampled',
      label: t.chart.sampled,
      x: timeMsSampled,
      y: result.xSampled,
      color: '#EE6C4D',
      type: 'stems',
      lineWidth: 1.4,
    });
    return arr;
  }, [
    timeMsRef,
    timeMsSampled,
    result.xAnalog,
    result.xAntiAliased,
    result.xReconstructed,
    result.xSampled,
    result.shannonStatus,
    config.antiAliasingEnabled,
    t.chart,
  ]);

  const periodicMarkers: VerticalMarker[] = useMemo(() => {
    const fe = config.fe;
    return [
      { x: -2 * fe, label: '-2Fe', color: '#9C7880' },
      { x: -fe, label: '-Fe', color: '#9C7880' },
      { x: -fe / 2, label: '-Fe/2', color: '#1F7A5C' },
      { x: fe / 2, label: '+Fe/2', color: '#1F7A5C' },
      { x: fe, label: '+Fe', color: '#9C7880' },
      { x: 2 * fe, label: '+2Fe', color: '#9C7880' },
    ];
  }, [config.fe]);

  const periodicAliasedStems: HighlightedStem[] = useMemo(() => {
    const map = new Map<number, number>();
    for (const r of result.replicas) {
      if (!r.isAliased) continue;
      const key = Math.round(r.freq * 10) / 10;
      map.set(key, (map.get(key) ?? 0) + r.amp);
    }
    return Array.from(map.entries()).map(([freq, amp]) => ({
      x: freq,
      y: amp,
      color: '#EE6C4D',
      label: `${Math.round(Math.abs(freq))}Hz`,
    }));
  }, [result.replicas]);

  const unilateralAliasedStems: HighlightedStem[] = useMemo(() => {
    if (config.antiAliasingEnabled) return [];
    return result.aliasedTones.map((item) => {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < result.unilateralFreqs.length; i++) {
        const d = Math.abs(result.unilateralFreqs[i] - item.apparentFreq);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      return {
        x: result.unilateralFreqs[bestIdx] ?? item.apparentFreq,
        y: result.unilateralSampledMag[bestIdx] ?? item.amp,
        color: '#EE6C4D',
        label: `Alias ${formatFreq(item.apparentFreq)}`,
      };
    });
  }, [
    result.aliasedTones,
    result.unilateralFreqs,
    result.unilateralSampledMag,
    config.antiAliasingEnabled,
  ]);

  const aliasArrows: AliasArrow[] = useMemo(() => {
    if (config.antiAliasingEnabled) return [];
    return result.aliasedTones.slice(0, 2).map((item) => ({
      fromX: item.sourceFreq,
      toX: item.apparentFreq,
      y: item.amp * 0.45,
      label: `${formatFreq(item.sourceFreq)} ↷ ${formatFreq(item.apparentFreq)}`,
    }));
  }, [result.aliasedTones, config.antiAliasingEnabled]);

  const periodicSeries: ChartSeries[] = useMemo(
    () => [
      {
        id: 'origSpec',
        label: t.chart.originalSpec,
        x: result.periodicFreqs,
        y: result.periodicOriginalMag,
        color: '#1F7A5C',
        type: 'line',
        lineWidth: 2.1,
        fillUnder: 'rgba(31, 122, 92, 0.14)',
      },
      {
        id: 'sampledSpec',
        label: t.chart.sampledSpec,
        x: result.periodicFreqs,
        y: result.periodicSampledMag,
        color: '#D6336C',
        type: 'dashed',
        lineWidth: 1.9,
      },
    ],
    [result.periodicFreqs, result.periodicOriginalMag, result.periodicSampledMag, t.chart]
  );

  const unilateralSeries: ChartSeries[] = useMemo(
    () => [
      {
        id: 'uniOrig',
        label: t.chart.sampledSpec,
        x: result.unilateralFreqs,
        y: result.unilateralSampledMag,
        color: '#D6336C',
        type: 'line',
        lineWidth: 2.1,
        fillUnder: 'rgba(255, 227, 236, 0.55)',
      },
    ],
    [result.unilateralFreqs, result.unilateralSampledMag, t.chart]
  );

  const banner =
    config.antiAliasingEnabled && result.aliasedTones.length === 0 && config.fe < 2 * result.fMax
      ? t.tp1.shannonBanners.antialiasSolved
      : t.tp1.shannonBanners[result.shannonStatus];

  const bannerTone =
    config.antiAliasingEnabled || result.shannonStatus === 'respected'
      ? 'bg-[#E6F7EF] border-[#82CEA9] text-[#14533D]'
      : result.shannonStatus === 'limit'
        ? 'bg-[#FFF5DF] border-[#EED08E] text-[#8A4B08]'
        : 'bg-[#FFE0D6] border-[#F3B09C] text-[#8F2D14]';

  const feMin = isHighFreqMode ? 400 : 40;
  const feMax = isHighFreqMode ? 24000 : 2000;
  const feStep = isHighFreqMode ? 100 : 5;

  const handleApplyQuestion = (q: TPQuestion) => {
    if (!q.applyConfig) return;
    const cfg = q.applyConfig;
    if (cfg.tones) {
      onChangeTones(cfg.tones);
      setInputMode('builder');
    } else if (cfg.waveform === 'formula') {
      setInputMode('formula');
    } else {
      setInputMode('typical');
    }
    onChange({
      waveform: cfg.waveform,
      formula: cfg.formula ?? config.formula,
      f0: cfg.f0 ?? config.f0,
      fe: cfg.fe ?? config.fe,
      sampleCount: cfg.sampleCount ?? config.sampleCount,
      antiAliasingEnabled: cfg.antiAliasing ?? false,
    });
  };

  const spectrumExportButton = (
    <button
      type="button"
      onClick={() => {
        if (spectrumMode === 'periodic') {
          downloadSpectrumExcelFile(
            `tp1_spectre_periodique_Fe${Math.round(config.fe)}Hz`,
            result.periodicFreqs,
            result.periodicOriginalMag,
            result.periodicSampledMag,
            'Original |X(f)|',
            'Sampled Copies |Xe(f)|'
          );
        } else {
          downloadSpectrumExcelFile(
            `tp1_spectre_DSA_Fe${Math.round(config.fe)}Hz`,
            result.unilateralFreqs,
            result.unilateralSampledMag,
            undefined,
            'DSA |X(f)|'
          );
        }
      }}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#D6336C] hover:bg-[#B82558] text-white transition-colors cursor-pointer whitespace-nowrap"
    >
      <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
      <span>{t.actions.exportExcel}</span>
    </button>
  );

  return (
    <div className="flex flex-col gap-5">
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-[#311B24]">
            {t.tp1.headerTitle}
          </h1>
          <p className="text-xs sm:text-sm text-[#73545B] mt-0.5">{t.tp1.headerSub}</p>
        </div>
        <button
          type="button"
          onClick={onToggleLiveWave}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
            liveWave
              ? 'bg-[#FFE3EC] border-[#F2B5CA] text-[#9B1C48]'
              : 'bg-white border-[#F0D5CE] text-[#73545B]'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>{liveWave ? t.actions.liveWaveOn : t.actions.liveWaveOff}</span>
        </button>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-5 items-start">
        {/* Left Control Deck */}
        <aside className="rounded-2xl bg-white border border-[#F0D5CE] p-4 sm:p-5 flex flex-col gap-4 shadow-[0_1px_4px_rgba(214,51,108,0.04)]">
          {/* Official TP1 x1/x2/x3 quick presets */}
          <div className="rounded-xl bg-[#FFF8F6] border border-[#F0D5CE] p-2.5 flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold text-[#73545B]">
              {t.tp1.presetSignauxLabel}
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {TP1_OFFICIAL_SIGNALS.map((sig) => {
                const isActive =
                  config.waveform === 'formula' &&
                  config.formula.replace(/\s+/g, '') === sig.formula.replace(/\s+/g, '');
                return (
                  <button
                    key={sig.id}
                    type="button"
                    onClick={() => applyOfficialSignal(sig)}
                    className={`px-2.5 py-1.5 text-xs font-mono-tabular font-semibold rounded-lg border transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#FFE3EC] border-[#D6336C] text-[#9B1C48]'
                        : 'bg-white border-[#F0D5CE] text-[#311B24] hover:bg-[#FFF0EC]'
                    }`}
                  >
                    {sig.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Telecom Audio Presets (Phone Ring, DTMF, Dial Tone, AM Beep) */}
          <div className="rounded-xl bg-[#FFF8F6] border border-[#F0D5CE] p-2.5 flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#73545B]">
                {t.tp1.telecomAudioLabel}
              </span>
              <PhoneCall className="w-3.5 h-3.5 text-[#D6336C] shrink-0" />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {TELECOM_AUDIO_PRESETS.map((preset) => {
                const isActive =
                  config.waveform === 'formula' &&
                  config.formula.replace(/\s+/g, '') === preset.formula.replace(/\s+/g, '');
                const isPlayingThis = isActive && playingMode === 'analog';
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyTelecomAudioPreset(preset)}
                    className={`inline-flex items-center justify-between gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'bg-[#FFE3EC] border-[#D6336C] text-[#9B1C48] font-semibold'
                        : 'bg-white border-[#F0D5CE] text-[#311B24] hover:bg-[#FFF0EC]'
                    }`}
                  >
                    <span className="truncate">{t.tp1.telecomPresets[preset.id]}</span>
                    {isPlayingThis ? (
                      <Square className="w-3 h-3 shrink-0" />
                    ) : (
                      <Volume2 className="w-3 h-3 shrink-0 opacity-75" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mode Tabs: Easy 3-Tone Builder | Custom Formula | Typical Waves */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#FFECE8] border border-[#F0D5CE]">
            {(
              [
                { id: 'builder', label: t.tp1.inputModes.builder },
                { id: 'formula', label: t.tp1.inputModes.formula },
                { id: 'typical', label: t.tp1.inputModes.typical },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setInputMode(m.id);
                  if (m.id === 'builder') {
                    applyTonesToFormula(tones);
                  } else if (m.id === 'formula') {
                    onChange({ waveform: 'formula' });
                  } else if (config.waveform === 'formula') {
                    onChange({ waveform: 'sine', f0: 20, fe: 1000 });
                  }
                }}
                className={`py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  inputMode === m.id
                    ? 'bg-white text-[#9B1C48] font-semibold shadow-xs'
                    : 'text-[#73545B] hover:text-[#311B24]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Input Mode A: Easy 3-Frequency Builder */}
          {inputMode === 'builder' && (
            <div className="flex flex-col gap-2.5">
              <p className="text-xs text-[#73545B]">{t.tp1.builderHint}</p>
              {tones.map((tone, idx) => (
                <div
                  key={idx}
                  className={`rounded-xl border p-2.5 transition-colors ${
                    tone.enabled
                      ? 'bg-[#FFF2F5] border-[#F2B5CA]'
                      : 'bg-[#FFF8F6] border-[#F0D5CE] opacity-70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#311B24] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={tone.enabled}
                        onChange={(e) => {
                          const next = tones.map((it, i) =>
                            i === idx ? { ...it, enabled: e.target.checked } : it
                          );
                          applyTonesToFormula(next);
                        }}
                        className="accent-[#D6336C] w-3.5 h-3.5"
                      />
                      <span>
                        {t.tp1.componentLabel} {idx + 1}
                      </span>
                    </label>
                    <span className="text-[11px] font-mono-tabular text-[#B82558]">
                      {tone.amp}·cos(2π·{tone.freq}t)
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <div className="flex justify-between text-[11px] text-[#73545B] mb-1">
                        <span>{t.tp1.freqShort}</span>
                        <span className="font-mono-tabular font-semibold text-[#311B24]">
                          {tone.freq}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={500}
                        max={12000}
                        step={500}
                        disabled={!tone.enabled}
                        value={tone.freq}
                        onChange={(e) => {
                          const next = tones.map((it, i) =>
                            i === idx ? { ...it, freq: Number(e.target.value) } : it
                          );
                          applyTonesToFormula(next);
                        }}
                        className="w-full dsp-slider"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] text-[#73545B] mb-1">
                        <span>{t.tp1.ampShort}</span>
                        <span className="font-mono-tabular font-semibold text-[#311B24]">
                          {tone.amp.toFixed(1)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={5}
                        step={0.5}
                        disabled={!tone.enabled}
                        value={tone.amp}
                        onChange={(e) => {
                          const next = tones.map((it, i) =>
                            i === idx ? { ...it, amp: Number(e.target.value) } : it
                          );
                          applyTonesToFormula(next);
                        }}
                        className="w-full dsp-slider"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Input Mode B: Free Formula x(t) */}
          {inputMode === 'formula' && (
            <div className="flex flex-col gap-2">
              <label htmlFor="tp1-formula" className="text-xs font-medium text-[#73545B]">
                {t.tp1.formulaLabel}
              </label>
              <textarea
                id="tp1-formula"
                rows={2}
                value={config.formula}
                onChange={(e) => onChange({ waveform: 'formula', formula: e.target.value })}
                className="w-full rounded-lg border border-[#E8C5BD] bg-[#FFF8F6] px-3 py-2 text-xs font-mono-tabular text-[#311B24] focus:outline-none focus:border-[#D6336C]"
              />
              {result.formulaError ? (
                <p className="text-xs text-[#C84B2C]">{result.formulaError}</p>
              ) : (
                <p className="text-[11px] text-[#73545B]">{t.tp1.formulaHint}</p>
              )}
              <div className="flex flex-wrap gap-1.5">
                {TP1_OFFICIAL_SIGNALS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyOfficialSignal(p)}
                    className="px-2.5 py-1 text-xs font-mono-tabular rounded-md bg-[#FFECE8] hover:bg-[#FFE3EC] text-[#311B24] border border-[#F0D5CE] cursor-pointer"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Input Mode C: Typical Signals */}
          {inputMode === 'typical' && (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'sine', label: t.tp1.waveforms.sine },
                    { id: 'triangle', label: t.tp1.waveforms.triangle },
                    { id: 'square', label: t.tp1.waveforms.square },
                    { id: 'sawtooth', label: t.tp1.waveforms.sawtooth },
                  ] as { id: WaveformType; label: string }[]
                ).map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => onChange({ waveform: w.id })}
                    className={`px-2.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      config.waveform === w.id
                        ? 'bg-[#FFE3EC] border-[#D6336C] text-[#9B1C48] font-semibold'
                        : 'bg-[#FFF8F6] border-[#F0D5CE] text-[#311B24] hover:bg-[#FFECE8]'
                    }`}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#73545B]">{t.tp1.f0Label}</span>
                  <span className="font-mono-tabular font-semibold">{config.f0} Hz</span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={500}
                  step={5}
                  value={Math.min(500, config.f0)}
                  onChange={(e) => onChange({ f0: Number(e.target.value) })}
                  className="w-full dsp-slider"
                />
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#73545B]">{t.tp1.ampLabel}</span>
                  <span className="font-mono-tabular font-semibold">
                    {config.amplitude.toFixed(1)} V
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={5}
                  step={0.1}
                  value={config.amplitude}
                  onChange={(e) => onChange({ amplitude: Number(e.target.value) })}
                  className="w-full dsp-slider"
                />
              </div>
              {result.fMaxInfo.isTruncated && (
                <div className="rounded-lg bg-[#FFF5DF] border border-[#EED08E] p-2.5 text-[11px] text-[#8A4B08] leading-relaxed">
                  {t.tp1.truncationNotePrefix}{' '}
                  <strong>k = {result.fMaxInfo.maxHarmonicRank}</strong> (Fmax ={' '}
                  <strong>{formatFreq(result.fMaxInfo.fMaxHz)}</strong>).
                </div>
              )}
            </div>
          )}

          <hr className="border-[#F5E1DC]" />

          {/* Sampling Frequency Fe + Smooth Sweep */}
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#73545B]">{t.tp1.feLabel}</span>
              <span className="text-sm font-mono-tabular font-bold text-[#C84B2C]">
                {formatFreq(config.fe)}
              </span>
            </div>

            <input
              type="range"
              min={feMin}
              max={feMax}
              step={feStep}
              value={Math.max(feMin, Math.min(feMax, config.fe))}
              onChange={(e) => onChange({ fe: Number(e.target.value) })}
              className="w-full dsp-slider salmon"
            />

            <div className="flex flex-wrap gap-1.5">
              {(isHighFreqMode ? [20000, 16000, 12000, 8000, 4000, 1000] : [1000, 500, 200, 100]).map(
                (val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => onChange({ fe: val })}
                    className={`px-2 py-1 text-[11px] font-mono-tabular rounded-md border cursor-pointer ${
                      Math.round(config.fe) === val
                        ? 'bg-[#FFE0D6] border-[#EE6C4D] text-[#8F2D14] font-semibold'
                        : 'bg-[#FFF8F6] border-[#F0D5CE] text-[#73545B]'
                    }`}
                  >
                    {formatFreq(val)}
                  </button>
                )
              )}
            </div>

            <div className="rounded-xl bg-[#FFF8F6] border border-[#F0D5CE] p-3 flex flex-col gap-2 mt-1">
              <div className="text-xs font-semibold text-[#311B24]">{t.tp1.sweepTitle}</div>
              <div className="text-[11px] text-[#73545B]">{t.tp1.sweepSub}</div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onToggleSweep}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-[#FFE0D6] hover:bg-[#FFD0C2] text-[#8F2D14] border border-[#F3B09C] transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isSweeping ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{isSweeping ? t.actions.pauseSweep : t.actions.playSweep}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetNextRef.current = true;
                    onResetSweep();
                    handleClearWaterfall();
                  }}
                  aria-label={t.actions.reset}
                  className="p-2 rounded-lg bg-white border border-[#F0D5CE] text-[#73545B] hover:text-[#311B24] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Anti-Aliasing Solution Switch */}
          <div
            className={`rounded-xl border p-3 transition-colors ${
              config.antiAliasingEnabled
                ? 'bg-[#FFE3EC] border-[#D6336C]'
                : 'bg-[#FFF8F6] border-[#F0D5CE]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#D6336C] shrink-0" />
                <span className="text-xs font-semibold text-[#311B24]">
                  {t.tp1.antiAliasingLabel}
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={config.antiAliasingEnabled}
                onClick={() => onChange({ antiAliasingEnabled: !config.antiAliasingEnabled })}
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border transition-colors ${
                  config.antiAliasingEnabled
                    ? 'bg-[#D6336C] border-[#D6336C]'
                    : 'bg-[#E8C5BD] border-[#D9AEA4]'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform mt-0.25 ${
                    config.antiAliasingEnabled ? 'translate-x-4' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>
            <p className="text-[11px] text-[#73545B] mt-1.5">{t.tp1.antiAliasingDesc}</p>
          </div>

          {/* N and Window */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[11px] text-[#73545B] block mb-1">{t.tp1.nLabel}</label>
              <select
                value={config.sampleCount}
                onChange={(e) => onChange({ sampleCount: Number(e.target.value) })}
                className="w-full rounded-lg border border-[#E8C5BD] bg-[#FFF8F6] px-2 py-1.5 text-xs font-mono-tabular"
              >
                {[256, 512, 1000, 2048, 4096, 10000].map((n) => (
                  <option key={n} value={n}>
                    N = {n}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] text-[#73545B] block mb-1">{t.tp1.windowLabel}</label>
              <select
                value={config.windowType}
                onChange={(e) => onChange({ windowType: e.target.value as WindowType })}
                className="w-full rounded-lg border border-[#E8C5BD] bg-[#FFF8F6] px-2 py-1.5 text-xs"
              >
                <option value="rect">{t.tp1.windows.rect}</option>
                <option value="hann">{t.tp1.windows.hann}</option>
              </select>
            </div>
          </div>
          <div className="text-[11px] font-mono-tabular text-[#73545B] flex justify-between px-1">
            <span>Δf = Fe / N</span>
            <strong className="text-[#311B24]">{result.deltaF.toFixed(1)} Hz</strong>
          </div>
        </aside>

        {/* Right Charts Stage */}
        <div className="flex flex-col gap-4">
          {/* Shannon Status Banner + Audio Monitor Buttons */}
          <div className={`rounded-2xl border p-4 flex flex-col gap-2 ${bannerTone}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold">{banner.badge}</span>
              <div className="flex flex-wrap items-center gap-3 text-xs font-mono-tabular">
                <span>
                  Fmax: <strong>{formatFreq(result.fMax)}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  2·Fmax: <strong>{formatFreq(result.shannonLimitFe)}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Fe/2: <strong>{formatFreq(config.fe / 2)}</strong>
                </span>
              </div>
            </div>
            <p className="text-xs opacity-95">{banner.detail}</p>
            {result.fMaxInfo.isTruncated && (
              <p className="text-[11px] font-mono-tabular opacity-90">
                {t.tp1.truncationNotePrefix} k = {result.fMaxInfo.maxHarmonicRank} → Fmax ={' '}
                {formatFreq(result.fMaxInfo.fMaxHz)}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => handlePlayAudio('analog')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                  playingMode === 'analog'
                    ? 'bg-[#1F7A5C] border-[#14533D] text-white'
                    : 'bg-white/85 hover:bg-white border-[#82CEA9] text-[#14533D]'
                }`}
              >
                {playingMode === 'analog' ? (
                  <Square className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {playingMode === 'analog' ? t.actions.stopAudio : t.tp1.listenAnalogBtn}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handlePlayAudio('sampled')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                  playingMode === 'sampled'
                    ? 'bg-[#D6336C] border-[#9B1C48] text-white'
                    : 'bg-white/85 hover:bg-white border-[#F2B5CA] text-[#9B1C48]'
                }`}
              >
                {playingMode === 'sampled' ? (
                  <Square className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {playingMode === 'sampled' ? t.actions.stopAudio : t.tp1.listenSampledBtn}
                </span>
              </button>
            </div>
          </div>

          {/* Oscilloscope Chart */}
          <SignalChart
            title={t.tp1.timeChartTitle}
            subtitle={t.tp1.timeChartSub}
            xLabel={t.chart.timeAxis}
            yLabel={t.chart.ampAxis}
            series={timeSeries}
            xMin={0}
            xMax={result.timeWindowSec * 1000}
            height={225}
            xFormatter={(v) => `${Math.round(v)} ms`}
            yFormatter={(v) => `${Math.round(v)}`}
            hoverXFormatter={(v) => `${v.toFixed(2)} ms`}
            hoverYFormatter={(v) => v.toFixed(2)}
          />

          {/* Spectrum Mode Switch */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#73545B]">{t.tp1.spectrumModeLabel}</span>
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#FFECE8] border border-[#F0D5CE]">
              <button
                type="button"
                onClick={() => setSpectrumMode('periodic')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  spectrumMode === 'periodic'
                    ? 'bg-white text-[#9B1C48] font-semibold shadow-xs'
                    : 'text-[#73545B] hover:text-[#311B24]'
                }`}
              >
                {t.tp1.spectrumModes.periodic}
              </button>
              <button
                type="button"
                onClick={() => setSpectrumMode('unilateral')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  spectrumMode === 'unilateral'
                    ? 'bg-white text-[#9B1C48] font-semibold shadow-xs'
                    : 'text-[#73545B] hover:text-[#311B24]'
                }`}
              >
                {t.tp1.spectrumModes.unilateral}
              </button>
            </div>
          </div>

          {spectrumMode === 'periodic' ? (
            <SignalChart
              title={t.tp1.freqPeriodicTitle}
              subtitle={t.tp1.freqPeriodicSub}
              xLabel={t.chart.freqAxis}
              yLabel={t.chart.ampAxis}
              series={periodicSeries}
              xMin={-2.5 * config.fe}
              xMax={2.5 * config.fe}
              yMin={0}
              markers={periodicMarkers}
              shadedBand={{
                xMin: -config.fe / 2,
                xMax: config.fe / 2,
                color: 'rgba(215, 243, 231, 0.45)',
                label: t.chart.nyquistZone,
              }}
              highlightedStems={periodicAliasedStems}
              aliasArrows={aliasArrows}
              height={285}
              xFormatter={formatAxisFreqInteger}
              yFormatter={(v) => `${Math.round(v)}`}
              hoverXFormatter={(v) => `${Math.round(v)} Hz`}
              hoverYFormatter={(v) => v.toFixed(2)}
              footerAction={spectrumExportButton}
            />
          ) : (
            <SignalChart
              title={t.tp1.freqUnilateralTitle}
              subtitle={t.tp1.freqUnilateralSub}
              xLabel={t.chart.freqAxis}
              yLabel={t.chart.ampAxis}
              series={unilateralSeries}
              highlightedStems={unilateralAliasedStems}
              xMin={0}
              xMax={Math.max(config.fe / 2, 100)}
              yMin={0}
              markers={[{ x: config.fe / 2, label: 'Fe/2', color: '#EE6C4D' }]}
              height={285}
              xFormatter={formatAxisFreqInteger}
              yFormatter={(v) => `${Math.round(v)}`}
              hoverXFormatter={(v) => `${Math.round(v)} Hz`}
              hoverYFormatter={(v) => v.toFixed(2)}
              footerAction={spectrumExportButton}
            />
          )}

          {/* Live Waterfall / Spectrogram Strip during Fe Sweep */}
          <WaterfallStripChart
            title={t.tp1.waterfall.title}
            subtitle={t.tp1.waterfall.subtitle}
            slices={waterfallSlices}
            maxDisplayFreq={waterfallMaxFreq}
            maxAmplitude={waterfallMaxAmp}
            currentFe={config.fe}
            isSweeping={isSweeping}
            onToggleSweep={onToggleSweep}
            onClear={handleClearWaterfall}
            labels={t.tp1.waterfall}
          />

          {/* Folded Components Readout */}
          {result.aliasedTones.length > 0 && !config.antiAliasingEnabled && (
            <div className="rounded-2xl bg-white border border-[#F3B09C] p-4">
              <h3 className="text-xs font-semibold text-[#8F2D14] mb-2">
                {t.tp1.foldedTableTitle}
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono-tabular">
                  <thead>
                    <tr className="border-b border-[#F5E1DC] text-[#73545B]">
                      <th className="py-1.5 pr-4 font-medium">{t.tp1.foldedColSource}</th>
                      <th className="py-1.5 pr-4 font-medium">{t.tp1.foldedColApparent}</th>
                      <th className="py-1.5 font-medium">{t.tp1.foldedColAmp}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.aliasedTones.map((item, idx) => (
                      <tr key={idx} className="border-b border-[#FFF7F5]">
                        <td className="py-1.5 pr-4">{formatFreq(item.sourceFreq)}</td>
                        <td className="py-1.5 pr-4 font-semibold text-[#C84B2C]">
                          {formatFreq(item.apparentFreq)}
                        </td>
                        <td className="py-1.5">{item.amp.toFixed(2)} V</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Detailed TP 1 Quiz (8 questions) */}
      <LabQuizSection
        lang={lang}
        title={t.tp1.questionsTitle}
        subtitle={t.tp1.questionsSub}
        questions={TP1_QUESTIONS}
        onApplyQuestion={handleApplyQuestion}
      />
    </div>
  );
};
