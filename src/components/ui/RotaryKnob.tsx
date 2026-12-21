import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';

export type KnobAccent = 'green' | 'cyan' | 'yellow' | 'amber' | 'neutral';
export type KnobSize = 'xs' | 'sm' | 'md' | 'lg';

export interface RotaryKnobProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** Optional discrete detented values (e.g. Volts/Div or Time/Div ranges). */
  steps?: readonly number[];
  /** Continuous mapping curve when `steps` is not provided. */
  scale?: 'linear' | 'log';
  defaultValue?: number;
  onChange: (nextValue: number) => void;
  formatValue?: (value: number) => string;
  minLabel?: string;
  maxLabel?: string;
  size?: KnobSize;
  accent?: KnobAccent;
  disabled?: boolean;
  showValue?: boolean;
}

const MIN_ANGLE = -135;
const MAX_ANGLE = 135;
const TOTAL_SWEEP = MAX_ANGLE - MIN_ANGLE;

const SIZE_CONFIG: Record<KnobSize, { svg: number; cap: number; tickOuter: number; tickInner: number }> = {
  xs: { svg: 38, cap: 22, tickOuter: 17.5, tickInner: 14.5 },
  sm: { svg: 48, cap: 28, tickOuter: 22.5, tickInner: 19 },
  md: { svg: 56, cap: 34, tickOuter: 26, tickInner: 22 },
  lg: { svg: 66, cap: 42, tickOuter: 31, tickInner: 26.5 },
};

const ACCENT_COLORS: Record<KnobAccent, { stroke: string; notch: string; glow: string }> = {
  green: {
    stroke: '#39FF9C',
    notch: '#39FF9C',
    glow: 'rgba(57, 255, 156, 0.55)',
  },
  cyan: {
    stroke: '#22D3EE',
    notch: '#38BDF8',
    glow: 'rgba(34, 211, 238, 0.55)',
  },
  yellow: {
    stroke: '#FACC15',
    notch: '#FACC15',
    glow: 'rgba(250, 204, 21, 0.55)',
  },
  amber: {
    stroke: '#F59E0B',
    notch: '#FBBF24',
    glow: 'rgba(245, 158, 11, 0.55)',
  },
  neutral: {
    stroke: '#94A3B8',
    notch: '#E2E8F0',
    glow: 'rgba(226, 232, 240, 0.45)',
  },
};

function clamp(val: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, val));
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
  if (Math.abs(endAngle - startAngle) < 0.5) return '';
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, endAngle);
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

