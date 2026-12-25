import { sampleBodeAtFrequency } from '../engine/acSolver';
import type { AcBodeResult } from '../engine/acSolver';

export type BodeSpanId = '1-10k' | '10-100k' | '100-1m';

export interface BodeSpanDef {
  id: BodeSpanId;
  label: string;
  startHz: number;
  stopHz: number;
}

export const BODE_SPANS: readonly BodeSpanDef[] = [
  { id: '1-10k', label: '1–10k', startHz: 1, stopHz: 10000 },
  { id: '10-100k', label: '10–100k', startHz: 10, stopHz: 100000 },
  { id: '100-1m', label: '100–1M', startHz: 100, stopHz: 1000000 },
] as const;

export const DEFAULT_BODE_SPAN_ID: BodeSpanId = '10-100k';

export function getBodeSpanById(id: BodeSpanId): BodeSpanDef {
  return BODE_SPANS.find((s) => s.id === id) ?? BODE_SPANS[1];
}

export const BODE_PLOT_PADDING = {
  left: 34,
  right: 34,
  top: 22,
  bottom: 16,
} as const;

export interface BodeRenderOptions {
  transferLabel: string;
  cursorFrequencyHz?: number | null;
  spanStartHz?: number;
  spanStopHz?: number;
}

export function formatBodeFreq(hz: number): string {
  if (!Number.isFinite(hz) || hz <= 0) return '—';
  if (hz >= 1e6) return `${(hz / 1e6).toFixed(hz >= 1e7 ? 1 : 2)} MHz`;
  if (hz >= 1000) return `${(hz / 1000).toFixed(hz >= 10000 ? 1 : 2)} kHz`;
  return `${hz.toFixed(hz >= 100 ? 1 : 2)} Hz`;
}

export function formatBodeDecadeLabel(hz: number): string {
  if (hz >= 1e6) return `${hz / 1e6}M`;
  if (hz >= 1e3) return `${hz / 1e3}k`;
  return `${hz}`;
}

export function formatSignedBodeNumber(value: number, decimals = 1): string {
  if (!Number.isFinite(value)) return (0).toFixed(decimals);
  if (value < 0) return `−${Math.abs(value).toFixed(decimals)}`;
  return value.toFixed(decimals);
}

export function freqToBodeX(
  hz: number,
  startHz: number,
  stopHz: number,
  plotLeft: number,
  plotWidth: number,
): number {
  const safeStart = Math.max(startHz, 1e-3);
  const safeStop = Math.max(stopHz, safeStart * 10);
  const logMin = Math.log10(safeStart);
  const logMax = Math.log10(safeStop);
  const logF = Math.log10(Math.min(Math.max(hz, safeStart), safeStop));
  return plotLeft + ((logF - logMin) / (logMax - logMin)) * plotWidth;
}

export function bodeXToFreq(
  x: number,
  startHz: number,
  stopHz: number,
  plotLeft: number,
  plotWidth: number,
): number {
  const safeStart = Math.max(startHz, 1e-3);
  const safeStop = Math.max(stopHz, safeStart * 10);
  const clamped = Math.min(Math.max(x, plotLeft), plotLeft + plotWidth);
  const frac = plotWidth > 0 ? (clamped - plotLeft) / plotWidth : 0;
  const logMin = Math.log10(safeStart);
  const logMax = Math.log10(safeStop);
  return Math.pow(10, logMin + frac * (logMax - logMin));
}

function drawPill(
  ctx: CanvasRenderingContext2D,
  width: number,
  text: string,
  align: 'left' | 'right',
  accent?: string,
): void {
  ctx.save();
  ctx.font = '500 9.5px "JetBrains Mono", ui-monospace, Consolas, monospace';
  const tm = ctx.measureText(text);
  const pillW = Math.min(tm.width + 12, Math.max(60, width - 12));
  const x = align === 'left' ? 6 : Math.max(6, width - pillW - 6);
  ctx.fillStyle = 'rgba(7, 17, 21, 0.86)';
  ctx.fillRect(x, 4, pillW, 14);
  if (accent) {
    ctx.strokeStyle = accent;
    ctx.lineWidth = 0.75;
    ctx.strokeRect(x + 0.5, 4.5, pillW - 1, 13);
  }
  ctx.fillStyle = accent ? '#F1F5F9' : 'rgba(203, 213, 225, 0.88)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + 6, 11, Math.max(40, pillW - 10));
  ctx.restore();
}

