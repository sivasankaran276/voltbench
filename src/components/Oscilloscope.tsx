import { AlertTriangle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { DsoRingBuffer, ScopeMetrics } from '../hooks/useSimulation';
import { RotaryKnob } from './ui/RotaryKnob';

export interface OscilloscopeProps {
  dsoBufferRef: RefObject<DsoRingBuffer>;
  metrics: ScopeMetrics;
  ch1Label: string;
  ch2Label: string;
  voltsPerDiv: number;
  onChangeVoltsPerDiv: (v: number) => void;
  timePerDiv: number;
  onChangeTimePerDiv: (t: number) => void;
  verticalPosition: number;
  onChangeVerticalPosition: (pos: number) => void;
}

const VOLTS_PER_DIV_STEPS = [0.5, 1, 2, 5, 10] as const;
const TIME_PER_DIV_STEPS = [0.0001, 0.0002, 0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05] as const;

const HORIZ_DIVS = 10;
const VERT_DIVS = 8;

function formatVoltsPerDiv(v: number): string {
  return v < 1 ? `${(v * 1000).toFixed(0)} mV` : `${v} V`;
}

function formatTimePerDiv(s: number): string {
  if (s >= 1e-3) {
    const ms = s * 1e3;
    return `${ms >= 1 ? ms.toFixed(0) : ms.toFixed(1)} ms`;
  }
  return `${(s * 1e6).toFixed(0)} µs`;
}

function formatFreqParts(hz: number): { value: string; unit: string } {
  if (!Number.isFinite(hz) || hz < 0.5) return { value: 'DC', unit: '' };
  if (hz >= 1000) return { value: (hz / 1000).toFixed(2), unit: 'kHz' };
  return { value: hz.toFixed(1), unit: 'Hz' };
}

function formatSignedValue(v: number, decimals = 2): string {
  if (!Number.isFinite(v)) return (0).toFixed(decimals);
  return v < 0 ? `−${Math.abs(v).toFixed(decimals)}` : v.toFixed(decimals);
}

export function Oscilloscope({
  dsoBufferRef,
  metrics,
  ch1Label,
  ch2Label,
  voltsPerDiv,
  onChangeVoltsPerDiv,
  timePerDiv,
  onChangeTimePerDiv,
  verticalPosition,
  onChangeVerticalPosition,
}: OscilloscopeProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const [showCh1, setShowCh1] = useState(true);
  const [showCh2, setShowCh2] = useState(true);

  // Keep render config in a ref so the 60fps Canvas loop never restarts unnecessarily
  const configRef = useRef({
    voltsPerDiv,
    timePerDiv,
    verticalPosition,
    showCh1,
    showCh2,
  });

  useEffect(() => {
    configRef.current = {
      voltsPerDiv,
      timePerDiv,
      verticalPosition,
      showCh1,
      showCh2,
    };
  }, [voltsPerDiv, timePerDiv, verticalPosition, showCh1, showCh2]);

  // 60fps HTML5 Canvas DSO Renderer reading directly from dsoBufferRef
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrapper = wrapperRef.current;
    if (!canvas || !wrapper) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 320;
    let height = 140;

    const resize = () => {
      const rect = wrapper.getBoundingClientRect();
      width = Math.max(120, Math.floor(rect.width));
      height = Math.max(80, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrapper);

    let rafId = 0;

    const drawFrame = () => {
      const {
        voltsPerDiv: vDiv,
        timePerDiv: tDiv,
        verticalPosition: vPos,
        showCh1: en1,
        showCh2: en2,
      } = configRef.current;

      // 1. Background CRT cavity fill
      ctx.fillStyle = '#071115';
      ctx.fillRect(0, 0, width, height);

      // Subtle CRT radial glow
      const bgGrad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        10,
        width * 0.5,
        height * 0.5,
        width * 0.7,
      );
      bgGrad.addColorStop(0, 'rgba(34, 211, 238, 0.05)');
      bgGrad.addColorStop(1, 'rgba(0, 0, 0, 0.32)');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // 2. Graticule grid (10x8 divisions)
      const dx = width / HORIZ_DIVS;
      const dy = height / VERT_DIVS;
      const midX = width / 2;
      const midY = height / 2;

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.13)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 1; i < HORIZ_DIVS; i++) {
        const x = Math.round(i * dx) + 0.5;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
      }
      for (let j = 1; j < VERT_DIVS; j++) {
        const y = Math.round(j * dy) + 0.5;
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }
      ctx.stroke();

      // Center crosshairs with sub-ticks
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.beginPath();
      ctx.moveTo(0, Math.round(midY) + 0.5);
      ctx.lineTo(width, Math.round(midY) + 0.5);
      ctx.moveTo(Math.round(midX) + 0.5, 0);
      ctx.lineTo(Math.round(midX) + 0.5, height);
      ctx.stroke();

      // Fine tick notches on center axes
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.beginPath();
      for (let t = 0; t <= HORIZ_DIVS * 5; t++) {
        const x = (t / (HORIZ_DIVS * 5)) * width;
        ctx.moveTo(x, midY - 2);
        ctx.lineTo(x, midY + 2);
      }
      for (let t = 0; t <= VERT_DIVS * 5; t++) {
        const y = (t / (VERT_DIVS * 5)) * height;
        ctx.moveTo(midX - 2, y);
        ctx.lineTo(midX + 2, y);
      }
      ctx.stroke();

      // 3. Plot ring buffer waveforms with rising-edge trigger lock on CH1
      const buf = dsoBufferRef.current;
      const count = buf.count;
      const cap = buf.capacity;
      const windowTime = tDiv * HORIZ_DIVS;

      if (count >= 2) {
        const oldestIdx = (buf.head - count + cap) % cap;
        const newestIdx = (buf.head - 1 + cap) % cap;
        const tEnd = buf.time[newestIdx];

        // Estimate CH1 midpoint for trigger level
        const scanLen = Math.min(count, 400);
        let c1Min = Infinity;
        let c1Max = -Infinity;
        for (let k = count - scanLen; k < count; k++) {
          const v = buf.ch1[(oldestIdx + k) % cap];
          if (v < c1Min) c1Min = v;
          if (v > c1Max) c1Max = v;
        }
        const trigLevel = (c1Min + c1Max) / 2;
        const hasAcTrigger = c1Max - c1Min > 0.1;

        // Default left-edge start time
        let tStart = tEnd - windowTime;

        // Search backwards for the latest rising trigger crossing that still leaves >= windowTime of data
        if (hasAcTrigger) {
          const latestAllowedStart = tEnd - windowTime;
          for (let k = count - 2; k >= 1; k--) {
            const idxCurr = (oldestIdx + k) % cap;
            const tCurr = buf.time[idxCurr];
            if (tCurr > latestAllowedStart) continue;

            const idxPrev = (oldestIdx + k - 1) % cap;
            const vPrev = buf.ch1[idxPrev];
            const vCurr = buf.ch1[idxCurr];
            if (vPrev < trigLevel && vCurr >= trigLevel) {
              const frac = vCurr !== vPrev ? (trigLevel - vPrev) / (vCurr - vPrev) : 0;
              tStart = buf.time[idxPrev] + frac * (tCurr - buf.time[idxPrev]);
              break;
            }
          }
        }

        const voltsToY = (volts: number) => {
          const divs = volts / vDiv + vPos;
          return midY - divs * dy;
        };

        const drawChannel = (data: Float32Array, strokeColor: string, glowColor: string) => {
          ctx.save();
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = 2;
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          ctx.shadowColor = glowColor;
          ctx.shadowBlur = 6;
          ctx.beginPath();

          let started = false;
          for (let k = 0; k < count; k++) {
            const idx = (oldestIdx + k) % cap;
            const t = buf.time[idx];
            if (t < tStart - buf.lastDt * 2) continue;
            if (t > tStart + windowTime + buf.lastDt * 2) break;

            const x = ((t - tStart) / windowTime) * width;
            const y = voltsToY(data[idx]);
            if (!started) {
              ctx.moveTo(x, y);
              started = true;
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.stroke();
          ctx.restore();
        };

        // Ground reference marker on left edge (shifted by verticalPosition)
        const gndY = voltsToY(0);
        if (gndY >= 4 && gndY <= height - 4) {
          ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
          ctx.beginPath();
          ctx.moveTo(0, gndY - 3.5);
          ctx.lineTo(6, gndY);
          ctx.lineTo(0, gndY + 3.5);
          ctx.closePath();
          ctx.fill();
        }

        if (en1) {
          drawChannel(buf.ch1, '#FACC15', 'rgba(250, 204, 21, 0.55)');
        }
        if (en2) {
          drawChannel(buf.ch2, '#22D3EE', 'rgba(34, 211, 238, 0.55)');
        }
      }

      // 4. Subtle on-screen scale overlay (top-left) with crisp pill backing
      const scaleText = `${formatVoltsPerDiv(vDiv)}/div  ·  ${formatTimePerDiv(tDiv)}/div`;
      ctx.save();
      ctx.font = '500 10px "JetBrains Mono", ui-monospace, Consolas, monospace';
      const textMetrics = ctx.measureText(scaleText);
      const pillW = Math.min(textMetrics.width + 12, width - 12);
      ctx.fillStyle = 'rgba(7, 17, 21, 0.78)';
      ctx.fillRect(6, 4, pillW, 15);
      ctx.fillStyle = 'rgba(203, 213, 225, 0.85)';
      ctx.textBaseline = 'middle';
      ctx.fillText(scaleText, 12, 11.5, Math.max(40, width - 24));
      ctx.restore();

      rafId = window.requestAnimationFrame(drawFrame);
    };

    rafId = window.requestAnimationFrame(drawFrame);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [dsoBufferRef]);

  const ch1Freq = formatFreqParts(metrics.ch1Freq);

  return (
    <section className="vb-bezel-panel rounded-lg flex flex-col min-w-0 h-full overflow-hidden select-none">
      {/* Header Bar */}
      <div className="px-3 py-1.5 bg-[#1d242c] border-b border-black/50 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="panel-silkscreen text-[#CBD5E1] truncate">
            Digital Storage Oscilloscope (DSO)
          </span>
          <span className="text-[9px] font-semibold font-mono-tabular text-emerald-300/85 px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/30 shrink-0">
            TRIG AUTO
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Channel Enable Toggles */}
          <button
            type="button"
            onClick={() => setShowCh1((p) => !p)}
            className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold font-mono-tabular border cursor-pointer transition-colors ${
              showCh1
                ? 'bg-yellow-500/15 text-yellow-300 border-yellow-400/50'
                : 'bg-slate-800/70 text-[#64748B] border-slate-700'
            }`}
          >
            CH1
          </button>
          <button
            type="button"
            onClick={() => setShowCh2((p) => !p)}
            className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold font-mono-tabular border cursor-pointer transition-colors ${
              showCh2
                ? 'bg-cyan-500/15 text-cyan-300 border-cyan-400/50'
                : 'bg-slate-800/70 text-[#64748B] border-slate-700'
            }`}
          >
            CH2
          </button>

          {/* Clipping Warning Badge */}
          <div
            className={`px-2 py-0.5 rounded text-[9.5px] font-bold font-mono-tabular border flex items-center gap-1 transition-all ${
              metrics.isClipping
                ? 'bg-red-950/90 text-red-200 border-red-500/70 shadow-[0_0_10px_rgba(239,68,68,0.4)] animate-pulse'
                : 'bg-[#131920] text-[#64748B] border-slate-700/60'
            }`}
          >
            <AlertTriangle size={10} />
            <span>{metrics.isClipping ? (metrics.clipReason ?? 'CLIPPING') : 'NO CLIP'}</span>
          </div>
        </div>
      </div>

      {/* Scope Body: Left 60fps Canvas + Right Knobs & Auto-Metrics */}
      <div className="flex-1 min-h-0 p-2 grid grid-cols-[minmax(220px,1.25fr)_minmax(240px,1fr)] gap-2.5">
        {/* Recessed CRT Canvas Cavity */}
        <div
          ref={wrapperRef}
          className="vb-scope-cavity rounded-md overflow-hidden relative w-full h-full min-h-[120px]"
        >
          <canvas ref={canvasRef} className="block w-full h-full" />
        </div>

        {/* Right Side: Rotary Controls + Bottom Auto-Calculated Metric Cards */}
        <div className="flex flex-col justify-between min-h-0 gap-1.5">
          {/* 3 Rotary Knobs */}
          <div className="flex items-start justify-around gap-1 pt-0.5">
            <RotaryKnob
              label="Volts/Div"
              value={voltsPerDiv}
              min={VOLTS_PER_DIV_STEPS[0]}
              max={VOLTS_PER_DIV_STEPS[VOLTS_PER_DIV_STEPS.length - 1]}
              steps={VOLTS_PER_DIV_STEPS}
              defaultValue={2}
              size="sm"
              accent="yellow"
              showValue
              formatValue={formatVoltsPerDiv}
              onChange={onChangeVoltsPerDiv}
            />
            <RotaryKnob
              label="Time/Div"
              value={timePerDiv}
              min={TIME_PER_DIV_STEPS[0]}
              max={TIME_PER_DIV_STEPS[TIME_PER_DIV_STEPS.length - 1]}
              steps={TIME_PER_DIV_STEPS}
              defaultValue={0.005}
              size="sm"
              accent="cyan"
              showValue
              formatValue={formatTimePerDiv}
              onChange={onChangeTimePerDiv}
            />
            <RotaryKnob
              label="Position"
              value={verticalPosition}
              min={-3}
              max={3}
              step={0.25}
              defaultValue={0}
              size="sm"
              accent="neutral"
              showValue
              formatValue={(v) =>
                v < 0 ? `−${Math.abs(v).toFixed(1)} d` : `+${v.toFixed(1)} d`
              }
              onChange={onChangeVerticalPosition}
            />
          </div>

          {/* Bottom Metric Cards */}
          <div className="grid grid-cols-2 gap-1.5 shrink-0">
            {/* CH1 Yellow Metric Card */}
            <div className="rounded-md bg-[#161c22] border border-yellow-400/35 px-2 py-1.5 shadow-[inset_0_1px_0_rgba(250,204,21,0.12)]">
              <div className="flex items-center justify-between text-[9.5px] font-semibold tracking-[0.04em] text-yellow-300 leading-none mb-1">
                <span className="truncate">CH1 · {ch1Label}</span>
              </div>
              <div className="font-mono-tabular leading-tight flex items-baseline justify-between gap-1">
                <span className="whitespace-nowrap">
                  <strong className="text-[12px] font-bold text-[#F1F5F9]">
                    {metrics.ch1Vpp.toFixed(1)}
                  </strong>
                  <span className="text-[9px] font-medium text-[#94A3B8] ml-0.5">Vpp</span>
                </span>
                <span className="text-[#475569] text-[10px]">|</span>
                <span className="whitespace-nowrap">
                  <strong className="text-[11.5px] font-semibold text-yellow-200">
                    {ch1Freq.value}
                  </strong>
                  {ch1Freq.unit && (
                    <span className="text-[9px] font-medium text-[#94A3B8] ml-0.5">
                      {ch1Freq.unit}
                    </span>
                  )}
                </span>
              </div>
            </div>

            {/* CH2 Cyan Metric Card */}
            <div className="rounded-md bg-[#161c22] border border-cyan-400/35 px-2 py-1.5 shadow-[inset_0_1px_0_rgba(34,211,238,0.12)]">
              <div className="flex items-center justify-between text-[9.5px] font-semibold tracking-[0.04em] text-cyan-300 leading-none mb-1">
                <span className="truncate">CH2 · {ch2Label}</span>
              </div>
              <div className="font-mono-tabular leading-tight flex items-baseline justify-between gap-1">
                <span className="whitespace-nowrap">
                  <strong className="text-[12px] font-bold text-[#F1F5F9]">
                    {formatSignedValue(metrics.ch2Vdc, 2)}
                  </strong>
                  <span className="text-[9px] font-medium text-[#94A3B8] ml-0.5">Vdc</span>
                </span>
                <span className="text-[#475569] text-[10px]">|</span>
                <span className="whitespace-nowrap">
                  <strong className="text-[11.5px] font-semibold text-cyan-200">
                    {metrics.ch2Ripple.toFixed(2)}
                  </strong>
                  <span className="text-[9px] font-medium text-[#94A3B8] ml-0.5">Vpp</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
