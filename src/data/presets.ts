import { LpfFilterFamily, LpfFilterMode, WaveformType } from '../dsp/engine';

export interface TPQuestion {
  id: string;
  stepNumber: string;
  question: { fr: string; en: string };
  options: { id: string; label: { fr: string; en: string } }[];
  correctOptionId: string;
  explanation: { fr: string; en: string };
  applyConfig?: {
    waveform: WaveformType;
    formula?: string;
    f0?: number;
    fe?: number;
    sampleCount?: number;
    antiAliasing?: boolean;
    tones?: { enabled: boolean; freq: number; amp: number }[];
  };
  resamplingAction?: {
    sourceType: 'x3' | 'twoTone' | 'sine' | 'square' | 'triangle';
    feInit: number;
    feFinal: number;
    f0?: number;
  };
  tp2Action?: {
    subTab: 'fft' | 'synthesis' | 'lpf';
    waveform?: 'sine' | 'triangle' | 'square' | 'sawtooth';
    f0?: number;
    fc?: number;
    order?: number;
    filterType?: LpfFilterFamily;
    filterMode?: LpfFilterMode;
    harmonicCount?: number;
    fs?: number;
    sampleCount?: number;
  };
}

export interface TP1ReferenceExperiment {
  id: string;
  code: string;
  title: { fr: string; en: string };
  formulaDisplay: string;
  paramsDisplay: string;
  expectedObservation: { fr: string; en: string };
  config: {
    waveform: WaveformType;
    formula?: string;
    f0?: number;
    amplitude?: number;
    fe: number;
    sampleCount: number;
    antiAliasingEnabled: boolean;
    tones?: { enabled: boolean; freq: number; amp: number }[];
  };
}

export interface TP2ReferenceExperiment {
  id: string;
  code: string;
  module: 'fft' | 'synthesis' | 'lpf';
  title: { fr: string; en: string };
  paramsDisplay: string;
  expectedObservation: { fr: string; en: string };
  action: {
    subTab: 'fft' | 'synthesis' | 'lpf';
    waveform: 'sine' | 'triangle' | 'square' | 'sawtooth';
    f0: number;
    fs: number;
    sampleCount?: number;
    harmonicCount?: number;
    fc?: number;
    order?: number;
  };
}

export interface TDExercise {
  id: string;
  code: string;
  title: { fr: string; en: string };
  statement: { fr: string; en: string };
  formulaExpr: string;
  fe: number;
  sampleCount?: number;
  expectedNotes?: { fr: string; en: string };
}

export const TD_EXERCISES: TDExercise[] = [];