function findClosestStepIndex(value: number, steps: readonly number[]): number {
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < steps.length; i++) {
    const dist = Math.abs(steps[i] - value);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function RotaryKnob({
  label,
  value,
  min,
  max,
  step = 0.1,
  steps,
  scale = 'linear',
  defaultValue,
  onChange,
  formatValue,
  minLabel,
  maxLabel,
  size = 'md',
  accent = 'cyan',
  disabled = false,
  showValue = false,
}: RotaryKnobProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    active: boolean;
    startY: number;
    startNorm: number;
    startIndex: number;
  }>({ active: false, startY: 0, startNorm: 0, startIndex: 0 });

  const [isDragging, setIsDragging] = useState(false);

  const valueToNorm = useCallback(
    (v: number): number => {
      if (steps && steps.length > 1) {
        const idx = findClosestStepIndex(v, steps);
        return idx / (steps.length - 1);
      }
      if (max <= min) return 0;
      const clamped = clamp(v, min, max);
      if (scale === 'log' && min > 0 && max > min) {
        return clamp(Math.log(clamped / min) / Math.log(max / min), 0, 1);
      }
      return clamp((clamped - min) / (max - min), 0, 1);
    },
    [max, min, scale, steps],
  );

  const normToValue = useCallback(
    (norm: number): number => {
      const t = clamp(norm, 0, 1);
      if (steps && steps.length > 0) {
        const idx = Math.round(t * (steps.length - 1));
        return steps[clamp(idx, 0, steps.length - 1)];
      }
      let raw: number;
      if (scale === 'log' && min > 0 && max > min) {
        raw = min * Math.pow(max / min, t);
      } else {
        raw = min + t * (max - min);
      }
      if (step > 0) {
        const decimals = Math.max(0, Math.ceil(-Math.log10(step)));
        const quantized = Math.round(raw / step) * step;
        return clamp(Number(quantized.toFixed(Math.min(decimals + 1, 6))), min, max);
      }
      return clamp(raw, min, max);
    },
    [max, min, scale, step, steps],
  );

  const norm = valueToNorm(value);
  const angle = MIN_ANGLE + norm * TOTAL_SWEEP;

  // Non-passive wheel handler so scrolling over a knob adjusts smoothly without scrolling parent containers
  useEffect(() => {
    const el = containerRef.current;
    if (!el || disabled) return;

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const direction = event.deltaY < 0 ? 1 : -1;

      if (steps && steps.length > 0) {
        const idx = findClosestStepIndex(value, steps);
        const nextIdx = clamp(idx + direction, 0, steps.length - 1);
        if (nextIdx !== idx) {
          onChange(steps[nextIdx]);
        }
        return;
      }

      const deltaNorm = (event.shiftKey ? 0.008 : 0.03) * direction;
      const nextVal = normToValue(valueToNorm(value) + deltaNorm);
      if (nextVal !== value) {
        onChange(nextVal);
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheel);
    };
  }, [disabled, normToValue, onChange, steps, value, valueToNorm]);

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      active: true,
      startY: event.clientY,
      startNorm: norm,
      startIndex: steps ? findClosestStepIndex(value, steps) : 0,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || disabled) return;
    const dy = dragRef.current.startY - event.clientY;

    if (steps && steps.length > 0) {
      const pxPerDetent = event.shiftKey ? 34 : 18;
      const deltaIdx = Math.round(dy / pxPerDetent);
      const nextIdx = clamp(dragRef.current.startIndex + deltaIdx, 0, steps.length - 1);
      const nextVal = steps[nextIdx];
      if (nextVal !== value) {
        onChange(nextVal);
      }
      return;
    }

    const sensitivity = event.shiftKey ? 420 : 150;
    const nextVal = normToValue(dragRef.current.startNorm + dy / sensitivity);
    if (nextVal !== value) {
      onChange(nextVal);
    }
  };

  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    setIsDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    let dir = 0;
    if (event.key === 'ArrowUp' || event.key === 'ArrowRight') dir = 1;
    else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') dir = -1;
    else if (event.key === 'Home') {
      event.preventDefault();
      onChange(steps ? steps[0] : min);
      return;
    } else if (event.key === 'End') {
      event.preventDefault();
      onChange(steps ? steps[steps.length - 1] : max);
      return;
    } else {
      return;
    }

    event.preventDefault();
    if (steps && steps.length > 0) {
      const idx = findClosestStepIndex(value, steps);
      onChange(steps[clamp(idx + dir, 0, steps.length - 1)]);
      return;
    }
    const deltaNorm = (event.shiftKey ? 0.01 : 0.04) * dir;
    onChange(normToValue(norm + deltaNorm));
  };

  const handleDoubleClick = () => {
    if (disabled || defaultValue === undefined) return;
    onChange(defaultValue);
  };

  const cfg = SIZE_CONFIG[size];
  const color = ACCENT_COLORS[accent];
  const center = cfg.svg / 2;
  const tickCount = steps ? steps.length : 11;
  const ticks = Array.from({ length: tickCount }, (_, i) => {
    const t = tickCount === 1 ? 0.5 : i / (tickCount - 1);
    const tickAngle = MIN_ANGLE + t * TOTAL_SWEEP;
    const isMajor = i === 0 || i === tickCount - 1 || i === Math.floor(tickCount / 2);
    const p1 = polarToCartesian(center, center, cfg.tickOuter, tickAngle);
    const p2 = polarToCartesian(
      center,
      center,
      isMajor ? cfg.tickInner - 1 : cfg.tickInner,
      tickAngle,
    );
    return {
      key: i,
      x1: p1.x,
      y1: p1.y,
      x2: p2.x,
      y2: p2.y,
      active: t <= norm + 0.001,
      isMajor,
    };
  });

  const arcRadius = cfg.tickInner - 2;
  const trackArc = describeArc(center, center, arcRadius, MIN_ANGLE, MAX_ANGLE);
  const activeArc = describeArc(center, center, arcRadius, MIN_ANGLE, angle);
  const formatted = formatValue ? formatValue(value) : value.toFixed(1);

  return (
    <div className="flex flex-col items-center select-none">
      <span
        className={`${
          size === 'xs' ? 'text-[8.5px] tracking-[0.08em]' : 'text-[9.5px] tracking-[0.1em]'
        } font-semibold uppercase text-[#94A3B8] leading-none mb-0.5 whitespace-nowrap`}
      >
        {label}
      </span>

      <div
        ref={containerRef}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={formatted}
        title={`${label}: ${formatted} (drag vertically or scroll; Shift for fine adjust${defaultValue !== undefined ? '; double-click to reset' : ''})`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={handleKeyDown}
        onDoubleClick={handleDoubleClick}
        className={`relative flex items-center justify-center rounded-full outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/80 ${
          disabled ? 'opacity-45 cursor-not-allowed' : isDragging ? 'cursor-ns-resize' : 'cursor-grab'
        }`}
        style={{ width: cfg.svg, height: cfg.svg, touchAction: 'none' }}
      >
        {/* Outer SVG dial with tick marks and active arc */}
        <svg
          width={cfg.svg}
          height={cfg.svg}
          viewBox={`0 0 ${cfg.svg} ${cfg.svg}`}
          className="pointer-events-none"
        >
          {/* Recessed track arc */}
          <path
            d={trackArc}
            fill="none"
            stroke="rgba(15, 23, 30, 0.85)"
            strokeWidth={2}
            strokeLinecap="round"
          />
          {/* Illuminated active arc */}
          {activeArc && (
            <path
              d={activeArc}
              fill="none"
              stroke={color.stroke}
              strokeWidth={2}
              strokeLinecap="round"
              opacity={isDragging ? 1 : 0.8}
            />
          )}
          {/* Radial tick marks */}
          {ticks.map((t) => (
            <line
              key={t.key}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke={t.active ? color.stroke : 'rgba(148, 163, 184, 0.35)'}
              strokeWidth={t.isMajor ? 1.4 : 1}
              strokeLinecap="round"
            />
          ))}
        </svg>

        {/* Tactile Machined Aluminum Knob Cap */}
        <div
          className="absolute rounded-full pointer-events-none flex items-center justify-center"
          style={{
            width: cfg.cap,
            height: cfg.cap,
            background:
              'radial-gradient(circle at 32% 28%, #525d6b 0%, #2d3540 52%, #171c22 100%)',
            border: isDragging
              ? `1px solid ${color.stroke}`
              : '1px solid rgba(255, 255, 255, 0.16)',
            boxShadow: isDragging
              ? `0 0 10px ${color.glow}, inset 0 1px 1px rgba(255,255,255,0.28), 0 4px 8px rgba(0,0,0,0.7)`
              : 'inset 0 1px 1px rgba(255,255,255,0.22), inset 0 -2px 3px rgba(0,0,0,0.65), 0 3px 6px rgba(0,0,0,0.65)',
          }}
        >
          {/* Inner knurled face */}
          <div
            className="rounded-full w-[76%] h-[76%] relative"
            style={{
              background:
                'linear-gradient(145deg, #39424d 0%, #1e242b 60%, #151a20 100%)',
              boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.6)',
              transform: `rotate(${angle}deg)`,
            }}
          >
            {/* Indicator notch */}
            <div
              className="absolute left-1/2 top-[2px] -translate-x-1/2 rounded-full"
              style={{
                width: 2.5,
                height: Math.max(6, Math.round(cfg.cap * 0.28)),
                backgroundColor: color.notch,
                boxShadow: `0 0 5px ${color.glow}`,
              }}
            />
          </div>
        </div>
      </div>

      {(minLabel || maxLabel) && (
        <div className="flex items-center justify-between w-full px-0.5 -mt-1 text-[8px] text-[#94A3B8]/85 font-mono-tabular">
          <span>{minLabel ?? ''}</span>
          <span>{maxLabel ?? ''}</span>
        </div>
      )}

      {showValue && (
        <span
          className={`mt-0.5 ${
            size === 'xs' ? 'text-[9px]' : 'text-[10px]'
          } font-mono-tabular font-medium text-[#CBD5E1] leading-none`}
        >
          {formatted}
        </span>
      )}
    </div>
  );
}
