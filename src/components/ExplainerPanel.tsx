import { AlertOctagon, AlertTriangle, CheckCircle2, Sparkles } from 'lucide-react';
import type { Fault } from '../engine';

export interface ExplainerPanelProps {
  explanation: string[];
  faults: Fault[];
  converged: boolean;
}

export function ExplainerPanel({
  explanation,
  faults,
  converged,
}: ExplainerPanelProps) {
  const hasErrors = faults.some((f) => f.severity === 'error');
  const hasFaults = faults.length > 0;

  return (
    <section className="vb-bezel-panel rounded-lg flex flex-col min-w-0 h-full overflow-hidden">
      {/* Header Bar */}
      <div className="px-3 py-1.5 bg-[#1d242c] border-b border-black/50 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1.5">
          <Sparkles size={12} className="text-cyan-300" />
          <span className="text-[11px] font-semibold tracking-wide text-slate-200">
            Lab Assistant &amp; Real-Time Explainer
          </span>
        </div>

        {hasFaults ? (
          <span
            className={`text-[9.5px] font-bold vb-mono px-1.5 py-0.5 rounded border flex items-center gap-1 ${
              hasErrors
                ? 'bg-red-950/90 text-red-300 border-red-500/60'
                : 'bg-amber-950/90 text-amber-300 border-amber-500/60'
            }`}
          >
            {hasErrors ? <AlertOctagon size={10} /> : <AlertTriangle size={10} />}
            {faults.length} {faults.length === 1 ? 'FAULT' : 'FAULTS'}
          </span>
        ) : (
          <span className="text-[9.5px] font-bold vb-mono px-1.5 py-0.5 rounded bg-emerald-950/70 text-emerald-300 border border-emerald-500/35 flex items-center gap-1">
            <CheckCircle2 size={10} />
            NOMINAL
          </span>
        )}
      </div>

      {/* Body: Active Fault Banners + Live Explainer Bullets */}
      <div className="flex-1 min-h-0 overflow-y-auto vb-scroll p-2.5 space-y-2 bg-[#131920]/70">
        {/* Active Faults from faultEngine.ts */}
        {hasFaults && (
          <div className="space-y-1.5">
            {faults.map((fault, idx) => {
              const isError = fault.severity === 'error';
              return (
                <div
                  key={`${fault.type}-${fault.componentId ?? fault.nodeId ?? idx}`}
                  className={`rounded-md px-2.5 py-1.5 border text-[11px] leading-snug flex items-start gap-2 ${
                    isError
                      ? 'bg-red-950/55 border-red-500/55 text-red-200'
                      : 'bg-amber-950/50 border-amber-500/50 text-amber-200'
                  }`}
                >
                  {isError ? (
                    <AlertOctagon size={13} className="text-red-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle size={13} className="text-amber-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <span className="font-bold vb-mono text-[10px] mr-1.5 uppercase tracking-wider">
                      [{fault.type}]
                    </span>
                    <span>{fault.message}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Plain-English Live Narration from explainer.ts */}
        <ul className="space-y-1.5">
          {explanation.map((bullet, index) => {
            const isSafetyAlert = bullet.startsWith('Safety alert');
            const isSafetyPass = bullet.startsWith('Safety check passed');
            return (
              <li
                key={index}
                className={`flex items-start gap-2 text-[11.5px] leading-snug ${
                  isSafetyAlert
                    ? 'text-amber-200'
                    : isSafetyPass
                      ? 'text-emerald-200/90'
                      : 'text-slate-200/95'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${
                    isSafetyAlert
                      ? 'bg-red-400 shadow-[0_0_6px_rgba(239,68,68,0.8)]'
                      : isSafetyPass
                        ? 'bg-[#39FF9C] shadow-[0_0_6px_rgba(57,255,156,0.7)]'
                        : 'bg-cyan-400/80'
                  }`}
                />
                <span>{bullet}</span>
              </li>
            );
          })}
        </ul>

        {!converged && !hasFaults && (
          <div className="text-[11px] text-red-300 vb-mono pt-1">
            Solver halted safely; verify circuit ground reference and loops.
          </div>
        )}
      </div>
    </section>
  );
}