export const TP1_REFERENCE_EXPERIMENTS: TP1ReferenceExperiment[] = [
  {
    id: 'tp1-ref-sine195',
    code: 'TP1 · Partie 1',
    title: {
      fr: 'Observation d’une sinusoïde (Générateur → Scope / DSA)',
      en: 'Sinusoid Observation (Function Gen → Scope / DSA)',
    },
    formulaDisplay: 'x(t) = sin(2π·1000·t), A = 1 V',
    paramsDisplay: 'Fe = 20 kHz · N = 1000',
    expectedObservation: {
      fr: 'Une seule raie fondamentale à 1 kHz dans le spectre unilatéral (A = 1 V).',
      en: 'A single fundamental peak at 1 kHz in the unilateral spectrum (A = 1 V).',
    },
    config: {
      waveform: 'sine',
      f0: 1000,
      amplitude: 1,
      fe: 20000,
      sampleCount: 1000,
      antiAliasingEnabled: false,
    },
  },
  {
    id: 'tp1-ref-x1',
    code: 'TP1 · Partie 2 · x₁(t)',
    title: {
      fr: 'Signal x₁(t) à une composante (1 kHz)',
      en: 'Single-tone signal x₁(t) (1 kHz)',
    },
    formulaDisplay: 'x₁(t) = cos(2π·1000·t)',
    paramsDisplay: 'Fe = 20 kHz · N = 1000 · Fmax = 1 kHz',
    expectedObservation: {
      fr: 'Fe > 2·Fmax (20 kHz > 2 kHz) : Shannon respecté, 1 raie unique à 1 kHz (A = 1 V).',
      en: 'Fe > 2·Fmax (20 kHz > 2 kHz): Shannon respected, 1 peak at 1 kHz (A = 1 V).',
    },
    config: {
      waveform: 'formula',
      formula: 'cos(2*pi*1000*t)',
      fe: 20000,
      sampleCount: 1000,
      antiAliasingEnabled: false,
      tones: [
        { enabled: true, freq: 1000, amp: 1 },
        { enabled: false, freq: 2000, amp: 2 },
        { enabled: false, freq: 8000, amp: 5 },
      ],
    },
  },
  {
    id: 'tp1-ref-x2',
    code: 'TP1 · Partie 2 · x₂(t)',
    title: {
      fr: 'Signal x₂(t) = x₁(t) + 2cos(2π·2000t)',
      en: 'Two-tone signal x₂(t) = x₁(t) + 2cos(2π·2000t)',
    },
    formulaDisplay: 'x₂(t) = cos(2π·1000·t) + 2·cos(2π·2000·t)',
    paramsDisplay: 'Fe = 20 kHz · N = 1000 · Fmax = 2 kHz',
    expectedObservation: {
      fr: 'Deux raies distinctes : 1 kHz (A = 1 V) et 2 kHz (A = 2 V).',
      en: 'Two distinct spectral lines: 1 kHz (A = 1 V) and 2 kHz (A = 2 V).',
    },
    config: {
      waveform: 'formula',
      formula: 'cos(2*pi*1000*t) + 2*cos(2*pi*2000*t)',
      fe: 20000,
      sampleCount: 1000,
      antiAliasingEnabled: false,
      tones: [
        { enabled: true, freq: 1000, amp: 1 },
        { enabled: true, freq: 2000, amp: 2 },
        { enabled: false, freq: 8000, amp: 5 },
      ],
    },
  },
  {
    id: 'tp1-ref-x3-20k',
    code: 'TP1 · Partie 2 · x₃(t)',
    title: {
      fr: 'Signal x₃(t) complet à Fe = 20 kHz (Shannon respecté)',
      en: 'Full signal x₃(t) at Fe = 20 kHz (Shannon OK)',
    },
    formulaDisplay: 'x₃(t) = cos(2π·1000t) + 2cos(2π·2000t) + 5cos(2π·8000t)',
    paramsDisplay: 'Fe = 20 kHz · N = 1000 · 2·Fmax = 16 kHz',
    expectedObservation: {
      fr: 'Trois raies nettes : 1 kHz (1 V), 2 kHz (2 V) et 8 kHz (5 V). Aucun repliement.',
      en: 'Three clean peaks: 1 kHz (1 V), 2 kHz (2 V) and 8 kHz (5 V). Zero aliasing.',
    },
    config: {
      waveform: 'formula',
      formula: 'cos(2*pi*1000*t) + 2*cos(2*pi*2000*t) + 5*cos(2*pi*8000*t)',
      fe: 20000,
      sampleCount: 1000,
      antiAliasingEnabled: false,
      tones: [
        { enabled: true, freq: 1000, amp: 1 },
        { enabled: true, freq: 2000, amp: 2 },
        { enabled: true, freq: 8000, amp: 5 },
      ],
    },
  },
  {
    id: 'tp1-ref-x3-16k',
    code: 'TP1 · Limite Shannon',
    title: {
      fr: 'Limite exacte de Shannon : Fe = 16 kHz = 2·Fmax',
      en: 'Exact Shannon Limit: Fe = 16 kHz = 2·Fmax',
    },
    formulaDisplay: 'x₃(t) · Fmax = 8 kHz → Fe = 2·Fmax = 16 kHz',
    paramsDisplay: 'Fe = 16 kHz · N = 1000 · Fe/2 = 8 kHz',
    expectedObservation: {
      fr: 'Les répliques du spectre se touchent exactement à ±Fe/2 = ±8 kHz.',
      en: 'Spectral replicas meet tangentially at ±Fe/2 = ±8 kHz.',
    },
    config: {
      waveform: 'formula',
      formula: 'cos(2*pi*1000*t) + 2*cos(2*pi*2000*t) + 5*cos(2*pi*8000*t)',
      fe: 16000,
      sampleCount: 1000,
      antiAliasingEnabled: false,
      tones: [
        { enabled: true, freq: 1000, amp: 1 },
        { enabled: true, freq: 2000, amp: 2 },
        { enabled: true, freq: 8000, amp: 5 },
      ],
    },
  },
  {
    id: 'tp1-ref-x3-12k',
    code: 'TP1 · Repliement 4 kHz',
    title: {
      fr: 'Sous-échantillonnage à Fe = 12 kHz (repliement à 4 kHz)',
      en: 'Undersampling at Fe = 12 kHz (folds to 4 kHz)',
    },
    formulaDisplay: 'x₃(t) à Fe = 12 kHz < 16 kHz',
    paramsDisplay: 'Fe = 12 kHz · Fe/2 = 6 kHz · |8000 - 12000| = 4 kHz',
    expectedObservation: {
      fr: 'La raie 8 kHz disparaît de sa vraie fréquence et apparaît repliée à 4 kHz (A = 5 V).',
      en: 'The 8 kHz component vanishes from 8 kHz and folds into baseband at 4 kHz (A = 5 V).',
    },
    config: {
      waveform: 'formula',
      formula: 'cos(2*pi*1000*t) + 2*cos(2*pi*2000*t) + 5*cos(2*pi*8000*t)',
      fe: 12000,
      sampleCount: 1000,
      antiAliasingEnabled: false,
      tones: [
        { enabled: true, freq: 1000, amp: 1 },
        { enabled: true, freq: 2000, amp: 2 },
        { enabled: true, freq: 8000, amp: 5 },
      ],
    },
  },
  {
    id: 'tp1-ref-x3-8k',
    code: 'TP1 · Repliement 0 Hz',
    title: {
      fr: 'Sous-échantillonnage à Fe = 8 kHz (repliement à 0 Hz)',
      en: 'Undersampling at Fe = 8 kHz (folds to 0 Hz)',
    },
    formulaDisplay: 'x₃(t) à Fe = 8 kHz · |8000 - 8000| = 0 Hz',
    paramsDisplay: 'Fe = 8 kHz · N = 1000 · Fe/2 = 4 kHz',
    expectedObservation: {
      fr: '1 kHz et 2 kHz restent inchangées ; la composante 8 kHz se replie à 0 Hz (DC = 5 V).',
      en: '1 kHz and 2 kHz stay intact; the 8 kHz tone folds onto 0 Hz (DC = 5 V).',
    },
    config: {
      waveform: 'formula',
      formula: 'cos(2*pi*1000*t) + 2*cos(2*pi*2000*t) + 5*cos(2*pi*8000*t)',
      fe: 8000,
      sampleCount: 1000,
      antiAliasingEnabled: false,
      tones: [
        { enabled: true, freq: 1000, amp: 1 },
        { enabled: true, freq: 2000, amp: 2 },
        { enabled: true, freq: 8000, amp: 5 },
      ],
    },
  },
  {
    id: 'tp1-ref-x3-aa',
    code: 'TP1 · Anti-Repliement',
    title: {
      fr: 'x₃(t) à Fe = 8 kHz avec filtre anti-repliement (fc = 4 kHz)',
      en: 'x₃(t) at Fe = 8 kHz with anti-aliasing filter (fc = 4 kHz)',
    },
    formulaDisplay: 'x₃(t) filtré ≤ Fe/2 = 4 kHz avant échantillonnage',
    paramsDisplay: 'Fe = 8 kHz · Filtre Anti-Repliement ON',
    expectedObservation: {
      fr: 'La raie de 8 kHz est supprimée avant numérisation : seules 1 kHz et 2 kHz subsistent sans repliement à 0 Hz.',
      en: 'The 8 kHz tone is removed prior to sampling: only 1 kHz and 2 kHz remain with zero DC alias.',
    },
    config: {
      waveform: 'formula',
      formula: 'cos(2*pi*1000*t) + 2*cos(2*pi*2000*t) + 5*cos(2*pi*8000*t)',
      fe: 8000,
      sampleCount: 1000,
      antiAliasingEnabled: true,
      tones: [
        { enabled: true, freq: 1000, amp: 1 },
        { enabled: true, freq: 2000, amp: 2 },
        { enabled: true, freq: 8000, amp: 5 },
      ],
    },
  },
];

