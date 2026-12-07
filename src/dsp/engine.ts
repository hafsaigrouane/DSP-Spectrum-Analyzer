import { parseMathExpression } from './mathParser';

export type WaveformType = 'sine' | 'triangle' | 'square' | 'sawtooth' | 'formula';
export type WindowType = 'rect' | 'hann';
export type ShannonStatus = 'respected' | 'limit' | 'aliasing';

export interface SpectralTone {
  freq: number;
  amp: number;
  label?: string;
}

export interface ReplicaComponent {
  freq: number;
  amp: number;
  k: number;
  sourceFreq: number;
  isAliased: boolean;
  inBaseband: boolean;
}

export interface FMaxTruncationInfo {
  isTruncated: boolean;
  maxHarmonicRank: number;
  fMaxHz: number;
}

export interface SamplingSimulationConfig {
  waveform: WaveformType;
  f0: number;
  amplitude: number;
  dcOffset: number;
  formula: string;
  fe: number;
  sampleCount: number;
  windowType: WindowType;
  antiAliasingEnabled: boolean;
  timeOffsetSec?: number;
}

export interface SamplingSimulationResult {
  formulaError: string | null;
  timeWindowSec: number;
  tRef: number[];
  xAnalog: number[];
  xAntiAliased: number[];
  xReconstructed: number[];
  tSampled: number[];
  xSampled: number[];
  fMax: number;
  fMaxInfo: FMaxTruncationInfo;
  shannonLimitFe: number;
  shannonStatus: ShannonStatus;
  deltaF: number;
  basebandTones: SpectralTone[];
  aliasedTones: { sourceFreq: number; apparentFreq: number; amp: number }[];
  replicas: ReplicaComponent[];
  unilateralFreqs: number[];
  unilateralOriginalMag: number[];
  unilateralSampledMag: number[];
  periodicFreqs: number[];
  periodicOriginalMag: number[];
  periodicSampledMag: number[];
}

export function evaluateTypicalWave(
  type: Exclude<WaveformType, 'formula'>,
  t: number,
  f0: number,
  amplitude: number,
  dcOffset: number
): number {
  const phase = f0 * t;
  const frac = ((phase % 1) + 1) % 1;
  let core = 0;

  switch (type) {
    case 'sine':
      core = Math.sin(2 * Math.PI * phase);
      break;
    case 'triangle':
      core = (2 / Math.PI) * Math.asin(Math.sin(2 * Math.PI * phase));
      break;
    case 'square':
      core = Math.sin(2 * Math.PI * phase) >= 0 ? 1 : -1;
      break;
    case 'sawtooth':
      core = 2 * frac - 1;
      break;
  }

  return dcOffset + amplitude * core;
}

export function nextPowerOfTwo(n: number): number {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

function radix2FFTInPlace(re: Float64Array, im: Float64Array, inverse = false): void {
  const n = re.length;
  let j = 0;
  for (let i = 0; i < n; i++) {
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
    let m = n >> 1;
    while (m >= 1 && j >= m) {
      j -= m;
      m >>= 1;
    }
    j += m;
  }

  const sign = inverse ? 1 : -1;
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const angleStep = (sign * 2 * Math.PI) / size;
    const wStepRe = Math.cos(angleStep);
    const wStepIm = Math.sin(angleStep);
    for (let i = 0; i < n; i += size) {
      let wr = 1;
      let wi = 0;
      for (let k = 0; k < half; k++) {
        const evenIdx = i + k;
        const oddIdx = evenIdx + half;
        const tRe = wr * re[oddIdx] - wi * im[oddIdx];
        const tIm = wr * im[oddIdx] + wi * re[oddIdx];
        re[oddIdx] = re[evenIdx] - tRe;
        im[oddIdx] = im[evenIdx] - tIm;
        re[evenIdx] += tRe;
        im[evenIdx] += tIm;
        const nextWr = wr * wStepRe - wi * wStepIm;
        wi = wr * wStepIm + wi * wStepRe;
        wr = nextWr;
      }
    }
  }

  if (inverse) {
    for (let i = 0; i < n; i++) {
      re[i] /= n;
      im[i] /= n;
    }
  }
}

/**
 * Computes the exact N-point DFT (via Radix-2 FFT when N is a power of 2,
 * or Bluestein's Chirp-Z FFT in O(N log N) for arbitrary N such as N=1000 or N=10000).
 * Normalizes the unilateral amplitude spectrum with exact handling of DC (k=0) and Nyquist (k=N/2 for even N),
 * and coherent gain normalization for the chosen window.
 */
export function computeRadix2FFT(
  signal: number[],
  sampleRate: number,
  windowType: WindowType = 'rect'
): { freqs: number[]; mags: number[]; deltaF: number; coherentGain: number } {
  const n = signal.length;
  if (n <= 0) {
    return { freqs: [0], mags: [0], deltaF: 0, coherentGain: 1 };
  }

  const windowed = new Float64Array(n);
  let windowSum = 0;
  for (let i = 0; i < n; i++) {
    // Periodic Hann window ensures exact coherent gain S1 = N/2 and zero sidelobe leakage for on-bin tones
    const w =
      windowType === 'hann' && n > 1
        ? 0.5 * (1 - Math.cos((2 * Math.PI * i) / n))
        : 1;
    windowed[i] = signal[i] * w;
    windowSum += w;
  }

  let outRe: Float64Array;
  let outIm: Float64Array;

  if ((n & (n - 1)) === 0) {
    outRe = new Float64Array(windowed);
    outIm = new Float64Array(n);
    radix2FFTInPlace(outRe, outIm, false);
  } else {
    // Bluestein's algorithm for exact N-point DFT
    const m = nextPowerOfTwo(2 * n - 1);
    const aRe = new Float64Array(m);
    const aIm = new Float64Array(m);
    const bRe = new Float64Array(m);
    const bIm = new Float64Array(m);

    const twoN = 2 * n;
    bRe[0] = 1;
    bIm[0] = 0;
    for (let i = 0; i < n; i++) {
      const modIdx = (i * i) % twoN;
      const angle = (Math.PI * modIdx) / n;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      aRe[i] = windowed[i] * cosA;
      aIm[i] = -windowed[i] * sinA;
      if (i > 0) {
        bRe[i] = cosA;
        bIm[i] = sinA;
        bRe[m - i] = cosA;
        bIm[m - i] = sinA;
      }
    }

    radix2FFTInPlace(aRe, aIm, false);
    radix2FFTInPlace(bRe, bIm, false);

    const cRe = new Float64Array(m);
    const cIm = new Float64Array(m);
    for (let i = 0; i < m; i++) {
      cRe[i] = aRe[i] * bRe[i] - aIm[i] * bIm[i];
      cIm[i] = aRe[i] * bIm[i] + aIm[i] * bRe[i];
    }
    radix2FFTInPlace(cRe, cIm, true);

    outRe = new Float64Array(n);
    outIm = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      const modIdx = (k * k) % twoN;
      const angle = (Math.PI * modIdx) / n;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      outRe[k] = cRe[k] * cosA + cIm[k] * sinA;
      outIm[k] = cIm[k] * cosA - cRe[k] * sinA;
    }
  }

  const bins = Math.floor(n / 2);
  const freqs: number[] = new Array(bins + 1);
  const mags: number[] = new Array(bins + 1);
  const normFactor = windowSum > 0 ? windowSum : n;
  const deltaF = sampleRate / n;
  const hasExactNyquist = n % 2 === 0;

  for (let k = 0; k <= bins; k++) {
    freqs[k] = k * deltaF;
    const mag = Math.hypot(outRe[k], outIm[k]) / normFactor;
    const isDcOrNyquist = k === 0 || (hasExactNyquist && k === bins);
    mags[k] = isDcOrNyquist ? mag : 2 * mag;
  }

  return { freqs, mags, deltaF, coherentGain: normFactor / n };
}

/**
 * Corrects window scalloping loss around a spectral peak near targetFreq
 * using exact 2-bin Rife-Vincent/Grandke interpolation for Hann and Sinc interpolation for Rectangular.
 */
