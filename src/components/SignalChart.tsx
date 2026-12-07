import React, { useEffect, useRef, useState } from 'react';

export interface ChartSeries {
  id: string;
  label: string;
  x: number[];
  y: number[];
  color: string;
  type: 'line' | 'stems' | 'dashed' | 'dots';
  lineWidth?: number;
  fillUnder?: string;
}

export interface VerticalMarker {
  x: number;
  label: string;
  color: string;
  dashed?: boolean;
}

export interface ShadedBand {
  xMin: number;
  xMax: number;
  color: string;
  label?: string;
}

export interface HighlightedStem {
  x: number;
  y: number;
  color: string;
  label?: string;
}

export interface AliasArrow {
  fromX: number;
  toX: number;
  y: number;
  label: string;
}

interface SignalChartProps {
  title: string;
  subtitle?: string;
  xLabel: string;
  yLabel: string;
  series: ChartSeries[];
  xMin: number;
  xMax: number;
  yMin?: number;
  yMax?: number;
  markers?: VerticalMarker[];
  shadedBand?: ShadedBand;
  highlightedStems?: HighlightedStem[];
  aliasArrows?: AliasArrow[];
  height?: number;
  xFormatter?: (x: number) => string;
  yFormatter?: (y: number) => string;
  hoverXFormatter?: (x: number) => string;
  hoverYFormatter?: (y: number) => string;
  footerAction?: React.ReactNode;
}

/**
 * Generates crisp integer tick values from {1, 2, 5} * 10^p steps
 * so charts never display awkward fractional ticks like 7.5 or 166.7.
 */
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