export const TP2_REFERENCE_EXPERIMENTS: TP2ReferenceExperiment[] = [
  {
    id: 'tp2-ref-fft-sine',
    code: 'TP2 · Partie 1 · Sinus',
    module: 'fft',
    title: {
      fr: 'Analyse FFT d’une sinusoïde (f₀ = 10 Hz)',
      en: 'FFT Analysis of a Sine Wave (f₀ = 10 Hz)',
    },
    paramsDisplay: 'Fe = 1000 Hz · N = 10 000 · Δf = 0,1 Hz',
    expectedObservation: {
      fr: 'Une seule raie à 10 Hz d’amplitude 1,000 V.',
      en: 'Single spectral line at 10 Hz with amplitude 1.000 V.',
    },
    action: { subTab: 'fft', waveform: 'sine', f0: 10, fs: 1000, sampleCount: 10000 },
  },
  {
    id: 'tp2-ref-fft-tri',
    code: 'TP2 · Partie 1 · Triangle',
    module: 'fft',
    title: {
      fr: 'Analyse FFT d’un signal triangulaire (f₀ = 10 Hz)',
      en: 'FFT Analysis of a Triangle Wave (f₀ = 10 Hz)',
    },
    paramsDisplay: 'Fe = 1000 Hz · N = 10 000 · Δf = 0,1 Hz',
    expectedObservation: {
      fr: 'Fondamentale 10 Hz (0,811 V) + harmoniques impaires 30 Hz (0,090 V), 50 Hz (0,032 V) décroissant en 1/k².',
      en: 'Fundamental 10 Hz (0.811 V) + odd harmonics 30 Hz (0.090 V), 50 Hz (0.032 V) decaying as 1/k².',
    },
    action: { subTab: 'fft', waveform: 'triangle', f0: 10, fs: 1000, sampleCount: 10000 },
  },
  {
    id: 'tp2-ref-fft-square',
    code: 'TP2 · Partie 1 · Carré',
    module: 'fft',
    title: {
      fr: 'Analyse FFT d’un signal carré (f₀ = 10 Hz)',
      en: 'FFT Analysis of a Square Wave (f₀ = 10 Hz)',
    },
    paramsDisplay: 'Fe = 1000 Hz · N = 10 000 · Δf = 0,1 Hz',
    expectedObservation: {
      fr: 'Harmoniques impaires uniquement : 10 Hz (1,273 V), 30 Hz (0,424 V), 50 Hz (0,255 V) en 4/(πk).',
      en: 'Odd harmonics only: 10 Hz (1.273 V), 30 Hz (0.424 V), 50 Hz (0.255 V) following 4/(πk).',
    },
    action: { subTab: 'fft', waveform: 'square', f0: 10, fs: 1000, sampleCount: 10000 },
  },
  {
    id: 'tp2-ref-fft-saw',
    code: 'TP2 · Partie 1 · Dent de scie',
    module: 'fft',
    title: {
      fr: 'Analyse FFT d’une dent de scie (f₀ = 10 Hz)',
      en: 'FFT Analysis of a Sawtooth Wave (f₀ = 10 Hz)',
    },
    paramsDisplay: 'Fe = 1000 Hz · N = 10 000 · Δf = 0,1 Hz',
    expectedObservation: {
      fr: 'Toutes les harmoniques (paires et impaires) : 10 Hz (0,637 V), 20 Hz (0,318 V), 30 Hz (0,212 V)… en 2/(πk).',
      en: 'All harmonics (even & odd): 10 Hz (0.637 V), 20 Hz (0.318 V), 30 Hz (0.212 V)… following 2/(πk).',
    },
    action: { subTab: 'fft', waveform: 'sawtooth', f0: 10, fs: 1000, sampleCount: 10000 },
  },
  {
    id: 'tp2-ref-synth-square',
    code: 'TP2 · Partie 2 · Carré',
    module: 'synthesis',
    title: {
      fr: 'Synthèse d’un signal carré (f₀ = 10 Hz, A₁, A₃, A₅)',
      en: 'Fourier Synthesis of Square Wave (f₀ = 10 Hz, A₁, A₃, A₅)',
    },
    paramsDisplay: 'Rang max K = 5 (3 composantes non nulles)',
    expectedObservation: {
      fr: 'A₁=1,273, A₃=0,424, A₅=0,255 : forme proche du carré avec oscillations de Gibbs près des fronts.',
      en: 'A₁=1.273, A₃=0.424, A₅=0.255: square-like wave with Gibbs ripples near discontinuities.',
    },
    action: { subTab: 'synthesis', waveform: 'square', f0: 10, fs: 1000, harmonicCount: 5 },
  },
  {
    id: 'tp2-ref-synth-saw',
    code: 'TP2 · Partie 2 · Dent de scie',
    module: 'synthesis',
    title: {
      fr: 'Synthèse d’une dent de scie (f₀ = 60 Hz)',
      en: 'Fourier Synthesis of Sawtooth Wave (f₀ = 60 Hz)',
    },
    paramsDisplay: 'f₀ = 60 Hz · K = 6 (limité par Nyquist fs/2 = 500 Hz)',
    expectedObservation: {
      fr: 'A₁=0,637 (60 Hz), A₂=0,318 (120 Hz), A₃=0,212 (180 Hz), A₄=0,159 (240 Hz) : rampes et discontinuités.',
      en: 'A₁=0.637 (60 Hz), A₂=0.318 (120 Hz), A₃=0.212 (180 Hz), A₄=0.159 (240 Hz): ramps and jumps.',
    },
    action: { subTab: 'synthesis', waveform: 'sawtooth', f0: 60, fs: 1000, harmonicCount: 6 },
  },
  {
    id: 'tp2-ref-lpf-20',
    code: 'TP2 · Partie 3 · LPF 20 Hz',
    module: 'lpf',
    title: {
      fr: 'Filtrage passe-bas d’un signal carré (fc = 20 Hz)',
      en: 'Low-Pass Filtering of Square Wave (fc = 20 Hz)',
    },
    paramsDisplay: 'f₀ = 10 Hz · fc = 20 Hz · Ordre 2 Butterworth',
    expectedObservation: {
      fr: 'Les harmoniques ≥ 30 Hz sont atténuées : la sortie devient quasi sinusoïdale à 10 Hz.',
      en: 'Harmonics ≥ 30 Hz are attenuated: output smooths into a 10 Hz quasi-sine wave.',
    },
    action: { subTab: 'lpf', waveform: 'square', f0: 10, fs: 1000, fc: 20, order: 2 },
  },
  {
    id: 'tp2-ref-lpf-1',
    code: 'TP2 · Partie 3 · LPF 1 Hz',
    module: 'lpf',
    title: {
      fr: 'Filtrage fort sous la fondamentale (fc = 1 Hz)',
      en: 'Strong Attenuation Below Fundamental (fc = 1 Hz)',
    },
    paramsDisplay: 'f₀ = 10 Hz · fc = 1 Hz · Ordre 2 Butterworth',
    expectedObservation: {
      fr: 'La fondamentale 10 Hz est très au-dessus de fc = 1 Hz (-40 dB) : la sortie est presque nulle.',
      en: 'The 10 Hz fundamental lies well above fc = 1 Hz (-40 dB): output collapses near zero.',
    },
    action: { subTab: 'lpf', waveform: 'square', f0: 10, fs: 1000, fc: 1, order: 2 },
  },
];