function drawBackdrop(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  ctx.fillStyle = '#071115';
  ctx.fillRect(0, 0, width, height);

  const bgGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    10,
    width * 0.5,
    height * 0.5,
    width * 0.72,
  );
  bgGrad.addColorStop(0, 'rgba(34, 211, 238, 0.05)');
  bgGrad.addColorStop(1, 'rgba(0, 0, 0, 0.34)');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);
}

/**
 * Draws a razor-sharp dark-CRT log-frequency Bode magnitude & phase plot onto a 2D canvas.
 * Shared between the live Oscilloscope canvas and offscreen Lab Report snapshots.
 */
export function renderBodePlotToCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  bodeResult: AcBodeResult | null,
  options: BodeRenderOptions,
): void {
  drawBackdrop(ctx, width, height);

  const padLeft = BODE_PLOT_PADDING.left;
  const padRight = BODE_PLOT_PADDING.right;
  const padTop = BODE_PLOT_PADDING.top;
  const padBottom = BODE_PLOT_PADDING.bottom;
  const plotW = Math.max(60, width - padLeft - padRight);
  const plotH = Math.max(36, height - padTop - padBottom);

  const startHz =
    bodeResult && bodeResult.startHz > 0
      ? bodeResult.startHz
      : (options.spanStartHz ?? 10);
  const stopHz =
    bodeResult && bodeResult.stopHz > startHz
      ? bodeResult.stopHz
      : (options.spanStopHz ?? Math.max(startHz * 1000, 100000));

  const hasValidData = Boolean(bodeResult && bodeResult.ok && bodeResult.points.length >= 2);

  // Determine vertical Magnitude (dB) range in 20 dB steps (4 horizontal rows = 80 dB span)
  let topDb = 20;
  if (hasValidData && bodeResult) {
    const needed = Math.ceil((bodeResult.passbandGainDb + 5) / 20) * 20;
    topDb = Math.max(20, Math.min(80, needed));
  }
  const bottomDb = topDb - 80;
  const dbSpan = topDb - bottomDb;

  const minDec = Math.floor(Math.log10(startHz));
  const maxDec = Math.ceil(Math.log10(stopHz));

  // Sub-decade minor log grid lines (2..9 × decade)
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let d = minDec; d < maxDec; d++) {
    const base = Math.pow(10, d);
    for (let m = 2; m <= 9; m++) {
      const f = base * m;
      if (f <= startHz || f >= stopHz) continue;
      const x = Math.round(freqToBodeX(f, startHz, stopHz, padLeft, plotW)) + 0.5;
      ctx.moveTo(x, padTop);
      ctx.lineTo(x, padTop + plotH);
    }
  }
  ctx.stroke();

  // Major decade vertical grid lines
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  const decadeTicks: number[] = [];
  for (let d = minDec; d <= maxDec; d++) {
    const f = Math.pow(10, d);
    if (f < startHz * 0.999 || f > stopHz * 1.001) continue;
    decadeTicks.push(f);
    const x = Math.round(freqToBodeX(f, startHz, stopHz, padLeft, plotW)) + 0.5;
    ctx.moveTo(x, padTop);
    ctx.lineTo(x, padTop + plotH);
  }
  // 4 horizontal grid rows (5 lines) aligned between left dB and right deg axes
  const hRows = 4;
  for (let r = 0; r <= hRows; r++) {
    const y = Math.round(padTop + (r / hRows) * plotH) + 0.5;
    ctx.moveTo(padLeft, y);
    ctx.lineTo(padLeft + plotW, y);
  }
  ctx.stroke();

  // Highlight 0 dB / 0° center reference line slightly brighter
  const zeroDbNorm = (0 - bottomDb) / dbSpan;
  if (zeroDbNorm >= 0 && zeroDbNorm <= 1) {
    const yZero = Math.round(padTop + (1 - zeroDbNorm) * plotH) + 0.5;
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.22)';
    ctx.beginPath();
    ctx.moveTo(padLeft, yZero);
    ctx.lineTo(padLeft + plotW, yZero);
    ctx.stroke();
  }

  // Axis labels: Left (dB, amber tint), Right (deg, cyan tint), Bottom (log Hz)
  ctx.save();
  ctx.font = '500 8.5px "JetBrains Mono", ui-monospace, Consolas, monospace';
  ctx.textBaseline = 'middle';

  for (let r = 0; r <= hRows; r++) {
    const y = padTop + (r / hRows) * plotH;
    const frac = 1 - r / hRows;
    const dbVal = Math.round(bottomDb + frac * dbSpan);
    const degVal = Math.round(-180 + frac * 360);

    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(250, 204, 21, 0.80)';
    ctx.fillText(dbVal > 0 ? `+${dbVal}` : formatSignedBodeNumber(dbVal, 0), padLeft - 4, y);

    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(34, 211, 238, 0.76)';
    ctx.fillText(
      degVal > 0 ? `+${degVal}°` : degVal < 0 ? `−${Math.abs(degVal)}°` : '0°',
      padLeft + plotW + 4,
      y,
    );
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(148, 163, 184, 0.82)';
  for (let i = 0; i < decadeTicks.length; i++) {
    const f = decadeTicks[i];
    const x = freqToBodeX(f, startHz, stopHz, padLeft, plotW);
    const lbl =
      i === decadeTicks.length - 1
        ? `${formatBodeDecadeLabel(f)}Hz`
        : formatBodeDecadeLabel(f);
    ctx.fillText(lbl, Math.min(Math.max(x, 16), width - 16), padTop + plotH + 3);
  }
  ctx.restore();

  // Top-left transfer function indicator
  drawPill(ctx, width, options.transferLabel, 'left');

  if (!hasValidData || !bodeResult) {
    const msg =
      bodeResult?.message ||
      'Attach CH1 (Input) & CH2 (Output) on an AC/Filter circuit to view Bode response';
    const boxW = Math.min(plotW - 20, 380);
    const boxH = 38;
    const bx = padLeft + (plotW - boxW) / 2;
    const by = padTop + (plotH - boxH) / 2;

    ctx.save();
    ctx.fillStyle = 'rgba(10, 18, 24, 0.90)';
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.45)';
    ctx.lineWidth = 1;
    ctx.fillRect(bx, by, boxW, boxH);
    ctx.strokeRect(bx + 0.5, by + 0.5, boxW - 1, boxH - 1);

    ctx.fillStyle = 'rgba(203, 213, 225, 0.88)';
    ctx.font = '500 9.5px "IBM Plex Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(msg, padLeft + plotW / 2, by + boxH / 2, boxW - 16);
    ctx.restore();
    return;
  }

  const dbToY = (db: number) => {
    const clamped = Math.min(Math.max(db, bottomDb), topDb);
    const norm = (clamped - bottomDb) / dbSpan;
    return padTop + (1 - norm) * plotH;
  };

  const degToY = (deg: number) => {
    const clamped = Math.min(Math.max(deg, -180), 180);
    const norm = (clamped + 180) / 360;
    return padTop + (1 - norm) * plotH;
  };

  const pts = bodeResult.points;

  // Phase (°) trace — dashed translucent cyan (#22D3EE) drawn behind Magnitude
  ctx.save();
  ctx.beginPath();
  ctx.rect(padLeft, padTop - 2, plotW, plotH + 4);
  ctx.clip();

  ctx.strokeStyle = 'rgba(34, 211, 238, 0.80)';
  ctx.lineWidth = 1.6;
  ctx.lineJoin = 'round';
  ctx.setLineDash([5, 3]);
  ctx.beginPath();
  let prevPhaseVal: number | null = null;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const x = freqToBodeX(p.frequencyHz, startHz, stopHz, padLeft, plotW);
    const phaseVal = p.wrappedPhaseDeg;
    const y = degToY(phaseVal);
    if (prevPhaseVal === null || Math.abs(phaseVal - prevPhaseVal) > 180) {
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
    }
    prevPhaseVal = phaseVal;
  }
  ctx.stroke();
  ctx.setLineDash([]);

  // Magnitude (dB) trace — crisp solid amber/yellow (#FACC15)
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(250, 204, 21, 0.50)';
  ctx.shadowBlur = 5;
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const x = freqToBodeX(p.frequencyHz, startHz, stopHz, padLeft, plotW);
    const y = dbToY(p.magnitudeDb);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();

  // Auto-annotated -3 dB cutoff crosshair & top-right badge
  if (bodeResult.cutoffHz !== null && bodeResult.cutoffPhaseDeg !== null) {
    const fc = bodeResult.cutoffHz;
    const fcPhase = bodeResult.cutoffPhaseDeg;
    const fcX = freqToBodeX(fc, startHz, stopHz, padLeft, plotW);
    const fcDb = bodeResult.passbandGainDb - 3.0103;
    const fcY = dbToY(fcDb);

    ctx.save();
    ctx.strokeStyle = 'rgba(57, 255, 156, 0.52)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 2]);
    ctx.beginPath();
    ctx.moveTo(fcX, padTop);
    ctx.lineTo(fcX, padTop + plotH);
    ctx.stroke();
    ctx.setLineDash([]);

    // Glow dot on -3 dB point
    ctx.fillStyle = '#39FF9C';
    ctx.shadowColor = 'rgba(57, 255, 156, 0.7)';
    ctx.shadowBlur = 7;
    ctx.beginPath();
    ctx.arc(fcX, fcY, 3.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    drawPill(
      ctx,
      width,
      `fc: ${formatBodeFreq(fc)} · ${formatSignedBodeNumber(fcPhase, 1)}°`,
      'right',
      'rgba(57, 255, 156, 0.5)',
    );
  } else if (
    bodeResult.peakFrequencyHz !== null &&
    bodeResult.responseType === 'bandpass'
  ) {
    drawPill(
      ctx,
      width,
      `f0: ${formatBodeFreq(bodeResult.peakFrequencyHz)} · ${formatSignedBodeNumber(bodeResult.passbandGainDb, 1)} dB`,
      'right',
      'rgba(57, 255, 156, 0.45)',
    );
  } else {
    const midPt = pts[Math.floor(pts.length / 2)];
    const phaseStr = `${formatSignedBodeNumber(midPt.wrappedPhaseDeg, 1)}°`;
    const gainStr = `${bodeResult.passbandGainDb > 0 ? '+' : ''}${formatSignedBodeNumber(bodeResult.passbandGainDb, 1)} dB`;
    const labelPrefix = bodeResult.responseType === 'flat' ? 'Flat' : 'Max';
    drawPill(
      ctx,
      width,
      `${labelPrefix}: ${gainStr} · ${phaseStr}`,
      'right',
      'rgba(250, 204, 21, 0.45)',
    );
  }

  // Interactive hover/drag cursor crosshair & intersection rings
  const cursorFreq = options.cursorFrequencyHz;
  if (cursorFreq !== null && cursorFreq !== undefined && Number.isFinite(cursorFreq)) {
    const sample = sampleBodeAtFrequency(bodeResult, cursorFreq);
    if (sample) {
      const cx = freqToBodeX(sample.frequencyHz, startHz, stopHz, padLeft, plotW);
      const cyMag = dbToY(sample.magnitudeDb);
      const wrappedSamplePhase = (() => {
        let w = ((sample.phaseDeg % 360) + 360) % 360;
        if (w > 180) w -= 360;
        if (w <= -180) w += 360;
        return w;
      })();
      const cyPhase = degToY(wrappedSamplePhase);

      ctx.save();
      ctx.strokeStyle = 'rgba(241, 245, 249, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(Math.round(cx) + 0.5, padTop);
      ctx.lineTo(Math.round(cx) + 0.5, padTop + plotH);
      ctx.stroke();

      // Magnitude intersection ring
      ctx.fillStyle = '#071115';
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cyMag, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Phase intersection ring
      ctx.strokeStyle = '#22D3EE';
      ctx.beginPath();
      ctx.arc(cx, cyPhase, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
}
