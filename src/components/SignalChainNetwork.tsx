import React from 'react';
import { Activity, Antenna, ArrowLeftRight, BarChart3, Filter, Radio, Sliders, Waves } from 'lucide-react';
import { ShannonStatus } from '../dsp/engine';
import { Lang, TRANSLATIONS } from '../i18n/translations';

export type MainSection = 'tp1' | 'resampling' | 'tp2' | 'validation';
export type TP2SubTab = 'fft' | 'synthesis' | 'lpf';

interface SignalChainNetworkProps {
  lang: Lang;
  activeSection: MainSection;
  tp2Tab: TP2SubTab;
  onSelectTp2Tab: (tab: TP2SubTab) => void;
  onSelectSection: (sec: MainSection) => void;
  feHz: number;
  fMaxHz: number;
  antiAliasingEnabled: boolean;
  onToggleAntiAliasing: () => void;
  shannonStatus: ShannonStatus;
  isSweeping: boolean;
  resamplingFeInit?: number;
  resamplingFeFinal?: number;
}

function formatFreqShort(hz: number): string {
  if (hz >= 1000) {
    const khz = hz / 1000;
    return `${Number.isInteger(khz) ? khz.toFixed(0) : khz.toFixed(1)} kHz`;
  }
  return `${Math.round(hz)} Hz`;
}

