import assert from 'node:assert/strict';
import {
  computeFourierSynthesis,
  computeLowPassFilter,
  computeRadix2FFT,
  digitalButterworthMag,
  digitalFilterMag,
  evaluateTypicalWave,
  getHarmonicTemplate,
  LpfFilterFamily,
  measureWindowCorrectedPeak,
  runResamplingSimulation,
  runSamplingSimulation,
  snapNiceTimeWindowSec,
} from '../src/dsp/engine';
import { parseMathExpression } from '../src/dsp/mathParser';

function approxEqual(actual: number, expected: number, tol: number, label: string): void {
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `${label}: expected ${expected} ± ${tol}, got ${actual}`
  );
}

console.log('Running SpectraLab DSP Numerical Test Suite...\n');

// 1. TP1: x1(t), x2(t), x3(t) at Fe = 20 kHz, N = 1000
{
  const x3 = runSamplingSimulation({
    waveform: 'formula',
    f0: 1000,
    amplitude: 1,
    dcOffset: 0,
    formula: 'cos(2*pi*1000*t) + 2*cos(2*pi*2000*t) + 5*cos(2*pi*8000*t)',
    fe: 20000,
    sampleCount: 1000,
    windowType: 'rect',
    antiAliasingEnabled: false,
  });
  assert.equal(x3.formulaError, null);
  assert.equal(x3.shannonStatus, 'respected');
  approxEqual(x3.deltaF, 20, 1e-6, 'TP1 Δf = 20000/1000');

  const p1 = measureWindowCorrectedPeak(x3.unilateralFreqs, x3.unilateralSampledMag, 1000, 'rect');
  const p2 = measureWindowCorrectedPeak(x3.unilateralFreqs, x3.unilateralSampledMag, 2000, 'rect');
  const p8 = measureWindowCorrectedPeak(x3.unilateralFreqs, x3.unilateralSampledMag, 8000, 'rect');
  approxEqual(p1.correctedAmp, 1.0, 1e-3, 'x3(t) 1 kHz peak');
  approxEqual(p2.correctedAmp, 2.0, 1e-3, 'x3(t) 2 kHz peak');
  approxEqual(p8.correctedAmp, 5.0, 1e-3, 'x3(t) 8 kHz peak');
  console.log('✓ Test 1 passed: TP1 x3(t) at Fe=20kHz, N=1000 (peaks 1V, 2V, 5V)');
}

// 2. TP1: Shannon three states (Fe > 2Fmax, Fe = 2Fmax, Fe < 2Fmax) + folding checks
{
  const base = {
    waveform: 'formula' as const,
    f0: 1000,
    amplitude: 1,
    dcOffset: 0,
    formula: 'cos(2*pi*1000*t) + 2*cos(2*pi*2000*t) + 5*cos(2*pi*8000*t)',
    sampleCount: 1000,
    windowType: 'hann' as const,
    antiAliasingEnabled: false,
  };

  const atLimit = runSamplingSimulation({ ...base, fe: 16000 });
  assert.equal(atLimit.shannonStatus, 'limit', 'Fe = 16 kHz must be limit (Fe = 2*Fmax)');

  const at12k = runSamplingSimulation({ ...base, fe: 12000 });
  assert.equal(at12k.shannonStatus, 'aliasing', 'Fe = 12 kHz must trigger aliasing');
  const alias12k = at12k.aliasedTones.find((a) => a.sourceFreq === 8000);
  assert.ok(alias12k && alias12k.apparentFreq === 4000, '8 kHz must fold to 4 kHz at Fe = 12 kHz');
  const p4k = measureWindowCorrectedPeak(at12k.unilateralFreqs, at12k.unilateralSampledMag, 4000, 'hann');
  approxEqual(p4k.correctedAmp, 5.0, 0.05, 'Aliased 4 kHz peak amplitude with window correction');

  const at8k = runSamplingSimulation({ ...base, fe: 8000 });
  assert.equal(at8k.shannonStatus, 'aliasing', 'Fe = 8 kHz must trigger aliasing');
  const alias8k = at8k.aliasedTones.find((a) => a.sourceFreq === 8000);
  assert.ok(alias8k && alias8k.apparentFreq === 0, '8 kHz must fold to 0 Hz at Fe = 8 kHz');
  approxEqual(at8k.unilateralSampledMag[0], 5.0, 0.02, 'DC bin at Fe = 8 kHz must equal 5 V');

  const at8kWithAA = runSamplingSimulation({ ...base, fe: 8000, antiAliasingEnabled: true });
  assert.equal(at8kWithAA.aliasedTones.length, 0);
  approxEqual(at8kWithAA.unilateralSampledMag[0], 0, 0.1, 'Anti-aliased DC bin should be ~0');
  console.log('✓ Test 2 passed: TP1 Shannon limit (16kHz), folding (12kHz->4kHz, 8kHz->0Hz), & Anti-Aliasing');
}