export function measureWindowCorrectedPeak(
  freqs: number[],
  mags: number[],
  targetFreq: number,
  windowType: WindowType
): { binFreq: number; rawAmp: number; correctedFreq: number; correctedAmp: number } {
  if (freqs.length < 2) {
    return { binFreq: freqs[0] ?? 0, rawAmp: mags[0] ?? 0, correctedFreq: freqs[0] ?? 0, correctedAmp: mags[0] ?? 0 };
  }
  const df = freqs[1] - freqs[0];
  const centerIdx = Math.max(0, Math.min(freqs.length - 1, Math.round(targetFreq / Math.max(1e-9, df))));

  // Local search +/- 2 bins for true maximum
  let p = centerIdx;
  const lo = Math.max(0, centerIdx - 2);
  const hi = Math.min(freqs.length - 1, centerIdx + 2);
  for (let i = lo; i <= hi; i++) {
    if (mags[i] > mags[p]) p = i;
  }

  const rawAmp = mags[p];
  const binFreq = freqs[p];

  if (p === 0 || p >= freqs.length - 1 || rawAmp < 1e-12) {
    return { binFreq, rawAmp, correctedFreq: binFreq, correctedAmp: rawAmp };
  }

  const dir = mags[p + 1] >= mags[p - 1] ? 1 : -1;
  const neighbor = mags[p + dir];
  const alpha = neighbor / rawAmp;

  let delta = 0;
  let scallopGain = 1;

  if (windowType === 'hann') {
    delta = Math.max(0, Math.min(0.5, (2 * alpha - 1) / (alpha + 1)));
    scallopGain =
      delta < 1e-5
        ? 1
        : Math.sin(Math.PI * delta) / (Math.PI * delta * (1 - delta * delta));
  } else {
    delta = Math.max(0, Math.min(0.5, alpha / (1 + alpha)));
    scallopGain = delta < 1e-5 ? 1 : Math.sin(Math.PI * delta) / (Math.PI * delta);
  }

  return {
    binFreq,
    rawAmp,
    correctedFreq: binFreq + dir * delta * df,
    correctedAmp: rawAmp / Math.max(0.2, scallopGain),
  };
}

function foldFrequency(f: number, fe: number): number {
  if (fe <= 0) return f;
  const k = Math.round(f / fe);
  return Math.abs(f - k * fe);
}

const TRUNCATION_RANK: Record<Exclude<WaveformType, 'formula'>, number> = {
  sine: 1,
  triangle: 9,
  square: 15,
  sawtooth: 12,
};

export function getTheoreticalHarmonicAmp(
  waveform: Exclude<WaveformType, 'formula'>,
  k: number,
  amplitude: number
): number {
  if (k <= 0) return 0;
  switch (waveform) {
    case 'sine':
      return k === 1 ? Math.abs(amplitude) : 0;
    case 'square':
      return k % 2 === 1 ? (4 * Math.abs(amplitude)) / (Math.PI * k) : 0;
    case 'triangle':
      return k % 2 === 1 ? (8 * Math.abs(amplitude)) / (Math.PI * Math.PI * k * k) : 0;
    case 'sawtooth':
      return (2 * Math.abs(amplitude)) / (Math.PI * k);
  }
}

function extractBasebandTonesForTypical(
  waveform: Exclude<WaveformType, 'formula'>,
  f0: number,
  amplitude: number,
  dcOffset: number
): SpectralTone[] {
  const tones: SpectralTone[] = [];
  if (Math.abs(dcOffset) > 1e-6) {
    tones.push({ freq: 0, amp: Math.abs(dcOffset) });
  }
  const maxRank = TRUNCATION_RANK[waveform];
  for (let k = 1; k <= maxRank; k++) {
    const a = getTheoreticalHarmonicAmp(waveform, k, amplitude);
    if (a > 1e-5) {
      tones.push({ freq: k * f0, amp: a });
    }
  }
  return tones;
}

function detectTonesFromFFT(
  freqs: number[],
  mags: number[],
  windowType: WindowType,
  thresholdRatio = 0.02
): SpectralTone[] {
  let maxMag = 0;
  for (let i = 0; i < mags.length; i++) {
    if (mags[i] > maxMag) maxMag = mags[i];
  }
  if (maxMag < 1e-6) return [];

  const minPeak = maxMag * thresholdRatio;
  const rawPeaks: SpectralTone[] = [];

  for (let i = 0; i < mags.length; i++) {
    const prev = i > 0 ? mags[i - 1] : -1;
    const next = i < mags.length - 1 ? mags[i + 1] : -1;
    if (mags[i] >= minPeak && mags[i] >= prev && mags[i] >= next) {
      if (i === 0) {
        rawPeaks.push({ freq: 0, amp: mags[0] });
      } else {
        const measured = measureWindowCorrectedPeak(freqs, mags, freqs[i], windowType);
        rawPeaks.push({
          freq: Math.round(measured.correctedFreq * 10) / 10,
          amp: measured.correctedAmp,
        });
      }
    }
  }

  const df = freqs.length > 1 ? freqs[1] - freqs[0] : 1;
  const merged: SpectralTone[] = [];
  for (const p of rawPeaks) {
    const mergeTol = Math.max(df * 2.5, p.freq * 0.015);
    const existing = merged.find((m) => Math.abs(m.freq - p.freq) < mergeTol);
    if (existing) {
      if (p.amp > existing.amp) {
        existing.freq = p.freq;
        existing.amp = p.amp;
      }
    } else {
      merged.push({ ...p });
    }
  }

  return merged.sort((a, b) => a.freq - b.freq).slice(0, 20);
}

