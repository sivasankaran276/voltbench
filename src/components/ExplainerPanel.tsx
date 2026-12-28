import {
  AlertOctagon,
  AlertTriangle,
  BatteryCharging,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Crosshair,
  ShieldCheck,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { AcBodeResult, Circuit, Fault, SimulationResult } from '../engine';
import type { ScopeMetrics } from '../hooks/useSimulation';
import { evaluateCircuitChecks } from '../utils/circuitChecks';
import {
  TOTAL_CAMPAIGN_LABS,
  getMasteredCount,
} from '../utils/labCampaign';
import type { CampaignProgress, LabGoalEvaluation } from '../utils/labCampaign';
import {
  BATTERY_PRESETS,
  computePowerBudget,
} from '../utils/powerBudget';
import type { BatteryPresetId } from '../utils/powerBudget';

export interface ExplainerPanelProps {
  explanation: string[];
  faults: Fault[];
  converged: boolean;
  circuit?: Circuit;
  result?: SimulationResult;
  presetId?: string;
  bodeResult?: AcBodeResult | null;
  metrics?: ScopeMetrics | null;
  goalEvaluation?: LabGoalEvaluation | null;
  campaignProgress?: CampaignProgress;
  onHighlightComponent?: (componentId: string) => void;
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

function formatMwCompact(mw: number): string {
  if (!Number.isFinite(mw)) return '0.0 mW';
  if (mw >= 1000) return `${(mw / 1000).toFixed(2)} W`;
  return `${mw.toFixed(mw >= 100 ? 0 : 1)} mW`;
}

export function ExplainerPanel({
  explanation,
  faults,
  converged,
  circuit,
  result,
  presetId,
  goalEvaluation,
  campaignProgress,
  onHighlightComponent,
}: ExplainerPanelProps) {
  const [checksOpen, setChecksOpen] = useState(false);
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [powerOpen, setPowerOpen] = useState(false);
  const [batteryPreset, setBatteryPreset] = useState<BatteryPresetId>('9v-alkaline');
  const [customMah, setCustomMah] = useState<number>(1000);

  const hasErrors = faults.some((f) => f.severity === 'error');
  const hasFaults = faults.length > 0;

  const checksSummary = useMemo(() => {
    if (!circuit || !result) return null;
    return evaluateCircuitChecks(circuit, result);
  }, [circuit, result]);

  const powerBudget = useMemo(() => {
    if (!circuit || !result) return null;
    return computePowerBudget(circuit, result, batteryPreset, customMah);
  }, [batteryPreset, circuit, customMah, result]);

  const masteredCount = campaignProgress ? getMasteredCount(campaignProgress) : 0;
  const completedGoalIds = useMemo(
    () => new Set(presetId && campaignProgress ? (campaignProgress.completedGoals[presetId] ?? []) : []),
    [campaignProgress, presetId],
  );
  const isLabMastered = Boolean(
    presetId && campaignProgress?.completedLabs.includes(presetId),
  );

  // Auto-open checks detail if user toggled it or if danger checks exist and user hasn't explicitly collapsed
  const showChecksBody = checksOpen;

  return (
    <section className="vb-bezel-panel rounded-lg flex flex-col min-w-0 h-full overflow-hidden">
      {/* Header Bar */}
      <div className="px-2.5 py-1 bg-[#1d242c] border-b border-black/50 flex items-center justify-between gap-1.5 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Sparkles size={11} className="text-cyan-300 shrink-0" />
          <span className="panel-silkscreen text-[#CBD5E1] truncate">
            Lab Assistant &amp; Coach
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {campaignProgress && (
            <span
              title="Guided Lab Mastery Progress across Labs 01–10"
              className={`text-[9px] font-bold font-mono-tabular px-1.5 py-0.5 rounded border flex items-center gap-1 ${
                masteredCount === TOTAL_CAMPAIGN_LABS
                  ? 'bg-amber-950/80 text-amber-200 border-amber-400/60'
                  : 'bg-cyan-950/65 text-cyan-200 border-cyan-500/35'
              }`}
            >
              <Trophy size={9} className="text-amber-300" />
              <span>
                {masteredCount}/{TOTAL_CAMPAIGN_LABS} Labs Mastered
              </span>
            </span>
          )}

          {hasFaults ? (
            <span
              className={`text-[9px] font-bold font-mono-tabular px-1.5 py-0.5 rounded border flex items-center gap-1 shrink-0 ${
                hasErrors
                  ? 'bg-red-950/90 text-red-200 border-red-500/60'
                  : 'bg-amber-950/90 text-amber-200 border-amber-500/60'
              }`}
            >
              {hasErrors ? <AlertOctagon size={9} /> : <AlertTriangle size={9} />}
              {faults.length} {faults.length === 1 ? 'FAULT' : 'FAULTS'}
            </span>
          ) : (
            <span className="text-[9px] font-bold font-mono-tabular px-1.5 py-0.5 rounded bg-emerald-950/70 text-emerald-300 border border-emerald-500/35 flex items-center gap-1 shrink-0">
              <CheckCircle2 size={9} />
              NOMINAL
            </span>
          )}
        </div>
      </div>

      {/* Body: Compact Coach Cards (Checks · Goals · Power & Battery) + Live Narration */}
      <div className="flex-1 min-h-0 overflow-y-auto vb-scroll p-2 space-y-1.5 bg-[#131920]/70">
        {/* 1. Compact Plain-Language Circuit Checks Card */}
        {checksSummary && checksSummary.checks.length > 0 && (
          <div
            className={`rounded-md border overflow-hidden ${
              checksSummary.dangerCount > 0
                ? 'bg-red-950/30 border-red-500/45'
                : checksSummary.warningCount > 0
                  ? 'bg-amber-950/28 border-amber-500/45'
                  : 'bg-emerald-950/25 border-emerald-500/30'
            }`}
          >
            <button
              type="button"
              onClick={() => setChecksOpen((prev) => !prev)}
              aria-expanded={showChecksBody}
              className="w-full px-2 py-1 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-white/[0.03]"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                {showChecksBody ? (
                  <ChevronDown size={11} className="text-[#94A3B8] shrink-0" />
                ) : (
                  <ChevronRight size={11} className="text-[#94A3B8] shrink-0" />
                )}
                {checksSummary.allClear ? (
                  <ShieldCheck size={11} className="text-emerald-400 shrink-0" />
                ) : checksSummary.dangerCount > 0 ? (
                  <AlertOctagon size={11} className="text-red-400 shrink-0" />
                ) : (
                  <AlertTriangle size={11} className="text-amber-400 shrink-0" />
                )}
                <span
                  className={`text-[10.5px] font-bold font-mono-tabular truncate ${
                    checksSummary.allClear
                      ? 'text-emerald-300'
                      : checksSummary.dangerCount > 0
                        ? 'text-red-200'
                        : 'text-amber-200'
                  }`}
                >
                  {checksSummary.allClear
                    ? `✓ All Clear (${checksSummary.passCount} checks)`
                    : `⚠ ${checksSummary.issueCount} ${
                        checksSummary.issueCount === 1 ? 'Check' : 'Checks'
                      }`}
                </span>
              </div>
              <span className="text-[9.5px] text-[#94A3B8] font-mono-tabular shrink-0">
                {showChecksBody ? 'Hide' : 'Inspect'}
              </span>
            </button>

            {/* Always preview the top danger/warning check inline even when collapsed */}
            {!showChecksBody && checksSummary.issueCount > 0 && (() => {
              const topIssue = checksSummary.checks[0];
              return (
                <button
                  type="button"
                  onClick={() => {
                    if (topIssue.componentId && onHighlightComponent) {
                      onHighlightComponent(topIssue.componentId);
                    } else {
                      setChecksOpen(true);
                    }
                  }}
                  title={
                    topIssue.componentId
                      ? `Click to highlight ${topIssue.componentId} on 2D stage`
                      : 'Expand all circuit checks'
                  }
                  className="w-full px-2.5 py-1 border-t border-white/5 text-left text-[10.5px] leading-snug text-[#F1F5F9] hover:bg-white/[0.04] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="truncate">{renderHighlightedText(topIssue.message)}</span>
                  {topIssue.componentId && (
                    <Crosshair size={10} className="text-cyan-300 shrink-0" />
                  )}
                </button>
              );
            })()}

            {showChecksBody && (
              <div className="border-t border-white/10 divide-y divide-white/5">
                {checksSummary.checks.map((item) => {
                  const clickable = Boolean(item.componentId && onHighlightComponent);
                  const iconColor =
                    item.severity === 'danger'
                      ? 'text-red-400'
                      : item.severity === 'warning'
                        ? 'text-amber-400'
                        : 'text-emerald-400';
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={!clickable}
                      onClick={() =>
                        item.componentId && onHighlightComponent?.(item.componentId)
                      }
                      title={
                        clickable
                          ? `Highlight ${item.componentId} on 2D stage`
                          : item.title
                      }
                      className={`w-full px-2 py-1.5 text-left flex items-start gap-1.5 text-[10.5px] leading-snug ${
                        clickable
                          ? 'hover:bg-cyan-500/10 cursor-pointer'
                          : 'cursor-default'
                      }`}
                    >
                      <span className={`mt-0.5 shrink-0 ${iconColor}`}>
                        {item.severity === 'danger' ? (
                          <AlertOctagon size={11} />
                        ) : item.severity === 'warning' ? (
                          <AlertTriangle size={11} />
                        ) : (
                          <CheckCircle2 size={11} />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[#E2E8F0]">
                          {renderHighlightedText(item.message)}
                        </div>
                        {item.equation && (
                          <div className="text-[9.5px] font-mono-tabular text-[#94A3B8] mt-0.5">
                            {item.equation}
                          </div>
                        )}
                      </div>
                      {clickable && (
                        <Crosshair
                          size={10}
                          className="text-cyan-400/80 shrink-0 mt-1"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 2. Compact Guided Lab Objectives Strip (Labs 01–10) */}
        {goalEvaluation && goalEvaluation.totalCount > 0 && (
          <div className="rounded-md border border-slate-700/70 bg-[#0e151d]/85 overflow-hidden">
            <button
              type="button"
              onClick={() => setGoalsOpen((prev) => !prev)}
              aria-expanded={goalsOpen}
              className="w-full px-2 py-1 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-white/[0.03]"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                {goalsOpen ? (
                  <ChevronDown size={11} className="text-[#94A3B8] shrink-0" />
                ) : (
                  <ChevronRight size={11} className="text-[#94A3B8] shrink-0" />
                )}
                <Target
                  size={11}
                  className={isLabMastered ? 'text-emerald-400 shrink-0' : 'text-cyan-300 shrink-0'}
                />
                <span className="text-[10.5px] font-bold font-mono-tabular text-[#E2E8F0] truncate">
                  Lab Goals ({completedGoalIds.size}/{goalEvaluation.totalCount})
                  {isLabMastered ? ' · Mastered ✓' : ''}
                </span>
              </div>
              <span className="text-[9.5px] font-mono-tabular text-cyan-300/90 shrink-0">
                {goalsOpen ? 'Hide' : 'Checklist'}
              </span>
            </button>

            {goalsOpen && (
              <ul className="border-t border-slate-800/90 divide-y divide-slate-800/60">
                {goalEvaluation.goals.map((goal) => {
                  const achieved = goal.met || completedGoalIds.has(goal.id);
                  return (
                    <li
                      key={goal.id}
                      className="px-2 py-1.5 flex items-start gap-1.5 text-[10.5px]"
                    >
                      <CheckCircle2
                        size={11}
                        className={`mt-0.5 shrink-0 ${
                          achieved ? 'text-emerald-400' : 'text-slate-600'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div
                          className={
                            achieved ? 'text-emerald-200 font-medium' : 'text-[#CBD5E1]'
                          }
                        >
                          {goal.title}
                        </div>
                        <div className="text-[9.5px] font-mono-tabular text-[#94A3B8] mt-0.5">
                          {goal.reading}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {/* 3. Compact Collapsible Power & Battery Estimator Card */}
        {powerBudget && (
          <div className="rounded-md border border-slate-700/70 bg-[#0e151d]/85 overflow-hidden">
            <button
              type="button"
              onClick={() => setPowerOpen((prev) => !prev)}
              aria-expanded={powerOpen}
              className="w-full px-2 py-1 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-white/[0.03]"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                {powerOpen ? (
                  <ChevronDown size={11} className="text-[#94A3B8] shrink-0" />
                ) : (
                  <ChevronRight size={11} className="text-[#94A3B8] shrink-0" />
                )}
                <BatteryCharging size={11} className="text-amber-300 shrink-0" />
                <span className="text-[10.5px] font-bold font-mono-tabular text-[#E2E8F0] truncate">
                  Power &amp; Battery
                </span>
              </div>
              <span className="text-[9.5px] font-mono-tabular text-amber-200/95 shrink-0">
                {formatMwCompact(powerBudget.totalSourcePowerMw)} · {powerBudget.runtimeDisplay}
              </span>
            </button>

            {powerOpen && (
              <div className="border-t border-slate-800/90 p-2 space-y-2 text-[10.5px]">
                {/* Key Supply Telemetry Row */}
                <div className="grid grid-cols-3 gap-1.5 font-mono-tabular">
                  <div className="rounded bg-[#0a1016] border border-slate-800 px-1.5 py-1">
                    <div className="text-[8.5px] uppercase text-[#94A3B8]">Source P</div>
                    <div className="text-[11px] font-bold text-[#F1F5F9]">
                      {formatMwCompact(powerBudget.totalSourcePowerMw)}
                    </div>
                  </div>
                  <div className="rounded bg-[#0a1016] border border-slate-800 px-1.5 py-1">
                    <div className="text-[8.5px] uppercase text-[#94A3B8]">Supply I</div>
                    <div className="text-[11px] font-bold text-cyan-200">
                      {powerBudget.totalSupplyCurrentMa.toFixed(1)} mA
                    </div>
                  </div>
                  <div className="rounded bg-[#0a1016] border border-slate-800 px-1.5 py-1">
                    <div className="text-[8.5px] uppercase text-[#94A3B8]">Est. Life</div>
                    <div className="text-[11px] font-bold text-emerald-300 truncate">
                      {powerBudget.runtimeDisplay}
                    </div>
                  </div>
                </div>

                {/* Battery Selector or AC Mains Note */}
                {powerBudget.isAcPowered ? (
                  <div className="px-2 py-1 rounded bg-cyan-950/40 border border-cyan-500/30 text-[10px] font-mono-tabular text-cyan-200">
                    AC Mains / Bench PSU — battery runtime estimator applies to DC-powered circuits.
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label="Battery cell preset"
                      value={batteryPreset}
                      onChange={(e) => setBatteryPreset(e.target.value as BatteryPresetId)}
                      className="flex-1 min-w-0 bg-[#0b1117] border border-slate-700/80 rounded px-1.5 py-1 text-[10px] font-mono-tabular text-[#F1F5F9] focus:outline-none focus:border-cyan-400/70"
                    >
                      {BATTERY_PRESETS.map((b) => (
                        <option key={b.id} value={b.id} className="bg-[#121820]">
                          {b.name}
                        </option>
                      ))}
                      <option value="custom" className="bg-[#121820]">
                        Custom mAh…
                      </option>
                    </select>

                    {batteryPreset === 'custom' && (
                      <div className="flex items-center gap-1 shrink-0">
                        <input
                          type="number"
                          min={10}
                          max={50000}
                          step={50}
                          aria-label="Custom battery capacity in mAh"
                          value={customMah}
                          onChange={(e) =>
                            setCustomMah(Math.max(10, Number(e.target.value) || 100))
                          }
                          className="w-16 bg-[#0b1117] border border-slate-700/80 rounded px-1.5 py-1 text-[10px] font-mono-tabular text-[#F1F5F9] focus:outline-none focus:border-cyan-400/70"
                        />
                        <span className="text-[9.5px] font-mono-tabular text-[#94A3B8]">
                          mAh
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {powerBudget.batteryWarning && (
                  <div className="px-2 py-1 rounded bg-amber-950/50 border border-amber-500/45 text-[10px] text-amber-200 flex items-center gap-1.5">
                    <AlertTriangle size={10} className="text-amber-400 shrink-0" />
                    <span>{powerBudget.batteryWarning}</span>
                  </div>
                )}

                {/* Top Per-Component Power Shares */}
                {powerBudget.shares.length > 0 && (
                  <div className="space-y-1">
                    {powerBudget.shares.slice(0, 4).map((share) => (
                      <div key={share.componentId} className="space-y-0.5">
                        <div className="flex items-center justify-between text-[9.5px] font-mono-tabular">
                          <span className="text-[#CBD5E1] truncate">{share.componentId}</span>
                          <span className="text-[#94A3B8]">
                            {formatMwCompact(share.powerMw)} ({Math.round(share.sharePercent)}%)
                          </span>
                        </div>
                        <div className="h-1 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-amber-400/80"
                            style={{ width: `${Math.min(100, Math.max(2, share.sharePercent))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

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
