import {
  digitalFilterMag,
  HarmonicTerm,
  LpfFilterFamily,
  LpfFilterMode,
} from './engine';

export interface VoiceAnalysisResult {
  f0: number;
  sampleRate: number;
  voiceTargetSamples: number[];
  harmonics: HarmonicTerm[];
  durationSec: number;
}

export type MicErrorCode =
  | 'MIC_UNAVAILABLE'
  | 'PERMISSION_DENIED'
  | 'NO_DEVICE'
  | 'DEVICE_BUSY'
  | 'NO_AUDIO_CAPTURED'
  | 'UNKNOWN';

export class MicRecordingError extends Error {
  code: MicErrorCode;
  rawName: string;

  constructor(code: MicErrorCode, rawName = '') {
    super(code);
    this.name = 'MicRecordingError';
    this.code = code;
    this.rawName = rawName;
  }
}

let sharedAudioCtx: AudioContext | null = null;
let activeSource: AudioBufferSourceNode | null = null;
let activePlayTimer: number | null = null;
let activeOnEnded: (() => void) | null = null;

function getAudioContext(): AudioContext {
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume();
  }
  return sharedAudioCtx;
}

export function stopDspAudio(): void {
  if (activePlayTimer !== null) {
    window.clearTimeout(activePlayTimer);
    activePlayTimer = null;
  }
  if (activeSource) {
    try {
      activeSource.onended = null;
      activeSource.stop();
      activeSource.disconnect();
    } catch {
      // Ignore already-stopped nodes
    }
    activeSource = null;
  }
  if (activeOnEnded) {
    const cb = activeOnEnded;
    activeOnEnded = null;
    cb();
  }
}

export function playContinuousBuffer(
  samples: Float32Array | number[],
  sampleRate: number,
  onEnded?: () => void
): void {
  stopDspAudio();
  const ctx = getAudioContext();
  const len = Math.max(1, samples.length);
  const buffer = ctx.createBuffer(1, len, Math.max(8000, Math.min(96000, sampleRate)));
  const channel = buffer.getChannelData(0);

  let peak = 0;
  for (let i = 0; i < len; i++) {
    const abs = Math.abs(samples[i] ?? 0);
    if (abs > peak) peak = abs;
  }
  const gain = peak > 1e-6 ? Math.min(0.45, 0.35 / Math.max(0.25, peak)) : 0;

  const fadeSamples = Math.min(Math.floor(len / 8), Math.round(sampleRate * 0.025));
  for (let i = 0; i < len; i++) {
    let env = 1;
    if (fadeSamples > 0) {
      if (i < fadeSamples) {
        env = 0.5 * (1 - Math.cos((Math.PI * i) / fadeSamples));
      } else if (i > len - fadeSamples) {
        env = 0.5 * (1 - Math.cos((Math.PI * (len - i)) / fadeSamples));
      }
    }
    channel[i] = (samples[i] ?? 0) * gain * env;
  }

  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(ctx.destination);
  activeSource = src;
  activeOnEnded = onEnded ?? null;

  src.onended = () => {
    if (activeSource === src) {
      activeSource = null;
    }
    if (activePlayTimer !== null) {
      window.clearTimeout(activePlayTimer);
      activePlayTimer = null;
    }
    if (activeOnEnded) {
      const cb = activeOnEnded;
      activeOnEnded = null;
      cb();
    }
  };

  src.start();
  const durationMs = (len / buffer.sampleRate) * 1000 + 80;
  activePlayTimer = window.setTimeout(() => {
    if (activeSource === src) {
      stopDspAudio();
    }
  }, durationMs);
}

/**
 * Plays harmonic signal (Fourier synthesis, FFT wave, or filtered LPF wave) for 1.6s.
 * Automatically transposes sub-audible frequencies (< 70 Hz) to ~180 Hz so users hear timbre changes clearly.
 */
