import { useEffect, useMemo, useRef, useState } from 'react';
import { Radio } from 'lucide-react';
import {
  getHarmonicTemplate,
  LowPassFilterConfig,
  ResamplingConfig,
  runResamplingSimulation,
  runSamplingSimulation,
  SamplingSimulationConfig,
} from './dsp/engine';
import { stopDspAudio } from './dsp/audio';
import { TP1ReferenceExperiment, TP2ReferenceExperiment } from './data/presets';
import { Lang, TRANSLATIONS } from './i18n/translations';
import { MainSection, SignalChainNetwork, TP2SubTab } from './components/SignalChainNetwork';
import { ToneItem, TP1LabView } from './components/TP1LabView';
import { TP2FFTConfig, TP2LabView, TP2SynthesisState } from './components/TP2LabView';
import { ResamplingLabView } from './components/ResamplingLabView';
import { ValidationLabView } from './components/ValidationLabView';
import {
  OfflineDownloadButton,
  OfflineIndicator,
  PWAInstallButton,
} from './components/PWAInstallButton';

const DEFAULT_TONES: ToneItem[] = [
  { enabled: true, freq: 1000, amp: 1 },
  { enabled: true, freq: 2000, amp: 2 },
  { enabled: true, freq: 8000, amp: 5 },
];

const DEFAULT_SAMPLING: SamplingSimulationConfig = {
  waveform: 'formula',
  f0: 1000,
  amplitude: 1,
  dcOffset: 0,
  formula: 'cos(2*pi*1000*t) + 2*cos(2*pi*2000*t) + 5*cos(2*pi*8000*t)',
  fe: 20000,
  sampleCount: 1000,
  windowType: 'rect',
  antiAliasingEnabled: false,
};

const DEFAULT_RESAMPLING: ResamplingConfig = {
  sourceType: 'x3',
  f0: 1000,
  feInit: 20000,
  feFinal: 8000,
  sampleCountInit: 1000,
};

const DEFAULT_TP2_FFT: TP2FFTConfig = {
  waveform: 'square',
  f0: 10,
  amplitude: 1,
  fs: 1000,
  sampleCount: 10000,
  windowType: 'hann',
};

const DEFAULT_TP2_SYNTH: TP2SynthesisState = {
  f0: 10,
  fs: 1000,
  targetWave: 'square',
  harmonicCount: 5,
  harmonics: getHarmonicTemplate('square', 1, 50),
};

const DEFAULT_TP2_LPF: LowPassFilterConfig = {
  waveform: 'square',
  f0: 10,
  amplitude: 1,
  fs: 1000,
  fc: 20,
  order: 2,
  filterType: 'butterworth',
  filterMode: 'real',
};