export function runSamplingSimulation(config: SamplingSimulationConfig): SamplingSimulationResult {
  const {
    waveform,
    f0,
    amplitude,
    dcOffset,
    formula,
    fe,
    sampleCount,
    windowType,
    antiAliasingEnabled,
    timeOffsetSec = 0,
  } = config;

  let evalFn: (t: number) => number;
  let formulaError: string | null = null;

  if (waveform === 'formula') {
    const parsed = parseMathExpression(formula);
    if (parsed.fn) {
      evalFn = parsed.fn;
    } else {
      formulaError = parsed.error;
      evalFn = (t) => evaluateTypicalWave('sine', t, f0, amplitude, dcOffset);
    }
  } else {
    evalFn = (t) => evaluateTypicalWave(waveform, t, f0, amplitude, dcOffset);
  }

  // High-resolution spectral discovery for custom formulas
  const roughHighSpan = waveform === 'formula' ? Math.max(80000, fe * 4) : Math.max(f0 * 32, fe * 2.5, 4000);
  const fRef = Math.min(200000, Math.max(40000, roughHighSpan));

  let basebandTones: SpectralTone[];
  let refFft: { freqs: number[]; mags: number[] };

  if (waveform === 'formula') {
    const refDiscoverN = 8192;
    const discoverSig = new Array<number>(refDiscoverN);
    for (let i = 0; i < refDiscoverN; i++) {
      discoverSig[i] = evalFn(i / fRef);
    }
    refFft = computeRadix2FFT(discoverSig, fRef, 'hann');
    basebandTones = detectTonesFromFFT(refFft.freqs, refFft.mags, 'hann', 0.02);

    // If all detected frequencies are low (< 1500 Hz), refine with high-resolution low-freq FFT
    const maxFound = basebandTones.reduce((mx, t) => Math.max(mx, t.freq), 0);
    if (maxFound < 1500) {
      const fLowRef = 8000;
      const lowSig = new Array<number>(refDiscoverN);
      for (let i = 0; i < refDiscoverN; i++) {
        lowSig[i] = evalFn(i / fLowRef);
      }
      const lowFft = computeRadix2FFT(lowSig, fLowRef, 'hann');
      const lowTones = detectTonesFromFFT(lowFft.freqs, lowFft.mags, 'hann', 0.02);
      if (lowTones.length > 0) {
        basebandTones = lowTones;
        refFft = lowFft;
      }
    }
  } else {
    const refDiscoverN = 4096;
    const discoverSig = new Array<number>(refDiscoverN);
    for (let i = 0; i < refDiscoverN; i++) {
      discoverSig[i] = evalFn(i / fRef);
    }
    refFft = computeRadix2FFT(discoverSig, fRef, 'hann');
    basebandTones = extractBasebandTonesForTypical(waveform, f0, amplitude, dcOffset);
  }

  const maxHarmonicRank = waveform === 'formula' ? basebandTones.length : TRUNCATION_RANK[waveform];
  const fMax =
    waveform === 'formula'
      ? basebandTones.reduce((mx, t) => Math.max(mx, t.freq), 0)
      : waveform === 'sine'
        ? f0
        : Math.max(f0, basebandTones[basebandTones.length - 1]?.freq ?? f0);

  const fMaxInfo: FMaxTruncationInfo = {
    isTruncated: waveform === 'square' || waveform === 'triangle' || waveform === 'sawtooth',
    maxHarmonicRank,
    fMaxHz: fMax,
  };

  const effectiveTones = antiAliasingEnabled
    ? basebandTones.filter((t) => t.freq <= fe / 2 + 1e-6)
    : basebandTones;

  const shannonLimitFe = 2 * fMax;

  let shannonStatus: ShannonStatus = 'respected';
  if (fMax > 0) {
    const tol = Math.max(0.5, 0.001 * shannonLimitFe);
    if (Math.abs(fe - shannonLimitFe) <= tol) {
      shannonStatus = 'limit';
    } else if (fe < shannonLimitFe - tol) {
      shannonStatus = 'aliasing';
    }
  }

  const baseLowestFreq =
    waveform === 'formula'
      ? basebandTones.find((t) => t.freq > 0)?.freq ?? 1000
      : Math.max(1, f0);
  const cyclesVisible = waveform === 'formula' ? 5 : 4;
  const rawTimeWindowSec = Math.min(0.5, Math.max(0.002, cyclesVisible / baseLowestFreq));
  const timeWindowSec = snapNiceTimeWindowSec(rawTimeWindowSec);

  const refPoints = 320;
  const tRef = new Array<number>(refPoints);
  const xAnalog = new Array<number>(refPoints);
  for (let i = 0; i < refPoints; i++) {
    const t = (i / (refPoints - 1)) * timeWindowSec;
    tRef[i] = t;
    xAnalog[i] = evalFn(t + timeOffsetSec);
  }

  let xAntiAliased = [...xAnalog];
  if (antiAliasingEnabled) {
    const nBrick = 512;
    const fsBrick = (nBrick - 1) / timeWindowSec;
    const tmpRe = new Float64Array(nBrick);
    const tmpIm = new Float64Array(nBrick);
    for (let i = 0; i < nBrick; i++) {
      tmpRe[i] = evalFn((i / (nBrick - 1)) * timeWindowSec + timeOffsetSec);
    }
    const filteredRef = brickWallLowPass(tmpRe, tmpIm, fsBrick, fe / 2);
    xAntiAliased = tRef.map((_, idx) => {
      const mapped = Math.min(nBrick - 1, Math.round((idx / (refPoints - 1)) * (nBrick - 1)));
      return filteredRef[mapped];
    });
  }

  const activeContinuousFn = (t: number): number => {
    if (!antiAliasingEnabled) return evalFn(t + timeOffsetSec);
    const pos = Math.max(0, Math.min(refPoints - 1, (t / timeWindowSec) * (refPoints - 1)));
    const i0 = Math.floor(pos);
    const i1 = Math.min(refPoints - 1, i0 + 1);
    const frac = pos - i0;
    return xAntiAliased[i0] * (1 - frac) + xAntiAliased[i1] * frac;
  };

  const dt = 1 / Math.max(1, fe);
  const maxVisibleSamples = Math.min(180, Math.floor(timeWindowSec / dt) + 1);
  const tSampled: number[] = [];
  const xSampled: number[] = [];
  for (let n = 0; n < maxVisibleSamples; n++) {
    const tn = n * dt;
    if (tn <= timeWindowSec + 1e-12) {
      tSampled.push(tn);
      xSampled.push(activeContinuousFn(tn));
    }
  }

  const fullN = Math.max(64, Math.min(16384, Math.round(sampleCount)));
  const fullSampled = new Array<number>(fullN);
  for (let n = 0; n < fullN; n++) {
    const tn = n / fe;
    if (!antiAliasingEnabled) {
      fullSampled[n] = evalFn(tn);
    } else {
      fullSampled[n] = evaluateAntiAliasedSample(
        waveform,
        f0,
        amplitude,
        dcOffset,
        evalFn,
        fe,
        tn,
        basebandTones
      );
    }
  }

  const sampledFft = computeRadix2FFT(fullSampled, fe, windowType);

  const xReconstructed = tRef.map((t) => {
    let sum = 0;
    const pad = 10;
    const totalN = Math.ceil(timeWindowSec * fe) + pad;
    for (let n = -pad; n <= totalN; n++) {
      const tn = n / fe;
      const val = antiAliasingEnabled
        ? evaluateAntiAliasedSample(
            waveform,
            f0,
            amplitude,
            dcOffset,
            evalFn,
            fe,
            tn + timeOffsetSec,
            basebandTones
          )
        : evalFn(tn + timeOffsetSec);
      const u = (t - tn) * fe;
      const sincVal = Math.abs(u) < 1e-7 ? 1 : Math.sin(Math.PI * u) / (Math.PI * u);
      sum += val * sincVal;
    }
    return sum;
  });

  // Compute aliased tones and complete periodic spectral replicas across [-2.5*Fe, +2.5*Fe]
  const aliasedTones: { sourceFreq: number; apparentFreq: number; amp: number }[] = [];
  const tonesForReplication = antiAliasingEnabled ? effectiveTones : basebandTones;

  if (!antiAliasingEnabled) {
    for (const tone of basebandTones) {
      if (tone.freq > fe / 2 + 1e-6) {
        const app = foldFrequency(tone.freq, fe);
        aliasedTones.push({
          sourceFreq: tone.freq,
          apparentFreq: Math.round(app * 10) / 10,
          amp: tone.amp,
        });
      }
    }
  }

  const replicas: ReplicaComponent[] = [];
  const halfSpan = 2.5 * fe;
  const maxToneFreq = tonesForReplication.reduce((mx, t) => Math.max(mx, t.freq), 0);
  const kBound = Math.min(30, Math.ceil((halfSpan + maxToneFreq) / Math.max(1, fe)) + 1);

  for (let k = -kBound; k <= kBound; k++) {
    for (const tone of tonesForReplication) {
      if (tone.freq === 0) {
        const fPos = k * fe;
        if (Math.abs(fPos) <= halfSpan + 1e-6) {
          replicas.push({
            freq: fPos,
            amp: tone.amp,
            k,
            sourceFreq: 0,
            isAliased: false,
            inBaseband: Math.abs(fPos) <= fe / 2 + 1e-6,
          });
        }
      } else {
        for (const sign of [-1, 1]) {
          const fPos = k * fe + sign * tone.freq;
          if (Math.abs(fPos) <= halfSpan + 1e-6) {
            const inBaseband = Math.abs(fPos) <= fe / 2 + 1e-6;
            const isAliased = inBaseband && k !== 0;
            replicas.push({
              freq: fPos,
              amp: tone.amp * 0.5,
              k,
              sourceFreq: tone.freq,
              isAliased,
              inBaseband,
            });
          }
        }
      }
    }
  }

  const pPoints = 601;
  const periodicFreqs = new Array<number>(pPoints);
  const periodicOriginalMag = new Array<number>(pPoints).fill(0);
  const periodicSampledMag = new Array<number>(pPoints).fill(0);

  const sigma = Math.max(fe * 0.007, 10);
  for (let i = 0; i < pPoints; i++) {
    const f = -halfSpan + (i / (pPoints - 1)) * (2 * halfSpan);
    periodicFreqs[i] = f;

    for (const tone of basebandTones) {
      if (tone.freq === 0) {
        const d = f / sigma;
        periodicOriginalMag[i] += tone.amp * Math.exp(-0.5 * d * d);
      } else {
        const dp = (f - tone.freq) / sigma;
        const dm = (f + tone.freq) / sigma;
        periodicOriginalMag[i] +=
          0.5 * tone.amp * (Math.exp(-0.5 * dp * dp) + Math.exp(-0.5 * dm * dm));
      }
    }

    for (const rep of replicas) {
      const d = (f - rep.freq) / sigma;
      periodicSampledMag[i] += rep.amp * Math.exp(-0.5 * d * d);
    }
  }

  return {
    formulaError,
    timeWindowSec,
    tRef,
    xAnalog,
    xAntiAliased,
    xReconstructed,
    tSampled,
    xSampled,
    fMax,
    fMaxInfo,
    shannonLimitFe,
    shannonStatus:
      antiAliasingEnabled && effectiveTones.length < basebandTones.length
        ? 'respected'
        : shannonStatus,
    deltaF: sampledFft.deltaF,
    basebandTones,
    aliasedTones,
    replicas,
    unilateralFreqs: sampledFft.freqs,
    unilateralOriginalMag: refFft.mags,
    unilateralSampledMag: sampledFft.mags,
    periodicFreqs,
    periodicOriginalMag,
    periodicSampledMag,
  };
}