// =========================================================================
// 1. TP 1 — QCM THÉORIQUE (2 questions : interprétation & conclusion, sans test)
// =========================================================================
export const TP1_QUESTIONS: TPQuestion[] = [
  {
    id: 'tp1-q1',
    stepNumber: 'Q1',
    question: {
      fr: 'Quelle interprétation spectrale donne-t-on à l’apparition de raies parasites (ex. 4 kHz ou 0 Hz) lorsqu’on échantillonne un signal en dessous de la limite de Shannon (Fe < 2·Fmax) ?',
      en: 'What is the spectral interpretation of spurious tones (e.g., 4 kHz or 0 Hz) appearing when a signal is sampled below the Shannon limit (Fe < 2·Fmax)?',
    },
    options: [
      {
        id: 'a',
        label: {
          fr: 'Les répliques périodiques du spectre centrées en ±k·Fe empiètent sur la bande de Nyquist [-Fe/2, +Fe/2] et replient les hautes fréquences sur de fausses basses fréquences indiscernables du vrai signal',
          en: 'Periodic spectral replicas centered at ±k·Fe overlap the Nyquist band [-Fe/2, +Fe/2], folding high frequencies onto false baseband tones indistinguishable from the true signal',
        },
      },
      {
        id: 'b',
        label: {
          fr: 'L’échantillonneur génère spontanément de nouvelles harmoniques paires de l’onde de base',
          en: 'The sampler spontaneously generates new even harmonics of the baseband wave',
        },
      },
      {
        id: 'c',
        label: {
          fr: 'La composante haute fréquence disparaît totalement par dissipation thermique dans le CAN',
          en: 'The high-frequency component disappears completely via thermal dissipation in the ADC',
        },
      },
    ],
    correctOptionId: 'a',
    explanation: {
      fr: 'L’échantillonnage périodise le spectre tous les k·Fe. Lorsque Fe < 2·Fmax, les copies latérales franchissent ±Fe/2 et se superposent à la bande utile à la fréquence apparente |f − k·Fe|.',
      en: 'Sampling repeats the spectrum every k·Fe. When Fe < 2·Fmax, sidebands cross ±Fe/2 and overlap baseband at apparent frequency |f − k·Fe|.',
    },
  },
  {
    id: 'tp1-q2',
    stepNumber: 'Q2',
    question: {
      fr: 'Que conclut-on du TP 1 sur les conditions nécessaires pour numériser fidèlement un signal analogique sans distorsion fréquentielle ?',
      en: 'What do we conclude from TP 1 about the conditions required to digitize an analog signal faithfully without spectral distortion?',
    },
    options: [
      {
        id: 'a',
        label: {
          fr: 'Il faut vérifier Fe > 2·Fmax (Shannon) et, si Fe est imposée, placer impérativement un filtre passe-bas analogique anti-repliement (fc ≤ Fe/2) AVANT le CAN car le repliement est irréversible',
          en: 'One must satisfy Fe > 2·Fmax (Shannon) and, if Fe is fixed, place an analog anti-aliasing LPF (fc ≤ Fe/2) BEFORE the ADC since aliasing is irreversible',
        },
      },
      {
        id: 'b',
        label: {
          fr: 'Un filtrage numérique appliqué après le CAN suffit toujours à éliminer un repliement déjà produit',
          en: 'Digital filtering applied after the ADC always suffices to remove aliasing that already occurred',
        },
      },
      {
        id: 'c',
        label: {
          fr: 'Augmenter le nombre d’échantillons N empêche tout repliement même sous la limite de Shannon',
          en: 'Increasing sample count N prevents aliasing even below the Shannon limit',
        },
      },
    ],
    correctOptionId: 'a',
    explanation: {
      fr: 'Une fois les hautes fréquences repliées en bande de base, aucun algorithme numérique ne peut les distinguer du signal utile : seul un pré-filtrage analogique garantit la fidélité.',
      en: 'Once high frequencies fold into baseband, no digital algorithm can separate them from the desired signal: only analog pre-filtering guarantees fidelity.',
    },
  },
];

