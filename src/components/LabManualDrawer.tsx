import {
  AlertTriangle,
  BookOpen,
  Calculator,
  CheckCircle2,
  HelpCircle,
  Sparkles,
  X,
} from 'lucide-react';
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
        className="w-full max-w-lg h-full bg-[#161c23] border-l border-slate-700/70 shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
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

        {/* Body */}
        <div className="p-4 overflow-y-auto vb-scroll space-y-4 flex-1 text-xs leading-relaxed text-slate-300">
          {/* Lab Title & Overview */}
          <div>
            <span className="text-[10px] vb-mono uppercase tracking-widest text-cyan-300 font-bold">
              {preset.code}
            </span>
            <h3 className="text-base font-bold text-slate-100 mt-0.5">{preset.name}</h3>
            <p className="mt-1.5 text-slate-300/90">{preset.description}</p>
          </div>

          {/* Learning Objectives */}
          <div className="vb-card rounded-lg p-3 space-y-2">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
              <CheckCircle2 size={13} className="text-emerald-400" />
              <span>Lab Objectives</span>
            </h4>
            <ol className="space-y-1.5 list-decimal list-inside text-slate-300">
              {preset.objectives.map((obj, idx) => (
                <li key={idx} className="leading-snug">
                  {obj}
                </li>
              ))}
            </ol>
          </div>

          {/* Key Formulas */}
          <div className="vb-card rounded-lg p-3 space-y-2">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
              <Calculator size={13} className="text-cyan-400" />
              <span>Key Formulas</span>
            </h4>
            <div className="space-y-1.5">
              {preset.formulas.map((f, idx) => (
                <div
                  key={idx}
                  className="rounded bg-[#0d141b] border border-slate-700/70 px-2.5 py-1.5"
                >
                  <div className="text-[10px] uppercase tracking-wide text-slate-400">
                    {f.label}
                  </div>
                  <div className="vb-mono text-[11.5px] font-semibold text-cyan-200 mt-0.5">
                    {f.expression}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Circuit Physics & Observations */}
          <div className="vb-card rounded-lg p-3 space-y-2">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
              <Sparkles size={13} className="text-amber-300" />
              <span>Bench Observations</span>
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

          {/* Viva Questions */}
          <div className="vb-card rounded-lg p-3 space-y-2">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
              <HelpCircle size={13} className="text-violet-300" />
              <span>Viva / Lab Check Questions</span>
            </h4>
            <div className="space-y-2">
              {preset.vivaQuestions.map((vq, idx) => (
                <details
                  key={idx}
                  className="rounded bg-[#0f161f] border border-slate-700/70 p-2.5 group"
                >
                  <summary className="cursor-pointer font-medium text-slate-100 list-none flex items-start justify-between gap-2">
                    <span>
                      <strong className="text-cyan-300 vb-mono mr-1.5">Q{idx + 1}.</strong>
                      {vq.question}
                    </span>
                    <span className="text-[10px] vb-mono text-slate-400 group-open:hidden shrink-0">
                      Show Answer
                    </span>
                    <span className="text-[10px] vb-mono text-cyan-300 hidden group-open:inline shrink-0">
                      Hide
                    </span>
                  </summary>
                  <p className="mt-2 pt-2 border-t border-slate-800 text-slate-300/95">
                    {vq.answer}
                  </p>
                </details>
              ))}
            </div>
          </div>

          {/* Fault Injection Quiz Box */}
          <div
            className={`rounded-lg p-3 border space-y-1.5 ${
              faultInjection
                ? 'bg-red-950/45 border-red-500/50 text-red-100'
                : 'bg-[#1a212a] border-slate-700/70 text-slate-300'
            }`}
          >
            <div className="flex items-center gap-1.5 font-semibold text-[11px] uppercase tracking-wider">
              <AlertTriangle size={13} className={faultInjection ? 'text-red-400' : 'text-amber-400'} />
              <span>Fault Injection Quiz ({faultInjection ? 'ACTIVE' : 'STANDBY'})</span>
            </div>
            <p>{preset.faultHint}</p>
          </div>

          {/* Tactile Controls Quick Guide */}
          <div className="vb-card rounded-lg p-3 space-y-1.5">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-200">
              Tactile Controls Quick Guide
            </h4>
            <ul className="space-y-1 text-slate-400">
              <li>
                • <strong className="text-slate-200">Rotary Knobs:</strong> Drag vertically or scroll mouse wheel. Hold{' '}
                <code className="px-1 py-0.5 rounded bg-slate-800 text-slate-200">Shift</code> for fine tuning; double-click to reset.
              </li>
              <li>
                • <strong className="text-slate-200">Diagnose Component:</strong> Enable Fault Injection, probe voltages/DSO traces, then click Diagnose Component and select the faulty part on 2D or 3D.
              </li>
              <li>
                • <strong className="text-slate-200">Share Lab Link:</strong> Encodes preset, instrument knobs, component overrides, view mode, and Lab 08 temperature into a shareable `#lab=` URL.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