export function snapNiceTimeWindowSec(rawSec: number): number {
  const rawMs = rawSec * 1000;
  const niceMsChoices = [
    2, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100, 120, 150, 200, 250, 300, 400, 500, 600, 800, 1000,
  ];
  for (const choice of niceMsChoices) {
    if (choice >= rawMs * 0.92) {
      return choice / 1000;
    }
  }
  return Math.max(0.002, Math.round(rawMs) / 1000);
}

function brickWallLowPass(
  reIn: Float64Array,
  imIn: Float64Array,
  fs: number,
  fc: number
): number[] {
  const n = reIn.length;
  const re = new Float64Array(reIn);
  const im = new Float64Array(imIn);

  radix2FFTInPlace(re, im, false);
  for (let k = 0; k < n; k++) {
    const f = k <= n / 2 ? (k * fs) / n : ((n - k) * fs) / n;
    if (f > fc) {
      re[k] = 0;
      im[k] = 0;
    }
  }
  radix2FFTInPlace(re, im, true);

  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    out[i] = re[i];
  }
  return out;
}

function evaluateAntiAliasedSample(
  waveform: WaveformType,
  f0: number,
  amplitude: number,
  dcOffset: number,
  evalFn: (t: number) => number,
  fe: number,
  t: number,
  basebandTones: SpectralTone[]
): number {
  const fc = fe / 2;
  if (waveform === 'sine') {
    return f0 <= fc ? evaluateTypicalWave('sine', t, f0, amplitude, dcOffset) : dcOffset;
  }
  if (waveform === 'square') {
    let sum = dcOffset;
    for (let k = 1; k <= 25; k += 2) {
      if (k * f0 <= fc) {
        sum += ((4 * amplitude) / (Math.PI * k)) * Math.sin(2 * Math.PI * k * f0 * t);
      }
    }
    return sum;
  }
  if (waveform === 'triangle') {
    let sum = dcOffset;
    for (let k = 1; k <= 25; k += 2) {
      if (k * f0 <= fc) {
        const sign = ((k - 1) / 2) % 2 === 0 ? 1 : -1;
        sum +=
          sign * ((8 * amplitude) / (Math.PI * Math.PI * k * k)) * Math.sin(2 * Math.PI * k * f0 * t);
      }
    }
    return sum;
  }
  if (waveform === 'sawtooth') {
    let sum = dcOffset;
    for (let k = 1; k <= 25; k++) {
      if (k * f0 <= fc) {
        sum -= ((2 * amplitude) / (Math.PI * k)) * Math.sin(2 * Math.PI * k * f0 * t);
      }
    }
    return sum;
  }

  if (basebandTones.length > 0) {
    let sum = 0;
    const taps = 24;
    const osr = 3;
    for (let m = -taps; m <= taps; m++) {
      const tau = m / (fe * osr);
      const u = 2 * fc * tau;
      const sinc = Math.abs(u) < 1e-7 ? 1 : Math.sin(Math.PI * u) / (Math.PI * u);
      const win = 0.5 * (1 + Math.cos((Math.PI * m) / (taps + 1)));
      sum += evalFn(t - tau) * sinc * win * ((2 * fc) / (fe * osr));
    }
    return sum;
  }
  return evalFn(t);
}

// ---------- Resampling Simulation (Digital -> Digital) ----------

export type ResamplingSourceType = 'x3' | 'twoTone' | 'sine' | 'square' | 'triangle';

export interface ResamplingConfig {
  sourceType: ResamplingSourceType;
  f0: number;
  feInit: number;
  feFinal: number;
  sampleCountInit: number;
}

export interface ResamplingResult {
  mode: 'downsampling' | 'upsampling' | 'identity';
  durationSec: number;
  tInit: number[];
  xInit: number[];
  tFinal: number[];
  xNoFilter: number[];
  xWithFilter: number[];
  freqsInit: number[];
  magInit: number[];
  freqsFinal: number[];
  magNoFilter: number[];
  magWithFilter: number[];
  aliasedComponents: { sourceFreq: number; apparentFreq: number; amp: number }[];
  imageComponents: { sourceFreq: number; imageFreq: number }[];
  antiAliasingRequired: boolean;
}

function zeroPhaseButterworth4(samples: number[], fs: number, fc: number): number[] {
  if (fc >= fs * 0.495) return [...samples];
  const stages = designAnalogFilterStages('butterworth', 4);
  const forward1 = applyIIRStages(samples, fs, fc, stages, 1);
  const reversed = [...forward1].reverse();
  const backward1 = applyIIRStages(reversed, fs, fc, stages, 1);
  return backward1.reverse();
}

function sincInterpolateAtTime(
  samples: number[],
  fs: number,
  t: number,
  fcBandwidth?: number
): number {
  const bw = fcBandwidth ?? fs / 2;
  const centerIdx = t * fs;
  const halfSupport = 24;
  const iStart = Math.max(0, Math.floor(centerIdx) - halfSupport);
  const iEnd = Math.min(samples.length - 1, Math.ceil(centerIdx) + halfSupport);
  let sum = 0;
  for (let n = iStart; n <= iEnd; n++) {
    const dt = t - n / fs;
    const u = 2 * bw * dt;
    const sinc = Math.abs(u) < 1e-7 ? 1 : Math.sin(Math.PI * u) / (Math.PI * u);
    const dist = Math.abs(n - centerIdx);
    const win =
      dist >= halfSupport ? 0 : 0.5 * (1 + Math.cos((Math.PI * dist) / halfSupport));
    sum += samples[n] * sinc * win * ((2 * bw) / fs);
  }
  return sum;
}

