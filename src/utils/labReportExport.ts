import type { LabPreset } from '../data/starterCircuits';
import type { AcBodeResult } from '../engine/acSolver';
import type { DsoRingBuffer, ScopeMetrics, ScopeMode } from '../hooks/useSimulation';
import {
  formatBodeFreq,
  formatSignedBodeNumber,
  renderBodePlotToCanvas,
} from './bodeRenderer';
import { renderDcSweepToCanvas } from './dcSweepRenderer';
import type { DcPlotData } from './dcSweepRenderer';
import type { LabObservationTable } from './labSweep';

export interface StudentReportMeta {
  name: string;
  rollNo: string;
  batchDept: string;
}

export interface CapturedStageSvg {
  svgMarkup: string;
  dataUrl: string;
  width: number;
  height: number;
}

export interface CapturedDsoPng {
  dataUrl: string;
  width: number;
  height: number;
  mode?: ScopeMode;
}

export interface PrintableLabReportOptions {
  preset: LabPreset;
  table: LabObservationTable;
  student: StudentReportMeta;
  stageSvg: CapturedStageSvg | null;
  dsoPng: CapturedDsoPng | null;
  ch1Label: string;
  ch2Label: string;
  metrics: ScopeMetrics;
  bodeResult?: AcBodeResult | null;
  dcPlotData?: DcPlotData | null;
  generatedAt?: Date;
}

export interface LabSnapshotPngOptions {
  preset: LabPreset;
  student: StudentReportMeta;
  stageSvg: CapturedStageSvg | null;
  dsoPng: CapturedDsoPng | null;
  ch1Label: string;
  ch2Label: string;
  metrics: ScopeMetrics;
  bodeResult?: AcBodeResult | null;
  dcPlotData?: DcPlotData | null;
  subtitle?: string;
  generatedAt?: Date;
}

const STUDENT_META_STORAGE_KEY = 'voltbench.studentMeta.v1';

export function loadStudentMeta(): StudentReportMeta {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { name: '', rollNo: '', batchDept: '' };
    }
    const raw = window.localStorage.getItem(STUDENT_META_STORAGE_KEY);
    if (!raw) return { name: '', rollNo: '', batchDept: '' };
    const parsed = JSON.parse(raw) as Partial<StudentReportMeta>;
    return {
      name: typeof parsed.name === 'string' ? parsed.name : '',
      rollNo: typeof parsed.rollNo === 'string' ? parsed.rollNo : '',
      batchDept: typeof parsed.batchDept === 'string' ? parsed.batchDept : '',
    };
  } catch {
    return { name: '', rollNo: '', batchDept: '' };
  }
}

export function saveStudentMeta(meta: StudentReportMeta): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STUDENT_META_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}

/**
 * Escapes a single CSV field according to RFC 4180.
 */
export function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Serializes a LabObservationTable into clean RFC-4180 CSV text (CRLF line endings).
 */
export function formatObservationCsv(table: LabObservationTable): string {
  const header = table.columns.map(escapeCsvCell).join(',');
  const bodyLines = table.rows.map((row) => row.map(escapeCsvCell).join(','));
  return [header, ...bodyLines].join('\r\n');
}

