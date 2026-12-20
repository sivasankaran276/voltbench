import { AlertOctagon, AlertTriangle, CheckCircle2, Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Fault } from '../engine';

export interface ExplainerPanelProps {
  explanation: string[];
  faults: Fault[];
  converged: boolean;
}

const HIGHLIGHT_TOKEN_RE =
  /(?<![A-Za-z0-9_])([+-−]?\d+(?:\.\d+)?(?:e[+-]?\d+)?)\s?(MHz|kHz|Hz|mV|Vpp|Vdc|Vrms|V|mA|µA|A|mW|µW|W|MΩ|kΩ|Ω|mF|µF|nF|pF|RPM|rad\/s|°C|%)(?![A-Za-z0-9_])|\b((?:LED|SW|AC|PSU|[RDCLUKMTQV])(?:\d+|_[A-Z0-9]+))\b/g;

function normalizeEngineeringText(raw: string): string {
  return raw
    .replace(/\buA\b/g, 'µA')
    .replace(/\buW\b/g, 'µW')
    .replace(/\buF\b/g, 'µF')
    .replace(/\bOhms?\b/g, 'Ω');
}

function renderHighlightedText(raw: string): ReactNode {
  const text = normalizeEngineeringText(raw);
  const parts: ReactNode[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(HIGHLIGHT_TOKEN_RE)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      parts.push(text.slice(lastIndex, start));
    }

    const numVal = match[1];
    const unit = match[2];
    const compRef = match[3];

    if (numVal !== undefined && unit !== undefined) {
      const cleanNum = numVal.replace(/^-/, '−');
      const tightUnit = unit === '%' || unit === '°C';
      parts.push(
        <span
          key={`n-${start}`}
          className="inline-flex items-baseline px-1 py-[0.5px] mx-[1px] rounded bg-[#0c131b] border border-slate-700/80 font-mono-tabular text-[10.5px] leading-tight align-baseline"
        >
          <span className="font-semibold text-[#F1F5F9]">{cleanNum}</span>
          <span
            className={`text-[9.5px] font-medium text-[#94A3B8] ${tightUnit ? '' : 'ml-[2px]'}`}
          >
            {unit}
          </span>
        </span>,
      );
    } else if (compRef !== undefined) {
      parts.push(
        <span
          key={`c-${start}`}
          className="inline-flex items-baseline px-1 py-[0.5px] mx-[1px] rounded bg-cyan-500/12 border border-cyan-400/30 font-mono-tabular text-[10.5px] font-semibold text-cyan-200 leading-tight align-baseline"
        >
          {compRef}
        </span>,
      );
    }

    lastIndex = start + match[0].length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts.length > 0 ? parts : text;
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
        <div className="flex items-center gap-1.5 min-w-0">
          <Sparkles size={12} className="text-cyan-300 shrink-0" />
          <span className="panel-silkscreen text-[#CBD5E1] truncate">
            Lab Assistant &amp; Real-Time Explainer
          </span>
        </div>

        {hasFaults ? (
          <span
            className={`text-[9.5px] font-bold font-mono-tabular px-1.5 py-0.5 rounded border flex items-center gap-1 shrink-0 ${
              hasErrors
                ? 'bg-red-950/90 text-red-200 border-red-500/60'
                : 'bg-amber-950/90 text-amber-200 border-amber-500/60'
            }`}
          >
            {hasErrors ? <AlertOctagon size={10} /> : <AlertTriangle size={10} />}
            {faults.length} {faults.length === 1 ? 'FAULT' : 'FAULTS'}
          </span>
        ) : (
          <span className="text-[9.5px] font-bold font-mono-tabular px-1.5 py-0.5 rounded bg-emerald-950/70 text-emerald-300 border border-emerald-500/35 flex items-center gap-1 shrink-0">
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
                  className={`rounded-md px-2.5 py-1.5 border text-[11.5px] leading-relaxed flex items-start gap-2 ${
                    isError
                      ? 'bg-red-950/55 border-red-500/55 text-red-100'
                      : 'bg-amber-950/50 border-amber-500/50 text-amber-100'
                  }`}
                >
                  {isError ? (
                    <AlertOctagon size={13} className="text-red-400 shrink-0 mt-1" />
                  ) : (
                    <AlertTriangle size={13} className="text-amber-400 shrink-0 mt-1" />
                  )}
                  <div className="min-w-0">
                    <span
                      className={`inline-block font-bold font-mono-tabular text-[9.5px] px-1 py-[0.5px] rounded mr-1.5 uppercase tracking-[0.06em] ${
                        isError
                          ? 'bg-red-500/20 text-red-200 border border-red-400/40'
                          : 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                      }`}
                    >
                      {fault.type}
                    </span>
                    <span>{renderHighlightedText(fault.message)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Plain-English Live Narration from explainer.ts */}
        <ul className="space-y-2">
          {explanation.map((bullet, index) => {
            const isSafetyAlert = bullet.startsWith('Safety alert');
            const isSafetyPass = bullet.startsWith('Safety check passed');
            return (
              <li
                key={index}
                className={`flex items-start gap-2 text-[11.5px] leading-relaxed ${
                  isSafetyAlert
                    ? 'text-amber-200'
                    : isSafetyPass
                      ? 'text-emerald-200/95'
                      : 'text-[#CBD5E1]'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full mt-[7px] shrink-0 ${
                    isSafetyAlert
                      ? 'bg-red-400 shadow-[0_0_6px_rgba(239,68,68,0.8)]'
                      : isSafetyPass
                        ? 'bg-[#39FF9C] shadow-[0_0_6px_rgba(57,255,156,0.7)]'
                        : 'bg-cyan-400/80'
                  }`}
                />
                <span className="min-w-0">{renderHighlightedText(bullet)}</span>
              </li>
            );
          })}
        </ul>

        {!converged && !hasFaults && (
          <div className="text-[11px] text-red-300 font-mono-tabular pt-1">
            Solver halted safely; verify circuit ground reference and loops.
          </div>
        )}
      </div>
    </section>
  );
}