export function runResamplingSimulation(config: ResamplingConfig): ResamplingResult {
  const { sourceType, f0, feInit, feFinal, sampleCountInit } = config;
  const nInit = Math.max(128, Math.min(4096, Math.round(sampleCountInit)));
  const durationSec = nInit / feInit;

  const evalSource = (t: number): number => {
    switch (sourceType) {
      case 'x3':
        return (
          Math.cos(2 * Math.PI * 1000 * t) +
          2 * Math.cos(2 * Math.PI * 2000 * t) +
          5 * Math.cos(2 * Math.PI * 8000 * t)
        );
      case 'twoTone':
        return Math.cos(2 * Math.PI * 1000 * t) + 2 * Math.cos(2 * Math.PI * 4000 * t);
      case 'sine':
        return evaluateTypicalWave('sine', t, f0, 1, 0);
      case 'square':
        return evaluateTypicalWave('square', t, f0, 1, 0);
      case 'triangle':
        return evaluateTypicalWave('triangle', t, f0, 1, 0);
    }
  };

  const sourceTones: SpectralTone[] =
    sourceType === 'x3'
      ? [
          { freq: 1000, amp: 1 },
          { freq: 2000, amp: 2 },
          { freq: 8000, amp: 5 },
        ]
      : sourceType === 'twoTone'
        ? [
            { freq: 1000, amp: 1 },
            { freq: 4000, amp: 2 },
          ]
        : extractBasebandTonesForTypical(sourceType, f0, 1, 0);

  const capturedTones = sourceTones.filter((t) => t.freq <= feInit / 2 + 1e-6);

  const tInit = new Array<number>(nInit);
  const xInit = new Array<number>(nInit);
  for (let n = 0; n < nInit; n++) {
    const tn = n / feInit;
    tInit[n] = tn;
    xInit[n] = evalSource(tn);
  }

  const mode: ResamplingResult['mode'] =
    feFinal < feInit ? 'downsampling' : feFinal > feInit ? 'upsampling' : 'identity';

  const nFinal = Math.max(32, Math.min(8192, Math.round(durationSec * feFinal)));
  const tFinal = new Array<number>(nFinal);
  const xNoFilter = new Array<number>(nFinal);
  const xWithFilter = new Array<number>(nFinal);

  if (mode === 'downsampling') {
    const cutoff = 0.48 * feFinal;
    const xInitFiltered = zeroPhaseButterworth4(xInit, feInit, cutoff);

    for (let m = 0; m < nFinal; m++) {
      const tm = m / feFinal;
      tFinal[m] = tm;
      xNoFilter[m] = sincInterpolateAtTime(xInit, feInit, tm, feInit / 2);
      xWithFilter[m] = sincInterpolateAtTime(xInitFiltered, feInit, tm, feInit / 2);
    }
  } else if (mode === 'upsampling') {
    for (let m = 0; m < nFinal; m++) {
      const tm = m / feFinal;
      tFinal[m] = tm;
      const nearestPrevIdx = Math.min(nInit - 1, Math.max(0, Math.floor(tm * feInit + 1e-9)));
      xNoFilter[m] = xInit[nearestPrevIdx];
      xWithFilter[m] = sincInterpolateAtTime(xInit, feInit, tm, feInit / 2);
    }
  } else {
    for (let m = 0; m < nFinal; m++) {
      tFinal[m] = tInit[m] ?? m / feFinal;
      xNoFilter[m] = xInit[m] ?? 0;
      xWithFilter[m] = xInit[m] ?? 0;
    }
  }

  const fftInit = computeRadix2FFT(xInit, feInit, 'hann');
  const fftNoFilter = computeRadix2FFT(xNoFilter, feFinal, 'hann');
  const fftWithFilter = computeRadix2FFT(xWithFilter, feFinal, 'hann');

  const aliasedComponents: { sourceFreq: number; apparentFreq: number; amp: number }[] = [];
  if (mode === 'downsampling') {
    for (const tone of capturedTones) {
      if (tone.freq > feFinal / 2 + 1e-6) {
        aliasedComponents.push({
          sourceFreq: tone.freq,
          apparentFreq: Math.round(foldFrequency(tone.freq, feFinal) * 10) / 10,
          amp: tone.amp,
        });
      }
    }
  }

  const imageComponents: { sourceFreq: number; imageFreq: number }[] = [];
  if (mode === 'upsampling') {
    const kMax = Math.ceil((feFinal / 2 + feInit) / feInit);
    for (const tone of capturedTones) {
      if (tone.freq === 0) continue;
      for (let k = 1; k <= kMax; k++) {
        for (const sgn of [-1, 1]) {
          const fImg = k * feInit + sgn * tone.freq;
          if (fImg > feInit / 2 && fImg <= feFinal / 2) {
            imageComponents.push({ sourceFreq: tone.freq, imageFreq: Math.round(fImg) });
          }
        }
      }
    }
  }

  return {
    mode,
    durationSec,
    tInit,
    xInit,
    tFinal,
    xNoFilter,
    xWithFilter,
    freqsInit: fftInit.freqs,
    magInit: fftInit.mags,
    freqsFinal: fftWithFilter.freqs,
    magNoFilter: fftNoFilter.mags,
    magWithFilter: fftWithFilter.mags,
    aliasedComponents,
    imageComponents: imageComponents.slice(0, 8),
    antiAliasingRequired: mode === 'downsampling',
  };
}

// ---------- Fourier Synthesis (TP 2 Part 2) ----------

export interface HarmonicTerm {
  k: number;
  amp: number;
  phaseDeg: number;
}

export interface FourierSynthesisConfig {
  f0: number;
  fs: number;
  targetWave: 'sine' | 'square' | 'sawtooth' | 'triangle' | 'voice' | 'custom';
  harmonics: HarmonicTerm[];
  voiceTargetSamples?: number[];
  voiceSampleRate?: number;
}

export interface FourierSynthesisResult {
  t: number[];
  synthesized: number[];
  idealTarget: number[];
  freqs: number[];
  mags: number[];
  rmsError: number;
  nonZeroCount: number;
  maxActiveRank: number;
}

export function getHarmonicTemplate(
  wave: 'sine' | 'square' | 'sawtooth' | 'triangle',
  amplitude = 1,
  maxRank = 50
): HarmonicTerm[] {
  const list: HarmonicTerm[] = [];
  for (let k = 1; k <= maxRank; k++) {
    if (wave === 'sine') {
      list.push({ k, amp: k === 1 ? amplitude : 0, phaseDeg: 0 });
    } else if (wave === 'square') {
      const amp = k % 2 === 1 ? (4 * amplitude) / (Math.PI * k) : 0;
      list.push({ k, amp: Number(amp.toFixed(5)), phaseDeg: 0 });
    } else if (wave === 'sawtooth') {
      const amp = (2 * amplitude) / (Math.PI * k);
      list.push({ k, amp: Number(amp.toFixed(5)), phaseDeg: 180 });
    } else {
      const amp = k % 2 === 1 ? (8 * amplitude) / (Math.PI * Math.PI * k * k) : 0;
      const phaseDeg = k % 4 === 3 ? 180 : 0;
      list.push({ k, amp: Number(amp.toFixed(5)), phaseDeg });
    }
  }
  return list;
}

function samplePeriodicVoiceTarget(
  samples: number[] | undefined,
  sampleRate: number | undefined,
  t: number
): number {
  if (!samples || samples.length < 2) return 0;
  const sr = sampleRate && sampleRate > 0 ? sampleRate : 16000;
  const totalDur = samples.length / sr;
  const wrappedT = ((t % totalDur) + totalDur) % totalDur;
  const idxFloat = wrappedT * sr;
  const i0 = Math.floor(idxFloat) % samples.length;
  const i1 = (i0 + 1) % samples.length;
  const frac = idxFloat - Math.floor(idxFloat);
  return samples[i0] * (1 - frac) + samples[i1] * frac;
}