// =========================================================================
// 2. RÉÉCHANTILLONNAGE — QCM (1 seule question conservée)
// =========================================================================
export const RESAMPLING_QUESTIONS: TPQuestion[] = [
  {
    id: 'resamp-q1',
    stepNumber: 'Q1',
    question: {
      fr: 'Quelle est la différence fondamentale entre l’échantillonnage et le rééchantillonnage ?',
      en: 'What is the fundamental difference between sampling and resampling?',
    },
    options: [
      { id: 'a', label: { fr: 'L’échantillonnage convertit Analogique → Numérique ; le rééchantillonnage convertit Numérique → Numérique (Fe_init → Fe_final)', en: 'Sampling converts Analog → Digital; resampling converts Digital → Digital (Fe_init → Fe_final)' } },
      { id: 'b', label: { fr: 'Le rééchantillonnage nécessite obligatoirement un oscilloscope matériel', en: 'Resampling strictly requires a hardware oscilloscope' } },
      { id: 'c', label: { fr: 'Aucune différence, ce sont deux synonymes exacts', en: 'No difference, they are exact synonyms' } },
    ],
    correctOptionId: 'a',
    explanation: {
      fr: 'Le rééchantillonnage agit sur une séquence déjà numérisée x_init[n] sans repasser par le domaine analogique.',
      en: 'Resampling operates entirely in the digital domain on an already-sampled sequence x_init[n].',
    },
    resamplingAction: { sourceType: 'x3', feInit: 20000, feFinal: 8000 },
  },
];

// =========================================================================
// 3. TP 2 · PARTIE 1 (FFT) — QCM THÉORIQUE (2 questions : interprétation & conclusion, sans test)
// =========================================================================
export const TP2_FFT_QUESTIONS: TPQuestion[] = [
  {
    id: 'tp2-fft-q1',
    stepNumber: 'Q1',
    question: {
      fr: 'Comment interprète-t-on le spectre FFT des quatre signaux usuels (sinus, triangle, carré, dent de scie) à partir de leur forme temporelle ?',
      en: 'How do we interpret the FFT spectra of the four standard waveforms (sine, triangle, square, sawtooth) from their time-domain shape?',
    },
    options: [
      {
        id: 'a',
        label: {
          fr: 'Plus un signal comporte de discontinuités ou variations brusques, plus ses harmoniques élevées sont importantes (en 1/k pour carré/dent de scie vs 1/k² pour le triangle continu), et la symétrie de demi-onde annule les rangs pairs',
          en: 'The sharper a signal’s jumps or corners, the stronger its high harmonics (1/k for square/sawtooth vs 1/k² for continuous triangle), while half-wave symmetry cancels even ranks',
        },
      },
      {
        id: 'b',
        label: {
          fr: 'Tous les signaux périodiques contiennent les mêmes harmoniques avec des amplitudes identiques',
          en: 'All periodic waveforms contain the exact same harmonics with identical amplitudes',
        },
      },
      {
        id: 'c',
        label: {
          fr: 'La sinusoïde pure possède plus d’harmoniques que le signal carré et la dent de scie',
          en: 'A pure sine wave has more harmonics than square and sawtooth waves',
        },
      },
    ],
    correctOptionId: 'a',
    explanation: {
      fr: 'La géométrie temporelle dicte directement le spectre : continuité et régularité fixent la vitesse de décroissance (1/k² vs 1/k) tandis que la symétrie gouverne la présence des rangs pairs.',
      en: 'Time-domain geometry governs spectral structure: continuity dictates roll-off speed (1/k² vs 1/k) while half-wave symmetry determines whether even harmonics exist.',
    },
  },
  {
    id: 'tp2-fft-q2',
    stepNumber: 'Q2',
    question: {
      fr: 'Que conclut-on sur l’interprétation d’un spectre FFT réel vis-à-vis de la durée d’observation T et du choix de la fenêtre d’apodisation ?',
      en: 'What do we conclude about interpreting a real FFT spectrum with respect to observation duration T and windowing?',
    },
    options: [
      {
        id: 'a',
        label: {
          fr: 'La durée d’acquisition T = N/Fe détermine la résolution fréquentielle Δf = 1/T, et une fenêtre comme Hanning atténue la fuite spectrale liée à la troncature finie des signaux non synchrones',
          en: 'Acquisition duration T = N/Fe sets frequency resolution Δf = 1/T, and tapering such as Hann suppresses spectral leakage caused by finite truncation of non-synchronous signals',
        },
      },
      {
        id: 'b',
        label: {
          fr: 'La fenêtre de Hanning repousse la limite de Nyquist au-delà de Fe/2',
          en: 'A Hann window extends the Nyquist limit beyond Fe/2',
        },
      },
      {
        id: 'c',
        label: {
          fr: 'Diminuer le nombre de points N permet de mieux séparer deux fréquences très proches',
          en: 'Lowering sample count N improves separation of closely spaced frequencies',
        },
      },
    ],
    correctOptionId: 'a',
    explanation: {
      fr: 'En analyse spectrale numérique, la durée T fixe le pouvoir séparateur Δf = Fe/N, tandis que la fenêtre d’apodisation contrôle le compromis entre largeur de raie et lobes secondaires de fuite.',
      en: 'In digital spectral analysis, duration T sets bin spacing Δf = Fe/N while windowing balances main-lobe width against sidelobe leakage.',
    },
  },
];