export const SignalChart: React.FC<SignalChartProps> = ({
  title,
  subtitle,
  xLabel,
  yLabel,
  series,
  xMin,
  xMax,
  yMin: propYMin,
  yMax: propYMax,
  markers = [],
  shadedBand,
  highlightedStems = [],
  aliasArrows = [],
  height = 240,
  xFormatter = (v) => `${Math.round(v)}`,
  yFormatter = (v) => `${Math.round(v)}`,
  hoverXFormatter,
  hoverYFormatter,
  footerAction,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(640);
  const [hoverPos, setHoverPos] = useState<{
    px: number;
    py: number;
    xVal: number;
    yVal: number;
  } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 100) {
          setWidth(Math.floor(entry.contentRect.width));
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  let rawYMin = propYMin ?? Infinity;
  let rawYMax = propYMax ?? -Infinity;
  if (propYMin === undefined || propYMax === undefined) {
    for (const s of series) {
      for (let i = 0; i < s.y.length; i++) {
        const v = s.y[i];
        if (Number.isFinite(v)) {
          if (propYMin === undefined && v < rawYMin) rawYMin = v;
          if (propYMax === undefined && v > rawYMax) rawYMax = v;
        }
      }
    }
    for (const st of highlightedStems) {
      if (propYMax === undefined && st.y > rawYMax) rawYMax = st.y;
    }
    if (!Number.isFinite(rawYMin) || !Number.isFinite(rawYMax)) {
      rawYMin = -1;
      rawYMax = 1;
    }
    if (Math.abs(rawYMax - rawYMin) < 1e-6) {
      rawYMin -= 1;
      rawYMax += 1;
    }
  }

  // Snap Y bounds cleanly to integer step boundaries for clear TP-style integer axis ticks
  let yMin = rawYMin;
  let yMax = rawYMax;
  if (propYMin === undefined || propYMax === undefined) {
    const pad = (rawYMax - rawYMin) * 0.12;
    const minWithPad = propYMin !== undefined ? propYMin : rawYMin >= 0 ? 0 : rawYMin - pad;
    const maxWithPad = propYMax !== undefined ? propYMax : rawYMax + pad;
    const step = pickNiceIntegerStep(Math.max(1, maxWithPad - minWithPad), 4);
    yMin = propYMin !== undefined ? propYMin : Math.floor(minWithPad / step) * step;
    yMax = propYMax !== undefined ? propYMax : Math.ceil(maxWithPad / step) * step;
    if (yMax <= yMin) yMax = yMin + 1;
  } else {
    yMin = Math.floor(propYMin);
    yMax = Math.ceil(propYMax);
    if (yMax <= yMin) yMax = yMin + 1;
  }

  const padLeft = 52;
  const padRight = 18;
  const padTop = 26;
  const padBottom = 34;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const plotW = Math.max(40, width - padLeft - padRight);
    const plotH = Math.max(40, height - padTop - padBottom);

    const toPxX = (x: number) => padLeft + ((x - xMin) / Math.max(1e-9, xMax - xMin)) * plotW;
    const toPxY = (y: number) => padTop + (1 - (y - yMin) / Math.max(1e-9, yMax - yMin)) * plotH;

    // Warm rose-ivory oscilloscope canvas interior
    ctx.fillStyle = '#FFFBF9';
    ctx.fillRect(padLeft, padTop, plotW, plotH);

    // Optional shaded Nyquist band
    if (shadedBand) {
      const bx0 = Math.max(padLeft, toPxX(shadedBand.xMin));
      const bx1 = Math.min(padLeft + plotW, toPxX(shadedBand.xMax));
      if (bx1 > bx0) {
        ctx.fillStyle = shadedBand.color;
        ctx.fillRect(bx0, padTop, bx1 - bx0, plotH);
        if (shadedBand.label) {
          ctx.fillStyle = '#1F7A5C';
          ctx.font = '600 10px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(shadedBand.label, (bx0 + bx1) / 2, padTop + 14);
        }
      }
    }

    // Horizontal grid & crisp integer Y ticks
    const yTickValues = generateIntegerTicks(yMin, yMax, 4);
    ctx.strokeStyle = '#F5E1DC';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#73545B';
    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';

    for (const val of yTickValues) {
      const py = toPxY(val);
      if (py < padTop - 2 || py > padTop + plotH + 2) continue;
      ctx.beginPath();
      ctx.moveTo(padLeft, py);
      ctx.lineTo(padLeft + plotW, py);
      ctx.stroke();
      ctx.fillText(yFormatter(val), padLeft - 7, py + 3);
    }

    // Vertical grid & crisp integer X ticks
    const targetXCount = width < 420 ? 4 : 6;
    const xTickValues = generateIntegerTicks(xMin, xMax, targetXCount);
    ctx.textAlign = 'center';
    for (const val of xTickValues) {
      const px = toPxX(val);
      if (px < padLeft - 2 || px > padLeft + plotW + 2) continue;
      ctx.strokeStyle = '#F5E1DC';
      ctx.beginPath();
      ctx.moveTo(px, padTop);
      ctx.lineTo(px, padTop + plotH);
      ctx.stroke();
      ctx.fillStyle = '#73545B';
      ctx.fillText(xFormatter(val), px, padTop + plotH + 15);
    }

    // Zero baseline
    if (yMin < 0 && yMax > 0) {
      const zy = toPxY(0);
      ctx.strokeStyle = '#DFBEB6';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padLeft, zy);
      ctx.lineTo(padLeft + plotW, zy);
      ctx.stroke();
    }

    // Vertical markers
    for (const m of markers) {
      if (m.x < xMin || m.x > xMax) continue;
      const mx = toPxX(m.x);
      ctx.save();
      ctx.strokeStyle = m.color;
      ctx.lineWidth = 1.25;
      if (m.dashed !== false) ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(mx, padTop);
      ctx.lineTo(mx, padTop + plotH);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = m.color;
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(m.label, mx, padTop - 7);
    }

    // Clip curves
    ctx.save();
    ctx.beginPath();
    ctx.rect(padLeft, padTop, plotW, plotH);
    ctx.clip();

    for (const s of series) {
      if (s.x.length === 0) continue;

      if (s.type === 'line' || s.type === 'dashed') {
        if (s.fillUnder) {
          ctx.beginPath();
          let started = false;
          let firstPxX = padLeft;
          let lastPxX = padLeft;
          for (let i = 0; i < s.x.length; i++) {
            if (s.x[i] < xMin || s.x[i] > xMax) continue;
            const px = toPxX(s.x[i]);
            const py = toPxY(s.y[i]);
            if (!started) {
              firstPxX = px;
              ctx.moveTo(px, toPxY(Math.max(yMin, 0)));
              ctx.lineTo(px, py);
              started = true;
            } else {
              ctx.lineTo(px, py);
            }
            lastPxX = px;
          }
          if (started) {
            ctx.lineTo(lastPxX, toPxY(Math.max(yMin, 0)));
            ctx.lineTo(firstPxX, toPxY(Math.max(yMin, 0)));
            ctx.closePath();
            ctx.fillStyle = s.fillUnder;
            ctx.fill();
          }
        }

        ctx.save();
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.lineWidth ?? 2;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        if (s.type === 'dashed') ctx.setLineDash([5, 4]);
        ctx.beginPath();
        let started = false;
        for (let i = 0; i < s.x.length; i++) {
          if (s.x[i] < xMin - (xMax - xMin) * 0.05 || s.x[i] > xMax + (xMax - xMin) * 0.05) {
            continue;
          }
          const px = toPxX(s.x[i]);
          const py = toPxY(s.y[i]);
          if (!started) {
            ctx.moveTo(px, py);
            started = true;
          } else {
            ctx.lineTo(px, py);
          }
        }
        ctx.stroke();
        ctx.restore();
      } else if (s.type === 'stems' || s.type === 'dots') {
        const baseY = toPxY(Math.max(yMin, 0));
        ctx.strokeStyle = s.color;
        ctx.fillStyle = s.color;
        ctx.lineWidth = s.lineWidth ?? 1.5;

        for (let i = 0; i < s.x.length; i++) {
          if (s.x[i] < xMin || s.x[i] > xMax) continue;
          const px = toPxX(s.x[i]);
          const py = toPxY(s.y[i]);
          if (s.type === 'stems') {
            ctx.beginPath();
            ctx.moveTo(px, baseY);
            ctx.lineTo(px, py);
            ctx.stroke();
          }
          ctx.beginPath();
          ctx.arc(px, py, 3.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Highlighted stems (aliased peaks & FFT harmonic pins)
    for (const hs of highlightedStems) {
      if (hs.x < xMin || hs.x > xMax) continue;
      const px = toPxX(hs.x);
      const py = toPxY(hs.y);
      const baseY = toPxY(Math.max(yMin, 0));
      ctx.save();
      ctx.strokeStyle = hs.color;
      ctx.fillStyle = hs.color;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(px, baseY);
      ctx.lineTo(px, py);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(px, py, 4.5, 0, Math.PI * 2);
      ctx.fill();

      if (hs.label) {
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(hs.label, px, Math.max(padTop + 12, py - 9));
      }
      ctx.restore();
    }

    // Curved folding arrows when aliasing occurs
    for (const arr of aliasArrows) {
      const fx = toPxX(arr.fromX);
      const tx = toPxX(arr.toX);
      const ay = Math.max(padTop + 26, toPxY(arr.y));
      const midX = (fx + tx) / 2;
      const arcPeakY = Math.max(padTop + 18, ay - 26);

      ctx.save();
      ctx.strokeStyle = '#EE6C4D';
      ctx.fillStyle = '#EE6C4D';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(fx, ay);
      ctx.quadraticCurveTo(midX, arcPeakY, tx, ay);
      ctx.stroke();
      ctx.setLineDash([]);

      const dir = tx < fx ? -1 : 1;
      ctx.beginPath();
      ctx.moveTo(tx, ay);
      ctx.lineTo(tx - dir * 6, ay - 5);
      ctx.lineTo(tx - dir * 2, ay - 8);
      ctx.closePath();
      ctx.fill();

      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(arr.label, midX, arcPeakY - 4);
      ctx.restore();
    }

    // Interactive hover crosshair
    if (hoverPos) {
      ctx.save();
      ctx.strokeStyle = 'rgba(214, 51, 108, 0.45)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(hoverPos.px, padTop);
      ctx.lineTo(hoverPos.px, padTop + plotH);
      ctx.moveTo(padLeft, hoverPos.py);
      ctx.lineTo(padLeft + plotW, hoverPos.py);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();

    // Plot frame
    ctx.strokeStyle = '#E8C5BD';
    ctx.lineWidth = 1;
    ctx.strokeRect(padLeft, padTop, plotW, plotH);

    // Axis labels
    ctx.fillStyle = '#73545B';
    ctx.font = '500 11px "DM Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(xLabel, padLeft + plotW / 2, height - 4);

    ctx.save();
    ctx.translate(14, padTop + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(yLabel, 0, 0);
    ctx.restore();
  }, [
    width,
    height,
    series,
    xMin,
    xMax,
    yMin,
    yMax,
    markers,
    shadedBand,
    highlightedStems,
    aliasArrows,
    hoverPos,
    xLabel,
    yLabel,
    xFormatter,
    yFormatter,
  ]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const plotW = Math.max(40, width - padLeft - padRight);
    const plotH = Math.max(40, height - padTop - padBottom);

    if (px < padLeft || px > padLeft + plotW || py < padTop || py > padTop + plotH) {
      setHoverPos(null);
      return;
    }

    const xVal = xMin + ((px - padLeft) / plotW) * (xMax - xMin);
    const yVal = yMax - ((py - padTop) / plotH) * (yMax - yMin);
    setHoverPos({ px, py, xVal, yVal });
  };

  const displayHoverX = hoverPos
    ? hoverXFormatter
      ? hoverXFormatter(hoverPos.xVal)
      : Math.abs(hoverPos.xVal) >= 100
        ? `${Math.round(hoverPos.xVal)}`
        : hoverPos.xVal.toFixed(1)
    : '';

  const displayHoverY = hoverPos
    ? hoverYFormatter
      ? hoverYFormatter(hoverPos.yVal)
      : hoverPos.yVal.toFixed(2)
    : '';

  return (
    <div
      ref={containerRef}
      className="rounded-2xl bg-white border border-[#F0D5CE] p-4 flex flex-col gap-2.5 shadow-[0_1px_4px_rgba(214,51,108,0.04)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[#311B24]">{title}</h3>
          {subtitle && <p className="text-xs text-[#73545B] mt-0.5">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-[#73545B]">
          {series.map((s) => (
            <span key={s.id} className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span
                className="inline-block w-3 h-0.5 rounded-full"
                style={{
                  backgroundColor: s.color,
                  borderBottom: s.type === 'dashed' ? `2px dashed ${s.color}` : undefined,
                }}
              />
              <span>{s.label}</span>
            </span>
          ))}
        </div>
      </div>

      <div className="relative w-full">
        <canvas
          ref={canvasRef}
          style={{ width: '100%', height: `${height}px` }}
          className="cursor-crosshair block"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverPos(null)}
        />
        {hoverPos && (
          <div className="pointer-events-none absolute top-7 right-6 rounded-md bg-[#FFF7F5]/95 border border-[#E8C5BD] px-2.5 py-1 text-[11px] font-mono-tabular text-[#311B24] shadow-xs">
            x: {displayHoverX} · y: {displayHoverY}
          </div>
        )}
      </div>

      {footerAction && (
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#F7E5E0]">
          {footerAction}
        </div>
      )}
    </div>
  );
};