export function computeFourierSynthesis(config: FourierSynthesisConfig): FourierSynthesisResult {
  const { f0, fs, targetWave, harmonics, voiceTargetSamples, voiceSampleRate } = config;
  const rawDuration = Math.min(1.0, Math.max(0.02, 5 / Math.max(1, f0)));
  const duration = snapNiceTimeWindowSec(rawDuration);
  const displayN = 600;
  const t = new Array<number>(displayN);
  const synthesized = new Array<number>(displayN);
  const idealTarget = new Array<number>(displayN);

  const nonZeroHarmonics = harmonics.filter((h) => Math.abs(h.amp) > 1e-5);
  const nonZeroCount = nonZeroHarmonics.length;
  const maxActiveRank = nonZeroHarmonics.reduce((mx, h) => Math.max(mx, h.k), 0);

  for (let i = 0; i < displayN; i++) {
    const ti = (i / (displayN - 1)) * duration;
    t[i] = ti;
    let sum = 0;
    for (const h of nonZeroHarmonics) {
      const rad = (h.phaseDeg * Math.PI) / 180;
      sum += h.amp * Math.sin(2 * Math.PI * h.k * f0 * ti + rad);
    }
    synthesized[i] = sum;
    if (targetWave === 'custom') {
      idealTarget[i] = sum;
    } else if (targetWave === 'voice') {
      idealTarget[i] =
        voiceTargetSamples && voiceTargetSamples.length > 1
          ? samplePeriodicVoiceTarget(voiceTargetSamples, voiceSampleRate, ti)
          : sum;
    } else {
      idealTarget[i] = evaluateTypicalWave(targetWave, ti, f0, 1, 0);
    }
  }

  const rmseN = 2048;
  const rmseDur = 2 / Math.max(1, f0);
  let sqErr = 0;
  for (let i = 0; i < rmseN; i++) {
    const ti = (i / rmseN) * rmseDur;
    let sum = 0;
    for (const h of nonZeroHarmonics) {
      const rad = (h.phaseDeg * Math.PI) / 180;
      sum += h.amp * Math.sin(2 * Math.PI * h.k * f0 * ti + rad);
    }
    const targetVal =
      targetWave === 'custom'
        ? sum
        : targetWave === 'voice'
          ? voiceTargetSamples && voiceTargetSamples.length > 1
            ? samplePeriodicVoiceTarget(voiceTargetSamples, voiceSampleRate, ti)
            : sum
          : evaluateTypicalWave(targetWave, ti, f0, 1, 0);
    const d = sum - targetVal;
    sqErr += d * d;
  }
  const rmsError = Math.sqrt(sqErr / rmseN);

  const mult = Math.max(1, Math.ceil(2000 / Math.max(1, fs)));
  const fftN = Math.round(fs * mult);
  const fftSig = new Array<number>(fftN);
  for (let i = 0; i < fftN; i++) {
    const ti = i / fs;
    let sum = 0;
    for (const h of nonZeroHarmonics) {
      const rad = (h.phaseDeg * Math.PI) / 180;
      sum += h.amp * Math.sin(2 * Math.PI * h.k * f0 * ti + rad);
    }
    fftSig[i] = sum;
  }
  const fft = computeRadix2FFT(fftSig, fs, 'hann');

  return {
    t,
    synthesized,
    idealTarget,
    freqs: fft.freqs,
    mags: fft.mags,
    rmsError,
    nonZeroCount,
    maxActiveRank,
  };
}

// ---------- Low-Pass Filter (TP 2 Part 3: Multi-Family Real & Ideal LPF, Order 1..10) ----------

export type LpfFilterFamily = 'butterworth' | 'chebyshev1' | 'bessel' | 'elliptic';
export type LpfFilterMode = 'real' | 'ideal';

export interface LowPassFilterConfig {
  waveform: Exclude<WaveformType, 'formula'>;
  f0: number;
  amplitude: number;
  fs: number;
  fc: number;
  order: number;
  filterType?: LpfFilterFamily;
  filterMode?: LpfFilterMode;
}

export interface LowPassFilterResult {
  t: number[];
  inputTime: number[];
  outputTime: number[];
  freqs: number[];
  inputMag: number[];
  outputMag: number[];
  filterGain: number[];
  outputRmsRatio: number;
  fundamentalGainDb: number;
}

interface AnalogStage {
  kind: 'first' | 'biquad';
  // First-order pole s = sigma (<0)
  sigma: number;
  // Biquad conjugate poles sigma +/- j*omega
  omega?: number;
  // Optional j*w-axis conjugate zeros +/- j*wz
  wz?: number;
}

interface Complex {
  re: number;
  im: number;
}

function cAdd(a: Complex, b: Complex): Complex {
  return { re: a.re + b.re, im: a.im + b.im };
}
function cSub(a: Complex, b: Complex): Complex {
  return { re: a.re - b.re, im: a.im - b.im };
}
function cMul(a: Complex, b: Complex): Complex {
  return { re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re };
}
function cDiv(a: Complex, b: Complex): Complex {
  const den = Math.max(1e-30, b.re * b.re + b.im * b.im);
  return { re: (a.re * b.re + a.im * b.im) / den, im: (a.im * b.re - a.re * b.im) / den };
}

function computeReverseBesselCoeffs(n: number): number[] {
  // Coefficients a_k for B_n(s) = sum_{k=0..n} a_k s^k, with a_n = 1
  const coeffs = new Array<number>(n + 1).fill(0);
  const fact = (m: number): number => {
    let r = 1;
    for (let i = 2; i <= m; i++) r *= i;
    return r;
  };
  for (let k = 0; k <= n; k++) {
    coeffs[k] = fact(2 * n - k) / (Math.pow(2, n - k) * fact(k) * fact(n - k));
  }
  return coeffs;
}

function solveBesselRoots(n: number): Complex[] {
  const coeffs = computeReverseBesselCoeffs(n);
  // Normalize monic: highest power s^n has coeff[n] = 1
  const roots: Complex[] = [];
  for (let k = 0; k < n; k++) {
    const angle = Math.PI * (0.6 + (0.8 * k) / Math.max(1, n - 1));
    const r = n + 0.5;
    roots.push({ re: r * Math.cos(angle), im: r * Math.sin(angle) });
  }
  for (let iter = 0; iter < 80; iter++) {
    for (let i = 0; i < n; i++) {
      const z = roots[i];
      // Evaluate P(z) and P'(z)
      let p: Complex = { re: coeffs[n], im: 0 };
      let dp: Complex = { re: 0, im: 0 };
      for (let k = n - 1; k >= 0; k--) {
        dp = cAdd(cMul(dp, z), p);
        p = cAdd(cMul(p, z), { re: coeffs[k], im: 0 });
      }
      let sumInv: Complex = { re: 0, im: 0 };
      for (let j = 0; j < n; j++) {
        if (i !== j) {
          sumInv = cAdd(sumInv, cDiv({ re: 1, im: 0 }, cSub(z, roots[j])));
        }
      }
      const denom = cSub(cDiv(dp, p), sumInv);
      const delta = cDiv({ re: 1, im: 0 }, denom);
      roots[i] = cSub(z, delta);
    }
  }

  // Normalize so -3 dB point matches w = 1 rad/s
  const magAtW = (w: number): number => {
    let prod = 1;
    for (const r of roots) {
      const magRoot = Math.hypot(r.re, r.im);
      const magDen = Math.hypot(-r.re, w - r.im);
      prod *= magRoot / Math.max(1e-12, magDen);
    }
    return prod;
  };
  let lo = 0.5;
  let hi = 5.0;
  for (let b = 0; b < 50; b++) {
    const mid = 0.5 * (lo + hi);
    if (magAtW(mid) > Math.SQRT1_2) lo = mid;
    else hi = mid;
  }
  const w3db = 0.5 * (lo + hi);
  return roots.map((r) => ({ re: r.re / w3db, im: r.im / w3db }));
}

// Jacobi Elliptic AGM helpers for arbitrary-order Cauer/Elliptic LPF
function agmLanden(k: number): number[] {
  const ks: number[] = [k];
  let curr = k;
  for (let i = 0; i < 12; i++) {
    const kp = Math.sqrt(Math.max(0, 1 - curr * curr));
    curr = (1 - kp) / (1 + kp);
    ks.push(curr);
    if (curr < 1e-14) break;
  }
  return ks;
}

function jacobiCdComplex(u: Complex, k: number): Complex {
  const ks = agmLanden(k);
  // Start with cos(u * pi/2) approximation at smallest modular k
  let w: Complex = {
    re: Math.cos((u.re * Math.PI) / 2) * Math.cosh((u.im * Math.PI) / 2),
    im: -Math.sin((u.re * Math.PI) / 2) * Math.sinh((u.im * Math.PI) / 2),
  };
  for (let i = ks.length - 1; i >= 1; i--) {
    const kn = ks[i];
    const num = cMul({ re: 1 + kn, im: 0 }, w);
    const den = cAdd({ re: 1, im: 0 }, cMul({ re: kn, im: 0 }, cMul(w, w)));
    w = cDiv(num, den);
  }
  return w;
}

function completeEllipticK(k: number): number {
  let a = 1;
  let b = Math.sqrt(Math.max(1e-16, 1 - k * k));
  for (let i = 0; i < 20; i++) {
    const an = 0.5 * (a + b);
    const bn = Math.sqrt(a * b);
    a = an;
    b = bn;
    if (Math.abs(a - b) < 1e-14) break;
  }
  return Math.PI / (2 * a);
}