// =========================================================================
// 4. TP 2 · PARTIE 2 (SYNTHÈSE) — QCM THÉORIQUE (3 questions : Q2 & Q3 retirées)
// =========================================================================
export const TP2_SYNTH_QUESTIONS: TPQuestion[] = [
  {
    id: 'tp2-synth-q1',
    stepNumber: 'Q1',
    question: {
      fr: 'En passant de l’analyse FFT (Partie 1) à la synthèse additive (Partie 2), que conclut-on sur l’origine et la reconstruction des signaux périodiques ?',
      en: 'Moving from FFT analysis (Part 1) to additive synthesis (Part 2), what do we conclude about how periodic waveforms arise and reconstruct?',
    },
    options: [
      {
        id: 'a',
        label: {
          fr: 'Il existe une dualité totale : n’importe quel signal périodique provient de la superposition de sinusoïdes pondérées par leurs amplitudes A_k et phases φ_k aux fréquences k·f₀',
          en: 'There is complete duality: any periodic waveform originates from superposing sinusoids weighted by amplitudes A_k and phases φ_k at harmonics k·f₀',
        },
      },
      {
        id: 'b',
        label: {
          fr: 'La synthèse de Fourier ne s’applique qu’aux signaux purement triangulaires',
          en: 'Fourier synthesis applies exclusively to triangle waves',
        },
      },
      {
        id: 'c',
        label: {
          fr: 'Les deux représentations temps et fréquence sont indépendantes et irréversibles',
          en: 'Time and frequency representations are independent and irreversible',
        },
      },
    ],
    correctOptionId: 'a',
    explanation: {
      fr: 'Analyse et synthèse sont les deux opérations inverses : la FFT extrait les composantes élémentaires (A_k, φ_k) qui, additionnées, restituent la forme temporelle et le timbre.',
      en: 'Analysis and synthesis are exact inverses: FFT extracts elementary terms (A_k, φ_k) whose additive sum restores both waveform geometry and audio timbre.',
    },
    tp2Action: { subTab: 'synthesis', waveform: 'square', f0: 10, harmonicCount: 5 },
  },
  {
    id: 'tp2-synth-q4',
    stepNumber: 'Q2',
    question: {
      fr: 'À fréquence d’échantillonnage Fe fixée (ex. f₀ = 60 Hz, Fe = 1000 Hz), comment interprète-t-on la limitation du nombre d’harmoniques synthétisables ?',
      en: 'At a fixed sampling rate Fe (e.g., f₀ = 60 Hz, Fe = 1000 Hz), how do we interpret the upper bound on usable harmonics?',
    },
    options: [
      {
        id: 'a',
        label: {
          fr: 'Dès que k·f₀ dépasse Fe/2 (500 Hz, au-delà de k = 8), l’harmonique ajoutée se replie en basse fréquence et déforme la synthèse au lieu de l’améliorer',
          en: 'Once k·f₀ exceeds Fe/2 (500 Hz, past k = 8), added harmonics digitally alias into lower frequencies and corrupt the synthesized waveform',
        },
      },
      {
        id: 'b',
        label: {
          fr: 'Au-delà de k = 8, toutes les harmoniques deviennent nulles mathématiquement',
          en: 'Above k = 8, all Fourier harmonics are mathematically zero',
        },
      },
      {
        id: 'c',
        label: {
          fr: 'La synthèse de Fourier s’annule périodiquement à chaque multiple de 10',
          en: 'Fourier synthesis cancels every 10th harmonic automatically',
        },
      },
    ],
    correctOptionId: 'a',
    explanation: {
      fr: 'Même en synthèse numérique, chaque composante k·f₀ doit respecter le critère de Nyquist (k·f₀ ≤ Fe/2) sous peine de repliement dans la bande utile.',
      en: 'Even during digital synthesis, every component k·f₀ must satisfy Nyquist (k·f₀ ≤ Fe/2) to avoid aliasing artifacts.',
    },
    tp2Action: { subTab: 'synthesis', waveform: 'sawtooth', f0: 60, fs: 1000, harmonicCount: 8 },
  },
  {
    id: 'tp2-synth-q5',
    stepNumber: 'Q3',
    question: {
      fr: 'Lorsqu’on capture une voyelle tenue (« Ma voix »), d’où provient le signal vocal analysé et que conclut-on de sa resynthèse par série de Fourier ?',
      en: 'When capturing a sustained vowel (“My Voice”), where does the vocal signal come from and what do we conclude from its Fourier resynthesis?',
    },
    options: [
      {
        id: 'a',
        label: {
          fr: 'La vibration quasi-périodique des cordes vocales (f₀) modulée par les résonances du conduit vocal (formants) produit une série harmonique qui restitue le timbre dès quelques dizaines de rangs',
          en: 'Quasi-periodic vocal-fold vibration (f₀) shaped by vocal-tract resonances (formants) yields a harmonic series that restores recognizable voice timbre within a few dozen ranks',
        },
      },
      {
        id: 'b',
        label: {
          fr: 'La voix est un bruit blanc sans fréquence fondamentale f₀',
          en: 'Human voice is pure white noise with no fundamental pitch f₀',
        },
      },
      {
        id: 'c',
        label: {
          fr: 'Une seule composante pure à f₀ suffit à reproduire intégralement le timbre vocal',
          en: 'A single pure sine at f₀ reproduces full vocal timbre',
        },
      },
    ],
    correctOptionId: 'a',
    explanation: {
      fr: 'L’enveloppe spectrale des amplitudes A_k (les formants) caractérise la voyelle prononcée, tandis que f₀ fixe la hauteur de la voix.',
      en: 'The spectral envelope of harmonic amplitudes A_k (formants) defines vowel identity, while fundamental frequency f₀ determines pitch.',
    },
    tp2Action: { subTab: 'synthesis', waveform: 'triangle', f0: 10, harmonicCount: 15 },
  },
];

