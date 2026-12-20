import { AlertTriangle, BookOpen, X } from 'lucide-react';
import type { LabPreset } from '../data/starterCircuits';

export interface LabManualDrawerProps {
  open: boolean;
  onClose: () => void;
  preset: LabPreset;
  faultInjection: boolean;
}

export function LabManualDrawer({
  open,
  onClose,
  preset,
  faultInjection,
}: LabManualDrawerProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md h-full bg-[#161c23] border-l border-slate-700/70 shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 bg-[#1d242c] border-b border-black/60 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookOpen size={15} className="text-amber-300" />
            <h2 className="text-sm font-semibold text-slate-100">VoltBench Lab Manual</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Lab Manual"
            className="vb-btn w-7 h-7 rounded flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>

        <div className="p-4 overflow-y-auto vb-scroll space-y-4 flex-1 text-xs leading-relaxed text-slate-300">
          <div>
            <span className="text-[10px] vb-mono uppercase tracking-widest text-cyan-300 font-bold">
              {preset.code}
            </span>
            <h3 className="text-base font-bold text-slate-100 mt-0.5">{preset.name}</h3>
            <p className="mt-1.5 text-slate-300/90">{preset.description}</p>
          </div>

          <div className="vb-card rounded-lg p-3 space-y-2">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-200">
              Key Circuit Physics &amp; Observations
            </h4>
            <ul className="space-y-1.5">
              {preset.theoryBullets.map((item, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 mt-1.5 shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div
            className={`rounded-lg p-3 border space-y-1.5 ${
              faultInjection
                ? 'bg-red-950/45 border-red-500/50 text-red-100'
                : 'bg-[#1a212a] border-slate-700/70 text-slate-300'
            }`}
          >
            <div className="flex items-center gap-1.5 font-semibold text-[11px] uppercase tracking-wider">
              <AlertTriangle size={13} className={faultInjection ? 'text-red-400' : 'text-amber-400'} />
              <span>Fault Injection Mode ({faultInjection ? 'ACTIVE' : 'STANDBY'})</span>
            </div>
            <p>{preset.faultHint}</p>
          </div>

          <div className="vb-card rounded-lg p-3 space-y-1.5">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-200">
              Tactile Controls Quick Guide
            </h4>
            <ul className="space-y-1 text-slate-400">
              <li>• <strong className="text-slate-200">Rotary Knobs:</strong> Drag vertically or use the mouse wheel. Hold <code className="px-1 py-0.5 rounded bg-slate-800 text-slate-200">Shift</code> for fine adjustment; double-click to reset.</li>
              <li>• <strong className="text-slate-200">Single Step (Slow-Mo):</strong> Pauses the live clock and steps forward incrementally to inspect individual diode transitions.</li>
              <li>• <strong className="text-slate-200">Share Lab Link:</strong> Compresses your current preset and instrument knobs into a shareable URL hash.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