function makeSlug(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Downloads the observation table (including empty Bench Measured & % Error columns) as UTF-8 CSV.
 */
export function downloadObservationCsv(table: LabObservationTable): void {
  const csvBody = formatObservationCsv(table);
  // Prepend UTF-8 BOM so Microsoft Excel renders Ω, µF, °C, and − cleanly
  const blob = new Blob([`\uFEFF${csvBody}`], { type: 'text/csv;charset=utf-8;' });
  const filename = `voltbench-${makeSlug(table.presetId)}-observations.csv`;
  triggerBlobDownload(blob, filename);
}

/**
 * Captures the currently mounted 2D Stage SVG (Breadboard, Hybrid, Schematic, or DIY) as standalone SVG markup + data URL.
 */
export function captureStageSvgSnapshot(): CapturedStageSvg | null {
  if (typeof document === 'undefined') return null;
  const svgEl = document.querySelector<SVGSVGElement>('[data-voltbench-stage-svg="true"]');
  if (!svgEl) return null;

  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');

  const viewBox = svgEl.viewBox?.baseVal;
  const width = Math.round(viewBox?.width || svgEl.clientWidth || 1000);
  const height = Math.round(viewBox?.height || svgEl.clientHeight || 560);
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));

  // Ensure a clean dark-studio backdrop behind transparent SVG areas for rasterization
  const serializer = new XMLSerializer();
  const svgMarkup = serializer.serializeToString(clone);
  const encoded = encodeURIComponent(svgMarkup)
    .replace(/'/g, '%27')
    .replace(/"/g, '%22');
  const dataUrl = `data:image/svg+xml;charset=utf-8,${encoded}`;

  return { svgMarkup, dataUrl, width, height };
}

/**
 * Renders a crisp high-resolution DSO CRT waveform directly from the live ring buffer
 * (used when the oscilloscope dock is minimized or hidden).
 */
export function renderDsoBufferToPng(
  buf: DsoRingBuffer,
  voltsPerDiv: number,
  timePerDiv: number,
  verticalPosition: number,
  width = 800,
  height = 280,
): CapturedDsoPng | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const HORIZ_DIVS = 10;
  const VERT_DIVS = 8;
  const dx = width / HORIZ_DIVS;
  const dy = height / VERT_DIVS;
  const midX = width / 2;
  const midY = height / 2;

  ctx.fillStyle = '#071115';
  ctx.fillRect(0, 0, width, height);

  // Graticule grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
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

  // Center crosshairs
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
  ctx.beginPath();
  ctx.moveTo(0, Math.round(midY) + 0.5);
  ctx.lineTo(width, Math.round(midY) + 0.5);
  ctx.moveTo(Math.round(midX) + 0.5, 0);
  ctx.lineTo(Math.round(midX) + 0.5, height);
  ctx.stroke();

  const count = buf.count;
  const cap = buf.capacity;
  const windowTime = timePerDiv * HORIZ_DIVS;

  if (count >= 2) {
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

    let tStart = tEnd - windowTime;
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

    const voltsToY = (volts: number) => midY - (volts / voltsPerDiv + verticalPosition) * dy;

    const drawChannel = (data: Float32Array, strokeColor: string, glowColor: string) => {
      ctx.save();
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 2.5;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = 7;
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

    drawChannel(buf.ch1, '#FACC15', 'rgba(250, 204, 21, 0.55)');
    drawChannel(buf.ch2, '#22D3EE', 'rgba(34, 211, 238, 0.55)');
  }

  const vLabel = voltsPerDiv < 1 ? `${(voltsPerDiv * 1000).toFixed(0)} mV` : `${voltsPerDiv} V`;
  const tLabel =
    timePerDiv >= 1e-3
      ? `${(timePerDiv * 1e3).toFixed(timePerDiv * 1e3 >= 1 ? 0 : 1)} ms`
      : `${(timePerDiv * 1e6).toFixed(0)} µs`;

  ctx.fillStyle = 'rgba(7, 17, 21, 0.84)';
  ctx.fillRect(10, 8, 175, 22);
  ctx.font = '600 12px "JetBrains Mono", ui-monospace, Consolas, monospace';
  ctx.fillStyle = '#CBD5E1';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${vLabel}/div · ${tLabel}/div`, 18, 19);

  return { dataUrl: canvas.toDataURL('image/png'), width, height, mode: 'time' };
}

/**
 * Renders a crisp high-resolution Bode magnitude & phase plot offscreen
 * (used when the oscilloscope dock is minimized or assistant-only in Bode mode).
 */
export function renderBodeResultToPng(
  bodeResult: AcBodeResult | null,
  transferLabel = 'H(f) = CH2 / CH1',
  width = 800,
  height = 280,
): CapturedDsoPng | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  renderBodePlotToCanvas(ctx, width, height, bodeResult, {
    transferLabel,
    cursorFrequencyHz: null,
  });

  return { dataUrl: canvas.toDataURL('image/png'), width, height, mode: 'bode' };
}

/**
 * Renders a crisp high-resolution DC Sweep / Transistor I–V Curve plot offscreen
 * (used when the oscilloscope dock is minimized or assistant-only in DC mode).
 */
export function renderDcSweepResultToPng(
  dcPlotData: DcPlotData | null,
  width = 800,
  height = 280,
): CapturedDsoPng | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  renderDcSweepToCanvas(ctx, width, height, dcPlotData, {
    cursorPoint: null,
  });

  return { dataUrl: canvas.toDataURL('image/png'), width, height, mode: 'dc' };
}

function getDsoModeLabel(mode?: ScopeMode): { cardHeader: string; pngHeader: string; shortTag: string } {
  switch (mode) {
    case 'dc':
      return {
        cardHeader: 'DC Sweep / I–V Characteristics',
        pngHeader: 'DC SWEEP / I–V CHARACTERISTICS',
        shortTag: 'DC I–V',
      };
    case 'bode':
      return {
        cardHeader: 'Live Bode Frequency Response',
        pngHeader: 'LIVE BODE FREQUENCY RESPONSE',
        shortTag: 'Mag / Phase',
      };
    case 'fft':
      return {
        cardHeader: 'Live FFT Spectrum Capture',
        pngHeader: 'LIVE FFT SPECTRUM CAPTURE',
        shortTag: 'FFT',
      };
    case 'xy':
      return {
        cardHeader: 'Live XY Lissajous Capture',
        pngHeader: 'LIVE XY LISSAJOUS CAPTURE',
        shortTag: 'CH1 vs CH2',
      };
    default:
      return {
        cardHeader: 'Live DSO Waveform Capture',
        pngHeader: 'LIVE DSO OSCILLOSCOPE TRACE',
        shortTag: 'CH1 / CH2',
      };
  }
}

/**
 * Captures the live DSO Oscilloscope canvas (Time, XY, FFT, or Bode),
 * falling back to an offscreen render from `bodeResult` or `dsoBuffer`.
 */
export function captureDsoCanvasSnapshot(fallback?: {
  buffer: DsoRingBuffer;
  voltsPerDiv: number;
  timePerDiv: number;
  verticalPosition: number;
  scopeMode?: ScopeMode;
  bodeResult?: AcBodeResult | null;
  dcPlotData?: DcPlotData | null;
  transferLabel?: string;
}): CapturedDsoPng | null {
  if (typeof document !== 'undefined') {
    const canvas = document.querySelector<HTMLCanvasElement>('[data-voltbench-dso-canvas="true"]');
    if (canvas && canvas.width > 0 && canvas.height > 0) {
      try {
        const rawMode = canvas.dataset.voltbenchScopeMode as ScopeMode | undefined;
        const mode: ScopeMode =
          rawMode === 'time' ||
          rawMode === 'xy' ||
          rawMode === 'fft' ||
          rawMode === 'bode' ||
          rawMode === 'dc'
            ? rawMode
            : (fallback?.scopeMode ?? 'time');
        return {
          dataUrl: canvas.toDataURL('image/png'),
          width: canvas.width,
          height: canvas.height,
          mode,
        };
      } catch {
        // Fall through to offscreen render
      }
    }
  }
  if (fallback) {
    if (fallback.scopeMode === 'dc' && fallback.dcPlotData) {
      return renderDcSweepResultToPng(fallback.dcPlotData);
    }
    if (fallback.scopeMode === 'bode' && fallback.bodeResult) {
      return renderBodeResultToPng(
        fallback.bodeResult,
        fallback.transferLabel ?? 'H(f) = CH2 / CH1',
      );
    }
    return renderDsoBufferToPng(
      fallback.buffer,
      fallback.voltsPerDiv,
      fallback.timePerDiv,
      fallback.verticalPosition,
    );
  }
  return null;
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatReportDate(date: Date): string {
  return date.toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  });
}

function formatReportTimestamp(date: Date): string {
  return date.toLocaleString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatFreqBadge(hz: number): string {
  if (!Number.isFinite(hz) || hz < 0.5) return 'DC';
  if (hz >= 1000) return `${(hz / 1000).toFixed(2)} kHz`;
  return `${hz.toFixed(1)} Hz`;
}

/**
 * Builds the complete white-paper academic HTML document for Print / Save as PDF.
 */
export function buildPrintableReportHtml(options: PrintableLabReportOptions): string {
  const {
    preset,
    table,
    student,
    stageSvg,
    dsoPng,
    ch1Label,
    ch2Label,
    metrics,
    bodeResult = null,
    dcPlotData = null,
    generatedAt = new Date(),
  } = options;

  const modeLabels = getDsoModeLabel(dsoPng?.mode);
  const dsoMetaHtml =
    dsoPng?.mode === 'dc' && dcPlotData?.ok
      ? `<span>${escapeHtml(dcPlotData.title)} · ${dcPlotData.series.length} ${
          dcPlotData.series.length === 1 ? 'curve' : 'curves'
        }</span><span>${
          dcPlotData.qPoint
            ? `${escapeHtml(dcPlotData.qPoint.label)}${
                dcPlotData.qPoint.region
                  ? ` (${escapeHtml(dcPlotData.qPoint.region.toUpperCase())})`
                  : ''
              }`
            : `Span: ${escapeHtml(`${dcPlotData.xMin}–${dcPlotData.xMax} ${dcPlotData.xUnit}`)}`
        }</span>`
      : dsoPng?.mode === 'bode' && bodeResult?.ok
      ? `<span>H(f) = CH2 / CH1 · Passband: ${escapeHtml(
          `${formatSignedBodeNumber(bodeResult.passbandGainDb, 1)} dB`,
        )}</span><span>${
          bodeResult.cutoffHz !== null && bodeResult.cutoffPhaseDeg !== null
            ? `fc (−3 dB): ${escapeHtml(formatBodeFreq(bodeResult.cutoffHz))} · ${escapeHtml(
                formatSignedBodeNumber(bodeResult.cutoffPhaseDeg, 1),
              )}°`
            : `Span: ${escapeHtml(formatBodeFreq(bodeResult.startHz))} – ${escapeHtml(
                formatBodeFreq(bodeResult.stopHz),
              )}`
        }</span>`
      : `<span>CH1 (${escapeHtml(ch1Label)}): ${metrics.ch1Vpp.toFixed(2)} Vpp · ${escapeHtml(formatFreqBadge(metrics.ch1Freq))}</span><span>CH2 (${escapeHtml(ch2Label)}): ${metrics.ch2Vdc.toFixed(2)} Vdc · ${metrics.ch2Ripple.toFixed(2)} Vpp</span>`;

  const dateStr = formatReportDate(generatedAt);
  const stampStr = formatReportTimestamp(generatedAt);
  const aimText = preset.objectives[0] ?? preset.description;

  const formulasHtml = preset.formulas
    .map(
      (f) => `
      <div class="formula-item">
        <div class="formula-label">${escapeHtml(f.label)}</div>
        <div class="formula-expr">${escapeHtml(f.expression)}</div>
      </div>`,
    )
    .join('');

  const thHtml = table.columns
    .map((col) => {
      const isBench = col === 'Bench Measured' || col === '% Error';
      return `<th class="${isBench ? 'bench-col' : ''}">${escapeHtml(col)}</th>`;
    })
    .join('');

  const tbodyHtml = table.rows
    .map(
      (row) => `
      <tr>
        ${row
          .map((cell, idx) => {
            const colName = table.columns[idx] ?? '';
            const isBench = colName === 'Bench Measured' || colName === '% Error';
            const isAlert =
              cell.includes('OVERHEAT') || cell.includes('OVERCURRENT') || cell.includes('CLIPPED') || cell.includes('CLAMPED');
            const cls = isBench ? 'bench-cell' : isAlert ? 'alert-cell' : '';
            return `<td class="${cls}">${escapeHtml(cell)}</td>`;
          })
          .join('')}
      </tr>`,
    )
    .join('');

  const circuitVisualHtml = stageSvg
    ? `<img src="${stageSvg.dataUrl}" alt="Captured 2D Circuit Diagram" class="snapshot-img circuit-img" />`
    : `<div class="snapshot-placeholder">2D circuit diagram not active during capture (switch to Breadboard or Schematic view to embed vector snapshot).</div>`;

  const dsoVisualHtml = dsoPng
    ? `<img src="${dsoPng.dataUrl}" alt="Captured DSO Waveform" class="snapshot-img dso-img" />`
    : `<div class="snapshot-placeholder">DSO waveform capture unavailable.</div>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(preset.code)} — VoltBench Pre-Lab Verification Sheet</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 13mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    body {
      margin: 0;
      padding: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "IBM Plex Sans", sans-serif;
      color: #0f172a;
      background: #ffffff;
      font-size: 10.5pt;
      line-height: 1.42;
    }
    .sheet {
      max-width: 820px;
      margin: 0 auto;
      padding: 16px 20px;
    }
    @media print {
      .sheet {
        max-width: none;
        padding: 0;
      }
      .no-print {
        display: none !important;
      }
    }
    .report-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 10px;
      margin-bottom: 12px;
      gap: 12px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .brand-mark {
      width: 30px;
      height: 30px;
      border-radius: 6px;
      background: #0f172a;
      color: #fbbf24;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      font-size: 16px;
      flex-shrink: 0;
    }
    .brand-title {
      font-size: 15pt;
      font-weight: 800;
      letter-spacing: -0.02em;
      color: #0f172a;
    }
    .brand-sub {
      font-size: 8.5pt;
      text-transform: uppercase;
      letter-spacing: 0.09em;
      color: #475569;
      font-weight: 600;
    }
    .lab-badge {
      text-align: right;
    }
    .lab-code {
      display: inline-block;
      font-size: 8.5pt;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      padding: 2px 7px;
      border: 1px solid #0f172a;
      border-radius: 4px;
      margin-bottom: 3px;
    }
    .lab-name {
      font-size: 11.5pt;
      font-weight: 700;
      color: #0f172a;
    }
    .student-grid {
      display: grid;
      grid-template-columns: 1.5fr 1fr 1.1fr 0.85fr;
      gap: 8px;
      margin-bottom: 12px;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 8px 10px;
      background: #f8fafc;
    }
    .meta-field {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .meta-label {
      font-size: 7.5pt;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #64748b;
    }
    .meta-value {
      font-size: 10pt;
      font-weight: 600;
      color: #0f172a;
      min-height: 16px;
      border-bottom: 1px dashed #94a3b8;
      padding-bottom: 1px;
    }
    .section-box {
      margin-bottom: 12px;
      break-inside: avoid;
    }
    .section-title {
      font-size: 8.5pt;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.09em;
      color: #334155;
      border-bottom: 1px solid #cbd5e1;
      padding-bottom: 3px;
      margin: 0 0 6px 0;
    }
    .aim-text {
      margin: 0 0 8px 0;
      font-size: 9.8pt;
      color: #1e293b;
    }
    .formula-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 6px;
    }
    .formula-item {
      border: 1px solid #cbd5e1;
      border-radius: 5px;
      padding: 5px 8px;
      background: #f8fafc;
    }
    .formula-label {
      font-size: 7.5pt;
      font-weight: 700;
      text-transform: uppercase;
      color: #64748b;
      letter-spacing: 0.06em;
    }
    .formula-expr {
      font-family: "JetBrains Mono", ui-monospace, Consolas, monospace;
      font-size: 8.8pt;
      font-weight: 600;
      color: #0f172a;
      margin-top: 2px;
    }
    .visuals-grid {
      display: grid;
      grid-template-columns: 1.18fr 1fr;
      gap: 10px;
      margin-bottom: 12px;
      break-inside: avoid;
    }
    .visual-card {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      overflow: hidden;
      background: #ffffff;
    }
    .visual-header {
      font-size: 7.8pt;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.07em;
      color: #334155;
      background: #f1f5f9;
      border-bottom: 1px solid #cbd5e1;
      padding: 4px 8px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .visual-body {
      padding: 6px;
      background: #0d131a;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 155px;
    }
    .snapshot-img {
      max-width: 100%;
      max-height: 175px;
      width: auto;
      height: auto;
      display: block;
    }
    .snapshot-placeholder {
      color: #94a3b8;
      font-size: 8.5pt;
      text-align: center;
      padding: 16px;
    }
    .dso-meta {
      font-family: "JetBrains Mono", ui-monospace, Consolas, monospace;
      font-size: 7.8pt;
      color: #334155;
      background: #f8fafc;
      border-top: 1px solid #cbd5e1;
      padding: 4px 8px;
      display: flex;
      justify-content: space-between;
      gap: 6px;
    }
    .sweep-note {
      font-size: 8.5pt;
      color: #475569;
      margin: 0 0 6px 0;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 9pt;
    }
    th, td {
      border: 1px solid #94a3b8;
      padding: 5px 7px;
      text-align: left;
      font-family: "JetBrains Mono", ui-monospace, Consolas, monospace;
      font-variant-numeric: tabular-nums;
    }
    th {
      background: #f1f5f9;
      color: #0f172a;
      font-weight: 700;
      font-size: 8.2pt;
    }
    th.bench-col {
      background: #fefce8;
      width: 15%;
    }
    td.bench-cell {
      background: #ffffff;
      min-width: 78px;
    }
    td.alert-cell {
      font-weight: 700;
      color: #b91c1c;
    }
    .notes-box {
      border: 1px solid #94a3b8;
      border-radius: 6px;
      padding: 8px 10px 10px 10px;
      break-inside: avoid;
    }
    .note-line {
      height: 22px;
      border-bottom: 1px solid #cbd5e1;
    }
    .signature-row {
      display: flex;
      justify-content: space-between;
      margin-top: 14px;
      font-size: 8.2pt;
      color: #475569;
    }
    .sig-line {
      border-top: 1px solid #64748b;
      padding-top: 3px;
      min-width: 165px;
      text-align: center;
      font-weight: 600;
    }
  </style>
</head>
<body>
  <div class="sheet">
    <header class="report-header">
      <div class="brand">
        <div class="brand-mark">⚡</div>
        <div>
          <div class="brand-title">VoltBench</div>
          <div class="brand-sub">Pre-Lab Verification &amp; Observation Sheet</div>
        </div>
      </div>
      <div class="lab-badge">
        <div class="lab-code">${escapeHtml(preset.code)}</div>
        <div class="lab-name">${escapeHtml(preset.name)}</div>
      </div>
    </header>

    <section class="student-grid" aria-label="Student Information">
      <div class="meta-field">
        <span class="meta-label">Student Name</span>
        <span class="meta-value">${escapeHtml(student.name || ' ')}</span>
      </div>
      <div class="meta-field">
        <span class="meta-label">Roll No.</span>
        <span class="meta-value">${escapeHtml(student.rollNo || ' ')}</span>
      </div>
      <div class="meta-field">
        <span class="meta-label">Batch / Dept</span>
        <span class="meta-value">${escapeHtml(student.batchDept || ' ')}</span>
      </div>
      <div class="meta-field">
        <span class="meta-label">Date</span>
        <span class="meta-value">${escapeHtml(dateStr)}</span>
      </div>
    </section>

    <section class="section-box">
      <h2 class="section-title">Aim &amp; Key Formulas</h2>
      <p class="aim-text"><strong>Aim:</strong> ${escapeHtml(aimText)}</p>
      <div class="formula-grid">${formulasHtml}</div>
    </section>

    <section class="visuals-grid">
      <div class="visual-card">
        <div class="visual-header">
          <span>Captured 2D Circuit Snapshot</span>
          <span>VoltBench Stage</span>
        </div>
        <div class="visual-body">${circuitVisualHtml}</div>
      </div>
      <div class="visual-card">
        <div class="visual-header">
          <span>${escapeHtml(modeLabels.cardHeader)}</span>
          <span>${escapeHtml(modeLabels.shortTag)}</span>
        </div>
        <div class="visual-body">${dsoVisualHtml}</div>
        <div class="dso-meta">
          ${dsoMetaHtml}
        </div>
      </div>
    </section>

    <section class="section-box">
      <h2 class="section-title">Simulated vs. Bench Measured Observation Table</h2>
      <p class="sweep-note">${escapeHtml(table.sweepDescription)}</p>
      <table>
        <thead>
          <tr>${thHtml}</tr>
        </thead>
        <tbody>${tbodyHtml}</tbody>
      </table>
    </section>

    <section class="section-box">
      <h2 class="section-title">Viva Notes &amp; Conclusion</h2>
      <div class="notes-box">
        <div class="note-line"></div>
        <div class="note-line"></div>
        <div class="note-line"></div>
        <div class="signature-row">
          <span>Generated via VoltBench (${escapeHtml(stampStr)})</span>
          <span class="sig-line">Faculty / Lab Instructor Signature</span>
        </div>
      </div>
    </section>
  </div>
</body>
</html>`;
}

/**
 * Opens an ink-friendly white-paper academic Pre-Lab report and triggers `window.print()`.
 * Falls back to a hidden print iframe if the browser blocks popup windows.
 */
export function openPrintableLabReport(options: PrintableLabReportOptions): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const html = buildPrintableReportHtml(options);

  const popup = window.open('', '_blank', 'width=920,height=1040');
  if (popup) {
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
    popup.focus();
    window.setTimeout(() => {
      try {
        popup.print();
      } catch {
        // Ignore if user closed the preview window early
      }
    }, 350);
    return true;
  }

  // Fallback: hidden iframe print so popup blockers never break printing
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument ?? iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return false;
  }

  doc.open();
  doc.write(html);
  doc.close();

  window.setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 1000);
    }
  }, 350);

  return true;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Composites the captured 2D Circuit SVG and live DSO Waveform PNG onto a dark-studio PNG and downloads it.
 */
export async function downloadLabSnapshotPng(options: LabSnapshotPngOptions): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  const {
    preset,
    student,
    stageSvg,
    dsoPng,
    ch1Label,
    ch2Label,
    metrics,
    bodeResult = null,
    dcPlotData = null,
    subtitle,
    generatedAt = new Date(),
  } = options;
  const modeLabels = getDsoModeLabel(dsoPng?.mode);

  const W = 1400;
  const H = 980;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  // Dark studio background
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#131921');
  bg.addColorStop(1, '#0b0f15');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Header strip
  ctx.fillStyle = '#19212b';
  ctx.fillRect(0, 0, W, 76);
  ctx.fillStyle = 'rgba(148, 163, 184, 0.18)';
  ctx.fillRect(0, 75, W, 1);

  // Brand badge
  drawRoundedRect(ctx, 28, 20, 36, 36, 8);
  const badgeGrad = ctx.createLinearGradient(28, 20, 64, 56);
  badgeGrad.addColorStop(0, '#fbbf24');
  badgeGrad.addColorStop(1, '#f59e0b');
  ctx.fillStyle = badgeGrad;
  ctx.fill();

  // Lightning bolt path inside badge
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.moveTo(48, 26);
  ctx.lineTo(37, 40);
  ctx.lineTo(45, 40);
  ctx.lineTo(43, 50);
  ctx.lineTo(55, 36);
  ctx.lineTo(47, 36);
  ctx.closePath();
  ctx.fill();

  // Title & lab info
  ctx.fillStyle = '#F1F5F9';
  ctx.font = '700 21px "Space Grotesk", system-ui, sans-serif';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(`VoltBench  ·  ${preset.name}`, 78, 38);

  const studentTag = [student.name, student.rollNo, student.batchDept].filter(Boolean).join(' · ');
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 13px "JetBrains Mono", ui-monospace, Consolas, monospace';
  ctx.fillText(subtitle ?? (studentTag || 'Interactive Electronic & Electrical Circuit Simulator'), 78, 59);

  // Right timestamp
  const stamp = formatReportTimestamp(generatedAt);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#38BDF8';
  ctx.font = '600 13px "JetBrains Mono", ui-monospace, Consolas, monospace';
  ctx.fillText(stamp, W - 28, 44);
  ctx.textAlign = 'left';

  // Panel 1: Circuit Stage
  const circuitBox = { x: 28, y: 96, w: W - 56, h: 528 };
  drawRoundedRect(ctx, circuitBox.x, circuitBox.y, circuitBox.w, circuitBox.h, 12);
  ctx.fillStyle = '#0e141c';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 11px "IBM Plex Sans", system-ui, sans-serif';
  ctx.fillText('2D CIRCUIT STAGE SNAPSHOT', circuitBox.x + 16, circuitBox.y + 24);

  if (stageSvg) {
    try {
      const img = await loadImageElement(stageSvg.dataUrl);
      const padX = 24;
      const padTop = 34;
      const padBottom = 16;
      const availW = circuitBox.w - padX * 2;
      const availH = circuitBox.h - padTop - padBottom;
      const scale = Math.min(availW / stageSvg.width, availH / stageSvg.height);
      const drawW = stageSvg.width * scale;
      const drawH = stageSvg.height * scale;
      const drawX = circuitBox.x + (circuitBox.w - drawW) / 2;
      const drawY = circuitBox.y + padTop + (availH - drawH) / 2;
      ctx.drawImage(img, drawX, drawY, drawW, drawH);
    } catch {
      ctx.fillStyle = '#64748B';
      ctx.font = '500 15px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(
        'Unable to rasterize 2D circuit SVG in this browser.',
        circuitBox.x + circuitBox.w / 2,
        circuitBox.y + circuitBox.h / 2,
      );
      ctx.textAlign = 'left';
    }
  } else {
    ctx.fillStyle = '#64748B';
    ctx.font = '500 15px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(
      'Switch to Breadboard, Hybrid, Schematic, or DIY view to include the 2D circuit diagram.',
      circuitBox.x + circuitBox.w / 2,
      circuitBox.y + circuitBox.h / 2,
    );
    ctx.textAlign = 'left';
  }

  // Panel 2: DSO Waveform
  const dsoBox = { x: 28, y: 644, w: W - 56, h: 308 };
  drawRoundedRect(ctx, dsoBox.x, dsoBox.y, dsoBox.w, dsoBox.h, 12);
  ctx.fillStyle = '#071115';
  ctx.fill();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '600 11px "IBM Plex Sans", system-ui, sans-serif';
  ctx.fillText(modeLabels.pngHeader, dsoBox.x + 16, dsoBox.y + 24);

  // Live telemetry readout on right of DSO header
  ctx.textAlign = 'right';
  ctx.font = '600 12px "JetBrains Mono", ui-monospace, monospace';
  if (dsoPng?.mode === 'dc' && dcPlotData?.ok) {
    const qText = dcPlotData.qPoint
      ? `${dcPlotData.qPoint.label}${
          dcPlotData.qPoint.region ? ` · ${dcPlotData.qPoint.region.toUpperCase()}` : ''
        }`
      : `${dcPlotData.series.length} curves`;
    ctx.fillStyle = '#39FF9C';
    ctx.fillText(qText, dsoBox.x + dsoBox.w - 16, dsoBox.y + 24);
    const qw = ctx.measureText(qText).width;
    ctx.fillStyle = '#FACC15';
    ctx.fillText(
      `${dcPlotData.title}   |   `,
      dsoBox.x + dsoBox.w - 16 - qw,
      dsoBox.y + 24,
    );
  } else if (dsoPng?.mode === 'bode' && bodeResult?.ok) {
    const rightText =
      bodeResult.cutoffHz !== null && bodeResult.cutoffPhaseDeg !== null
        ? `fc: ${formatBodeFreq(bodeResult.cutoffHz)} · ${formatSignedBodeNumber(bodeResult.cutoffPhaseDeg, 1)}°`
        : `${formatBodeFreq(bodeResult.startHz)} – ${formatBodeFreq(bodeResult.stopHz)}`;
    ctx.fillStyle = '#39FF9C';
    ctx.fillText(rightText, dsoBox.x + dsoBox.w - 16, dsoBox.y + 24);
    const rw = ctx.measureText(rightText).width;
    ctx.fillStyle = '#FACC15';
    ctx.fillText(
      `Passband: ${formatSignedBodeNumber(bodeResult.passbandGainDb, 1)} dB   |   `,
      dsoBox.x + dsoBox.w - 16 - rw,
      dsoBox.y + 24,
    );
  } else {
    ctx.fillStyle = '#22D3EE';
    const ch2Text = `CH2 (${ch2Label}): ${metrics.ch2Vdc.toFixed(2)} Vdc · ${metrics.ch2Ripple.toFixed(2)} Vpp`;
    ctx.fillText(ch2Text, dsoBox.x + dsoBox.w - 16, dsoBox.y + 24);
    const ch2Width = ctx.measureText(ch2Text).width;
    ctx.fillStyle = '#FACC15';
    ctx.fillText(
      `CH1 (${ch1Label}): ${metrics.ch1Vpp.toFixed(2)} Vpp · ${formatFreqBadge(metrics.ch1Freq)}   |   `,
      dsoBox.x + dsoBox.w - 16 - ch2Width,
      dsoBox.y + 24,
    );
  }
  ctx.textAlign = 'left';

  if (dsoPng) {
    try {
      const dsoImg = await loadImageElement(dsoPng.dataUrl);
      const padX = 16;
      const padTop = 36;
      const padBottom = 16;
      const availW = dsoBox.w - padX * 2;
      const availH = dsoBox.h - padTop - padBottom;
      const srcW = dsoPng.width || dsoImg.naturalWidth || availW;
      const srcH = dsoPng.height || dsoImg.naturalHeight || availH;
      const scale = Math.min(availW / srcW, availH / srcH);
      const drawW = srcW * scale;
      const drawH = srcH * scale;
      const drawX = dsoBox.x + padX + (availW - drawW) / 2;
      const drawY = dsoBox.y + padTop + (availH - drawH) / 2;
      ctx.drawImage(dsoImg, drawX, drawY, drawW, drawH);
    } catch {
      // Ignore raster error
    }
  }

  return new Promise<boolean>((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        resolve(false);
        return;
      }
      const filename = `voltbench-${makeSlug(preset.id)}-snapshot.png`;
      triggerBlobDownload(blob, filename);
      resolve(true);
    }, 'image/png');
  });
}