// =========================================================================
// 5. TP 2 · PARTIE 3 (FILTRE PASSE-BAS LPF) — QCM THÉORIQUE (5 questions)
// =========================================================================
export const TP2_LPF_QUESTIONS: TPQuestion[] = [
  {
    id: 'tp2-lpf-q1',
    stepNumber: 'Q1',
    question: {
      fr: 'Lorsqu’on injecte un signal carré (f₀ = 10 Hz) dans un filtre passe-bas réglé à fc = 20 Hz, comment interprète-t-on la quasi-sinusoïde obtenue en sortie ?',
      en: 'When feeding a 10 Hz square wave into a low-pass filter at fc = 20 Hz, how do we interpret the smooth quasi-sinusoid observed at the output?',
    },
    options: [
      {
        id: 'a',
        label: {
          fr: 'Le filtre laisse passer la fondamentale f₀ = 10 Hz et atténue fortement les harmoniques ≥ 3f₀ = 30 Hz responsables des fronts raides, isolant ainsi le terme fondamental de Fourier',
          en: 'The filter passes the 10 Hz fundamental while strongly attenuating harmonics ≥ 3f₀ = 30 Hz that build sharp corners, isolating the fundamental sine term',
        },
      },
      {
        id: 'b',
        label: {
          fr: 'Le filtre détruit la fondamentale 10 Hz et ne conserve que l’harmonique à 20 Hz',
          en: 'The filter cancels the 10 Hz fundamental and preserves only a 20 Hz harmonic',
        },
      },
      {
        id: 'c',
        label: {
          fr: 'Le filtre génère lui-même une nouvelle sinusoïde indépendante de l’entrée',
          en: 'The filter generates a new internal sine wave independent of the input',
        },
      },
    ],
    correctOptionId: 'a',
    explanation: {
      fr: 'En régime linéaire, le LPF agit comme un sélecteur fréquentiel sur le spectre du carré : en supprimant 30 Hz, 50 Hz…, il ne reste pratiquement que A₁·sin(2π·10t).',
      en: 'As a linear frequency selector on the square wave spectrum, attenuating 30 Hz, 50 Hz… leaves essentially A₁·sin(2π·10t).',
    },
    tp2Action: { subTab: 'lpf', waveform: 'square', f0: 10, fc: 20, order: 2, filterType: 'butterworth', filterMode: 'real' },
  },
  {
    id: 'tp2-lpf-q2',
    stepNumber: 'Q2',
    question: {
      fr: 'Que conclut-on de l’effet de la fréquence de coupure fc en comparant fc = 1 Hz (≪ f₀) à fc = 200 Hz (≫ f₀) sur un signal périodique de f₀ = 10 Hz ?',
      en: 'What do we conclude about cutoff frequency fc when comparing fc = 1 Hz (≪ f₀) against fc = 200 Hz (≫ f₀) for a 10 Hz periodic signal?',
    },
    options: [
      {
        id: 'a',
        label: {
          fr: 'Si fc ≪ f₀, même la fondamentale est rejetée et l’énergie de sortie s’effondre ; si fc ≫ f₀, la bande passante englobe de nombreuses harmoniques et préserve fidèlement la forme d’onde',
          en: 'When fc ≪ f₀ even the fundamental is rejected and energy collapses; when fc ≫ f₀ wide passband transmission preserves the input waveform faithfully',
        },
      },
      {
        id: 'b',
        label: {
          fr: 'À fc = 1 Hz le signal carré sort intact, tandis qu’à fc = 200 Hz il s’annule',
          en: 'At fc = 1 Hz the square wave passes unchanged, while at fc = 200 Hz it vanishes',
        },
      },
      {
        id: 'c',
        label: {
          fr: 'fc ne modifie que la phase et jamais le contenu harmonique du signal',
          en: 'fc alters only phase and never removes harmonic energy',
        },
      },
    ],
    correctOptionId: 'a',
    explanation: {
      fr: 'Le rapport fc / f₀ détermine le nombre d’harmoniques transmises (k ≤ fc/f₀) : c’est lui qui contrôle la transition entre extinction (fc < f₀), lissage (fc ~ 2f₀) et fidélité (fc ≫ f₀).',
      en: 'The ratio fc / f₀ sets how many harmonics survive (k ≤ fc/f₀), governing the progression from total rejection (fc < f₀) to smoothing (fc ~ 2f₀) to waveform fidelity (fc ≫ f₀).',
    },
    tp2Action: { subTab: 'lpf', waveform: 'square', f0: 10, fc: 1, order: 2, filterType: 'butterworth', filterMode: 'real' },
  },
  {
    id: 'tp2-lpf-q3',
    stepNumber: 'Q3',
    question: {
      fr: 'D’où provient l’impossibilité physique du filtre passe-bas « Idéal » (coupure verticale à fc) par rapport à un filtre « Réel » ?',
      en: 'Where does the physical unrealizability of an “Ideal” brick-wall low-pass filter come from compared to a “Real” filter?',
    },
    options: [
      {
        id: 'a',
        label: {
          fr: 'Sa réponse impulsionnelle en sinus cardinal sinc(t) est non causale (non nulle pour t < 0) et de durée infinie, alors qu’un filtre réel causal impose une pente progressive et un déphasage',
          en: 'Its sinc(t) impulse response is non-causal (non-zero for t < 0) and infinite in duration, whereas any causal real filter requires finite roll-off and phase shift',
        },
      },
      {
        id: 'b',
        label: {
          fr: 'Un filtre idéal est interdit uniquement pour les signaux carrés',
          en: 'An ideal filter fails solely for square waveforms',
        },
      },
      {
        id: 'c',
        label: {
          fr: 'Un filtre réel possède une bande de transition de largeur exactement nulle',
          en: 'A real filter has an exact zero-width transition band',
        },
      },
    ],
    correctOptionId: 'a',
    explanation: {
      fr: 'En raison du principe de causalité (la sortie ne peut précéder l’entrée), aucun système physique réel ne peut réaliser une discontinuité fréquentielle parfaite à fc.',
      en: 'By causality (output cannot anticipate input), no real physical system can realize a sharp frequency discontinuity at fc without approximation.',
    },
    tp2Action: { subTab: 'lpf', waveform: 'square', f0: 10, fc: 20, order: 2, filterType: 'butterworth', filterMode: 'ideal' },
  },
  {
    id: 'tp2-lpf-q4',
    stepNumber: 'Q4',
    question: {
      fr: 'Lorsqu’on augmente l’ordre n du filtre (de 1 à 10), quelle double interprétation tire-t-on dans les domaines fréquentiel et temporel ?',
      en: 'When raising filter order n (from 1 to 10), what dual interpretation applies in the frequency and time domains?',
    },
    options: [
      {
        id: 'a',
        label: {
          fr: 'La pente d’atténuation (−20·n dB/décade) se rapproche de la coupure idéale en fréquence, mais au prix d’un déphasage accru et d’oscillations transitoires sur les fronts temporels',
          en: 'Stopband roll-off steepens (−20·n dB/decade) toward an ideal brick wall, at the price of larger phase delay and transient ringing on time-domain edges',
        },
      },
      {
        id: 'b',
        label: {
          fr: 'Augmenter l’ordre annule simultanément la bande de transition et tout déphasage',
          en: 'Increasing order eliminates both transition width and all phase lag simultaneously',
        },
      },
      {
        id: 'c',
        label: {
          fr: 'L’ordre n décale uniquement la fréquence fondamentale f₀',
          en: 'Filter order n merely shifts the fundamental frequency f₀',
        },
      },
    ],
    correctOptionId: 'a',
    explanation: {
      fr: 'Plus l’ordre n est grand, plus la sélection fréquentielle est sévère, mais plus la réponse impulsionnelle oscille longtemps lors des variations rapides du signal d’entrée.',
      en: 'Higher filter orders sharpen frequency selectivity while introducing stronger group-delay distortion and overshoot on step edges.',
    },
    tp2Action: { subTab: 'lpf', waveform: 'square', f0: 10, fc: 20, order: 7, filterType: 'butterworth', filterMode: 'real' },
  },
  {
    id: 'tp2-lpf-q5',
    stepNumber: 'Q5',
    question: {
      fr: 'Que conclut-on de la comparaison des quatre familles classiques (Butterworth, Chebyshev I, Bessel, Elliptique) à même ordre n et même fc ?',
      en: 'What do we conclude from comparing the four classic filter families (Butterworth, Chebyshev I, Bessel, Elliptic) at equal order n and cutoff fc?',
    },
    options: [
      {
        id: 'a',
        label: {
          fr: 'Chaque famille incarne un compromis d’ingénierie : Butterworth privilégie la platitude, Bessel la forme temporelle (phase linéaire), tandis que Chebyshev I et Elliptique raidissent la coupure en tolérant des ondulations',
          en: 'Each family represents an engineering trade-off: Butterworth prioritizes flatness, Bessel preserves pulse shape (linear phase), while Chebyshev I and Elliptic trade ripple for steeper skirts',
        },
      },
      {
        id: 'b',
        label: {
          fr: 'Le filtre Elliptique possède simultanément une phase parfaitement linéaire et zéro ondulation',
          en: 'An Elliptic filter simultaneously delivers perfectly linear phase and zero ripple',
        },
      },
      {
        id: 'c',
        label: {
          fr: 'Les quatre familles donnent exactement le même spectre filtré et le même signal y(t)',
          en: 'All four families yield identical filtered spectra and identical time signals y(t)',
        },
      },
    ],
    correctOptionId: 'a',
    explanation: {
      fr: 'Il n’existe pas de filtre universellement optimal : on choisit Bessel pour préserver la géométrie d’impulsions, Butterworth pour un gain monotone plat, et Chebyshev/Elliptique pour isoler des canaux proches.',
      en: 'No single filter dominates every metric: engineers pick Bessel for step fidelity, Butterworth for monotonic flatness, and Chebyshev/Elliptic for sharp adjacent-band rejection.',
    },
    tp2Action: { subTab: 'lpf', waveform: 'square', f0: 10, fc: 25, order: 4, filterType: 'elliptic', filterMode: 'real' },
  },
];

// Keep combined alias for any external import
export const TP2_QUESTIONS: TPQuestion[] = [
  ...TP2_FFT_QUESTIONS.slice(0, 1),
  ...TP2_SYNTH_QUESTIONS.slice(0, 1),
  ...TP2_LPF_QUESTIONS.slice(0, 1),
];
