import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, FileSpreadsheet, Info, ShieldCheck, Square, Volume2 } from 'lucide-react';
import {
  downloadSpectrumExcelFile,
  ResamplingConfig,
  ResamplingResult,
  ResamplingSourceType,
  snapNiceTimeWindowSec,
} from '../dsp/engine';
import { playSampledSignalAudio, stopDspAudio } from '../dsp/audio';
import { RESAMPLING_QUESTIONS, TPQuestion } from '../data/presets';
import { Lang, TRANSLATIONS } from '../i18n/translations';
import { ChartSeries, SignalChart } from './SignalChart';
import { LabQuizSection } from './LabQuizSection';

interface ResamplingLabViewProps {
  lang: Lang;
  config: ResamplingConfig;
  result: ResamplingResult;
  onChange: (patch: Partial<ResamplingConfig>) => void;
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

export const ResamplingLabView: React.FC<ResamplingLabViewProps> = ({
  lang,
  config,
  result,
  onChange,
}) => {
  const t = TRANSLATIONS[lang];
  const [playingTrack, setPlayingTrack] = useState<'init' | 'noFilter' | 'withFilter' | null>(null);

  const visibleTimeSec = useMemo(() => {
    const baseFreq =
      config.sourceType === 'x3' || config.sourceType === 'twoTone' ? 1000 : Math.max(10, config.f0);
    const raw = Math.min(result.durationSec, Math.max(0.004, 4 / baseFreq));
    return Math.min(result.durationSec, snapNiceTimeWindowSec(raw));
  }, [config.sourceType, config.f0, result.durationSec]);

  const handlePlayTrack = (track: 'init' | 'noFilter' | 'withFilter') => {
    if (playingTrack === track) {
      stopDspAudio();
      setPlayingTrack(null);
      return;
    }

    const buf =
      track === 'init'
        ? result.xInit
        : track === 'noFilter'
          ? result.xNoFilter
          : result.xWithFilter;
    const sr = track === 'init' ? config.feInit : config.feFinal;
    const isLowFreq =
      (config.sourceType === 'sine' ||
        config.sourceType === 'square' ||
        config.sourceType === 'triangle') &&
      config.f0 < 70;
    const pitchScale = isLowFreq ? Math.ceil(160 / Math.max(1, config.f0)) : 1;

    setPlayingTrack(track);
    playSampledSignalAudio({
      evalAtTime: (ti: number) => {
        if (buf.length === 0) return 0;
        const idx = Math.floor(ti * sr) % buf.length;
        return buf[idx < 0 ? idx + buf.length : idx] ?? 0;
      },
      pitchScale,
      durationSec: 1.5,
      onEnded: () => setPlayingTrack(null),
    });
  };

  const handleApplyQuestion = (q: TPQuestion) => {
    if (!q.resamplingAction) return;
    onChange({
      sourceType: q.resamplingAction.sourceType,
      feInit: q.resamplingAction.feInit,
      feFinal: q.resamplingAction.feFinal,
      f0: q.resamplingAction.f0 ?? config.f0,
    });
  };

  const timeSeries: ChartSeries[] = useMemo(() => {
    const tInitMs: number[] = [];
    const yInit: number[] = [];
    for (let i = 0; i < result.tInit.length; i++) {
      if (result.tInit[i] <= visibleTimeSec + 1e-12) {
        tInitMs.push(result.tInit[i] * 1000);
        yInit.push(result.xInit[i]);
      }
    }

    const tFinalMs: number[] = [];
    const yNo: number[] = [];
    const yWith: number[] = [];
    for (let i = 0; i < result.tFinal.length; i++) {
      if (result.tFinal[i] <= visibleTimeSec + 1e-12) {
        tFinalMs.push(result.tFinal[i] * 1000);
        yNo.push(result.xNoFilter[i]);
        yWith.push(result.xWithFilter[i]);
      }
    }

    return [
      {
        id: 'resampInit',
        label: `x_init[n] (${formatFreq(config.feInit)})`,
        x: tInitMs,
        y: yInit,
        color: '#9C7880',
        type: 'dots',
        lineWidth: 1.2,
      },
      {
        id: 'resampNoFilter',
        label: lang === 'fr' ? 'Sans filtre' : 'Without filter',
        x: tFinalMs,
        y: yNo,
        color: '#EE6C4D',
        type: 'dashed',
        lineWidth: 1.9,
      },
      {
        id: 'resampWithFilter',
        label: lang === 'fr' ? 'Avec filtre numérique' : 'With digital filter',
        x: tFinalMs,
        y: yWith,
        color: '#1F7A5C',
        type: 'line',
        lineWidth: 2.2,
      },
    ];
  }, [result, visibleTimeSec, config.feInit, lang]);

  const modeBadgeTone =
    result.mode === 'downsampling'
      ? 'bg-[#FFE0D6] border-[#F3B09C] text-[#8F2D14]'
      : result.mode === 'upsampling'
        ? 'bg-[#FFE3EC] border-[#F2B5CA] text-[#9B1C48]'
        : 'bg-[#E6F7EF] border-[#82CEA9] text-[#14533D]';

  const modeLabel =
    result.mode === 'downsampling'
      ? t.resampling.modeDown
      : result.mode === 'upsampling'
        ? t.resampling.modeUp
        : t.resampling.modeIdentity;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-lg sm:text-xl font-semibold text-[#311B24]">
          {t.resampling.headerTitle}
        </h1>
        <p className="text-xs sm:text-sm text-[#73545B] mt-0.5">{t.resampling.headerSub}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[350px_1fr] gap-5 items-start">
        {/* Controls */}
        <aside className="rounded-2xl bg-white border border-[#F0D5CE] p-4 sm:p-5 flex flex-col gap-4 shadow-[0_1px_4px_rgba(214,51,108,0.04)]">
          <h2 className="text-sm font-semibold text-[#311B24]">{t.resampling.controlsTitle}</h2>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-[#73545B]">{t.resampling.sourceLabel}</span>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'x3', label: t.resampling.sources.x3 },
                  { id: 'twoTone', label: t.resampling.sources.twoTone },
                  { id: 'sine', label: t.resampling.sources.sine },
                  { id: 'square', label: t.resampling.sources.square },
                  { id: 'triangle', label: t.resampling.sources.triangle },
                ] as { id: ResamplingSourceType; label: string }[]
              ).map((src) => (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => onChange({ sourceType: src.id })}
                  className={`px-2.5 py-2 text-xs font-medium rounded-lg border text-left transition-colors cursor-pointer ${
                    config.sourceType === src.id
                      ? 'bg-[#FFE3EC] border-[#D6336C] text-[#9B1C48] font-semibold'
                      : 'bg-[#FFF8F6] border-[#F0D5CE] text-[#311B24] hover:bg-[#FFECE8]'
                  }`}
                >
                  {src.label}
                </button>
              ))}
            </div>
          </div>

          {(config.sourceType === 'sine' ||
            config.sourceType === 'square' ||
            config.sourceType === 'triangle') && (
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-[#73545B]">{t.tp1.f0Label}</span>
                <span className="font-mono-tabular font-semibold">{config.f0} Hz</span>
              </div>
              <input
                type="range"
                min={100}
                max={4000}
                step={100}
                value={config.f0}
                onChange={(e) => onChange({ f0: Number(e.target.value) })}
                className="w-full dsp-slider"
              />
            </div>
          )}

          {/* Fe_init */}
          <div className="rounded-xl bg-[#FFF8F6] border border-[#F0D5CE] p-3 flex flex-col gap-2">
            <div className="flex justify-between items-center text-xs">
              <span className="font-medium text-[#73545B]">{t.resampling.feInitLabel}</span>
              <span className="font-mono-tabular font-bold text-[#B82558]">
                {formatFreq(config.feInit)}
              </span>
            </div>
            <input
              type="range"
              min={4000}
              max={48000}
              step={1000}
              value={config.feInit}
              onChange={(e) => onChange({ feInit: Number(e.target.value) })}
              className="w-full dsp-slider"
            />
            <div className="flex flex-wrap gap-1.5">
              {[4000, 8000, 12000, 20000, 40000].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => onChange({ feInit: v })}
                  className={`px-2 py-1 text-[11px] font-mono-tabular rounded-md border cursor-pointer ${
                    config.feInit === v
                      ? 'bg-[#FFE3EC] border-[#D6336C] text-[#9B1C48] font-semibold'
                      : 'bg-white border-[#F0D5CE] text-[#73545B]'
                  }`}
                >
                  {formatFreq(v)}
                </button>
              ))}
            </div>
          </div>

          {/* Fe_final */}
          <div className="rounded-xl bg-[#FFF8F6] border border-[#F0D5CE] p-3 flex flex-col gap-2">
            <div className="flex justify-between items-center text-xs">
              <span className="font-medium text-[#73545B]">{t.resampling.feFinalLabel}</span>
              <span className="font-mono-tabular font-bold text-[#C84B2C]">
                {formatFreq(config.feFinal)}
              </span>
            </div>
            <input
              type="range"
              min={4000}
              max={48000}
              step={1000}
              value={config.feFinal}
              onChange={(e) => onChange({ feFinal: Number(e.target.value) })}
              className="w-full dsp-slider salmon"
            />
            <div className="flex flex-wrap gap-1.5">
              {[4000, 8000, 12000, 16000, 20000, 40000].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => onChange({ feFinal: v })}
                  className={`px-2 py-1 text-[11px] font-mono-tabular rounded-md border cursor-pointer ${
                    config.feFinal === v
                      ? 'bg-[#FFE0D6] border-[#EE6C4D] text-[#8F2D14] font-semibold'
                      : 'bg-white border-[#F0D5CE] text-[#73545B]'
                  }`}
                >
                  {formatFreq(v)}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-[11px] text-[#73545B] block mb-1">{t.resampling.nInitLabel}</label>
            <select
              value={config.sampleCountInit}
              onChange={(e) => onChange({ sampleCountInit: Number(e.target.value) })}
              className="w-full rounded-lg border border-[#E8C5BD] bg-[#FFF8F6] px-2.5 py-1.5 text-xs font-mono-tabular"
            >
              {[512, 1000, 2048].map((n) => (
                <option key={n} value={n}>
                  N_init = {n}
                </option>
              ))}
            </select>
          </div>

          {/* Sampling vs Resampling Pedagogical Card */}
          <div className="rounded-xl bg-[#FFF8F6] border border-[#F0D5CE] p-3.5 flex flex-col gap-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#311B24]">
              <Info className="w-4 h-4 text-[#D6336C] shrink-0" />
              <span>{t.resampling.diffTitle}</span>
            </div>
            <div className="text-[11px] leading-relaxed text-[#311B24]">
              <div className="font-semibold text-[#1F7A5C]">{t.resampling.diffSamplingTitle}</div>
              <p className="text-[#73545B]">{t.resampling.diffSamplingBody}</p>
            </div>
            <div className="text-[11px] leading-relaxed text-[#311B24]">
              <div className="font-semibold text-[#D6336C]">{t.resampling.diffResamplingTitle}</div>
              <p className="text-[#73545B]">{t.resampling.diffResamplingBody}</p>
            </div>
          </div>
        </aside>

        {/* Right Charts */}
        <div className="flex flex-col gap-4">
          {/* Status / Mode Banner + Audio Playback */}
          <div className={`rounded-2xl border p-4 flex flex-col gap-2 ${modeBadgeTone}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold inline-flex items-center gap-1.5">
                <ArrowLeftRight className="w-4 h-4" />
                {modeLabel}
              </span>
              <span className="text-xs font-mono-tabular">
                Ratio = {(config.feFinal / config.feInit).toFixed(2)}× · N_final ={' '}
                {result.tFinal.length}
              </span>
            </div>

            {result.mode === 'downsampling' && result.aliasedComponents.length > 0 && (
              <p className="text-xs">
                <strong>{t.resampling.aliasDetected}</strong>{' '}
                {result.aliasedComponents
                  .map(
                    (c) =>
                      `${formatFreq(c.sourceFreq)} → ${formatFreq(c.apparentFreq)} (${c.amp.toFixed(1)} V)`
                  )
                  .join(' · ')}{' '}
                —{' '}
                {lang === 'fr'
                  ? `le filtre numérique passe-bas à ${formatFreq(config.feFinal / 2)} les supprime avant décimation.`
                  : `the digital LPF at ${formatFreq(config.feFinal / 2)} removes them prior to decimation.`}
              </p>
            )}

            {result.mode === 'upsampling' && (
              <p className="text-xs inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {lang === 'fr'
                    ? `Le suréchantillonnage ajoute des points entre échantillons sans inventer d’information au-delà de Fe_init/2 = ${formatFreq(config.feInit / 2)}. Le filtre d’interpolation supprime les copies images au-dessus de ${formatFreq(config.feInit / 2)}.`
                    : `Upsampling inserts intermediate samples without creating information above Fe_init/2 = ${formatFreq(config.feInit / 2)}. The interpolation filter suppresses spectral images above ${formatFreq(config.feInit / 2)}.`}
                </span>
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {(
                [
                  { id: 'init', label: t.resampling.listenInit },
                  { id: 'noFilter', label: t.resampling.listenNoFilter },
                  { id: 'withFilter', label: t.resampling.listenWithFilter },
                ] as const
              ).map((btn) => {
                const isPlaying = playingTrack === btn.id;
                return (
                  <button
                    key={btn.id}
                    type="button"
                    onClick={() => handlePlayTrack(btn.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                      isPlaying
                        ? 'bg-[#D6336C] border-[#9B1C48] text-white'
                        : 'bg-white/85 hover:bg-white border-[#F0D5CE] text-[#311B24]'
                    }`}
                  >
                    {isPlaying ? (
                      <Square className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{isPlaying ? t.actions.stopAudio : btn.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <SignalChart
            title={t.resampling.timeChartTitle}
            subtitle={t.resampling.timeChartSub}
            xLabel={t.chart.timeAxis}
            yLabel={t.chart.ampAxis}
            series={timeSeries}
            xMin={0}
            xMax={visibleTimeSec * 1000}
            height={235}
            xFormatter={(v) => `${Math.round(v)} ms`}
            yFormatter={(v) => `${Math.round(v)}`}
            hoverXFormatter={(v) => `${v.toFixed(2)} ms`}
            hoverYFormatter={(v) => v.toFixed(2)}
          />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <SignalChart
              title={t.resampling.initSpecTitle}
              xLabel={t.chart.freqAxis}
              yLabel={t.chart.ampAxis}
              series={[
                {
                  id: 'initSpec',
                  label: `|X_init(f)|`,
                  x: result.freqsInit,
                  y: result.magInit,
                  color: '#D6336C',
                  type: 'line',
                  lineWidth: 2,
                  fillUnder: 'rgba(255, 227, 236, 0.5)',
                },
              ]}
              markers={[{ x: config.feInit / 2, label: 'Fe_init/2', color: '#D6336C' }]}
              xMin={0}
              xMax={config.feInit / 2}
              yMin={0}
              height={240}
              xFormatter={formatAxisFreqInteger}
              yFormatter={(v) => `${Math.round(v)}`}
              hoverXFormatter={(v) => `${Math.round(v)} Hz`}
              hoverYFormatter={(v) => v.toFixed(2)}
              footerAction={
                <button
                  type="button"
                  onClick={() =>
                    downloadSpectrumExcelFile(
                      `resampling_initial_Fe${config.feInit}Hz`,
                      result.freqsInit,
                      result.magInit,
                      undefined,
                      'Initial |X_init(f)|'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#D6336C] hover:bg-[#B82558] text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.actions.exportExcel}</span>
                </button>
              }
            />

            <SignalChart
              title={t.resampling.compSpecTitle}
              subtitle={t.resampling.compSpecSub}
              xLabel={t.chart.freqAxis}
              yLabel={t.chart.ampAxis}
              series={[
                {
                  id: 'noFilterSpec',
                  label: lang === 'fr' ? 'Sans filtre' : 'Without filter',
                  x: result.freqsFinal,
                  y: result.magNoFilter,
                  color: '#EE6C4D',
                  type: 'dashed',
                  lineWidth: 2,
                },
                {
                  id: 'withFilterSpec',
                  label: lang === 'fr' ? 'Avec filtre' : 'With filter',
                  x: result.freqsFinal,
                  y: result.magWithFilter,
                  color: '#1F7A5C',
                  type: 'line',
                  lineWidth: 2.1,
                  fillUnder: 'rgba(215, 243, 231, 0.45)',
                },
              ]}
              markers={[{ x: config.feFinal / 2, label: 'Fe_final/2', color: '#D6336C' }]}
              xMin={0}
              xMax={config.feFinal / 2}
              yMin={0}
              height={240}
              xFormatter={formatAxisFreqInteger}
              yFormatter={(v) => `${Math.round(v)}`}
              hoverXFormatter={(v) => `${Math.round(v)} Hz`}
              hoverYFormatter={(v) => v.toFixed(2)}
              footerAction={
                <button
                  type="button"
                  onClick={() =>
                    downloadSpectrumExcelFile(
                      `resampling_${config.feInit}to${config.feFinal}Hz`,
                      result.freqsFinal,
                      result.magNoFilter,
                      result.magWithFilter,
                      'Without Filter |X(f)|',
                      'With Digital Filter |Y(f)|'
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
      </div>

      {/* Detailed Resampling Quiz (7 questions) */}
      <LabQuizSection
        lang={lang}
        title={t.resampling.questionsTitle}
        subtitle={t.resampling.questionsSub}
        questions={RESAMPLING_QUESTIONS}
        onApplyQuestion={handleApplyQuestion}
      />
    </div>
  );
};
