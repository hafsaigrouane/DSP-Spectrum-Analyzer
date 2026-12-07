import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, Trash2 } from 'lucide-react';

export interface WaterfallSlice {
  fe: number;
  nyquist: number;
  freqs: number[];
  mags: number[];
  antiAliased: boolean;
  isCycleStart?: boolean;
}

interface WaterfallStripChartProps {
  title: string;
  subtitle: string;
  slices: WaterfallSlice[];
  maxDisplayFreq: number;
  maxAmplitude: number;
  currentFe: number;
  isSweeping: boolean;
  onToggleSweep: () => void;
  onClear: () => void;
  labels: {
    freqAxis: string;
    feAxis: string;
    nyquistLine: string;
    aboveNyquist: string;
    emptyPrompt: string;
    startSweepBtn: string;
    pauseSweepBtn: string;
    clearBtn: string;
    ampUnit: string;
  };
}

function pickNiceIntegerStep(span: number, targetCount: number): number {
  const safeSpan = Math.max(1, Math.abs(span));
  const rawStep = safeSpan / Math.max(2, targetCount);
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const candidates = [1, 2, 5, 10].map((m) => Math.max(1, Math.round(m * mag)));
  for (const c of candidates) {
    if (safeSpan / c <= targetCount + 1.5) {
      return c;
    }
  }
  return Math.max(1, Math.round(10 * mag));
}

function generateIntegerTicks(min: number, max: number, targetCount: number): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) {
    return [0, 1];
  }
  const span = max - min;
  const step = pickNiceIntegerStep(span, targetCount);
  const first = Math.ceil((min - 1e-9) / step) * step;
  const ticks: number[] = [];
  for (let v = first; v <= max + 1e-9; v += step) {
    ticks.push(Math.round(v));
  }
  if (ticks.length === 0) {
    ticks.push(Math.round(min), Math.round(max));
  }
  return ticks;
}

function formatAxisFreqInteger(hz: number): string {
  const rounded = Math.round(hz);
  if (Math.abs(rounded) >= 1000 && rounded % 1000 === 0) {
    return `${rounded / 1000}k`;
  }
  return `${rounded}`;
}

function formatFreqFull(hz: number): string {
  const rounded = Math.round(hz);
  if (rounded >= 1000) {
    const khz = rounded / 1000;
    return `${Number.isInteger(khz) ? khz.toFixed(0) : khz.toFixed(1)} kHz`;
  }
  return `${rounded} Hz`;
}

// 256-entry RGB LUT matching SpectraLab's summery warm cream -> peach -> coral -> deep rose palette
const WATERFALL_LUT: [number, number, number][] = (() => {
  const stops: [number, [number, number, number]][] = [
    [0.0, [255, 249, 247]],   // #FFF9F7 warm paper
    [0.18, [255, 224, 214]],  // #FFE0D6 soft peach
    [0.45, [244, 151, 182]],  // #F497B6 blossom pink
    [0.72, [238, 108, 77]],   // #EE6C4D vibrant coral
    [1.0, [168, 22, 74]],     // #A8164A deep rose crimson
  ];
  const lut: [number, number, number][] = new Array(256);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let s0 = stops[0];
    let s1 = stops[stops.length - 1];
    for (let j = 0; j < stops.length - 1; j++) {
      if (t >= stops[j][0] && t <= stops[j + 1][0]) {
        s0 = stops[j];
        s1 = stops[j + 1];
        break;
      }
    }
    const span = Math.max(1e-6, s1[0] - s0[0]);
    const u = Math.max(0, Math.min(1, (t - s0[0]) / span));
    lut[i] = [
      Math.round(s0[1][0] + (s1[1][0] - s0[1][0]) * u),
      Math.round(s0[1][1] + (s1[1][1] - s0[1][1]) * u),
      Math.round(s0[1][2] + (s1[1][2] - s0[1][2]) * u),
    ];
  }
  return lut;
})();

const MAX_COLUMNS = 160;

