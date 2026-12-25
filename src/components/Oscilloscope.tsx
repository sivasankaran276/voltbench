import { AlertTriangle } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';
import type { ScopeProbeDef } from '../data/starterCircuits';
import { sampleBodeAtFrequency } from '../engine/acSolver';
import type { AcBodeResult, AcResponseType } from '../engine/acSolver';
import type { SimulationResult } from '../engine/types';
import type { DsoRingBuffer, ScopeMetrics, ScopeMode } from '../hooks/useSimulation';
import {
  BODE_PLOT_PADDING,
  BODE_SPANS,
  DEFAULT_BODE_SPAN_ID,
  bodeXToFreq,
  formatBodeFreq,
  formatSignedBodeNumber,
  getBodeSpanById,
  renderBodePlotToCanvas,
} from '../utils/bodeRenderer';
import type { BodeSpanId } from '../utils/bodeRenderer';
import {
  computeLiveDcQPoint,
  renderDcSweepToCanvas,
  sampleDcPlotAtCanvasPos,
} from '../utils/dcSweepRenderer';
import type { DcCursorSample, DcPlotData, DcPlotMode } from '../utils/dcSweepRenderer';
import { computeFftSpectrum, largestPowerOfTwo } from '../utils/fft';
import type { FftSpectrumResult } from '../utils/fft';
import { RotaryKnob } from './ui/RotaryKnob';

export interface OscilloscopeProps {
  dsoBufferRef: RefObject<DsoRingBuffer>;
  metrics: ScopeMetrics;
  ch1Label: string;
  ch2Label: string;
  ch1Probe?: ScopeProbeDef;
  ch2Probe?: ScopeProbeDef;
  voltsPerDiv: number;
  onChangeVoltsPerDiv: (v: number) => void;
  timePerDiv: number;
  onChangeTimePerDiv: (t: number) => void;
  verticalPosition: number;
  onChangeVerticalPosition: (pos: number) => void;
  scopeMode?: ScopeMode;
  onChangeScopeMode?: (mode: ScopeMode) => void;
  bodeSpanId?: BodeSpanId;
  onChangeBodeSpanId?: (spanId: BodeSpanId) => void;
  bodeResult?: AcBodeResult | null;
  dcPlotMode?: DcPlotMode;
  onChangeDcPlotMode?: (mode: DcPlotMode) => void;
  dcPlotData?: DcPlotData | null;
  latestResultRef?: RefObject<SimulationResult | null>;
}

type FftSource = 'ch1' | 'ch2';
type FftUnit = 'dbv' | 'vrms';

interface BodeCursorReadout {
  frequencyHz: number;
  magnitudeDb: number;
  phaseDeg: number;
}

function formatResponseBadge(type: AcResponseType): string {
  switch (type) {
    case 'lowpass':
      return 'LPF −20dB/dec';
    case 'highpass':
      return 'HPF +20dB/dec';
    case 'bandpass':
      return 'Bandpass';
    case 'bandstop':
      return 'Bandstop';
    case 'flat':
      return 'Flat Band';
    default:
      return 'No AC Path';
  }
}

interface CursorReadout {
  dt: number;
  invDt: number;
  dv1: number;
  dv2: number;
}

interface MathReadout {
  vpp: number;
  vrms: number;
}

const VOLTS_PER_DIV_STEPS = [0.5, 1, 2, 5, 10] as const;
const TIME_PER_DIV_STEPS = [0.0001, 0.0002, 0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05] as const;

const HORIZ_DIVS = 10;
const VERT_DIVS = 8;

const NICE_FREQ_SPANS = [50, 100, 200, 250, 500, 1000, 2000, 5000, 10000, 20000, 50000] as const;
const NICE_VRMS_MAX = [0.2, 0.5, 1, 2, 5, 10, 20, 50] as const;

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

function formatDeltaTime(s: number): string {
  const abs = Math.abs(s);
  if (abs >= 1) return `${abs.toFixed(2)} s`;
  if (abs >= 1e-3) return `${(abs * 1e3).toFixed(2)} ms`;
  return `${(abs * 1e6).toFixed(0)} µs`;
}

function formatFreqShort(hz: number): string {
  if (!Number.isFinite(hz) || hz <= 0) return '—';
  if (hz >= 1000) return `${(hz / 1000).toFixed(2)} kHz`;
  return `${hz.toFixed(1)} Hz`;
}