export function playHarmonicAudio(params: {
  f0: number;
  harmonics: HarmonicTerm[];
  durationSec?: number;
  lpf?: {
    fc: number;
    fs: number;
    order: number;
    filterType: LpfFilterFamily;
    filterMode: LpfFilterMode;
  };
  onEnded?: () => void;
}): { pitchScale: number; audibleF0: number } {
  const { f0, harmonics, durationSec = 1.6, lpf, onEnded } = params;
  const ctx = getAudioContext();
  const outSr = ctx.sampleRate;
  const safeF0 = Math.max(1, f0);
  const pitchScale = safeF0 < 70 ? Math.ceil(160 / safeF0) : 1;
  const audibleF0 = safeF0 * pitchScale;

  const totalSamples = Math.round(outSr * durationSec);
  const out = new Float32Array(totalSamples);

  const effectiveTerms = harmonics
    .filter((h) => Math.abs(h.amp) > 1e-5 && h.k * audibleF0 < outSr * 0.45)
    .map((h) => {
      let g = 1;
      if (lpf) {
        g = digitalFilterMag(
          h.k * safeF0,
          lpf.fs,
          lpf.fc,
          lpf.order,
          lpf.filterType,
          lpf.filterMode
        );
      }
      return {
        k: h.k,
        amp: h.amp * g,
        rad: (h.phaseDeg * Math.PI) / 180,
      };
    });

  const rawMaxSum = harmonics.reduce((s, h) => s + Math.abs(h.amp), 0) || 1;
  const scaleNorm = 1 / Math.max(1, rawMaxSum * 0.55);

  for (let i = 0; i < totalSamples; i++) {
    const t = i / outSr;
    let val = 0;
    for (const term of effectiveTerms) {
      val += term.amp * Math.sin(2 * Math.PI * term.k * audibleF0 * t + term.rad);
    }
    out[i] = val * scaleNorm;
  }

  playContinuousBuffer(out, outSr, onEnded);
  return { pitchScale, audibleF0 };
}

/**
 * Plays a time-domain buffer sampled at sampleRate (e.g., TP1 analog/aliased or Resampling signal)
 * by resampling smoothly to AudioContext sampleRate for ~1.5s.
 */
export function playSampledSignalAudio(params: {
  evalAtTime: (t: number) => number;
  durationSec?: number;
  pitchScale?: number;
  onEnded?: () => void;
}): void {
  const { evalAtTime, durationSec = 1.5, pitchScale = 1, onEnded } = params;
  const ctx = getAudioContext();
  const outSr = ctx.sampleRate;
  const totalSamples = Math.round(outSr * durationSec);
  const out = new Float32Array(totalSamples);

  let maxAbs = 0;
  for (let i = 0; i < totalSamples; i++) {
    const v = evalAtTime((i / outSr) * pitchScale);
    out[i] = Number.isFinite(v) ? v : 0;
    const a = Math.abs(out[i]);
    if (a > maxAbs) maxAbs = a;
  }
  if (maxAbs > 1) {
    for (let i = 0; i < totalSamples; i++) out[i] /= maxAbs;
  }

  playContinuousBuffer(out, outSr, onEnded);
}

/**
 * Analyzes raw recorded PCM voice samples: finds the clearest voiced segment,
 * extracts pitch f0 (Hz) via autocorrelation, and computes 50 Fourier harmonics.
 */