function incompleteEllipticF(phi: number, k: number): number {
  const m = k * k;
  const steps = 48;
  const h = phi / steps;
  let sum = 1 / Math.sqrt(1) + 1 / Math.sqrt(Math.max(1e-16, 1 - m * Math.sin(phi) * Math.sin(phi)));
  for (let i = 1; i < steps; i++) {
    const theta = i * h;
    const s = Math.sin(theta);
    const val = 1 / Math.sqrt(Math.max(1e-16, 1 - m * s * s));
    sum += (i % 2 === 0 ? 2 : 4) * val;
  }
  return (h / 3) * sum;
}

function designEllipticAnalogStages(order: number): { stages: AnalogStage[]; dcScale: number } {
  const n = Math.max(1, Math.min(10, Math.round(order)));
  if (n === 1) {
    return { stages: [{ kind: 'first', sigma: -1 }], dcScale: 1 };
  }

  // 0.5 dB passband ripple, 40 dB stopband attenuation
  const apDb = 0.5;
  const asDb = 40;
  const ep = Math.sqrt(Math.pow(10, apDb / 10) - 1);
  const es = Math.sqrt(Math.pow(10, asDb / 10) - 1);
  const k1 = ep / es;
  const k1p = Math.sqrt(1 - k1 * k1);

  const K1 = completeEllipticK(k1);
  const K1p = completeEllipticK(k1p);

  // q = exp(-pi * K'(k) / K(k)) = exp(-pi * K1p / (n * K1))
  const q = Math.exp((-Math.PI * K1p) / (n * K1));
  let numTheta2 = 0;
  let denTheta3 = 1;
  for (let m = 0; m <= 6; m++) {
    numTheta2 += Math.pow(q, m * (m + 1));
  }
  for (let m = 1; m <= 6; m++) {
    denTheta3 += 2 * Math.pow(q, m * m);
  }
  const sqrtK = (2 * Math.pow(q, 0.25) * numTheta2) / denTheta3;
  const k = Math.min(0.99999, Math.max(1e-6, sqrtK * sqrtK));

  // Solve v0 from F(atan(1/ep), k1') / (n * K1)
  const phi0 = Math.atan(1 / ep);
  const u0 = incompleteEllipticF(phi0, k1p);
  const v0Norm = u0 / (n * K1);

  const stages: AnalogStage[] = [];
  const half = Math.floor(n / 2);
  for (let i = 1; i <= half; i++) {
    const uRe = (2 * i - 1) / n;
    const cdPole = jacobiCdComplex({ re: uRe, im: -v0Norm }, k);
    const sigma = -Math.abs(cdPole.im);
    const omega = Math.abs(cdPole.re);
    const cdZero = jacobiCdComplex({ re: uRe, im: 0 }, k);
    const wz = Math.abs(cdZero.re) > 1e-4 ? 1 / (k * Math.abs(cdZero.re)) : undefined;
    stages.push({ kind: 'biquad', sigma, omega, wz });
  }
  if (n % 2 === 1) {
    const cdReal = jacobiCdComplex({ re: 1, im: -v0Norm }, k);
    stages.push({ kind: 'first', sigma: -Math.abs(cdReal.im) });
  }

  const dcScale = n % 2 === 0 ? 1 / Math.sqrt(1 + ep * ep) : 1;
  return { stages, dcScale };
}

function groupComplexRootsIntoStages(roots: Complex[]): AnalogStage[] {
  const used = new Array<boolean>(roots.length).fill(false);
  const stages: AnalogStage[] = [];

  for (let i = 0; i < roots.length; i++) {
    if (used[i]) continue;
    const r = roots[i];
    if (Math.abs(r.im) < 1e-6) {
      used[i] = true;
      stages.push({ kind: 'first', sigma: -Math.abs(r.re) });
    } else {
      let conjIdx = -1;
      let bestDist = Infinity;
      for (let j = i + 1; j < roots.length; j++) {
        if (used[j]) continue;
        const dist = Math.hypot(roots[j].re - r.re, roots[j].im + r.im);
        if (dist < bestDist) {
          bestDist = dist;
          conjIdx = j;
        }
      }
      used[i] = true;
      if (conjIdx !== -1) used[conjIdx] = true;
      stages.push({
        kind: 'biquad',
        sigma: -Math.abs(r.re),
        omega: Math.abs(r.im),
      });
    }
  }
  return stages;
}

function designAnalogFilter(
  family: LpfFilterFamily,
  order: number
): { stages: AnalogStage[]; dcScale: number } {
  const n = Math.max(1, Math.min(10, Math.round(order)));

  if (family === 'butterworth') {
    const roots: Complex[] = [];
    for (let k = 1; k <= n; k++) {
      const theta = (Math.PI * (2 * k + n - 1)) / (2 * n);
      roots.push({ re: Math.cos(theta), im: Math.sin(theta) });
    }
    return { stages: groupComplexRootsIntoStages(roots), dcScale: 1 };
  }

  if (family === 'chebyshev1') {
    const eps = Math.sqrt(Math.pow(10, 0.1) - 1); // 1 dB ripple
    const alpha = Math.asinh(1 / eps) / n;
    const sinhA = Math.sinh(alpha);
    const coshA = Math.cosh(alpha);
    const roots: Complex[] = [];
    for (let k = 1; k <= n; k++) {
      const theta = (Math.PI * (2 * k + n - 1)) / (2 * n);
      roots.push({ re: sinhA * Math.cos(theta), im: coshA * Math.sin(theta) });
    }
    const dcScale = n % 2 === 0 ? 1 / Math.sqrt(1 + eps * eps) : 1;
    return { stages: groupComplexRootsIntoStages(roots), dcScale };
  }

  if (family === 'bessel') {
    const roots = solveBesselRoots(n);
    return { stages: groupComplexRootsIntoStages(roots), dcScale: 1 };
  }

  return designEllipticAnalogStages(n);
}

function designAnalogFilterStages(family: LpfFilterFamily, order: number): AnalogStage[] {
  return designAnalogFilter(family, order).stages;
}

function stageBilinearCoeffs(stage: AnalogStage, fs: number, fc: number) {
  const safeFc = Math.max(0.1, Math.min(fs * 0.49, fc));
  const k = Math.tan((Math.PI * safeFc) / fs);

  if (stage.kind === 'first') {
    const sPrime = k * stage.sigma; // negative
    const a0 = 1 - sPrime;
    const b0 = -sPrime / a0;
    const b1 = b0;
    const a1 = -(1 + sPrime) / a0;
    return { isBiquad: false as const, b0, b1, b2: 0, a1, a2: 0 };
  }

  const sig = k * stage.sigma;
  const omg = k * (stage.omega ?? 0);
  const r2 = sig * sig + omg * omg;
  const a0 = 1 - 2 * sig + r2;
  const a1 = (2 * (r2 - 1)) / a0;
  const a2 = (1 + 2 * sig + r2) / a0;

  if (stage.wz !== undefined && Number.isFinite(stage.wz)) {
    const wzPrime = k * stage.wz;
    const wz2 = wzPrime * wzPrime;
    const scale = r2 / (wz2 * a0);
    const b0 = (1 + wz2) * scale;
    const b1 = 2 * (wz2 - 1) * scale;
    const b2 = b0;
    return { isBiquad: true as const, b0, b1, b2, a1, a2 };
  }

  const b0 = r2 / a0;
  const b1 = 2 * b0;
  const b2 = b0;
  return { isBiquad: true as const, b0, b1, b2, a1, a2 };
}

function applyIIRStages(
  samples: number[],
  fs: number,
  fc: number,
  stages: AnalogStage[],
  dcScale: number
): number[] {
  let current = samples.map((v) => v * dcScale);

  for (const st of stages) {
    const c = stageBilinearCoeffs(st, fs, fc);
    const out = new Array<number>(current.length);
    if (!c.isBiquad) {
      let x1 = 0;
      let y1 = 0;
      for (let i = 0; i < current.length; i++) {
        const x0 = current[i];
        const y0 = c.b0 * x0 + c.b1 * x1 - c.a1 * y1;
        out[i] = y0;
        x1 = x0;
        y1 = y0;
      }
    } else {
      let x1 = 0,
        x2 = 0,
        y1 = 0,
        y2 = 0;
      for (let i = 0; i < current.length; i++) {
        const x0 = current[i];
        const y0 = c.b0 * x0 + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
        out[i] = y0;
        x2 = x1;
        x1 = x0;
        y2 = y1;
        y1 = y0;
      }
    }
    current = out;
  }
  return current;
}