// 3. TP1: Typical waves harmonic-aware Fmax & truncation metadata + parser Unicode check
{
  const sq = runSamplingSimulation({
    waveform: 'square',
    f0: 200,
    amplitude: 1,
    dcOffset: 0,
    formula: '',
    fe: 1000,
    sampleCount: 1000,
    windowType: 'hann',
    antiAliasingEnabled: false,
  });
  assert.equal(sq.fMaxInfo.isTruncated, true);
  assert.ok(sq.fMax > 200, 'Square Fmax must include harmonics > f0');
  assert.equal(sq.shannonStatus, 'aliasing');

  const parsedUnicode = parseMathExpression('2·cos(2π*500*t)');
  assert.equal(parsedUnicode.error, null);
  approxEqual(parsedUnicode.fn!(0), 2, 1e-9, 'Unicode math parser evaluation');
  console.log('✓ Test 3 passed: TP1 harmonic truncation criteria & Unicode formula parser');
}

// 4. Resampling: Digital 20 kHz -> 8 kHz (downsampling) & 8 kHz -> 24 kHz (upsampling)
{
  const down = runResamplingSimulation({
    sourceType: 'x3',
    f0: 1000,
    feInit: 20000,
    feFinal: 8000,
    sampleCountInit: 1000,
  });
  assert.equal(down.mode, 'downsampling');
  assert.equal(down.antiAliasingRequired, true);
  assert.ok(down.magNoFilter[0] > 4.0, 'Without anti-aliasing, 8 kHz folds to DC (~5 V)');
  assert.ok(down.magWithFilter[0] < 0.2, 'With digital anti-aliasing LPF, DC alias is eliminated');

  const up = runResamplingSimulation({
    sourceType: 'sine',
    f0: 1000,
    feInit: 8000,
    feFinal: 24000,
    sampleCountInit: 512,
  });
  assert.equal(up.mode, 'upsampling');
  assert.equal(up.antiAliasingRequired, false);
  const imgPeak = measureWindowCorrectedPeak(up.freqsFinal, up.magWithFilter, 7000, 'hann');
  assert.ok(imgPeak.correctedAmp < 0.1, 'Anti-imaging interpolation suppresses 7 kHz image');
  console.log('✓ Test 4 passed: Digital Resampling (downsampling anti-aliasing & upsampling anti-imaging)');
}

// 5. TP2 FFT: Fe = 1000 Hz, N = 10000, Δf = 0.1 Hz, DC/Nyquist normalization, off-bin correction
{
  const N = 10000;
  const fs = 1000;
  const sqSig = Array.from({ length: N }, (_, i) => evaluateTypicalWave('square', i / fs, 10, 1, 0));
  const fftHann = computeRadix2FFT(sqSig, fs, 'hann');
  approxEqual(fftHann.deltaF, 0.1, 1e-9, 'TP2 Δf = 0.1 Hz');

  const k1 = measureWindowCorrectedPeak(fftHann.freqs, fftHann.mags, 10, 'hann');
  const k3 = measureWindowCorrectedPeak(fftHann.freqs, fftHann.mags, 30, 'hann');
  const k5 = measureWindowCorrectedPeak(fftHann.freqs, fftHann.mags, 50, 'hann');
  approxEqual(k1.correctedAmp, 4 / Math.PI, 0.005, 'Square A1');
  approxEqual(k3.correctedAmp, 4 / (3 * Math.PI), 0.005, 'Square A3');
  approxEqual(k5.correctedAmp, 4 / (5 * Math.PI), 0.005, 'Square A5');

  // Verify off-bin scalloping correction at non-integer bin frequency (f0 = 10.35 Hz, N = 1000, fs = 1000)
  const offBinSig = Array.from({ length: 1000 }, (_, i) =>
    Math.sin(2 * Math.PI * 10.35 * (i / 1000))
  );
  const offBinFft = computeRadix2FFT(offBinSig, 1000, 'hann');
  const offMeasured = measureWindowCorrectedPeak(offBinFft.freqs, offBinFft.mags, 10.35, 'hann');
  approxEqual(offMeasured.correctedAmp, 1.0, 0.015, 'Off-bin Hann scalloping correction');

  // Verify DC and Nyquist normalization for even N
  const dcNyqSig = Array.from({ length: 100 }, (_, i) => 3 + 2 * Math.pow(-1, i));
  const dcNyqFft = computeRadix2FFT(dcNyqSig, 100, 'rect');
  approxEqual(dcNyqFft.mags[0], 3.0, 1e-9, 'Unilateral DC component');
  approxEqual(dcNyqFft.mags[50], 2.0, 1e-9, 'Unilateral Nyquist component (even N)');
  console.log('✓ Test 5 passed: TP2 Exact N-point FFT (Δf=0.1Hz, DC/Nyquist, Hann scalloping correction)');
}