export function analyzeVoiceSamples(
  rawSamples: Float32Array,
  sampleRate: number
): VoiceAnalysisResult {
  const len = rawSamples.length;
  if (len < 128) {
    throw new MicRecordingError('NO_AUDIO_CAPTURED', 'TOO_SHORT');
  }

  let mean = 0;
  for (let i = 0; i < len; i++) mean += rawSamples[i];
  mean /= len;

  const centered = new Float32Array(len);
  let totalPeak = 0;
  for (let i = 0; i < len; i++) {
    const v = rawSamples[i] - mean;
    centered[i] = v;
    const av = Math.abs(v);
    if (av > totalPeak) totalPeak = av;
  }

  if (totalPeak < 1e-6) {
    throw new MicRecordingError('NO_AUDIO_CAPTURED', 'SILENT');
  }

  const segLen = Math.min(len, Math.max(512, Math.round(sampleRate * 0.14)));
  const hop = Math.max(128, Math.round(segLen / 8));
  let bestStart = 0;
  let bestEnergy = -1;

  for (let start = 0; start + segLen <= len; start += hop) {
    let e = 0;
    for (let i = 0; i < segLen; i++) {
      const v = centered[start + i];
      e += v * v;
    }
    if (e > bestEnergy) {
      bestEnergy = e;
      bestStart = start;
    }
  }

  const seg = centered.slice(bestStart, bestStart + segLen);
  let peak = 0;
  for (let i = 0; i < seg.length; i++) {
    const a = Math.abs(seg[i]);
    if (a > peak) peak = a;
  }
  const normGain = peak > 1e-6 ? 1 / peak : 1;
  const normalized = new Float32Array(seg.length);
  for (let i = 0; i < seg.length; i++) normalized[i] = seg[i] * normGain;

  // Pitch estimation via autocorrelation in [75 Hz, 360 Hz]
  const minLag = Math.max(10, Math.floor(sampleRate / 360));
  const maxLag = Math.min(Math.floor(seg.length / 2), Math.ceil(sampleRate / 75));
  let bestLag = Math.round(sampleRate / 150);
  let bestCorr = -Infinity;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let num = 0;
    let denA = 0;
    let denB = 0;
    const count = seg.length - lag;
    for (let i = 0; i < count; i++) {
      const a = normalized[i];
      const b = normalized[i + lag];
      num += a * b;
      denA += a * a;
      denB += b * b;
    }
    const corr = num / Math.max(1e-9, Math.sqrt(denA * denB));
    if (corr > bestCorr) {
      bestCorr = corr;
      bestLag = lag;
    }
  }

  const rawF0 = sampleRate / Math.max(1, bestLag);
  const f0 = Math.max(70, Math.min(360, Math.round(rawF0)));

  const periodSamples = sampleRate / f0;
  const numPeriods = Math.max(2, Math.floor((normalized.length * 0.85) / periodSamples));
  const exactWindowSamples = Math.max(32, Math.round(numPeriods * periodSamples));
  const windowSlice = Array.from(normalized.slice(0, Math.min(normalized.length, exactWindowSamples)));

  const harmonics: HarmonicTerm[] = [];
  const N = Math.max(1, windowSlice.length);
  for (let k = 1; k <= 50; k++) {
    if (k * f0 >= sampleRate * 0.48) {
      harmonics.push({ k, amp: 0, phaseDeg: 0 });
      continue;
    }
    let cosSum = 0;
    let sinSum = 0;
    for (let n = 0; n < N; n++) {
      const theta = (2 * Math.PI * k * f0 * n) / sampleRate;
      cosSum += windowSlice[n] * Math.cos(theta);
      sinSum += windowSlice[n] * Math.sin(theta);
    }
    const ak = (2 / N) * cosSum;
    const bk = (2 / N) * sinSum;
    const amp = Math.hypot(ak, bk);
    const phaseDeg = Math.round((Math.atan2(ak, bk) * 180) / Math.PI);
    harmonics.push({
      k,
      amp: Number(Math.min(1.5, amp).toFixed(5)),
      phaseDeg,
    });
  }

  return {
    f0,
    sampleRate,
    voiceTargetSamples: windowSlice,
    harmonics,
    durationSec: len / sampleRate,
  };
}

export interface MicRecorderSession {
  stop: () => Promise<VoiceAnalysisResult>;
  cancel: () => void;
}

function classifyGetUserMediaError(err: unknown): MicRecordingError {
  const e = err as { name?: string; message?: string };
  const name = e?.name ?? '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return new MicRecordingError('PERMISSION_DENIED', name);
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return new MicRecordingError('NO_DEVICE', name);
  }
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
    return new MicRecordingError('DEVICE_BUSY', name);
  }
  return new MicRecordingError('UNKNOWN', name || e?.message || 'Error');
}

async function openMicStream(): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
  } catch (err) {
    const name = (err as { name?: string })?.name ?? '';
    if (name === 'OverconstrainedError' || name === 'TypeError' || name === 'ConstraintNotSatisfiedError') {
      return await navigator.mediaDevices.getUserMedia({ audio: true });
    }
    throw err;
  }
}

let activeMicProcessor: ScriptProcessorNode | null = null;