export const SignalChainNetwork: React.FC<SignalChainNetworkProps> = ({
  lang,
  activeSection,
  tp2Tab,
  onSelectTp2Tab,
  onSelectSection,
  feHz,
  fMaxHz,
  antiAliasingEnabled,
  onToggleAntiAliasing,
  shannonStatus,
  isSweeping,
  resamplingFeInit = 20000,
  resamplingFeFinal = 8000,
}) => {
  const t = TRANSLATIONS[lang];
  const pulseDuration = isSweeping ? '0.9s' : '1.8s';

  if (activeSection === 'validation') {
    return null;
  }

  if (activeSection === 'resampling') {
    const isDown = resamplingFeFinal < resamplingFeInit;
    const isUp = resamplingFeFinal > resamplingFeInit;
    return (
      <section className="rounded-2xl bg-gradient-to-r from-[#FFFDFC] via-[#FFF6F8] to-[#FFFDFC] border border-[#F0D5CE] p-4 sm:p-5 shadow-[0_2px_10px_rgba(214,51,108,0.04)]">
        <div className="flex flex-wrap items-baseline justify-between gap-3 mb-3.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#FFE3EC] text-[#D6336C] border border-[#F2B5CA]">
              <Antenna className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-[#311B24]">
                {lang === 'fr'
                  ? 'Liaison de rééchantillonnage numérique (Numérique → Numérique)'
                  : 'Digital Resampling Link (Digital → Digital)'}
              </h2>
              <p className="text-xs text-[#73545B] mt-0.5">
                {lang === 'fr'
                  ? 'Adaptation de cadence RF/bande de base sans repasser par l’analogique'
                  : 'Sample rate conversion in baseband entirely in the digital domain'}
              </p>
            </div>
          </div>
          <div className="px-2.5 py-1 rounded-md bg-[#FFE0D6] border border-[#F2B5A5] text-xs font-mono-tabular text-[#B63D1F] font-semibold">
            {formatFreqShort(resamplingFeInit)} → {formatFreqShort(resamplingFeFinal)}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr] items-stretch gap-2 md:gap-0">
          <div className="rounded-xl p-3 border bg-[#FFF2F5] border-[#F2B5CA]">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-xs font-semibold text-[#311B24]">01. x_init[n]</span>
              <Waves className="w-4 h-4 text-[#D6336C] shrink-0" />
            </div>
            <p className="text-xs text-[#73545B]">
              {lang === 'fr' ? 'Flux numérique source' : 'Source digital stream'}
            </p>
            <div className="mt-1.5 text-[11px] font-mono-tabular text-[#B82558] font-medium">
              Fe_init = {formatFreqShort(resamplingFeInit)}
            </div>
          </div>

          <RFWaveConnector color="#D6336C" duration={pulseDuration} />

          <div className="rounded-xl p-3 border bg-[#FFF5DF] border-[#EED08E]">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-xs font-semibold text-[#311B24]">
                02. {lang === 'fr' ? 'Filtre numérique LPF' : 'Digital LPF'}
              </span>
              <Filter className="w-4 h-4 text-[#B66A09] shrink-0" />
            </div>
            <p className="text-xs text-[#73545B]">
              {isDown
                ? lang === 'fr'
                  ? 'Anti-repliement avant décimation'
                  : 'Anti-aliasing before decimation'
                : isUp
                  ? lang === 'fr'
                    ? 'Anti-images après interpolation'
                    : 'Anti-imaging after interpolation'
                  : lang === 'fr'
                    ? 'Cadence identique'
                    : 'Unchanged rate'}
            </p>
            <div className="mt-1.5 text-[11px] font-mono-tabular text-[#8A4B08] font-medium">
              fc ≤ {formatFreqShort(Math.min(resamplingFeInit, resamplingFeFinal) / 2)}
            </div>
          </div>

          <RFWaveConnector color="#EE6C4D" duration={pulseDuration} />

          <div className="rounded-xl p-3 border bg-[#FFE7DF] border-[#F3B09C]">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-xs font-semibold text-[#311B24]">
                03. {lang === 'fr' ? 'Conversion de cadence' : 'Rate Converter'}
              </span>
              <ArrowLeftRight className="w-4 h-4 text-[#C84B2C] shrink-0" />
            </div>
            <p className="text-xs text-[#73545B]">
              {isDown
                ? lang === 'fr'
                  ? 'Décimation (réduction)'
                  : 'Decimation (downsample)'
                : isUp
                  ? lang === 'fr'
                    ? 'Interpolation (augmentation)'
                    : 'Interpolation (upsample)'
                  : '1 : 1'}
            </p>
            <div className="mt-1.5 text-[11px] font-mono-tabular text-[#B63D1F] font-medium">
              Fe_final = {formatFreqShort(resamplingFeFinal)}
            </div>
          </div>

          <RFWaveConnector color="#1F7A5C" duration={pulseDuration} />

          <div className="rounded-xl p-3 border bg-[#E6F7EF] border-[#9AD8BE]">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-xs font-semibold text-[#311B24]">
                04. {lang === 'fr' ? 'Comparaison Récepteur' : 'Rx FFT Comparison'}
              </span>
              <Activity className="w-4 h-4 text-[#1F7A5C] shrink-0" />
            </div>
            <p className="text-xs text-[#73545B]">
              {lang === 'fr' ? 'Sans filtre vs Avec filtre' : 'Unfiltered vs Filtered'}
            </p>
          </div>
        </div>
      </section>
    );
  }

  const shannonLabel =
    shannonStatus === 'respected'
      ? `● ${t.network.states.respected}`
      : shannonStatus === 'limit'
        ? `◆ ${t.network.states.limit}`
        : `▲ ${t.network.states.aliasing}`;

  const shannonToneClass =
    shannonStatus === 'respected'
      ? 'text-[#14533D]'
      : shannonStatus === 'limit'
        ? 'text-[#A15C07]'
        : 'text-[#C84B2C]';

  if (activeSection === 'tp2') {
    return (
      <section className="rounded-2xl bg-gradient-to-r from-[#FFFDFC] via-[#FFF4F7] to-[#FFFDFC] border border-[#F0D5CE] p-4 sm:p-5 shadow-[0_2px_10px_rgba(214,51,108,0.04)]">
        <div className="flex flex-wrap items-baseline justify-between gap-3 mb-3.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#FFE3EC] text-[#D6336C] border border-[#F2B5CA]">
              <Antenna className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-[#311B24]">{t.network.titleTp2}</h2>
              <p className="text-xs text-[#73545B] mt-0.5">{t.network.subtitle}</p>
            </div>
          </div>
          <div className="px-2.5 py-1 rounded-md bg-[#FFE3EC] border border-[#F2B5CA] text-xs font-mono-tabular font-semibold text-[#B82558]">
            {lang === 'fr' ? 'TNS · TP 2 GSTR1' : 'DSP · TP 2 GSTR1'}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr] items-stretch gap-2 md:gap-0">
          {/* Source FGEN */}
          <button
            type="button"
            onClick={() => onSelectTp2Tab('fft')}
            className="text-left rounded-xl p-3 border bg-[#FFF2F5] border-[#F2B5CA] hover:bg-[#FFE3EC] transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-xs font-semibold text-[#311B24]">
                01. {t.network.nodes.source.title}
              </span>
              <Waves className="w-4 h-4 text-[#D6336C] shrink-0" />
            </div>
            <p className="text-xs text-[#73545B]">{t.network.nodes.source.desc}</p>
          </button>

          <RFWaveConnector color="#1F7A5C" duration={pulseDuration} />

          {/* TP2 Node 1: FFT */}
          <button
            type="button"
            onClick={() => onSelectTp2Tab('fft')}
            className={`text-left rounded-xl p-3 border transition-colors cursor-pointer ${
              tp2Tab === 'fft'
                ? 'bg-[#E6F7EF] border-[#4CAF84]'
                : 'bg-[#FFF9F7] border-[#F0D5CE] hover:bg-[#E6F7EF]/60'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-xs font-semibold text-[#311B24]">
                {t.network.nodes.tp2Fft.title}
              </span>
              <BarChart3 className="w-4 h-4 text-[#1F7A5C] shrink-0" />
            </div>
            <p className="text-xs text-[#73545B]">{t.network.nodes.tp2Fft.desc}</p>
          </button>

          <RFWaveConnector color="#D6336C" duration={pulseDuration} />

          {/* TP2 Node 2: Synthesis & Voice */}
          <button
            type="button"
            onClick={() => onSelectTp2Tab('synthesis')}
            className={`text-left rounded-xl p-3 border transition-colors cursor-pointer ${
              tp2Tab === 'synthesis'
                ? 'bg-[#FFE3EC] border-[#D6336C]'
                : 'bg-[#FFF9F7] border-[#F0D5CE] hover:bg-[#FFE3EC]/60'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-xs font-semibold text-[#311B24]">
                {t.network.nodes.tp2Synth.title}
              </span>
              <Sliders className="w-4 h-4 text-[#D6336C] shrink-0" />
            </div>
            <p className="text-xs text-[#73545B]">{t.network.nodes.tp2Synth.desc}</p>
          </button>

          <RFWaveConnector color="#EE6C4D" duration={pulseDuration} />

          {/* TP2 Node 3: LPF */}
          <button
            type="button"
            onClick={() => onSelectTp2Tab('lpf')}
            className={`text-left rounded-xl p-3 border transition-colors cursor-pointer ${
              tp2Tab === 'lpf'
                ? 'bg-[#FFE0D6] border-[#EE6C4D]'
                : 'bg-[#FFF9F7] border-[#F0D5CE] hover:bg-[#FFE0D6]/60'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-xs font-semibold text-[#311B24]">
                {t.network.nodes.tp2Lpf.title}
              </span>
              <Filter className="w-4 h-4 text-[#C84B2C] shrink-0" />
            </div>
            <p className="text-xs text-[#73545B]">{t.network.nodes.tp2Lpf.desc}</p>
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-2xl bg-gradient-to-r from-[#FFFDFC] via-[#FFF4F7] to-[#FFFDFC] border border-[#F0D5CE] p-4 sm:p-5 shadow-[0_2px_10px_rgba(214,51,108,0.04)]">
      <div className="flex flex-wrap items-baseline justify-between gap-3 mb-3.5">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#FFE3EC] text-[#D6336C] border border-[#F2B5CA]">
            <Antenna className="w-4 h-4" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-[#311B24]">{t.network.titleTp1}</h2>
            <p className="text-xs text-[#73545B] mt-0.5">{t.network.subtitle}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs font-mono-tabular text-[#73545B]">
          <span>Fmax: {formatFreqShort(fMaxHz)}</span>
          <span aria-hidden="true">·</span>
          <span>Fe: {formatFreqShort(feHz)}</span>
          <span aria-hidden="true">·</span>
          <span className={`font-semibold ${shannonToneClass}`}>{shannonLabel}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr] items-stretch gap-2 md:gap-0">
        {/* Node 1: Tx Generator */}
        <button
          type="button"
          onClick={() => onSelectSection('tp1')}
          className="text-left rounded-xl p-3 border bg-[#FFF2F5] border-[#F2B5CA] hover:bg-[#FFE3EC] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-xs font-semibold text-[#311B24]">
              01. {t.network.nodes.source.title}
            </span>
            <Waves className="w-4 h-4 text-[#D6336C] shrink-0" />
          </div>
          <p className="text-xs text-[#73545B]">{t.network.nodes.source.desc}</p>
          <div className="mt-1.5 text-[11px] font-mono-tabular text-[#B82558] font-medium">
            Fmax = {formatFreqShort(fMaxHz)}
          </div>
        </button>

        <RFWaveConnector color="#D6336C" duration={pulseDuration} />

        {/* Node 2: Anti-Aliasing Filter */}
        <button
          type="button"
          onClick={onToggleAntiAliasing}
          className={`text-left rounded-xl p-3 border transition-colors cursor-pointer ${
            antiAliasingEnabled
              ? 'bg-[#FFE3EC] border-[#D6336C]'
              : 'bg-[#FFF9F7] border-[#F0D5CE] hover:bg-[#FFE3EC]/55'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-xs font-semibold text-[#311B24]">
              02. {t.network.nodes.antialias.title}
            </span>
            <Filter className="w-4 h-4 text-[#D6336C] shrink-0" />
          </div>
          <p className="text-xs text-[#73545B]">{t.network.nodes.antialias.desc}</p>
          <div className="mt-1.5 text-[11px] font-mono-tabular text-[#B82558] font-medium">
            {antiAliasingEnabled
              ? `● ${t.network.states.active} (≤ ${formatFreqShort(feHz / 2)})`
              : `○ ${t.network.states.bypassed}`}
          </div>
        </button>

        <RFWaveConnector
          color={antiAliasingEnabled ? '#D6336C' : '#EE6C4D'}
          duration={pulseDuration}
        />

        {/* Node 3: ADC Sampler */}
        <button
          type="button"
          onClick={() => onSelectSection('tp1')}
          className="text-left rounded-xl p-3 border bg-[#FFE7DF] border-[#F3B09C] hover:bg-[#FFDCD1] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-xs font-semibold text-[#311B24]">
              03. {t.network.nodes.sampler.title}
            </span>
            <Radio className="w-4 h-4 text-[#C84B2C] shrink-0" />
          </div>
          <p className="text-xs text-[#73545B]">{t.network.nodes.sampler.desc}</p>
          <div className="mt-1.5 text-[11px] font-mono-tabular text-[#B63D1F] font-medium">
            Fe = {formatFreqShort(feHz)}
          </div>
        </button>

        <RFWaveConnector
          color={shannonStatus === 'aliasing' && !antiAliasingEnabled ? '#EE6C4D' : '#1F7A5C'}
          duration={pulseDuration}
        />

        {/* Node 4: Rx Spectrum Analyzer */}
        <button
          type="button"
          onClick={() => onSelectSection('tp1')}
          className={`text-left rounded-xl p-3 border transition-colors cursor-pointer ${
            shannonStatus === 'aliasing' && !antiAliasingEnabled
              ? 'bg-[#FFE0D6] border-[#EE6C4D]'
              : 'bg-[#E6F7EF] border-[#82CEA9]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-xs font-semibold text-[#311B24]">
              04. {t.network.nodes.fft.title}
            </span>
            <Activity className={`w-4 h-4 shrink-0 ${shannonToneClass}`} />
          </div>
          <p className="text-xs text-[#73545B]">{t.network.nodes.fft.desc}</p>
          <div className={`mt-1.5 text-[11px] font-mono-tabular font-semibold ${shannonToneClass}`}>
            {shannonLabel}
          </div>
        </button>
      </div>
    </section>
  );
};

const RFWaveConnector: React.FC<{ color: string; duration: string }> = ({ color, duration }) => {
  return (
    <div className="hidden md:flex items-center justify-center w-9 shrink-0" aria-hidden="true">
      <svg viewBox="0 0 40 24" className="w-full h-6 overflow-visible">
        <path
          d="M0 12 Q5 5 10 12 T20 12 T30 12"
          fill="none"
          stroke="#F0D5CE"
          strokeWidth="1.6"
        />
        <path
          d="M0 12 Q5 5 10 12 T20 12 T30 12"
          fill="none"
          stroke={color}
          strokeWidth="2.1"
          strokeDasharray="5 6"
          strokeLinecap="round"
        >
          <animate
            attributeName="stroke-dashoffset"
            from="22"
            to="0"
            dur={duration}
            repeatCount="indefinite"
          />
        </path>
        <polygon points="31,7.5 39,12 31,16.5" fill={color} />
      </svg>
    </div>
  );
};
