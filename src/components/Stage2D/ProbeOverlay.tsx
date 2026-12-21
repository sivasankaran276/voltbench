import { Crosshair, RotateCcw, Trash2, X } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { ScopeProbeDef } from '../../data/starterCircuits';
import type { Point2D } from './breadboardGeometry';
import { formatCurrent, formatPower, formatVoltage } from './utils';
import type { NodeTelemetry } from './utils';

export interface ProbeOverlayProps {
  telemetry: NodeTelemetry;
  /** Normalized 0..1 anchor inside the stage box */
  anchorNorm: Point2D;
  ch1Probe: ScopeProbeDef;
  ch2Probe: ScopeProbeDef;
  onAssignCh1: () => void;
  onAssignCh2: () => void;
  onResetProbes: () => void;
  onDeleteWire?: () => void;
  onClose: () => void;
}

function splitMetric(formatted: string): { value: string; unit: string } {
  const clean = formatted.replace(/^-/, '−');
  const idx = clean.indexOf(' ');
  if (idx === -1) return { value: clean, unit: '' };
  return { value: clean.slice(0, idx), unit: clean.slice(idx + 1) };
}

export function ProbeOverlay({
  telemetry,
  anchorNorm,
  ch1Probe,
  ch2Probe,
  onAssignCh1,
  onAssignCh2,
  onResetProbes,
  onDeleteWire,
  onClose,
}: ProbeOverlayProps) {
  const isCh1 =
    ch1Probe.posNode === telemetry.nodeId && !ch1Probe.negNode;
  const isCh1Diff =
    ch1Probe.posNode === telemetry.nodeId && Boolean(ch1Probe.negNode);
  const isCh2 = ch2Probe.posNode === telemetry.nodeId;

  const vPart = splitMetric(formatVoltage(telemetry.voltage));
  const iPart = splitMetric(formatCurrent(telemetry.current));
  const pPart = splitMetric(formatPower(telemetry.power));
  const ripplePart =
    telemetry.ripple !== null
      ? { value: telemetry.ripple.toFixed(2), unit: 'Vpp' }
      : { value: '—', unit: '' };

  // Auto-anchor to the outer corner perimeter away from center circuit components.
  // Pick bottom edge by default (leaving center unobstructed), flipping to top only if
  // the probed node itself sits in the lower strip of the stage.
  const anchorRight = anchorNorm.x >= 0.5;
  const anchorTop = anchorNorm.y >= 0.62;

  const positionStyle: CSSProperties = {
    ...(anchorRight ? { right: '10px' } : { left: '10px' }),
    ...(anchorTop ? { top: anchorRight ? '38px' : '10px' } : { bottom: '10px' }),
  };

  return (
    <aside
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={positionStyle}
      aria-label={`Probe readout for ${telemetry.label}`}
      className="absolute z-20 w-[204px] rounded-lg bg-[#141b24]/94 backdrop-blur-md border border-slate-400/25 shadow-[0_14px_34px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.14)] text-[#CBD5E1] select-none"
    >
      {/* Header */}
      <div className="px-2.5 py-1.5 border-b border-slate-700/70 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 panel-silkscreen">
            <Crosshair size={10} className="text-yellow-400 shrink-0" />
            <span>Probe Node</span>
          </div>
          <div className="text-[12.5px] font-bold text-[#F1F5F9] font-mono-tabular truncate mt-0.5">
            {telemetry.label}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close probe readout"
          title="Dismiss probe (Esc or click empty canvas)"
          className="p-0.5 rounded text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-slate-700/60 transition-colors cursor-pointer"
        >
          <X size={13} />
        </button>
      </div>

      {/* Live Telemetry Metrics (Crisp 2-Column Monospace Grid) */}
      <dl className="px-2.5 py-1.5 grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-0.5 font-mono-tabular">
        <dt className="text-[9.5px] uppercase tracking-[0.08em] text-[#94A3B8]">Voltage</dt>
        <dd className="text-right">
          <strong className="text-[12px] font-bold text-cyan-300">{vPart.value}</strong>
          {vPart.unit && (
            <span className="text-[9px] font-medium text-[#94A3B8] ml-0.5">{vPart.unit}</span>
          )}
        </dd>

        <dt className="text-[9.5px] uppercase tracking-[0.08em] text-[#94A3B8]">Current</dt>
        <dd className="text-right">
          <strong className="text-[12px] font-bold text-emerald-300">{iPart.value}</strong>
          {iPart.unit && (
            <span className="text-[9px] font-medium text-[#94A3B8] ml-0.5">{iPart.unit}</span>
          )}
        </dd>

        <dt className="text-[9.5px] uppercase tracking-[0.08em] text-[#94A3B8]">Power</dt>
        <dd className="text-right">
          <strong className="text-[12px] font-bold text-amber-300">{pPart.value}</strong>
          {pPart.unit && (
            <span className="text-[9px] font-medium text-[#94A3B8] ml-0.5">{pPart.unit}</span>
          )}
        </dd>

        <dt className="text-[9.5px] uppercase tracking-[0.08em] text-[#94A3B8]">Ripple</dt>
        <dd className="text-right">
          <strong className="text-[11.5px] font-semibold text-[#F1F5F9]">{ripplePart.value}</strong>
          {ripplePart.unit && (
            <span className="text-[9px] font-medium text-[#94A3B8] ml-0.5">
              {ripplePart.unit}
            </span>
          )}
        </dd>
      </dl>

      {/* DSO Channel Assignment Pills */}
      <div className="px-2.5 pb-2 pt-1.5 border-t border-slate-800/90 flex items-center gap-1.5">
        <button
          type="button"
          onClick={onAssignCh1}
          className={`flex-1 py-1 px-1.5 rounded text-[10px] font-bold font-mono-tabular border transition-all cursor-pointer ${
            isCh1 || isCh1Diff
              ? 'bg-yellow-500/25 text-yellow-200 border-yellow-400/75 shadow-[0_0_10px_rgba(250,204,21,0.22)]'
              : 'bg-slate-800/80 text-[#CBD5E1] border-slate-700 hover:border-yellow-400/50 hover:text-yellow-200'
          }`}
        >
          {isCh1 || isCh1Diff ? 'CH1 ✓' : 'Set CH1'}
        </button>
        <button
          type="button"
          onClick={onAssignCh2}
          className={`flex-1 py-1 px-1.5 rounded text-[10px] font-bold font-mono-tabular border transition-all cursor-pointer ${
            isCh2
              ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/75 shadow-[0_0_10px_rgba(34,211,238,0.22)]'
              : 'bg-slate-800/80 text-[#CBD5E1] border-slate-700 hover:border-cyan-400/50 hover:text-cyan-200'
          }`}
        >
          {isCh2 ? 'CH2 ✓' : 'Set CH2'}
        </button>
        <button
          type="button"
          onClick={onResetProbes}
          title="Restore default CH1/CH2 probes"
          aria-label="Restore default CH1 and CH2 probes"
          className="p-1 rounded bg-slate-800/80 text-[#94A3B8] border border-slate-700 hover:text-[#F1F5F9] hover:border-slate-500 transition-colors cursor-pointer"
        >
          <RotateCcw size={11} />
        </button>
        {onDeleteWire && (
          <button
            type="button"
            onClick={onDeleteWire}
            title="Delete selected wire (Del)"
            aria-label="Delete selected wire"
            className="p-1 rounded bg-red-950/75 text-red-300 border border-red-500/50 hover:bg-red-900/80 hover:text-red-100 transition-colors cursor-pointer"
          >
            <Trash2 size={11} />
          </button>
        )}
      </div>
    </aside>
  );
}