export async function startVoiceRecording(
  onLevel: (rms01: number) => void
): Promise<MicRecorderSession> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new MicRecordingError('MIC_UNAVAILABLE', 'NO_MEDIA_DEVICES');
  }

  // Initiate AudioContext resume synchronously while preserving user gesture activation for getUserMedia
  const ctx = getAudioContext();

  let stream: MediaStream;
  try {
    stream = await openMicStream();
  } catch (err) {
    throw classifyGetUserMediaError(err);
  }

  if (ctx.state === 'suspended') {
    await ctx.resume();
  }

  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  const processor = ctx.createScriptProcessor(1024, 1, 1);
  activeMicProcessor = processor;
  const silentGain = ctx.createGain();
  silentGain.gain.value = 0;

  const chunks: Float32Array[] = [];
  let closed = false;
  let rafId: number | null = null;
  const meterBuf = new Float32Array(analyser.fftSize);

  // Backup MediaRecorder in case ScriptProcessorNode is throttled in background/iframe
  let mediaRecorder: MediaRecorder | null = null;
  const recordedBlobs: BlobPart[] = [];
  let mediaRecorderDone: Promise<void> | null = null;
  if (typeof MediaRecorder !== 'undefined') {
    try {
      mediaRecorder = new MediaRecorder(stream);
      mediaRecorderDone = new Promise<void>((resolve) => {
        if (!mediaRecorder) return resolve();
        mediaRecorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) recordedBlobs.push(ev.data);
        };
        mediaRecorder.onstop = () => resolve();
        mediaRecorder.onerror = () => resolve();
      });
      mediaRecorder.start(100);
    } catch {
      mediaRecorder = null;
      mediaRecorderDone = null;
    }
  }

  processor.onaudioprocess = (ev) => {
    if (closed) return;
    const input = ev.inputBuffer.getChannelData(0);
    chunks.push(new Float32Array(input));
  };

  source.connect(analyser);
  analyser.connect(processor);
  processor.connect(silentGain);
  silentGain.connect(ctx.destination);

  const pollMeter = () => {
    if (closed) return;
    analyser.getFloatTimeDomainData(meterBuf);
    let sumSq = 0;
    for (let i = 0; i < meterBuf.length; i++) {
      sumSq += meterBuf[i] * meterBuf[i];
    }
    const rms = Math.sqrt(sumSq / meterBuf.length);
    onLevel(Math.min(1, rms * 6));
    rafId = window.requestAnimationFrame(pollMeter);
  };
  rafId = window.requestAnimationFrame(pollMeter);

  const stopTracks = () => {
    if (closed) return;
    closed = true;
    if (activeMicProcessor === processor) {
      activeMicProcessor = null;
    }
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    try {
      processor.disconnect();
      analyser.disconnect();
      source.disconnect();
      silentGain.disconnect();
    } catch {
      // ignore disconnect errors
    }
    for (const track of stream.getTracks()) {
      track.stop();
    }
  };

  return {
    stop: async () => {
      if (mediaRecorder && mediaRecorder.state !== 'inactive') {
        try {
          if (typeof mediaRecorder.requestData === 'function') {
            mediaRecorder.requestData();
          }
          mediaRecorder.stop();
        } catch {
          // ignore
        }
      }
      if (mediaRecorderDone) {
        await Promise.race([
          mediaRecorderDone,
          new Promise<void>((r) => window.setTimeout(r, 500)),
        ]);
      }
      stopTracks();

      const totalLen = chunks.reduce((s, c) => s + c.length, 0);
      if (totalLen >= 256) {
        const merged = new Float32Array(totalLen);
        let offset = 0;
        for (const c of chunks) {
          merged.set(c, offset);
          offset += c.length;
        }
        let maxAbs = 0;
        for (let i = 0; i < merged.length; i++) {
          const a = Math.abs(merged[i]);
          if (a > maxAbs) maxAbs = a;
        }
        if (maxAbs >= 1e-6) {
          return analyzeVoiceSamples(merged, ctx.sampleRate);
        }
      }

      // Fallback: decode MediaRecorder blob if ScriptProcessor captured nothing
      if (recordedBlobs.length > 0) {
        try {
          const blob = new Blob(recordedBlobs, {
            type: recordedBlobs[0] instanceof Blob && recordedBlobs[0].type ? recordedBlobs[0].type : 'audio/webm',
          });
          const arrayBuf = await blob.arrayBuffer();
          const decoded = await ctx.decodeAudioData(arrayBuf);
          return analyzeVoiceSamples(decoded.getChannelData(0), decoded.sampleRate);
        } catch {
          throw new MicRecordingError('NO_AUDIO_CAPTURED', 'DECODE_FAILED');
        }
      }

      throw new MicRecordingError('NO_AUDIO_CAPTURED', 'EMPTY');
    },
    cancel: () => {
      if (mediaRecorder && mediaRecorder.state !== 'inactive') {
        try {
          mediaRecorder.stop();
        } catch {
          // ignore
        }
      }
      stopTracks();
    },
  };
}