export default function App() {
  const [lang, setLang] = useState<Lang>('fr');
  const [activeSection, setActiveSection] = useState<MainSection>('tp1');
  const [tp2Tab, setTp2Tab] = useState<TP2SubTab>('fft');

  const [tones, setTones] = useState<ToneItem[]>(DEFAULT_TONES);
  const [samplingConfig, setSamplingConfig] = useState<SamplingSimulationConfig>(DEFAULT_SAMPLING);
  const [resamplingConfig, setResamplingConfig] = useState<ResamplingConfig>(DEFAULT_RESAMPLING);
  const [tp2Fft, setTp2Fft] = useState<TP2FFTConfig>(DEFAULT_TP2_FFT);
  const [tp2Synth, setTp2Synth] = useState<TP2SynthesisState>(DEFAULT_TP2_SYNTH);
  const [tp2Lpf, setTp2Lpf] = useState<LowPassFilterConfig>(DEFAULT_TP2_LPF);

  const [isSweeping, setIsSweeping] = useState(false);
  const [liveWave, setLiveWave] = useState(true);
  const [phaseShiftSec, setPhaseShiftSec] = useState(0);

  const rafRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number | null>(null);

  const t = TRANSLATIONS[lang];

  // Unified 60fps requestAnimationFrame loop for smooth Fe sweep & live oscilloscope motion
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const shouldAnimate =
      !prefersReduced &&
      ((liveWave && (activeSection === 'tp1' || activeSection === 'tp2')) ||
        (isSweeping && activeSection === 'tp1'));

    if (!shouldAnimate) {
      lastFrameTimeRef.current = null;
      return;
    }

    const tick = (now: number) => {
      if (lastFrameTimeRef.current === null) {
        lastFrameTimeRef.current = now;
      }
      const dtSec = Math.min(0.05, (now - lastFrameTimeRef.current) / 1000);
      lastFrameTimeRef.current = now;

      if (liveWave) {
        const speedScale =
          activeSection === 'tp2'
            ? 0.018
            : samplingConfig.waveform === 'formula' || samplingConfig.f0 >= 250
              ? 0.00025
              : 0.015;
        setPhaseShiftSec((prev) => (prev + dtSec * speedScale) % 10);
      }

      if (isSweeping && activeSection === 'tp1') {
        const isHigh = samplingConfig.waveform === 'formula' || samplingConfig.f0 >= 250;
        const minFe = isHigh ? 1000 : 40;
        const maxFe = isHigh ? 20000 : 1200;
        const sweepRatePerSec = isHigh ? 2400 : 180;
        setSamplingConfig((prev) => {
          const next = prev.fe - sweepRatePerSec * dtSec;
          return {
            ...prev,
            fe: next <= minFe ? maxFe : Math.round(next),
          };
        });
      }

      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      lastFrameTimeRef.current = null;
    };
  }, [isSweeping, liveWave, activeSection, samplingConfig.waveform, samplingConfig.f0]);

  const samplingResult = useMemo(
    () =>
      runSamplingSimulation({
        ...samplingConfig,
        timeOffsetSec: liveWave ? phaseShiftSec : 0,
      }),
    [samplingConfig, liveWave, phaseShiftSec]
  );

  const resamplingResult = useMemo(
    () => runResamplingSimulation(resamplingConfig),
    [resamplingConfig]
  );

  const handleSamplingChange = (patch: Partial<SamplingSimulationConfig>) => {
    if (patch.fe !== undefined && isSweeping) {
      setIsSweeping(false);
    }
    setSamplingConfig((prev) => ({ ...prev, ...patch }));
  };

  const navigateSection = (section: MainSection, subTab?: TP2SubTab) => {
    stopDspAudio();
    setActiveSection(section);
    if (subTab) {
      setTp2Tab(subTab);
    }
  };

  const handleRunTp1Experiment = (exp: TP1ReferenceExperiment) => {
    stopDspAudio();
    setIsSweeping(false);
    if (exp.config.tones) {
      setTones(exp.config.tones);
    }
    setSamplingConfig((prev) => ({
      ...prev,
      waveform: exp.config.waveform,
      formula: exp.config.formula ?? prev.formula,
      f0: exp.config.f0 ?? prev.f0,
      amplitude: exp.config.amplitude ?? prev.amplitude,
      fe: exp.config.fe,
      sampleCount: exp.config.sampleCount,
      antiAliasingEnabled: exp.config.antiAliasingEnabled,
    }));
    setActiveSection('tp1');
  };

  const handleRunTp2Experiment = (exp: TP2ReferenceExperiment) => {
    stopDspAudio();
    const act = exp.action;
    setActiveSection('tp2');
    setTp2Tab(act.subTab);
    if (act.subTab === 'fft') {
      setTp2Fft((prev) => ({
        ...prev,
        waveform: act.waveform,
        f0: act.f0,
        fs: act.fs,
        sampleCount: act.sampleCount ?? 10000,
      }));
    } else if (act.subTab === 'synthesis') {
      setTp2Synth({
        f0: act.f0,
        fs: act.fs,
        targetWave: act.waveform,
        harmonicCount: act.harmonicCount ?? 5,
        harmonics: getHarmonicTemplate(act.waveform, 1, 50),
      });
    } else {
      setTp2Lpf((prev) => ({
        ...prev,
        waveform: act.waveform,
        f0: act.f0,
        fs: act.fs,
        fc: act.fc ?? 20,
        order: act.order ?? 2,
      }));
    }
  };

  type NavKey = 'tp1' | 'resampling' | 'tp2-fft' | 'tp2-synth' | 'tp2-lpf' | 'validation';

  const activeNavKey: NavKey =
    activeSection === 'tp1'
      ? 'tp1'
      : activeSection === 'resampling'
        ? 'resampling'
        : activeSection === 'validation'
          ? 'validation'
          : tp2Tab === 'fft'
            ? 'tp2-fft'
            : tp2Tab === 'synthesis'
              ? 'tp2-synth'
              : 'tp2-lpf';

  const navItems: { id: NavKey; label: string; onClick: () => void }[] = [
    {
      id: 'tp1',
      label: t.nav.tp1,
      onClick: () => navigateSection('tp1'),
    },
    {
      id: 'resampling',
      label: t.nav.resampling,
      onClick: () => navigateSection('resampling'),
    },
    {
      id: 'tp2-fft',
      label: t.nav.tp2Fft,
      onClick: () => navigateSection('tp2', 'fft'),
    },
    {
      id: 'tp2-synth',
      label: t.nav.tp2Synth,
      onClick: () => navigateSection('tp2', 'synthesis'),
    },
    {
      id: 'tp2-lpf',
      label: t.nav.tp2Lpf,
      onClick: () => navigateSection('tp2', 'lpf'),
    },
    {
      id: 'validation',
      label: t.nav.validation,
      onClick: () => navigateSection('validation'),
    },
  ];

  return (
    <div className="min-h-screen bg-[#FFF7F5] text-[#311B24] flex flex-col">
      {/* Top Bar: Clean 3-zone Telecom Header */}
      <header className="bg-gradient-to-r from-white via-[#FFF7FA] to-white border-b border-[#F0D5CE] px-5 sm:px-8 py-3.5 flex items-center justify-between gap-4 lg:gap-6">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            navigateSection('tp1');
          }}
          className="inline-flex items-center gap-2 font-display text-lg font-bold tracking-tight text-[#311B24] whitespace-nowrap shrink-0"
        >
          <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#D6336C] text-white shadow-xs">
            <Radio className="w-4 h-4" />
          </span>
          <span>{t.brand}</span>
        </a>

        <nav className="hidden lg:flex items-center gap-4 xl:gap-6 text-xs xl:text-sm font-medium">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className={`pb-0.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeNavKey === item.id
                  ? 'border-[#D6336C] text-[#9B1C48] font-semibold'
                  : 'border-transparent text-[#73545B] hover:text-[#311B24]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center shrink-0">
          <div
            role="group"
            aria-label="Language"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#FFECE8] border border-[#F0D5CE] shrink-0"
          >
            <button
              type="button"
              onClick={() => setLang('fr')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                lang === 'fr' ? 'bg-white text-[#9B1C48] shadow-xs' : 'text-[#73545B]'
              }`}
            >
              FR
            </button>
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                lang === 'en' ? 'bg-white text-[#9B1C48] shadow-xs' : 'text-[#73545B]'
              }`}
            >
              EN
            </button>
          </div>
        </div>
      </header>

      {/* Mobile / Tablet Nav */}
      <div className="flex lg:hidden items-center gap-2 px-5 py-2.5 bg-[#FFECE8] border-b border-[#F0D5CE] overflow-x-auto">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={item.onClick}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
              activeNavKey === item.id ? 'bg-white text-[#9B1C48] font-semibold shadow-xs' : 'text-[#73545B]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Main Content */}
      <main className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 py-5 flex-1 flex flex-col gap-5">
        {/* Toolbar: Metadata + Offline HTML & Desktop Install */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#73545B]">
            <span className="font-semibold text-[#311B24]">{t.toolbar.moduleTag}</span>
            <span aria-hidden="true">·</span>
            <span>
              {t.toolbar.activePresetPrefix}{' '}
              <strong className="font-semibold text-[#D6336C]">
                {navItems.find((n) => n.id === activeNavKey)?.label}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-[#311B24]">{t.toolbar.authors}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <OfflineDownloadButton lang={lang} />
            <PWAInstallButton lang={lang} />
          </div>
        </div>

        {/* Signal-Chain RF/Telecom Link Pipeline */}
        <SignalChainNetwork
          lang={lang}
          activeSection={activeSection}
          tp2Tab={tp2Tab}
          onSelectTp2Tab={(tab) => navigateSection('tp2', tab)}
          onSelectSection={(sec) => navigateSection(sec)}
          feHz={samplingConfig.fe}
          fMaxHz={samplingResult.fMax}
          antiAliasingEnabled={samplingConfig.antiAliasingEnabled}
          onToggleAntiAliasing={() =>
            handleSamplingChange({ antiAliasingEnabled: !samplingConfig.antiAliasingEnabled })
          }
          shannonStatus={samplingResult.shannonStatus}
          isSweeping={isSweeping}
          resamplingFeInit={resamplingConfig.feInit}
          resamplingFeFinal={resamplingConfig.feFinal}
        />

        {/* Active View */}
        {activeSection === 'tp1' && (
          <TP1LabView
            lang={lang}
            config={samplingConfig}
            result={samplingResult}
            onChange={handleSamplingChange}
            tones={tones}
            onChangeTones={setTones}
            isSweeping={isSweeping}
            onToggleSweep={() => setIsSweeping((s) => !s)}
            onResetSweep={() => {
              setIsSweeping(false);
              const isHigh = samplingConfig.waveform === 'formula' || samplingConfig.f0 >= 250;
              handleSamplingChange({ fe: isHigh ? 20000 : 1000, sampleCount: 1000 });
            }}
            liveWave={liveWave}
            onToggleLiveWave={() => setLiveWave((w) => !w)}
            phaseShiftSec={liveWave ? phaseShiftSec : 0}
          />
        )}

        {activeSection === 'resampling' && (
          <ResamplingLabView
            lang={lang}
            config={resamplingConfig}
            result={resamplingResult}
            onChange={(patch) => setResamplingConfig((prev) => ({ ...prev, ...patch }))}
          />
        )}

        {activeSection === 'tp2' && (
          <TP2LabView
            lang={lang}
            activeTab={tp2Tab}
            onChangeTab={setTp2Tab}
            fftConfig={tp2Fft}
            onChangeFft={(patch) => setTp2Fft((prev) => ({ ...prev, ...patch }))}
            synthState={tp2Synth}
            onChangeSynth={setTp2Synth}
            lpfConfig={tp2Lpf}
            onChangeLpf={(patch) => setTp2Lpf((prev) => ({ ...prev, ...patch }))}
            phaseShiftSec={liveWave ? phaseShiftSec : 0}
          />
        )}

        {activeSection === 'validation' && (
          <ValidationLabView
            lang={lang}
            onRunTp1Experiment={handleRunTp1Experiment}
            onRunTp2Experiment={handleRunTp2Experiment}
          />
        )}
      </main>
      <footer className="border-t border-[#F0D5CE] bg-white/80 px-5 sm:px-8 py-3.5 text-center text-xs text-[#73545B]">
        <span>ENSA Tétouan · {t.toolbar.moduleTag}</span>
        <span aria-hidden="true" className="mx-2">·</span>
        <span className="font-semibold text-[#311B24]">{t.toolbar.authors}</span>
      </footer>
      <OfflineIndicator lang={lang} />
    </div>
  );
}