function formatFreqAxis(hz: number): string {
  if (hz >= 1000) {
    const k = hz / 1000;
    return `${Number.isInteger(k) ? k.toFixed(0) : k.toFixed(1)}k`;
  }
  return `${Math.round(hz)}`;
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

function formatSignedDelta(v: number, decimals = 2): string {
  if (!Number.isFinite(v)) return `+${(0).toFixed(decimals)}`;
  if (v < 0) return `−${Math.abs(v).toFixed(decimals)}`;
  return `+${v.toFixed(decimals)}`;
}

/**
 * Linearly samples a channel from the ring buffer at timestamp `targetT`.
 */
function sampleBufferAtTime(
  buf: DsoRingBuffer,
  data: Float32Array,
  targetT: number,
): number {
  const count = buf.count;
  if (count === 0) return 0;
  const cap = buf.capacity;
  const oldestIdx = (buf.head - count + cap) % cap;
  const newestIdx = (buf.head - 1 + cap) % cap;

  if (targetT <= buf.time[oldestIdx]) return data[oldestIdx];
  if (targetT >= buf.time[newestIdx]) return data[newestIdx];

  // Binary search over circular ring buffer [0 .. count - 1]
  let lo = 0;
  let hi = count - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    const midIdx = (oldestIdx + mid) % cap;
    if (buf.time[midIdx] <= targetT) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const idxLo = (oldestIdx + lo) % cap;
  const idxHi = (oldestIdx + hi) % cap;
  const tLo = buf.time[idxLo];
  const tHi = buf.time[idxHi];
  if (tHi <= tLo) return data[idxLo];
  const frac = (targetT - tLo) / (tHi - tLo);
  return data[idxLo] + frac * (data[idxHi] - data[idxLo]);
}

function computeVisibleFftSpan(spec: FftSpectrumResult): number {
  if (spec.nyquistHz <= 0) return 1000;
  const desired =
    !spec.isFlatOrDc && spec.peakFrequencyHz > 0
      ? Math.min(spec.nyquistHz, Math.max(spec.peakFrequencyHz * 6.5, 250))
      : Math.min(spec.nyquistHz, 1000);

  for (const span of NICE_FREQ_SPANS) {
    if (span >= desired && span <= spec.nyquistHz) {
      return span;
    }
  }
  return spec.nyquistHz;
}

function computeNiceVrmsMax(peakVrms: number): number {
  const target = Math.max(peakVrms * 1.25, 0.2);
  for (const step of NICE_VRMS_MAX) {
    if (step >= target) return step;
  }
  return Math.ceil(target / 10) * 10;
}

export function Oscilloscope({
  dsoBufferRef,
  metrics,
  ch1Label,
  ch2Label,
  ch1Probe,
  voltsPerDiv,
  onChangeVoltsPerDiv,
  timePerDiv,
  onChangeTimePerDiv,
  verticalPosition,
  onChangeVerticalPosition,
  scopeMode: controlledScopeMode,
  onChangeScopeMode,
  bodeSpanId: controlledBodeSpanId,
  onChangeBodeSpanId,
  bodeResult = null,
  dcPlotMode: controlledDcPlotMode,
  onChangeDcPlotMode,
  dcPlotData = null,
  latestResultRef,
}: OscilloscopeProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const [internalScopeMode, setInternalScopeMode] = useState<ScopeMode>('time');
  const [internalBodeSpanId, setInternalBodeSpanId] = useState<BodeSpanId>(DEFAULT_BODE_SPAN_ID);
  const [internalDcPlotMode, setInternalDcPlotMode] = useState<DcPlotMode>('output_iv');
  const scopeMode = controlledScopeMode ?? internalScopeMode;
  const setScopeMode = useCallback(
    (next: ScopeMode) => {
      if (onChangeScopeMode) {
        onChangeScopeMode(next);
      } else {
        setInternalScopeMode(next);
      }
    },
    [onChangeScopeMode],
  );
  const bodeSpanId = controlledBodeSpanId ?? internalBodeSpanId;
  const setBodeSpanId = useCallback(
    (next: BodeSpanId) => {
      if (onChangeBodeSpanId) {
        onChangeBodeSpanId(next);
      } else {
        setInternalBodeSpanId(next);
      }
    },
    [onChangeBodeSpanId],
  );
  const dcPlotMode = controlledDcPlotMode ?? internalDcPlotMode;
  const setDcPlotMode = useCallback(
    (next: DcPlotMode) => {
      if (onChangeDcPlotMode) {
        onChangeDcPlotMode(next);
      } else {
        setInternalDcPlotMode(next);
      }
    },
    [onChangeDcPlotMode],
  );

  const activeBodeSpan = getBodeSpanById(bodeSpanId);
  const ch1IsGroundOrUnset =
    ch1Probe !== undefined &&
    (!ch1Probe.posNode ||
      ch1Probe.posNode.toLowerCase() === 'gnd' ||
      ch1Probe.posNode.toLowerCase() === 'ground') &&
    (!ch1Probe.negNode ||
      ch1Probe.negNode.toLowerCase() === 'gnd' ||
      ch1Probe.negNode.toLowerCase() === 'ground');
  const transferLabel = ch1IsGroundOrUnset ? 'H(f) = CH2 / 1V' : 'H(f) = CH2 / CH1';

  const [showCh1, setShowCh1] = useState(true);
  const [showCh2, setShowCh2] = useState(true);
  const [showCursors, setShowCursors] = useState(false);
  const [showMath, setShowMath] = useState(false);
  const [fftSource, setFftSource] = useState<FftSource>('ch1');
  const [fftUnit, setFftUnit] = useState<FftUnit>('dbv');

  const [cursorReadout, setCursorReadout] = useState<CursorReadout>({
    dt: 0,
    invDt: 0,
    dv1: 0,
    dv2: 0,
  });
  const [mathReadout, setMathReadout] = useState<MathReadout>({
    vpp: 0,
    vrms: 0,
  });
  const [bodeCursorReadout, setBodeCursorReadout] = useState<BodeCursorReadout | null>(null);
  const [dcCursorReadout, setDcCursorReadout] = useState<DcCursorSample | null>(null);
  const [hoveringCursor, setHoveringCursor] = useState(false);

  // Draggable normalized cursor positions (0.02..0.98 across CRT width) kept in a ref for 60fps drag
  const cursorsRef = useRef<{ c1: number; c2: number }>({ c1: 0.28, c2: 0.72 });
  const draggingCursorRef = useRef<'c1' | 'c2' | null>(null);
  const draggingBodeCursorRef = useRef<boolean>(false);
  const bodeCursorFreqRef = useRef<number | null>(null);
  const bodeResultRef = useRef<AcBodeResult | null>(bodeResult);
  const dcPlotDataRef = useRef<DcPlotData | null>(dcPlotData);
  const dcCursorRef = useRef<DcCursorSample | null>(null);
  const lastHudSyncRef = useRef<number>(0);
  const lastBodeHudSyncRef = useRef<number>(0);
  const lastDcHudSyncRef = useRef<number>(0);

  // Reusable scratch buffer & cached FFT spectrum (zero per-frame heap churn)
  const fftScratchRef = useRef<Float32Array>(new Float32Array(1024));
  const fftCacheRef = useRef<{
    frameCounter: number;
    source: FftSource;
    spectrum: FftSpectrumResult | null;
  }>({
    frameCounter: 0,
    source: 'ch1',
    spectrum: null,
  });

  // Keep render config in a ref so the 60fps Canvas loop never restarts unnecessarily
  const configRef = useRef({
    scopeMode,
    voltsPerDiv,
    timePerDiv,
    verticalPosition,
    showCh1,
    showCh2,
    showCursors,
    showMath,
    fftSource,
    fftUnit,
    transferLabel,
    spanStartHz: activeBodeSpan.startHz,
    spanStopHz: activeBodeSpan.stopHz,
  });

  useEffect(() => {
    bodeResultRef.current = bodeResult;
  }, [bodeResult]);

  useEffect(() => {
    dcPlotDataRef.current = dcPlotData;
    dcCursorRef.current = null;
  }, [dcPlotData]);

  useEffect(() => {
    configRef.current = {
      scopeMode,
      voltsPerDiv,
      timePerDiv,
      verticalPosition,
      showCh1,
      showCh2,
      showCursors,
      showMath,
      fftSource,
      fftUnit,
      transferLabel,
      spanStartHz: activeBodeSpan.startHz,
      spanStopHz: activeBodeSpan.stopHz,
    };
  }, [
    activeBodeSpan.startHz,
    activeBodeSpan.stopHz,
    scopeMode,
    voltsPerDiv,
    timePerDiv,
    verticalPosition,
    showCh1,
    showCh2,
    showCursors,
    showMath,
    fftSource,
    fftUnit,
    transferLabel,
  ]);

  const updateBodeCursorAtClientX = useCallback((clientX: number, forceSync = false) => {
    const canvas = canvasRef.current;
    const res = bodeResultRef.current;
    if (!canvas || !res || !res.ok || res.points.length < 2) {
      bodeCursorFreqRef.current = null;
      return;
    }
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return;
    const px = clientX - rect.left;
    const plotW = Math.max(60, rect.width - BODE_PLOT_PADDING.left - BODE_PLOT_PADDING.right);
    const freq = bodeXToFreq(px, res.startHz, res.stopHz, BODE_PLOT_PADDING.left, plotW);
    bodeCursorFreqRef.current = freq;

    const now = performance.now();
    if (forceSync || now - lastBodeHudSyncRef.current >= 40) {
      const sample = sampleBodeAtFrequency(res, freq);
      setBodeCursorReadout(sample);
      lastBodeHudSyncRef.current = now;
    }
  }, []);

  const updateDcCursorAtClientPos = useCallback((clientX: number, clientY: number, forceSync = false) => {
    const canvas = canvasRef.current;
    const data = dcPlotDataRef.current;
    if (!canvas || !data || !data.ok) {
      dcCursorRef.current = null;
      return;
    }
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const sample = sampleDcPlotAtCanvasPos(
      data,
      clientX - rect.left,
      clientY - rect.top,
      rect.width,
      rect.height,
    );
    dcCursorRef.current = sample;

    const now = performance.now();
    if (forceSync || now - lastDcHudSyncRef.current >= 40) {
      setDcCursorReadout(sample);
      lastDcHudSyncRef.current = now;
    }
  }, []);

  const handleCanvasPointerDown = useCallback((e: ReactPointerEvent<HTMLCanvasElement>) => {
    const cfg = configRef.current;
    if (cfg.scopeMode === 'dc') {
      updateDcCursorAtClientPos(e.clientX, e.clientY, true);
      return;
    }
    if (cfg.scopeMode === 'bode') {
      draggingBodeCursorRef.current = true;
      updateBodeCursorAtClientX(e.clientX, true);
      try {
        canvasRef.current?.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic pointer capture errors
      }
      return;
    }
    if (cfg.scopeMode !== 'time' || !cfg.showCursors) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return;

    const nx = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0.02), 0.98);
    const { c1, c2 } = cursorsRef.current;
    const target: 'c1' | 'c2' = Math.abs(nx - c1) <= Math.abs(nx - c2) ? 'c1' : 'c2';

    draggingCursorRef.current = target;
    cursorsRef.current[target] = nx;
    lastHudSyncRef.current = 0; // force immediate HUD update on next frame
    setHoveringCursor(true);

    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer capture errors
    }
  }, [updateBodeCursorAtClientX, updateDcCursorAtClientPos]);

  const handleCanvasPointerMove = useCallback((e: ReactPointerEvent<HTMLCanvasElement>) => {
    const cfg = configRef.current;
    if (cfg.scopeMode === 'dc') {
      updateDcCursorAtClientPos(e.clientX, e.clientY);
      return;
    }
    if (cfg.scopeMode === 'bode') {
      updateBodeCursorAtClientX(e.clientX);
      return;
    }
    if (cfg.scopeMode !== 'time' || !cfg.showCursors) {
      if (hoveringCursor) setHoveringCursor(false);
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return;

    const nx = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0.02), 0.98);
    if (draggingCursorRef.current) {
      cursorsRef.current[draggingCursorRef.current] = nx;
      lastHudSyncRef.current = 0;
      return;
    }

    const px = nx * rect.width;
    const c1Px = cursorsRef.current.c1 * rect.width;
    const c2Px = cursorsRef.current.c2 * rect.width;
    const near = Math.abs(px - c1Px) <= 10 || Math.abs(px - c2Px) <= 10;
    if (near !== hoveringCursor) {
      setHoveringCursor(near);
    }
  }, [hoveringCursor, updateBodeCursorAtClientX, updateDcCursorAtClientPos]);

  const handleCanvasPointerEnd = useCallback((e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (draggingBodeCursorRef.current) {
      draggingBodeCursorRef.current = false;
      try {
        canvasRef.current?.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore release errors
      }
      return;
    }
    if (!draggingCursorRef.current) return;
    draggingCursorRef.current = null;
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore release errors
    }
  }, []);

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

    const drawCrtBackdrop = () => {
      ctx.fillStyle = '#071115';
      ctx.fillRect(0, 0, width, height);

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
    };

    const drawStandardGraticule = () => {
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

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.beginPath();
      ctx.moveTo(0, Math.round(midY) + 0.5);
      ctx.lineTo(width, Math.round(midY) + 0.5);
      ctx.moveTo(Math.round(midX) + 0.5, 0);
      ctx.lineTo(Math.round(midX) + 0.5, height);
      ctx.stroke();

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
    };

    const drawScalePill = (text: string, align: 'left' | 'right' = 'left', accent?: string) => {
      ctx.save();
      ctx.font = '500 10px "JetBrains Mono", ui-monospace, Consolas, monospace';
      const tm = ctx.measureText(text);
      const pillW = Math.min(tm.width + 12, width - 12);
      const x = align === 'left' ? 6 : Math.max(6, width - pillW - 6);
      ctx.fillStyle = 'rgba(7, 17, 21, 0.82)';
      ctx.fillRect(x, 4, pillW, 15);
      if (accent) {
        ctx.strokeStyle = accent;
        ctx.lineWidth = 0.75;
        ctx.strokeRect(x + 0.5, 4.5, pillW - 1, 14);
      }
      ctx.fillStyle = accent ? '#F1F5F9' : 'rgba(203, 213, 225, 0.86)';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x + 6, 11.5, Math.max(40, pillW - 10));
      ctx.restore();
    };

    const drawTimeMode = (now: number) => {
      const {
        voltsPerDiv: vDiv,
        timePerDiv: tDiv,
        verticalPosition: vPos,
        showCh1: en1,
        showCh2: en2,
        showCursors: cursorsOn,
        showMath: mathOn,
      } = configRef.current;

      drawCrtBackdrop();
      drawStandardGraticule();

      const dy = height / VERT_DIVS;
      const midY = height / 2;
      const buf = dsoBufferRef.current;
      const count = buf.count;
      const cap = buf.capacity;
      const windowTime = tDiv * HORIZ_DIVS;

      let tStart = 0;
      let hasData = false;
      let mathMin = Infinity;
      let mathMax = -Infinity;
      let mathSqSum = 0;
      let mathSamples = 0;

      if (count >= 2) {
        hasData = true;
        const oldestIdx = (buf.head - count + cap) % cap;
        const newestIdx = (buf.head - 1 + cap) % cap;
        const tEnd = buf.time[newestIdx];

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

        tStart = tEnd - windowTime;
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

        const voltsToY = (volts: number) => midY - (volts / vDiv + vPos) * dy;

        const drawChannel = (
          getter: (idx: number) => number,
          strokeColor: string,
          glowColor: string,
          lineWidth = 2,
          recordMathStats = false,
        ) => {
          ctx.save();
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = lineWidth;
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

            const v = getter(idx);
            if (recordMathStats) {
              if (v < mathMin) mathMin = v;
              if (v > mathMax) mathMax = v;
              mathSqSum += v * v;
              mathSamples += 1;
            }

            const x = ((t - tStart) / windowTime) * width;
            const y = voltsToY(v);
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

        // Ground reference marker on left edge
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
          drawChannel((idx) => buf.ch1[idx], '#FACC15', 'rgba(250, 204, 21, 0.55)', 2);
        }
        if (en2) {
          drawChannel((idx) => buf.ch2[idx], '#22D3EE', 'rgba(34, 211, 238, 0.55)', 2);
        }
        if (mathOn) {
          drawChannel(
            (idx) => buf.ch1[idx] - buf.ch2[idx],
            '#C084FC',
            'rgba(192, 132, 252, 0.55)',
            1.8,
            true,
          );
        }

        // Draggable Measurement Cursors C1 & C2
        if (cursorsOn) {
          const { c1, c2 } = cursorsRef.current;
          const x1 = c1 * width;
          const x2 = c2 * width;
          const t1 = tStart + c1 * windowTime;
          const t2 = tStart + c2 * windowTime;

          const v1At1 = sampleBufferAtTime(buf, buf.ch1, t1);
          const v1At2 = sampleBufferAtTime(buf, buf.ch1, t2);
          const v2At1 = sampleBufferAtTime(buf, buf.ch2, t1);
          const v2At2 = sampleBufferAtTime(buf, buf.ch2, t2);

          const drawCursorLine = (x: number, label: string, color: string) => {
            ctx.save();
            ctx.strokeStyle = color;
            ctx.lineWidth = 1.25;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.moveTo(Math.round(x) + 0.5, 0);
            ctx.lineTo(Math.round(x) + 0.5, height);
            ctx.stroke();
            ctx.setLineDash([]);

            // Top draggable handle tab
            const tabW = 20;
            const tabX = Math.min(Math.max(x - tabW / 2, 2), width - tabW - 2);
            ctx.fillStyle = color;
            ctx.fillRect(tabX, 1, tabW, 13);
            ctx.fillStyle = '#071115';
            ctx.font = '700 8.5px "JetBrains Mono", ui-monospace, Consolas, monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(label, tabX + tabW / 2, 7.5);
            ctx.restore();
          };

          drawCursorLine(x1, 'C1', '#F59E0B');
          drawCursorLine(x2, 'C2', '#34D399');

          const drawIntersectionDot = (x: number, v: number, color: string) => {
            const y = voltsToY(v);
            if (y < -4 || y > height + 4) return;
            ctx.save();
            ctx.fillStyle = '#071115';
            ctx.strokeStyle = color;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(x, y, 3.6, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          };

          if (en1) {
            drawIntersectionDot(x1, v1At1, '#FACC15');
            drawIntersectionDot(x2, v1At2, '#FACC15');
          }
          if (en2) {
            drawIntersectionDot(x1, v2At1, '#22D3EE');
            drawIntersectionDot(x2, v2At2, '#22D3EE');
          }
          if (mathOn) {
            drawIntersectionDot(x1, v1At1 - v2At1, '#C084FC');
            drawIntersectionDot(x2, v1At2 - v2At2, '#C084FC');
          }

          if (now - lastHudSyncRef.current >= 65) {
            const dt = Math.abs(t2 - t1);
            const invDt = dt > 1e-9 ? 1 / dt : 0;
            setCursorReadout({
              dt,
              invDt,
              dv1: v1At2 - v1At1,
              dv2: v2At2 - v2At1,
            });
            if (mathOn && mathSamples > 0) {
              setMathReadout({
                vpp: Math.max(0, mathMax - mathMin),
                vrms: Math.sqrt(mathSqSum / mathSamples),
              });
            }
            lastHudSyncRef.current = now;
          }
        } else if (mathOn && now - lastHudSyncRef.current >= 80) {
          if (mathSamples > 0) {
            setMathReadout({
              vpp: Math.max(0, mathMax - mathMin),
              vrms: Math.sqrt(mathSqSum / mathSamples),
            });
          }
          lastHudSyncRef.current = now;
        }
      }

      if (!hasData && mathOn && now - lastHudSyncRef.current >= 150) {
        setMathReadout({ vpp: 0, vrms: 0 });
        lastHudSyncRef.current = now;
      }

      drawScalePill(`${formatVoltsPerDiv(vDiv)}/div · ${formatTimePerDiv(tDiv)}/div`, 'left');
    };

    const drawXyMode = () => {
      const { voltsPerDiv: vDiv, verticalPosition: vPos } = configRef.current;

      drawCrtBackdrop();
      drawStandardGraticule();

      const dx = width / HORIZ_DIVS;
      const dy = height / VERT_DIVS;
      const midX = width / 2;
      const midY = height / 2;

      // Axis direction labels
      ctx.save();
      ctx.font = '600 8.5px "JetBrains Mono", ui-monospace, Consolas, monospace';
      ctx.fillStyle = 'rgba(250, 204, 21, 0.72)';
      ctx.textAlign = 'right';
      ctx.fillText('CH1 (X) →', width - 6, midY - 5);
      ctx.fillStyle = 'rgba(34, 211, 238, 0.75)';
      ctx.textAlign = 'left';
      ctx.fillText('↑ CH2 (Y)', midX + 5, 13);
      ctx.restore();

      const buf = dsoBufferRef.current;
      const count = buf.count;
      const cap = buf.capacity;

      let phaseLabel = 'DC / Static';

      if (count >= 4) {
        const trailLen = Math.min(count, 420);
        const startOffset = count - trailLen;
        const oldestIdx = (buf.head - count + cap) % cap;

        // Compute XY stats & phase estimate via normalized Pearson correlation
        let sumX = 0;
        let sumY = 0;
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        for (let k = 0; k < trailLen; k++) {
          const idx = (oldestIdx + startOffset + k) % cap;
          const x = buf.ch1[idx];
          const y = buf.ch2[idx];
          sumX += x;
          sumY += y;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
        const meanX = sumX / trailLen;
        const meanY = sumY / trailLen;
        let varX = 0;
        let varY = 0;
        let covXY = 0;
        for (let k = 0; k < trailLen; k++) {
          const idx = (oldestIdx + startOffset + k) % cap;
          const vx = buf.ch1[idx] - meanX;
          const vy = buf.ch2[idx] - meanY;
          varX += vx * vx;
          varY += vy * vy;
          covXY += vx * vy;
        }

        if (maxX - minX > 0.05 && maxY - minY > 0.05 && varX > 1e-8 && varY > 1e-8) {
          const r = Math.min(Math.max(covXY / Math.sqrt(varX * varY), -1), 1);
          const phaseDeg = (Math.acos(r) * 180) / Math.PI;
          phaseLabel = `φ ≈ ${phaseDeg.toFixed(1)}°`;
        }

        // Render phosphor-trail fade in 10 alpha buckets (oldest dim -> newest bright)
        const BUCKETS = 10;
        const toScreenX = (v: number) => midX + (v / vDiv) * dx;
        const toScreenY = (v: number) => midY - (v / vDiv + vPos) * dy;

        for (let b = 0; b < BUCKETS; b++) {
          const kStart = Math.floor((b * (trailLen - 1)) / BUCKETS);
          const kEnd = Math.floor(((b + 1) * (trailLen - 1)) / BUCKETS);
          if (kEnd <= kStart) continue;

          const frac = (b + 1) / BUCKETS;
          const alpha = 0.08 + frac * frac * 0.9;

          ctx.save();
          ctx.strokeStyle =
            b >= BUCKETS - 2
              ? `rgba(103, 232, 249, ${alpha.toFixed(3)})`
              : `rgba(34, 211, 238, ${alpha.toFixed(3)})`;
          ctx.lineWidth = b >= BUCKETS - 2 ? 2.2 : 1.6;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          if (b >= BUCKETS - 3) {
            ctx.shadowColor = 'rgba(34, 211, 238, 0.65)';
            ctx.shadowBlur = 7;
          }
          ctx.beginPath();
          for (let k = kStart; k <= kEnd; k++) {
            const idx = (oldestIdx + startOffset + k) % cap;
            const px = toScreenX(buf.ch1[idx]);
            const py = toScreenY(buf.ch2[idx]);
            if (k === kStart) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
          ctx.restore();
        }

        // Bright phosphor beam tip at newest sample
        const newestIdx = (buf.head - 1 + cap) % cap;
        const tipX = toScreenX(buf.ch1[newestIdx]);
        const tipY = toScreenY(buf.ch2[newestIdx]);
        ctx.save();
        ctx.fillStyle = '#E0F2FE';
        ctx.shadowColor = '#22D3EE';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(tipX, tipY, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      drawScalePill(`XY · ${formatVoltsPerDiv(vDiv)}/div`, 'left');
      drawScalePill(phaseLabel, 'right', 'rgba(34, 211, 238, 0.45)');
    };

    const drawFftMode = () => {
      const { fftSource: src, fftUnit: unit } = configRef.current;

      drawCrtBackdrop();

      const buf = dsoBufferRef.current;
      const count = buf.count;
      const cap = buf.capacity;

      // Throttle FFT recomputation to every ~3 frames (~20Hz) or immediately on source change
      const cache = fftCacheRef.current;
      cache.frameCounter += 1;
      if (cache.spectrum === null || cache.source !== src || cache.frameCounter % 3 === 0) {
        const sliceLen = largestPowerOfTwo(Math.min(count, 1024));
        if (sliceLen >= 16 && buf.lastDt > 0) {
          if (fftScratchRef.current.length !== sliceLen) {
            fftScratchRef.current = new Float32Array(sliceLen);
          }
          const scratch = fftScratchRef.current;
          const channelArr = src === 'ch1' ? buf.ch1 : buf.ch2;
          const startIdx = (buf.head - sliceLen + cap) % cap;
          for (let i = 0; i < sliceLen; i++) {
            scratch[i] = channelArr[(startIdx + i) % cap];
          }
          cache.spectrum = computeFftSpectrum(scratch, 1 / buf.lastDt);
        } else {
          cache.spectrum = computeFftSpectrum([], 0);
        }
        cache.source = src;
      }

      const spec = cache.spectrum;
      const padLeft = 34;
      const padRight = 8;
      const padTop = 22;
      const padBottom = 16;
      const plotW = Math.max(40, width - padLeft - padRight);
      const plotH = Math.max(30, height - padTop - padBottom);

      const fMax = computeVisibleFftSpan(spec);
      const dbMin = -80;
      const dbMax = 20;
      const vrmsMax = computeNiceVrmsMax(spec.peakVrms);

      // Grid & axis labels
      const hRows = 4;
      const vCols = 5;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let r = 0; r <= hRows; r++) {
        const y = Math.round(padTop + (r / hRows) * plotH) + 0.5;
        ctx.moveTo(padLeft, y);
        ctx.lineTo(padLeft + plotW, y);
      }
      for (let c = 0; c <= vCols; c++) {
        const x = Math.round(padLeft + (c / vCols) * plotW) + 0.5;
        ctx.moveTo(x, padTop);
        ctx.lineTo(x, padTop + plotH);
      }
      ctx.stroke();

      // Axis tick labels
      ctx.save();
      ctx.font = '500 8.5px "JetBrains Mono", ui-monospace, Consolas, monospace';
      ctx.fillStyle = 'rgba(148, 163, 184, 0.78)';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      for (let r = 0; r <= hRows; r++) {
        const y = padTop + (r / hRows) * plotH;
        const frac = 1 - r / hRows;
        const label =
          unit === 'dbv'
            ? `${Math.round(dbMin + frac * (dbMax - dbMin))}`
            : `${(frac * vrmsMax).toFixed(vrmsMax < 1 ? 2 : 1)}`;
        ctx.fillText(label, padLeft - 4, y);
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let c = 0; c <= vCols; c++) {
        const x = padLeft + (c / vCols) * plotW;
        const freqVal = (c / vCols) * fMax;
        const label = c === vCols ? `${formatFreqAxis(freqVal)}Hz` : formatFreqAxis(freqVal);
        ctx.fillText(label, Math.min(x, width - 16), padTop + plotH + 3);
      }
      ctx.restore();

      const strokeColor = src === 'ch1' ? '#FACC15' : '#22D3EE';
      const glowColor = src === 'ch1' ? 'rgba(250, 204, 21, 0.55)' : 'rgba(34, 211, 238, 0.55)';
      const fillTop = src === 'ch1' ? 'rgba(250, 204, 21, 0.24)' : 'rgba(34, 211, 238, 0.24)';

      const valueToY = (binIdx: number) => {
        if (unit === 'dbv') {
          const clamped = Math.min(Math.max(spec.dbv[binIdx], dbMin), dbMax);
          const norm = (clamped - dbMin) / (dbMax - dbMin);
          return padTop + (1 - norm) * plotH;
        }
        const clamped = Math.min(Math.max(spec.vrms[binIdx], 0), vrmsMax);
        const norm = clamped / vrmsMax;
        return padTop + (1 - norm) * plotH;
      };

      const freqToX = (hz: number) => padLeft + (Math.min(Math.max(hz, 0), fMax) / fMax) * plotW;

      if (spec.fftSize >= 16 && spec.frequencies.length > 2) {
        // Spectrum filled area + glowing line (start at bin 1 to focus on AC spectrum)
        const baseY = padTop + plotH;
        ctx.save();
        ctx.beginPath();
        let lastX = padLeft;
        let started = false;

        for (let k = 1; k < spec.frequencies.length; k++) {
          const f = spec.frequencies[k];
          if (f > fMax) break;
          const x = freqToX(f);
          const y = valueToY(k);
          if (!started) {
            ctx.moveTo(x, baseY);
            ctx.lineTo(x, y);
            started = true;
          } else {
            ctx.lineTo(x, y);
          }
          lastX = x;
        }

        if (started) {
          ctx.lineTo(lastX, baseY);
          ctx.closePath();
          const areaGrad = ctx.createLinearGradient(0, padTop, 0, baseY);
          areaGrad.addColorStop(0, fillTop);
          areaGrad.addColorStop(1, 'rgba(7, 17, 21, 0.02)');
          ctx.fillStyle = areaGrad;
          ctx.fill();

          // Glowing trace
          ctx.beginPath();
          let lineStarted = false;
          for (let k = 1; k < spec.frequencies.length; k++) {
            const f = spec.frequencies[k];
            if (f > fMax) break;
            const x = freqToX(f);
            const y = valueToY(k);
            if (!lineStarted) {
              ctx.moveTo(x, y);
              lineStarted = true;
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = 1.8;
          ctx.lineJoin = 'round';
          ctx.shadowColor = glowColor;
          ctx.shadowBlur = 5;
          ctx.stroke();
        }
        ctx.restore();

        // Fundamental peak marker + Harmonic markers (H2..H5)
        if (!spec.isFlatOrDc && spec.peakBinIndex > 0 && spec.peakFrequencyHz <= fMax) {
          const px = freqToX(spec.peakFrequencyHz);
          const py = valueToY(spec.peakBinIndex);

          ctx.save();
          ctx.strokeStyle = 'rgba(57, 255, 156, 0.45)';
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 2]);
          ctx.beginPath();
          ctx.moveTo(px, padTop);
          ctx.lineTo(px, baseY);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.fillStyle = '#39FF9C';
          ctx.beginPath();
          ctx.arc(px, py, 3.2, 0, Math.PI * 2);
          ctx.fill();

          ctx.font = '700 8.5px "JetBrains Mono", ui-monospace, Consolas, monospace';
          ctx.fillStyle = '#39FF9C';
          ctx.textAlign = 'center';
          ctx.fillText('f0', Math.min(Math.max(px, padLeft + 10), width - 14), Math.max(padTop + 8, py - 7));

          // Harmonic ticks
          for (const h of spec.harmonics) {
            if (h.frequencyHz > fMax) continue;
            const hx = freqToX(h.frequencyHz);
            const hy = valueToY(h.binIndex);
            ctx.fillStyle = '#C084FC';
            ctx.beginPath();
            ctx.arc(hx, hy, 2.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = 'rgba(216, 180, 254, 0.9)';
            ctx.fillText(`H${h.order}`, Math.min(Math.max(hx, padLeft + 10), width - 14), Math.max(padTop + 8, hy - 6));
          }
          ctx.restore();
        }
      }

      // Top-left scale + Top-right auto peak fundamental badge
      drawScalePill(
        `FFT ${src.toUpperCase()} (${unit === 'dbv' ? 'dBV' : 'Vrms'}) · N=${spec.fftSize || 0}`,
        'left',
      );

      if (spec.isFlatOrDc) {
        drawScalePill(`DC / Flat · ${spec.dcOffset.toFixed(2)} V`, 'right', 'rgba(148, 163, 184, 0.35)');
      } else {
        const magStr =
          unit === 'dbv'
            ? `${formatSignedValue(spec.peakDbv, 1)} dBV`
            : `${spec.peakVrms.toFixed(2)} Vrms`;
        const thdStr = spec.thdPercent >= 0.1 ? ` · THD ${spec.thdPercent.toFixed(1)}%` : '';
        drawScalePill(
          `Peak: ${formatFreqShort(spec.peakFrequencyHz)} · ${magStr}${thdStr}`,
          'right',
          'rgba(57, 255, 156, 0.45)',
        );
      }
    };

    const drawFrame = (now: number) => {
      const cfg = configRef.current;
      const mode = cfg.scopeMode;
      if (mode === 'time') {
        drawTimeMode(now);
      } else if (mode === 'xy') {
        drawXyMode();
      } else if (mode === 'fft') {
        drawFftMode();
      } else if (mode === 'dc') {
        const dcData = dcPlotDataRef.current;
        const liveQPoint = computeLiveDcQPoint(dcData, latestResultRef?.current ?? null);
        renderDcSweepToCanvas(ctx, width, height, dcData, {
          cursorPoint: dcCursorRef.current,
          liveQPoint,
        });
      } else {
        renderBodePlotToCanvas(ctx, width, height, bodeResultRef.current, {
          transferLabel: cfg.transferLabel,
          cursorFrequencyHz: bodeCursorFreqRef.current,
          spanStartHz: cfg.spanStartHz,
          spanStopHz: cfg.spanStopHz,
        });
      }
      rafId = window.requestAnimationFrame(drawFrame);
    };

    rafId = window.requestAnimationFrame(drawFrame);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [dsoBufferRef, latestResultRef]);

  const ch1Freq = formatFreqParts(metrics.ch1Freq);

  return (
    <section className="vb-bezel-panel rounded-lg flex flex-col min-w-0 h-full overflow-hidden select-none">
      {/* Header Bar */}
      <div className="px-2 py-1 bg-[#1d242c] border-b border-black/50 flex items-center justify-between gap-1.5 shrink-0 overflow-hidden">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="panel-silkscreen text-[#CBD5E1] shrink-0 hidden sm:inline">
            DSO
          </span>

          {/* Sleek Mode Pill: Time | XY | FFT | Bode | DC */}
          <div
            role="tablist"
            aria-label="Oscilloscope mode"
            className="flex items-center bg-[#0f141a] p-0.5 rounded border border-slate-700/75 shrink-0"
          >
            {(
              [
                { id: 'time', label: 'Time' },
                { id: 'xy', label: 'XY' },
                { id: 'fft', label: 'FFT' },
                { id: 'bode', label: 'Bode' },
                { id: 'dc', label: 'DC' },
              ] as const
            ).map((m) => {
              const active = scopeMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setScopeMode(m.id)}
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold font-mono-tabular transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#2a3441] text-cyan-200 border border-cyan-400/45'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9] border border-transparent'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          {/* Time Mode Controls: Cursors & Math (CH1−CH2) */}
          {scopeMode === 'time' && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                aria-pressed={showCursors}
                onClick={() => setShowCursors((p) => !p)}
                title="Toggle draggable measurement cursors C1 & C2"
                className={`px-1.5 py-0.5 rounded text-[9px] font-bold font-mono-tabular border cursor-pointer transition-colors whitespace-nowrap ${
                  showCursors
                    ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/55'
                    : 'bg-slate-800/70 text-[#94A3B8] border-slate-700 hover:text-[#F1F5F9]'
                }`}
              >
                Cursors
              </button>
              <button
                type="button"
                aria-pressed={showMath}
                onClick={() => setShowMath((p) => !p)}
                title="Toggle differential math trace CH1 − CH2"
                className={`px-1.5 py-0.5 rounded text-[9px] font-bold font-mono-tabular border cursor-pointer transition-colors whitespace-nowrap ${
                  showMath
                    ? 'bg-purple-500/20 text-purple-200 border-purple-400/60'
                    : 'bg-slate-800/70 text-[#94A3B8] border-slate-700 hover:text-[#F1F5F9]'
                }`}
              >
                Math <span className="hidden lg:inline">(CH1−CH2)</span>
              </button>
            </div>
          )}

          {/* FFT Mode Controls: Source (CH1/CH2) & Unit (dBV/Vrms) */}
          {scopeMode === 'fft' && (
            <div className="flex items-center gap-1 shrink-0">
              <div
                role="group"
                aria-label="FFT source channel"
                className="flex items-center bg-[#0f141a] p-0.5 rounded border border-slate-700/75"
              >
                <button
                  type="button"
                  onClick={() => setFftSource('ch1')}
                  className={`px-1.5 py-0.5 rounded text-[8.5px] font-bold font-mono-tabular cursor-pointer ${
                    fftSource === 'ch1'
                      ? 'bg-yellow-500/20 text-yellow-200 border border-yellow-400/50'
                      : 'text-[#64748B] hover:text-[#CBD5E1] border border-transparent'
                  }`}
                >
                  CH1
                </button>
                <button
                  type="button"
                  onClick={() => setFftSource('ch2')}
                  className={`px-1.5 py-0.5 rounded text-[8.5px] font-bold font-mono-tabular cursor-pointer ${
                    fftSource === 'ch2'
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                      : 'text-[#64748B] hover:text-[#CBD5E1] border border-transparent'
                  }`}
                >
                  CH2
                </button>
              </div>
              <button
                type="button"
                onClick={() => setFftUnit((u) => (u === 'dbv' ? 'vrms' : 'dbv'))}
                title="Switch FFT vertical scale between dBV and Vrms"
                className="px-1.5 py-0.5 rounded text-[9px] font-bold font-mono-tabular border bg-slate-800/75 text-cyan-200 border-slate-600/80 hover:border-cyan-400/50 cursor-pointer whitespace-nowrap"
              >
                {fftUnit === 'dbv' ? 'dBV' : 'Vrms'}
              </button>
            </div>
          )}

          {/* XY Mode Indicator */}
          {scopeMode === 'xy' && (
            <span className="text-[8.5px] font-semibold font-mono-tabular text-cyan-300/90 px-1.5 py-0.5 rounded bg-cyan-950/60 border border-cyan-500/35 shrink-0 whitespace-nowrap">
              Lissajous
            </span>
          )}

          {/* Bode Mode Controls: Span Selector & H(f) Indicator */}
          {scopeMode === 'bode' && (
            <div className="flex items-center gap-1 shrink-0">
              <div
                role="group"
                aria-label="Bode frequency span"
                className="flex items-center bg-[#0f141a] p-0.5 rounded border border-slate-700/75"
              >
                {BODE_SPANS.map((span) => (
                  <button
                    key={span.id}
                    type="button"
                    onClick={() => setBodeSpanId(span.id)}
                    className={`px-1.5 py-0.5 rounded text-[8.5px] font-bold font-mono-tabular cursor-pointer whitespace-nowrap ${
                      bodeSpanId === span.id
                        ? 'bg-amber-500/20 text-amber-200 border border-amber-400/50'
                        : 'text-[#64748B] hover:text-[#CBD5E1] border border-transparent'
                    }`}
                  >
                    {span.label}
                  </button>
                ))}
              </div>
              <span className="hidden lg:inline text-[8.5px] font-semibold font-mono-tabular text-cyan-200/85 px-1.5 py-0.5 rounded bg-slate-800/70 border border-slate-600/70 whitespace-nowrap">
                {transferLabel}
              </span>
            </div>
          )}

          {/* DC Sweep Mode Controls: Output I–V | Transfer */}
          {scopeMode === 'dc' && (
            <div className="flex items-center gap-1 shrink-0">
              {dcPlotData?.supportsModeToggle ? (
                <div
                  role="group"
                  aria-label="DC sweep curve mode"
                  className="flex items-center bg-[#0f141a] p-0.5 rounded border border-slate-700/75"
                >
                  <button
                    type="button"
                    onClick={() => setDcPlotMode('output_iv')}
                    className={`px-1.5 py-0.5 rounded text-[8.5px] font-bold font-mono-tabular cursor-pointer whitespace-nowrap ${
                      dcPlotMode === 'output_iv'
                        ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/50'
                        : 'text-[#64748B] hover:text-[#CBD5E1] border border-transparent'
                    }`}
                  >
                    Output I–V
                  </button>
                  <button
                    type="button"
                    onClick={() => setDcPlotMode('transfer')}
                    className={`px-1.5 py-0.5 rounded text-[8.5px] font-bold font-mono-tabular cursor-pointer whitespace-nowrap ${
                      dcPlotMode === 'transfer'
                        ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                        : 'text-[#64748B] hover:text-[#CBD5E1] border border-transparent'
                    }`}
                  >
                    Transfer
                  </button>
                </div>
              ) : (
                <span className="text-[8.5px] font-semibold font-mono-tabular text-emerald-300/90 px-1.5 py-0.5 rounded bg-emerald-950/55 border border-emerald-500/35 shrink-0 whitespace-nowrap">
                  DC Transfer
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {/* Channel Enable Toggles (Time mode) */}
          {scopeMode === 'time' && (
            <>
              <button
                type="button"
                onClick={() => setShowCh1((p) => !p)}
                className={`px-1.5 py-0.5 rounded text-[9px] font-bold font-mono-tabular border cursor-pointer transition-colors ${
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
                className={`px-1.5 py-0.5 rounded text-[9px] font-bold font-mono-tabular border cursor-pointer transition-colors ${
                  showCh2
                    ? 'bg-cyan-500/15 text-cyan-300 border-cyan-400/50'
                    : 'bg-slate-800/70 text-[#64748B] border-slate-700'
                }`}
              >
                CH2
              </button>
            </>
          )}

          {/* Clipping Warning Badge */}
          <div
            className={`px-1.5 py-0.5 rounded text-[9px] font-bold font-mono-tabular border flex items-center gap-1 transition-all whitespace-nowrap ${
              metrics.isClipping
                ? 'bg-red-950/90 text-red-200 border-red-500/70 shadow-[0_0_10px_rgba(239,68,68,0.4)] animate-pulse'
                : 'bg-[#131920] text-[#64748B] border-slate-700/60'
            }`}
          >
            <AlertTriangle size={9} />
            <span>{metrics.isClipping ? (metrics.clipReason ?? 'CLIPPING') : 'NO CLIP'}</span>
          </div>
        </div>
      </div>

      {/* Scope Body: Wide 60fps Canvas + Compact Right Knobs & Auto-Metrics */}
      <div className="flex-1 min-h-0 p-1.5 grid grid-cols-[minmax(240px,1fr)_212px] gap-2">
        {/* Recessed CRT Canvas Cavity */}
        <div
          ref={wrapperRef}
          className="vb-scope-cavity rounded-md overflow-hidden relative w-full h-full min-h-[84px]"
        >
          <canvas
            ref={canvasRef}
            data-voltbench-dso-canvas="true"
            data-voltbench-scope-mode={scopeMode}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerEnd}
            onPointerCancel={handleCanvasPointerEnd}
            onPointerLeave={() => {
              if (scopeMode === 'dc') {
                dcCursorRef.current = null;
                setDcCursorReadout(null);
              }
              if (scopeMode === 'bode' && !draggingBodeCursorRef.current) {
                bodeCursorFreqRef.current = null;
                setBodeCursorReadout(null);
              }
              if (!draggingCursorRef.current && hoveringCursor) {
                setHoveringCursor(false);
              }
            }}
            className={`block w-full h-full ${
              scopeMode === 'bode' || scopeMode === 'dc'
                ? 'cursor-crosshair touch-none'
                : scopeMode === 'time' && showCursors
                  ? hoveringCursor
                    ? 'cursor-ew-resize touch-none'
                    : 'cursor-crosshair touch-none'
                  : ''
            }`}
          />

          {/* Interactive DC Sweep Cursor HUD Pill */}
          {scopeMode === 'dc' && dcCursorReadout && dcPlotData?.ok && (
            <div
              data-testid="dc-cursor-hud"
              className="pointer-events-none absolute bottom-4 left-1.5 right-1.5 flex justify-center"
            >
              <div className="px-2 py-0.5 rounded bg-[#071115]/92 border border-slate-600/75 font-mono-tabular text-[9px] text-[#E2E8F0] flex items-center gap-2 shadow-[0_2px_10px_rgba(0,0,0,0.65)]">
                <span className="font-semibold" style={{ color: dcCursorReadout.color }}>
                  {dcCursorReadout.seriesLabel}
                </span>
                <span>
                  <span className="text-slate-400 font-semibold">{dcPlotData.xLabel}</span>{' '}
                  <strong>
                    {formatSignedValue(dcCursorReadout.x, 2)} {dcCursorReadout.xUnit}
                  </strong>
                </span>
                <span>
                  <span className="text-cyan-300 font-semibold">{dcPlotData.yLabel}</span>{' '}
                  <strong>
                    {formatSignedValue(dcCursorReadout.y, 2)} {dcCursorReadout.yUnit}
                  </strong>
                </span>
                {dcCursorReadout.region && (
                  <span className="text-emerald-300 font-bold uppercase text-[8px]">
                    {dcCursorReadout.region}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Interactive Bode Cursor HUD Pill */}
          {scopeMode === 'bode' && bodeCursorReadout && bodeResult?.ok && (
            <div
              data-testid="bode-cursor-hud"
              className="pointer-events-none absolute bottom-4 left-1.5 right-1.5 flex justify-center"
            >
              <div className="px-2 py-0.5 rounded bg-[#071115]/92 border border-slate-600/75 font-mono-tabular text-[9px] text-[#E2E8F0] flex items-center gap-2 shadow-[0_2px_10px_rgba(0,0,0,0.65)]">
                <span>
                  <span className="text-slate-400 font-semibold">f</span>{' '}
                  <strong>{formatBodeFreq(bodeCursorReadout.frequencyHz)}</strong>
                </span>
                <span>
                  <span className="text-yellow-300 font-semibold">Gain</span>{' '}
                  <strong>
                    {formatSignedBodeNumber(bodeCursorReadout.magnitudeDb, 2)} dB
                  </strong>
                </span>
                <span>
                  <span className="text-cyan-300 font-semibold">Phase</span>{' '}
                  <strong>
                    {formatSignedBodeNumber(bodeCursorReadout.phaseDeg, 1)}°
                  </strong>
                </span>
              </div>
            </div>
          )}

          {/* Compact Math (CH1−CH2) Readout Chip (Top-Right of CRT in Time Mode) */}
          {scopeMode === 'time' && showMath && (
            <div className="pointer-events-none absolute top-1 right-1.5 px-1.5 py-0.5 rounded bg-[#071115]/88 border border-purple-400/50 font-mono-tabular text-[9px] text-purple-200 flex items-center gap-1.5 shadow-sm">
              <span className="font-bold text-purple-300">CH1−CH2</span>
              <span>{mathReadout.vpp.toFixed(2)} Vpp</span>
              <span className="text-purple-400/60">·</span>
              <span>{mathReadout.vrms.toFixed(2)} Vrms</span>
            </div>
          )}

          {/* Draggable Cursors Live HUD Pill (Bottom of CRT in Time Mode) */}
          {scopeMode === 'time' && showCursors && (
            <div
              data-testid="dso-cursor-hud"
              className="pointer-events-none absolute bottom-1 left-1.5 right-1.5 flex justify-center"
            >
              <div className="px-2 py-0.5 rounded bg-[#071115]/92 border border-slate-600/70 font-mono-tabular text-[9px] text-[#E2E8F0] flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 shadow-[0_2px_10px_rgba(0,0,0,0.65)]">
                <span>
                  <span className="text-amber-300 font-semibold">Δt</span>{' '}
                  <strong>{formatDeltaTime(cursorReadout.dt)}</strong>
                </span>
                <span>
                  <span className="text-emerald-300 font-semibold">1/Δt</span>{' '}
                  <strong>{formatFreqShort(cursorReadout.invDt)}</strong>
                </span>
                <span>
                  <span className="text-yellow-300 font-semibold">ΔV1</span>{' '}
                  <strong>{formatSignedDelta(cursorReadout.dv1)}V</strong>
                </span>
                <span>
                  <span className="text-cyan-300 font-semibold">ΔV2</span>{' '}
                  <strong>{formatSignedDelta(cursorReadout.dv2)}V</strong>
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Right Side: Compact Rotary Controls + Bottom Auto-Calculated Metric Cards */}
        <div className="flex flex-col justify-between min-h-0 gap-1">
          {/* 3 Compact Rotary Knobs */}
          <div className="flex items-start justify-between gap-0.5 px-0.5">
            <RotaryKnob
              label="V/Div"
              value={voltsPerDiv}
              min={VOLTS_PER_DIV_STEPS[0]}
              max={VOLTS_PER_DIV_STEPS[VOLTS_PER_DIV_STEPS.length - 1]}
              steps={VOLTS_PER_DIV_STEPS}
              defaultValue={2}
              size="xs"
              accent="yellow"
              showValue
              formatValue={formatVoltsPerDiv}
              onChange={onChangeVoltsPerDiv}
            />
            <RotaryKnob
              label="T/Div"
              value={timePerDiv}
              min={TIME_PER_DIV_STEPS[0]}
              max={TIME_PER_DIV_STEPS[TIME_PER_DIV_STEPS.length - 1]}
              steps={TIME_PER_DIV_STEPS}
              defaultValue={0.005}
              size="xs"
              accent="cyan"
              showValue
              formatValue={formatTimePerDiv}
              onChange={onChangeTimePerDiv}
            />
            <RotaryKnob
              label="Pos"
              value={verticalPosition}
              min={-3}
              max={3}
              step={0.25}
              defaultValue={0}
              size="xs"
              accent="neutral"
              showValue
              formatValue={(v) =>
                v < 0 ? `−${Math.abs(v).toFixed(1)}d` : `+${v.toFixed(1)}d`
              }
              onChange={onChangeVerticalPosition}
            />
          </div>

          {/* Bottom Metric Cards */}
          {scopeMode === 'dc' ? (
            <div className="grid grid-cols-2 gap-1 shrink-0">
              {/* DC Q-Point Yellow Card */}
              <div className="rounded bg-[#161c22] border border-yellow-400/35 px-1.5 py-1 shadow-[inset_0_1px_0_rgba(250,204,21,0.12)] min-w-0">
                <div className="flex items-center justify-between text-[8.5px] font-semibold tracking-[0.03em] text-yellow-300 leading-none mb-0.5">
                  <span className="truncate">
                    {dcPlotData?.ok ? `Q · ${dcPlotData.xLabel} / ${dcPlotData.yLabel}` : 'Q-Point'}
                  </span>
                </div>
                <div className="font-mono-tabular leading-tight flex items-baseline justify-between gap-0.5">
                  <span className="whitespace-nowrap">
                    <strong className="text-[10.5px] font-bold text-[#F1F5F9]">
                      {dcPlotData?.ok && dcPlotData.qPoint
                        ? formatSignedValue(dcPlotData.qPoint.x, 2)
                        : '—'}
                    </strong>
                    <span className="text-[8px] font-medium text-[#94A3B8] ml-0.5">
                      {dcPlotData?.xUnit ?? 'V'}
                    </span>
                  </span>
                  <span className="whitespace-nowrap">
                    <strong className="text-[9.5px] font-semibold text-emerald-300">
                      {dcPlotData?.ok && dcPlotData.qPoint
                        ? `${formatSignedValue(dcPlotData.qPoint.y, 1)}${dcPlotData.yUnit}`
                        : '—'}
                    </strong>
                  </span>
                </div>
              </div>

              {/* DC Operating Region / Curve Count Cyan Card */}
              <div className="rounded bg-[#161c22] border border-cyan-400/35 px-1.5 py-1 shadow-[inset_0_1px_0_rgba(34,211,238,0.12)] min-w-0">
                <div className="flex items-center justify-between text-[8.5px] font-semibold tracking-[0.03em] text-cyan-300 leading-none mb-0.5">
                  <span className="truncate">
                    {dcPlotData?.vthMarker != null ? 'V_TH · Region' : 'Region · Curves'}
                  </span>
                </div>
                <div className="font-mono-tabular leading-tight flex items-baseline justify-between gap-0.5">
                  <span className="whitespace-nowrap">
                    <strong className="text-[10px] font-bold text-[#F1F5F9] uppercase truncate">
                      {dcPlotData?.ok
                        ? dcPlotData.qPoint?.region
                          ? dcPlotData.qPoint.region.replace('_', ' ').slice(0, 6)
                          : dcPlotData.vthMarker != null
                            ? `${dcPlotData.vthMarker.toFixed(1)}V`
                            : 'SWEEP'
                        : '—'}
                    </strong>
                  </span>
                  <span className="whitespace-nowrap text-[8px] font-semibold text-cyan-200 truncate">
                    {dcPlotData?.ok
                      ? `${dcPlotData.series.length} ${dcPlotData.series.length === 1 ? 'crv' : 'crvs'}`
                      : 'N/A'}
                  </span>
                </div>
              </div>
            </div>
          ) : scopeMode === 'bode' ? (
            <div className="grid grid-cols-2 gap-1 shrink-0">
              {/* Bode Magnitude / Cutoff Card */}
              <div className="rounded bg-[#161c22] border border-yellow-400/35 px-1.5 py-1 shadow-[inset_0_1px_0_rgba(250,204,21,0.12)] min-w-0">
                <div className="flex items-center justify-between text-[8.5px] font-semibold tracking-[0.03em] text-yellow-300 leading-none mb-0.5">
                  <span className="truncate">
                    {bodeResult?.ok && bodeResult.cutoffHz !== null ? 'Pass · fc (−3dB)' : 'Passband Gain'}
                  </span>
                </div>
                <div className="font-mono-tabular leading-tight flex items-baseline justify-between gap-0.5">
                  <span className="whitespace-nowrap">
                    <strong className="text-[11px] font-bold text-[#F1F5F9]">
                      {bodeResult?.ok
                        ? formatSignedBodeNumber(bodeResult.passbandGainDb, 1)
                        : '—'}
                    </strong>
                    <span className="text-[8px] font-medium text-[#94A3B8] ml-0.5">dB</span>
                  </span>
                  <span className="whitespace-nowrap">
                    <strong className="text-[9.5px] font-semibold text-emerald-300">
                      {bodeResult?.ok && bodeResult.cutoffHz !== null
                        ? formatBodeFreq(bodeResult.cutoffHz)
                        : bodeResult?.ok && bodeResult.peakFrequencyHz !== null
                          ? formatBodeFreq(bodeResult.peakFrequencyHz)
                          : '—'}
                    </strong>
                  </span>
                </div>
              </div>

              {/* Bode Phase / Response Type Card */}
              <div className="rounded bg-[#161c22] border border-cyan-400/35 px-1.5 py-1 shadow-[inset_0_1px_0_rgba(34,211,238,0.12)] min-w-0">
                <div className="flex items-center justify-between text-[8.5px] font-semibold tracking-[0.03em] text-cyan-300 leading-none mb-0.5">
                  <span className="truncate">
                    {bodeResult?.ok && bodeResult.cutoffPhaseDeg !== null
                      ? 'Phase @ fc'
                      : 'Response'}
                  </span>
                </div>
                <div className="font-mono-tabular leading-tight flex items-baseline justify-between gap-0.5">
                  <span className="whitespace-nowrap">
                    <strong className="text-[11px] font-bold text-[#F1F5F9]">
                      {bodeResult?.ok && bodeResult.cutoffPhaseDeg !== null
                        ? `${formatSignedBodeNumber(bodeResult.cutoffPhaseDeg, 1)}°`
                        : bodeResult?.ok && bodeResult.points.length > 0
                          ? `${formatSignedBodeNumber(
                              bodeResult.points[Math.floor(bodeResult.points.length / 2)]
                                .wrappedPhaseDeg,
                              1,
                            )}°`
                          : '—'}
                    </strong>
                  </span>
                  <span className="whitespace-nowrap text-[8px] font-semibold text-cyan-200 truncate">
                    {bodeResult?.ok ? formatResponseBadge(bodeResult.responseType).split(' ')[0] : 'N/A'}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1 shrink-0">
              {/* CH1 Yellow Metric Card */}
              <div className="rounded bg-[#161c22] border border-yellow-400/35 px-1.5 py-1 shadow-[inset_0_1px_0_rgba(250,204,21,0.12)] min-w-0">
                <div className="flex items-center justify-between text-[8.5px] font-semibold tracking-[0.03em] text-yellow-300 leading-none mb-0.5">
                  <span className="truncate">CH1 · {ch1Label}</span>
                </div>
                <div className="font-mono-tabular leading-tight flex items-baseline justify-between gap-0.5">
                  <span className="whitespace-nowrap">
                    <strong className="text-[11px] font-bold text-[#F1F5F9]">
                      {metrics.ch1Vpp.toFixed(1)}
                    </strong>
                    <span className="text-[8px] font-medium text-[#94A3B8] ml-0.5">Vpp</span>
                  </span>
                  <span className="whitespace-nowrap">
                    <strong className="text-[10px] font-semibold text-yellow-200">
                      {ch1Freq.value}
                    </strong>
                    {ch1Freq.unit && (
                      <span className="text-[8px] font-medium text-[#94A3B8] ml-0.5">
                        {ch1Freq.unit}
                      </span>
                    )}
                  </span>
                </div>
              </div>

              {/* CH2 Cyan Metric Card */}
              <div className="rounded bg-[#161c22] border border-cyan-400/35 px-1.5 py-1 shadow-[inset_0_1px_0_rgba(34,211,238,0.12)] min-w-0">
                <div className="flex items-center justify-between text-[8.5px] font-semibold tracking-[0.03em] text-cyan-300 leading-none mb-0.5">
                  <span className="truncate">CH2 · {ch2Label}</span>
                </div>
                <div className="font-mono-tabular leading-tight flex items-baseline justify-between gap-0.5">
                  <span className="whitespace-nowrap">
                    <strong className="text-[11px] font-bold text-[#F1F5F9]">
                      {formatSignedValue(metrics.ch2Vdc, 2)}
                    </strong>
                    <span className="text-[8px] font-medium text-[#94A3B8] ml-0.5">V</span>
                  </span>
                  <span className="whitespace-nowrap">
                    <strong className="text-[10px] font-semibold text-cyan-200">
                      {metrics.ch2Ripple.toFixed(2)}
                    </strong>
                    <span className="text-[8px] font-medium text-[#94A3B8] ml-0.5">Vpp</span>
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