export const WaterfallStripChart: React.FC<WaterfallStripChartProps> = ({
  title,
  subtitle,
  slices,
  maxDisplayFreq,
  maxAmplitude,
  currentFe,
  isSweeping,
  onToggleSweep,
  onClear,
  labels,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(640);
  const [hoverInfo, setHoverInfo] = useState<{
    px: number;
    py: number;
    fe: number;
    freq: number;
    mag: number;
  } | null>(null);

  const height = 168;
  const padLeft = 52;
  const padRight = 18;
  const padTop = 14;
  const padBottom = 32;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 120) {
          setWidth(Math.floor(entry.contentRect.width));
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const plotW = Math.max(80, width - padLeft - padRight);
  const plotH = Math.max(50, height - padTop - padBottom);
  const safeMaxFreq = Math.max(100, Math.ceil(maxDisplayFreq));
  const safeMaxAmp = Math.max(0.5, maxAmplitude);

  const yTicks = useMemo(() => generateIntegerTicks(0, safeMaxFreq, 4), [safeMaxFreq]);

  // Precompute column pixel brightness profiles so rendering & hover lookup match 1:1
  const renderedColumns = useMemo(() => {
    const rowCount = Math.max(40, plotH);
    const freqPerRow = safeMaxFreq / rowCount;

    return slices.map((slice) => {
      const raw = new Float32Array(rowCount);
      const freqs = slice.freqs;
      const mags = slice.mags;
      const df = freqs.length > 1 ? freqs[1] - freqs[0] : 1;

      if (freqs.length > 0 && mags.length > 0) {
        for (let r = 0; r < rowCount; r++) {
          // row 0 = top (safeMaxFreq), rowCount-1 = bottom (0 Hz)
          const fHigh = safeMaxFreq - r * freqPerRow;
          const fLow = safeMaxFreq - (r + 1) * freqPerRow;
          const fMid = 0.5 * (fHigh + fLow);
          if (fMid > slice.nyquist + df * 0.5) {
            raw[r] = 0;
            continue;
          }
          const idxStart = Math.max(0, Math.floor((fLow - df * 0.5) / Math.max(1e-6, df)));
          const idxEnd = Math.min(
            freqs.length - 1,
            Math.ceil((fHigh + df * 0.5) / Math.max(1e-6, df))
          );
          let peak = 0;
          for (let i = idxStart; i <= idxEnd; i++) {
            if (mags[i] > peak) peak = mags[i];
          }
          raw[r] = peak;
        }
      }

      // Light 3-row vertical bloom so narrow FFT delta lines remain crisp & unbroken
      const smoothed = new Float32Array(rowCount);
      for (let r = 0; r < rowCount; r++) {
        const c = raw[r];
        const up = r > 0 ? raw[r - 1] * 0.42 : 0;
        const dn = r < rowCount - 1 ? raw[r + 1] * 0.42 : 0;
        smoothed[r] = Math.max(c, up, dn);
      }

      return {
        slice,
        smoothed,
      };
    });
  }, [slices, plotH, safeMaxFreq]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // Base plot background
    ctx.fillStyle = '#FFF9F7';
    ctx.fillRect(padLeft, padTop, plotW, plotH);

    const rowCount = Math.max(40, plotH);
    const totalCols = Math.max(MAX_COLUMNS, renderedColumns.length);
    const colWidth = plotW / totalCols;

    // Draw spectrogram heatmap columns aligned from the left as slices accumulate
    for (let c = 0; c < renderedColumns.length; c++) {
      const col = renderedColumns[c];
      const x0 = padLeft + c * colWidth;
      const x1 = padLeft + (c + 1) * colWidth;
      const drawW = Math.max(1, Math.ceil(x1 - x0));
      const nyqRow = Math.max(
        0,
        Math.min(rowCount, Math.round((1 - col.slice.nyquist / safeMaxFreq) * rowCount))
      );

      // Subtle shaded region above Nyquist (f > Fe/2)
      if (nyqRow > 0) {
        ctx.fillStyle = '#F5ECE9';
        ctx.fillRect(x0, padTop, drawW, nyqRow);
      }

      for (let r = nyqRow; r < rowCount; r++) {
        const val = col.smoothed[r];
        if (val <= safeMaxAmp * 0.015) continue;
        const norm = Math.min(1, Math.pow(val / safeMaxAmp, 0.62));
        const lutIdx = Math.max(1, Math.min(255, Math.round(norm * 255)));
        const [cr, cg, cb] = WATERFALL_LUT[lutIdx];
        ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
        const y0 = padTop + (r / rowCount) * plotH;
        const y1 = padTop + ((r + 1) / rowCount) * plotH;
        ctx.fillRect(x0, y0, drawW, Math.max(1, Math.ceil(y1 - y0)));
      }

      // Cycle restart hairline marker when sweep loops 1k -> 20k
      if (col.slice.isCycleStart && c > 0) {
        ctx.save();
        ctx.strokeStyle = 'rgba(214, 51, 108, 0.35)';
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.moveTo(x0, padTop);
        ctx.lineTo(x0, padTop + plotH);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Horizontal integer frequency gridlines & labels
    ctx.lineWidth = 1;
    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    for (const tickVal of yTicks) {
      const py = padTop + (1 - tickVal / safeMaxFreq) * plotH;
      if (py < padTop - 2 || py > padTop + plotH + 2) continue;
      ctx.strokeStyle = 'rgba(240, 213, 206, 0.72)';
      ctx.beginPath();
      ctx.moveTo(padLeft, py);
      ctx.lineTo(padLeft + plotW, py);
      ctx.stroke();

      ctx.fillStyle = '#6A4C55';
      ctx.fillText(formatAxisFreqInteger(tickVal), padLeft - 6, py);
    }

    // Overlay Nyquist curve Fe/2 across recorded slices
    if (renderedColumns.length >= 1) {
      ctx.save();
      ctx.strokeStyle = '#1F7A5C';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      let started = false;
      for (let c = 0; c < renderedColumns.length; c++) {
        const cx = padLeft + (c + 0.5) * colWidth;
        const nyqClamped = Math.max(0, Math.min(safeMaxFreq, renderedColumns[c].slice.nyquist));
        const cy = padTop + (1 - nyqClamped / safeMaxFreq) * plotH;
        if (!started) {
          ctx.moveTo(cx, cy);
          started = true;
        } else {
          ctx.lineTo(cx, cy);
        }
      }
      ctx.stroke();
      ctx.restore();

      // Active Nyquist badge at the latest recorded frame
      const lastCol = renderedColumns[renderedColumns.length - 1];
      const lastX = padLeft + (renderedColumns.length - 0.5) * colWidth;
      const lastNyq = Math.max(0, Math.min(safeMaxFreq, lastCol.slice.nyquist));
      const lastY = padTop + (1 - lastNyq / safeMaxFreq) * plotH;

      ctx.fillStyle = '#1F7A5C';
      ctx.beginPath();
      ctx.arc(lastX, lastY, 3.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.textAlign = lastX > padLeft + plotW - 60 ? 'right' : 'left';
      ctx.textBaseline = lastY < padTop + 16 ? 'top' : 'bottom';
      const labelOffsetX = lastX > padLeft + plotW - 60 ? -6 : 6;
      const labelOffsetY = lastY < padTop + 16 ? 4 : -4;
      ctx.fillText(
        `Fe/2=${formatAxisFreqInteger(lastCol.slice.nyquist)}`,
        lastX + labelOffsetX,
        lastY + labelOffsetY
      );
    }

    // Bottom X-axis Fe labels sampled cleanly without overlap
    ctx.font = '10.5px "JetBrains Mono", monospace';
    ctx.fillStyle = '#6A4C55';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    let lastLabelX = -Infinity;
    for (let c = 0; c < renderedColumns.length; c++) {
      const cx = padLeft + (c + 0.5) * colWidth;
      const isLast = c === renderedColumns.length - 1;
      if (cx - lastLabelX >= 62 || (isLast && cx - lastLabelX >= 40)) {
        if (cx >= padLeft + 18 && cx <= padLeft + plotW - 14) {
          ctx.strokeStyle = '#DFC0B7';
          ctx.beginPath();
          ctx.moveTo(cx, padTop + plotH);
          ctx.lineTo(cx, padTop + plotH + 4);
          ctx.stroke();
          ctx.fillText(
            formatAxisFreqInteger(renderedColumns[c].slice.fe),
            cx,
            padTop + plotH + 6
          );
          lastLabelX = cx;
        }
      }
    }

    // Plot frame border
    ctx.strokeStyle = '#DFC0B7';
    ctx.lineWidth = 1;
    ctx.strokeRect(padLeft, padTop, plotW, plotH);

    // Axis titles
    ctx.font = '600 10.5px "DM Sans", sans-serif';
    ctx.fillStyle = '#825F67';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText(labels.feAxis, padLeft + plotW, height - 2);

    ctx.save();
    ctx.translate(13, padTop + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(labels.freqAxis, 0, 0);
    ctx.restore();

    // Hover crosshair
    if (hoverInfo) {
      ctx.save();
      ctx.strokeStyle = 'rgba(49, 27, 36, 0.45)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(hoverInfo.px, padTop);
      ctx.lineTo(hoverInfo.px, padTop + plotH);
      ctx.moveTo(padLeft, hoverInfo.py);
      ctx.lineTo(padLeft + plotW, hoverInfo.py);
      ctx.stroke();
      ctx.restore();
    }
  }, [
    width,
    height,
    padLeft,
    padTop,
    plotW,
    plotH,
    renderedColumns,
    safeMaxFreq,
    safeMaxAmp,
    yTicks,
    hoverInfo,
    labels.feAxis,
    labels.freqAxis,
  ]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;

    if (
      px < padLeft ||
      px > padLeft + plotW ||
      py < padTop ||
      py > padTop + plotH ||
      renderedColumns.length === 0
    ) {
      setHoverInfo(null);
      return;
    }

    const totalCols = Math.max(MAX_COLUMNS, renderedColumns.length);
    const colIdx = Math.floor(((px - padLeft) / plotW) * totalCols);
    if (colIdx < 0 || colIdx >= renderedColumns.length) {
      setHoverInfo(null);
      return;
    }

    const col = renderedColumns[colIdx];
    const rowCount = col.smoothed.length;
    const rowIdx = Math.max(
      0,
      Math.min(rowCount - 1, Math.floor(((py - padTop) / plotH) * rowCount))
    );
    const freq = Math.round((1 - (py - padTop) / plotH) * safeMaxFreq);
    const mag = col.smoothed[rowIdx] ?? 0;

    setHoverInfo({
      px,
      py,
      fe: col.slice.fe,
      freq,
      mag,
    });
  };

  return (
    <div className="rounded-2xl bg-white border border-[#F0D5CE] p-4 shadow-[0_1px_3px_rgba(214,51,108,0.03)]">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-start justify-between gap-2 mb-2.5">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-[#311B24]">{title}</h3>
          <p className="text-xs text-[#73545B] mt-0.5">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleSweep}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#FFE0D6] hover:bg-[#FFD0C2] text-[#8F2D14] border border-[#F3B09C] transition-colors cursor-pointer whitespace-nowrap"
          >
            {isSweeping ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isSweeping ? labels.pauseSweepBtn : labels.startSweepBtn}</span>
          </button>

          {slices.length > 1 && (
            <button
              type="button"
              onClick={onClear}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#FFF8F6] hover:bg-[#FFECE8] text-[#73545B] hover:text-[#311B24] border border-[#F0D5CE] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{labels.clearBtn}</span>
            </button>
          )}
        </div>
      </div>

      {/* Canvas Container */}
      <div ref={containerRef} className="relative w-full">
        <canvas
          ref={canvasRef}
          style={{ width: `${width}px`, height: `${height}px` }}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverInfo(null)}
          className="block rounded-xl cursor-crosshair"
        />

        {slices.length <= 1 && !isSweeping && (
          <div className="pointer-events-none absolute inset-y-3 left-[64px] right-4 flex items-center justify-center">
            <span className="rounded-lg bg-white/90 border border-[#F0D5CE] px-3 py-1.5 text-xs text-[#73545B] shadow-xs">
              {labels.emptyPrompt}
            </span>
          </div>
        )}

        {hoverInfo && (
          <div
            className="pointer-events-none absolute top-2 right-4 rounded-lg bg-white/95 border border-[#E8C5BD] px-2.5 py-1 text-[11px] font-mono-tabular text-[#311B24] shadow-xs"
          >
            Fe = <strong>{formatFreqFull(hoverInfo.fe)}</strong>
            <span aria-hidden="true"> · </span>
            f = <strong>{hoverInfo.freq} Hz</strong>
            <span aria-hidden="true"> · </span>
            |X| = <strong>{hoverInfo.mag.toFixed(2)} {labels.ampUnit}</strong>
          </div>
        )}
      </div>

      {/* Compact Legend + Color Scale */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3 text-[11px] text-[#73545B]">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-4 border-t-2 border-dashed border-[#1F7A5C]" />
            <span className="font-medium text-[#14533D]">{labels.nyquistLine}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3 h-3 rounded-xs bg-[#F5ECE9] border border-[#DFC0B7]" />
            <span>{labels.aboveNyquist}</span>
          </span>
        </div>

        <div className="flex items-center gap-2 font-mono-tabular">
          <span>0 {labels.ampUnit}</span>
          <span
            className="inline-block w-24 h-2.5 rounded-sm border border-[#E8C5BD]"
            style={{
              background:
                'linear-gradient(90deg, #FFF9F7 0%, #FFE0D6 22%, #F497B6 50%, #EE6C4D 76%, #A8164A 100%)',
            }}
          />
          <span>
            {Math.ceil(safeMaxAmp)} {labels.ampUnit}
          </span>
          <span aria-hidden="true">·</span>
          <span>Fe: {formatFreqFull(currentFe)}</span>
        </div>
      </div>
    </div>
  );
};