// 6. TP2 Fourier Synthesis: up to 50 harmonics, non-zero count, sawtooth phase & RMS convergence
{
  const sq50 = getHarmonicTemplate('square', 1, 50);
  const res10 = computeFourierSynthesis({
    f0: 10,
    fs: 1000,
    targetWave: 'square',
    harmonics: sq50.slice(0, 10),
  });
  assert.equal(res10.nonZeroCount, 5, 'Square K_max=10 has 5 non-zero odd harmonics');

  const saw50 = getHarmonicTemplate('sawtooth', 1, 50);
  const sawRes5 = computeFourierSynthesis({
    f0: 10,
    fs: 1000,
    targetWave: 'sawtooth',
    harmonics: saw50.slice(0, 5),
  });
  const sawRes45 = computeFourierSynthesis({
    f0: 10,
    fs: 1000,
    targetWave: 'sawtooth',
    harmonics: saw50.slice(0, 45),
  });
  assert.ok(
    sawRes45.rmsError < sawRes5.rmsError * 0.4,
    `Sawtooth RMS error must converge (K=5: ${sawRes5.rmsError.toFixed(4)} -> K=45: ${sawRes45.rmsError.toFixed(4)})`
  );
  // Verify spectrum peak matches chosen A1
  const sawPeak1 = measureWindowCorrectedPeak(sawRes45.freqs, sawRes45.mags, 10, 'hann');
  approxEqual(sawPeak1.correctedAmp, 2 / Math.PI, 0.005, 'Synthesized spectrum peak matches A1');
  console.log('✓ Test 6 passed: TP2 Fourier Synthesis (50 ranks, sawtooth phase, RMSE convergence)');
}

// 7. TP2 Butterworth LPF: bilinear transfer |H(f)| and actual filtered output
{
  approxEqual(digitalButterworthMag(20, 1000, 20, 2), Math.SQRT1_2, 1e-6, 'Butterworth -3.01 dB at fc');
  approxEqual(digitalButterworthMag(500, 1000, 20, 2), 0, 1e-6, 'Digital Butterworth zero at Nyquist');

  const lpf20 = computeLowPassFilter({
    waveform: 'square',
    f0: 10,
    amplitude: 1,
    fs: 1000,
    fc: 20,
    order: 2,
  });
  const in30 = measureWindowCorrectedPeak(lpf20.freqs, lpf20.inputMag, 30, 'hann').correctedAmp;
  const out30 = measureWindowCorrectedPeak(lpf20.freqs, lpf20.outputMag, 30, 'hann').correctedAmp;
  const ratio30 = out30 / in30;
  const expected30 = digitalButterworthMag(30, 1000, 20, 2);
  approxEqual(ratio30, expected30, 0.02, 'Filtered 30 Hz harmonic matches |H(30 Hz)|');
  console.log('✓ Test 7 passed: TP2 Butterworth LPF frequency response & harmonic attenuation');
}

// 8. Multi-family Real & Ideal LPF (Orders 1..10) + crisp integer time windows
{
  assert.equal(snapNiceTimeWindowSec(0.0075), 0.008);
  assert.equal(snapNiceTimeWindowSec(0.49), 0.5);

  const families: LpfFilterFamily[] = ['butterworth', 'chebyshev1', 'bessel', 'elliptic'];
  for (const fam of families) {
    for (const ord of [1, 3, 5, 8, 10]) {
      const dc = digitalFilterMag(0, 1000, 20, ord, fam, 'real');
      const mid = digitalFilterMag(10, 1000, 20, ord, fam, 'real');
      const stop = digitalFilterMag(80, 1000, 20, ord, fam, 'real');
      assert.ok(dc >= 0.85 && dc <= 1.05, `${fam} ord ${ord} DC gain=${dc}`);
      assert.ok(mid > 0.7 && mid <= 1.05, `${fam} ord ${ord} passband gain=${mid}`);
      assert.ok(stop < mid, `${fam} ord ${ord} stopband ${stop} must attenuate vs mid ${mid}`);

      const res = computeLowPassFilter({
        waveform: 'square',
        f0: 10,
        amplitude: 1,
        fs: 1000,
        fc: 20,
        order: ord,
        filterType: fam,
        filterMode: 'real',
      });
      assert.ok(Number.isFinite(res.outputRmsRatio) && res.outputRmsRatio > 0 && res.outputRmsRatio < 1.2);
    }
  }

  // Ideal brick-wall LPF across all waveforms
  approxEqual(digitalFilterMag(10, 1000, 20, 4, 'butterworth', 'ideal'), 1, 1e-9, 'Ideal passband');
  approxEqual(digitalFilterMag(30, 1000, 20, 4, 'butterworth', 'ideal'), 0, 1e-9, 'Ideal stopband');
  const idealSq = computeLowPassFilter({
    waveform: 'square',
    f0: 10,
    amplitude: 1,
    fs: 1000,
    fc: 20,
    order: 4,
    filterMode: 'ideal',
  });
  const ideal30 = measureWindowCorrectedPeak(idealSq.freqs, idealSq.outputMag, 30, 'hann').correctedAmp;
  assert.ok(ideal30 < 0.01, 'Ideal LPF fc=20Hz must zero out 30 Hz harmonic');
  console.log('✓ Test 8 passed: 4 LPF families (orders 1..10), Ideal LPF & nice time windows');
}

console.log('\nAll 8 DSP numerical test suites passed!');