export function digitalFilterMag(
  f: number,
  fs: number,
  fc: number,
  order: number,
  family: LpfFilterFamily = 'butterworth',
  mode: LpfFilterMode = 'real'
): number {
  if (mode === 'ideal') {
    return f <= fc + 1e-9 ? 1 : 0;
  }
  if (f >= fs / 2 - 1e-9) return 0;
  const { stages, dcScale } = designAnalogFilter(family, order);
  const w = (2 * Math.PI * f) / fs;
  const c1 = Math.cos(w);
  const s1 = Math.sin(w);
  const c2 = Math.cos(2 * w);
  const s2 = Math.sin(2 * w);

  let mag = dcScale;
  for (const st of stages) {
    const c = stageBilinearCoeffs(st, fs, fc);
    if (!c.isBiquad) {
      const numRe = c.b0 + c.b1 * c1;
      const numIm = -c.b1 * s1;
      const denRe = 1 + c.a1 * c1;
      const denIm = -c.a1 * s1;
      mag *= Math.hypot(numRe, numIm) / Math.max(1e-12, Math.hypot(denRe, denIm));
    } else {
      const numRe = c.b0 + c.b1 * c1 + c.b2 * c2;
      const numIm = -c.b1 * s1 - c.b2 * s2;
      const denRe = 1 + c.a1 * c1 + c.a2 * c2;
      const denIm = -c.a1 * s1 - c.a2 * s2;
      mag *= Math.hypot(numRe, numIm) / Math.max(1e-12, Math.hypot(denRe, denIm));
    }
  }
  return mag;
}

export function digitalButterworthMag(f: number, fs: number, fc: number, order: number): number {
  if (f >= fs / 2 - 1e-9) return 0;
  const safeFc = Math.max(0.1, Math.min(fs * 0.49, fc));
  const warpedRatio = Math.tan((Math.PI * f) / fs) / Math.tan((Math.PI * safeFc) / fs);
  return 1 / Math.sqrt(1 + Math.pow(warpedRatio, 2 * order));
}

export function computeLowPassFilter(config: LowPassFilterConfig): LowPassFilterResult {
  const {
    waveform,
    f0,
    amplitude,
    fs,
    fc,
    order,
    filterType = 'butterworth',
    filterMode = 'real',
  } = config;
  const safeOrder = Math.max(1, Math.min(10, Math.round(order)));

  const steadyStart = 2096;
  const steadyCount = 2000;
  const totalSamples = steadyStart + steadyCount;
  const rawInput = new Array<number>(totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    rawInput[i] = evaluateTypicalWave(waveform, i / fs, f0, amplitude, 0);
  }

  let steadyInput: number[];
  let steadyOutput: number[];

  if (filterMode === 'ideal') {
    steadyInput = rawInput.slice(steadyStart);
    const re = new Float64Array(steadyCount);
    const im = new Float64Array(steadyCount);
    for (let i = 0; i < steadyCount; i++) {
      re[i] = steadyInput[i];
    }
    // Exact DFT brick-wall ideal LPF for steady periodic waveforms
    const idealTime = new Array<number>(steadyCount).fill(0);
    for (let k = 1; k <= 30; k++) {
      const fk = k * f0;
      if (fk > fc + 1e-9 || fk >= fs / 2) continue;
      for (let i = 0; i < steadyCount; i++) {
        const ti = (steadyStart + i) / fs;
        if (waveform === 'sine' && k === 1) {
          idealTime[i] += amplitude * Math.sin(2 * Math.PI * fk * ti);
        } else if (waveform === 'square' && k % 2 === 1) {
          idealTime[i] += ((4 * amplitude) / (Math.PI * k)) * Math.sin(2 * Math.PI * fk * ti);
        } else if (waveform === 'triangle' && k % 2 === 1) {
          const sign = ((k - 1) / 2) % 2 === 0 ? 1 : -1;
          idealTime[i] +=
            sign * ((8 * amplitude) / (Math.PI * Math.PI * k * k)) * Math.sin(2 * Math.PI * fk * ti);
        } else if (waveform === 'sawtooth') {
          idealTime[i] -= ((2 * amplitude) / (Math.PI * k)) * Math.sin(2 * Math.PI * fk * ti);
        }
      }
    }
    void re;
    void im;
    steadyOutput = idealTime;
  } else {
    const { stages, dcScale } = designAnalogFilter(filterType, safeOrder);
    const filtered = applyIIRStages(rawInput, fs, fc, stages, dcScale);
    steadyInput = rawInput.slice(steadyStart);
    steadyOutput = filtered.slice(steadyStart);
  }

  const rawVisibleTimeSec = Math.min(1.0, Math.max(0.1, 6 / Math.max(1, f0)));
  const visibleTimeSec = snapNiceTimeWindowSec(rawVisibleTimeSec);
  const visibleCount = Math.min(steadyInput.length, Math.max(60, Math.round(visibleTimeSec * fs)));
  const t = new Array<number>(visibleCount);
  const inputTime = new Array<number>(visibleCount);
  const outputTime = new Array<number>(visibleCount);

  let inPower = 0;
  let outPower = 0;
  for (let i = 0; i < visibleCount; i++) {
    t[i] = i / fs;
    inputTime[i] = steadyInput[i];
    outputTime[i] = steadyOutput[i];
  }
  for (let i = 0; i < steadyInput.length; i++) {
    inPower += steadyInput[i] * steadyInput[i];
    outPower += steadyOutput[i] * steadyOutput[i];
  }

  const inFft = computeRadix2FFT(steadyInput, fs, 'hann');
  const outFft = computeRadix2FFT(steadyOutput, fs, 'hann');

  const filterGain = inFft.freqs.map((f) =>
    digitalFilterMag(f, fs, fc, safeOrder, filterType, filterMode)
  );
  const f0Gain = Math.max(
    1e-6,
    digitalFilterMag(f0, fs, fc, safeOrder, filterType, filterMode)
  );
  const fundamentalGainDb = 20 * Math.log10(f0Gain);

  return {
    t,
    inputTime,
    outputTime,
    freqs: inFft.freqs,
    inputMag: inFft.mags,
    outputMag: outFft.mags,
    filterGain,
    outputRmsRatio: inPower > 0 ? Math.sqrt(outPower / inPower) : 0,
    fundamentalGainDb,
  };
}

// ---------- Excel Export (UTF-8 BOM CSV for direct Excel column parsing) ----------

export function buildSpectrumCSV(
  freqs: number[],
  primaryMag: number[],
  secondaryMag?: number[],
  primaryLabel = 'Original |X(f)|',
  secondaryLabel = 'Processed |Y(f)|'
): string {
  const header = secondaryMag
    ? `Frequency (Hz),${primaryLabel},${secondaryLabel}`
    : `Frequency (Hz),${primaryLabel}`;

  const rows = [header];
  for (let i = 0; i < freqs.length; i++) {
    const fStr = freqs[i].toFixed(3);
    const pStr = primaryMag[i].toExponential(6);
    if (secondaryMag) {
      const sStr = (secondaryMag[i] ?? 0).toExponential(6);
      rows.push(`${fStr},${pStr},${sStr}`);
    } else {
      rows.push(`${fStr},${pStr}`);
    }
  }
  return rows.join('\n');
}

export function downloadSpectrumExcelFile(
  filename: string,
  freqs: number[],
  primaryMag: number[],
  secondaryMag?: number[],
  primaryLabel = 'Original |X(f)|',
  secondaryLabel = 'Processed |Y(f)|'
): void {
  const csvBody = buildSpectrumCSV(freqs, primaryMag, secondaryMag, primaryLabel, secondaryLabel);
  // Prepend UTF-8 BOM and Excel separator hint so double-clicking opens directly in separate columns in French/EN Excel
  const excelContent = `\uFEFFsep=,\n${csvBody}`;
  const blob = new Blob([excelContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
