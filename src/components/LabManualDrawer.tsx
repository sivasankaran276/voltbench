import {
  AlertTriangle,
  BookOpen,
  Calculator,
  CheckCircle2,
  HelpCircle,
  RotateCcw,
  Sparkles,
  Target,
  Trophy,
  X,
} from 'lucide-react';
import type { LabPreset } from '../data/starterCircuits';
import {
  TOTAL_CAMPAIGN_LABS,
  getMasteredCount,
} from '../utils/labCampaign';
import type { CampaignProgress, LabGoalEvaluation } from '../utils/labCampaign';

export interface LabManualDrawerProps {
  open: boolean;
  onClose: () => void;
  preset: LabPreset;
  faultInjection: boolean;
  goalEvaluation?: LabGoalEvaluation | null;
  campaignProgress?: CampaignProgress;
  onResetCampaign?: () => void;
}

export function LabManualDrawer({
  open,
  onClose,
  preset,
  faultInjection,
  goalEvaluation,
  campaignProgress,
  onResetCampaign,
}: LabManualDrawerProps) {
  if (!open) return null;

  const masteredCount = campaignProgress ? getMasteredCount(campaignProgress) : 0;
  const isCurrentMastered = Boolean(campaignProgress?.completedLabs.includes(preset.id));
  const completedGoalIds = new Set(campaignProgress?.completedGoals[preset.id] ?? []);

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
        <div className="px-5 py-3.5 bg-[#1d242c] border-b border-black/60 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen size={15} className="text-amber-300 shrink-0" />
            <h2 className="font-display text-[15px] font-semibold tracking-[-0.01em] text-[#F1F5F9] truncate">
              VoltBench Lab Manual
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {campaignProgress && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-950/70 border border-cyan-500/40 text-[10px] font-bold font-mono-tabular text-cyan-200">
                <Trophy size={10} className="text-amber-300" />
                <span>
                  {masteredCount}/{TOTAL_CAMPAIGN_LABS} Mastered
                </span>
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Lab Manual"
              className="vb-btn w-7 h-7 rounded flex items-center justify-center text-[#CBD5E1] hover:text-[#F1F5F9] cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto vb-scroll space-y-5 flex-1 text-[12.5px] leading-relaxed text-[#CBD5E1]">
          {/* Lab Title & Overview */}
          <div className="pb-1 border-b border-slate-800/80">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-block text-[10px] font-mono-tabular uppercase tracking-[0.14em] text-cyan-300 font-bold">
                {preset.code}
              </span>
              {isCurrentMastered && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-950/75 border border-emerald-500/50 text-[10px] font-bold font-mono-tabular text-emerald-300">
                  <CheckCircle2 size={10} />
                  <span>LAB MASTERED</span>
                </span>
              )}
            </div>
            <h3 className="font-display text-[19px] font-bold tracking-[-0.015em] text-[#F1F5F9] mt-1 leading-snug">
              {preset.name}
            </h3>
            <p className="mt-2 text-[12.5px] leading-relaxed text-[#CBD5E1]">
              {preset.description}
            </p>
          </div>

          {/* Live-Checked Guided Objectives (Labs 01–10) */}
          {goalEvaluation && goalEvaluation.totalCount > 0 && (
            <div className="vb-card rounded-lg p-3.5 space-y-2.5 border border-cyan-500/25">
              <div className="flex items-center justify-between gap-2">
                <h4 className="panel-silkscreen text-[#CBD5E1] flex items-center gap-1.5">
                  <Target size={13} className="text-cyan-300 shrink-0" />
                  <span>Live Guided Lab Objectives</span>
                </h4>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono-tabular font-bold text-emerald-300">
                    {completedGoalIds.size}/{goalEvaluation.totalCount} Complete
                  </span>
                  {onResetCampaign && masteredCount > 0 && (
                    <button
                      type="button"
                      onClick={onResetCampaign}
                      title="Reset saved campaign mastery progress"
                      className="text-[10px] text-[#94A3B8] hover:text-amber-300 flex items-center gap-0.5 cursor-pointer"
                    >
                      <RotateCcw size={10} />
                      <span>Reset</span>
                    </button>
                  )}
                </div>
              </div>

              <ul className="space-y-2">
                {goalEvaluation.goals.map((goal) => {
                  const achieved = goal.met || completedGoalIds.has(goal.id);
                  return (
                    <li
                      key={goal.id}
                      className={`rounded-md p-2.5 border transition-colors ${
                        achieved
                          ? 'bg-emerald-950/35 border-emerald-500/40'
                          : 'bg-[#0e151e] border-slate-700/70'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <CheckCircle2
                          size={14}
                          className={`mt-0.5 shrink-0 ${
                            achieved ? 'text-emerald-400' : 'text-slate-600'
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-[12px] font-semibold ${
                                achieved ? 'text-emerald-200' : 'text-[#F1F5F9]'
                              }`}
                            >
                              {goal.title}
                            </span>
                            <span
                              className={`text-[9.5px] font-mono-tabular px-1.5 py-0.5 rounded border shrink-0 ${
                                goal.met
                                  ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
                                  : achieved
                                    ? 'bg-cyan-500/15 text-cyan-200 border-cyan-400/35'
                                    : 'bg-slate-800 text-[#94A3B8] border-slate-700'
                              }`}
                            >
                              {goal.met ? 'MET LIVE' : achieved ? 'DONE' : 'PENDING'}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#94A3B8] mt-1">{goal.hint}</div>
                          <div className="text-[10.5px] font-mono-tabular text-cyan-200/90 mt-1">
                            Live: {goal.reading}
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Static Learning Objectives */}
          <div className="vb-card rounded-lg p-3.5 space-y-2.5">
            <h4 className="panel-silkscreen text-[#CBD5E1] flex items-center gap-1.5">
              <CheckCircle2 size={13} className="text-emerald-400 shrink-0" />
              <span>Lab Objectives</span>
            </h4>
            <ol className="space-y-2 text-[#CBD5E1]">
              {preset.objectives.map((obj, idx) => (
                <li key={idx} className="flex items-start gap-2.5 leading-relaxed">
                  <span className="font-mono-tabular text-[10px] font-semibold text-emerald-300 bg-emerald-950/70 border border-emerald-500/30 rounded px-1.5 py-0.5 mt-0.5 shrink-0">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span>{obj}</span>
                </li>
              ))}
            </ol>
          </div>

          {/* Key Formulas */}
          <div className="vb-card rounded-lg p-3.5 space-y-2.5">
            <h4 className="panel-silkscreen text-[#CBD5E1] flex items-center gap-1.5">
              <Calculator size={13} className="text-cyan-400 shrink-0" />
              <span>Key Formulas</span>
            </h4>
            <div className="space-y-2">
              {preset.formulas.map((f, idx) => (
                <div
                  key={idx}
                  className="rounded-md bg-[#0a1118] border border-slate-700/75 shadow-[inset_0_2px_6px_rgba(0,0,0,0.65)] px-3 py-2"
                >
                  <div className="text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[#94A3B8]">
                    {f.label}
                  </div>
                  <div className="font-mono-tabular text-[12.5px] font-semibold text-cyan-200 mt-1 tracking-tight">
                    {f.expression}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Circuit Physics & Observations */}
          <div className="vb-card rounded-lg p-3.5 space-y-2.5">
            <h4 className="panel-silkscreen text-[#CBD5E1] flex items-center gap-1.5">
              <Sparkles size={13} className="text-amber-300 shrink-0" />
              <span>Bench Observations</span>
            </h4>
            <ul className="space-y-2">
              {preset.theoryBullets.map((item, i) => (
                <li key={i} className="flex items-start gap-2.5 leading-relaxed">
                  <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 mt-2 shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Viva Questions */}
          <div className="vb-card rounded-lg p-3.5 space-y-2.5">
            <h4 className="panel-silkscreen text-[#CBD5E1] flex items-center gap-1.5">
              <HelpCircle size={13} className="text-violet-300 shrink-0" />
              <span>Viva / Lab Check Questions</span>
            </h4>
            <div className="space-y-2.5">
              {preset.vivaQuestions.map((vq, idx) => (
                <details
                  key={idx}
                  className="rounded-md bg-[#0e151e] border border-slate-700/70 px-3 py-2.5 group open:border-cyan-500/40 transition-colors"
                >
                  <summary className="cursor-pointer font-medium text-[#F1F5F9] list-none flex items-start justify-between gap-3 leading-snug">
                    <span className="flex items-start gap-2">
                      <strong className="text-cyan-300 font-mono-tabular text-[11px] bg-cyan-950/70 border border-cyan-500/30 rounded px-1.5 py-0.5 shrink-0">
                        Q{idx + 1}
                      </strong>
                      <span>{vq.question}</span>
                    </span>
                    <span className="text-[10px] font-mono-tabular font-semibold uppercase tracking-[0.06em] text-[#94A3B8] group-hover:text-[#F1F5F9] group-open:hidden shrink-0 pt-0.5">
                      Show
                    </span>
                    <span className="text-[10px] font-mono-tabular font-semibold uppercase tracking-[0.06em] text-cyan-300 hidden group-open:inline shrink-0 pt-0.5">
                      Hide
                    </span>
                  </summary>
                  <p className="mt-2.5 pt-2.5 border-t border-slate-800/90 text-[12px] leading-relaxed text-[#CBD5E1]">
                    {vq.answer}
                  </p>
                </details>
              ))}
            </div>
          </div>

          {/* Fault Injection Quiz Box */}
          <div
            className={`rounded-lg p-3.5 border space-y-2 ${
              faultInjection
                ? 'bg-red-950/45 border-red-500/55 text-red-100'
                : 'bg-[#1a212a] border-slate-700/70 text-[#CBD5E1]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 panel-silkscreen !text-[#F1F5F9]">
                <AlertTriangle
                  size={13}
                  className={faultInjection ? 'text-red-400' : 'text-amber-400'}
                />
                <span>Fault Injection Quiz</span>
              </div>
              <span
                className={`text-[9.5px] font-bold font-mono-tabular px-1.5 py-0.5 rounded border ${
                  faultInjection
                    ? 'bg-red-500/20 border-red-400/50 text-red-200'
                    : 'bg-slate-800 border-slate-700 text-[#94A3B8]'
                }`}
              >
                {faultInjection ? 'ACTIVE' : 'STANDBY'}
              </span>
            </div>
            <p className="leading-relaxed">{preset.faultHint}</p>
          </div>

          {/* Tactile Controls Quick Guide */}
          <div className="vb-card rounded-lg p-3.5 space-y-2">
            <h4 className="panel-silkscreen text-[#CBD5E1]">
              Tactile Controls Quick Guide
            </h4>
            <ul className="space-y-1.5 text-[12px] text-[#94A3B8] leading-relaxed">
              <li>
                • <strong className="font-semibold text-[#F1F5F9]">Handheld Multimeter (DMM):</strong> Toggle DMM on the top-right stage bar to measure DC/RMS Voltage, Branch Current, Off-Power Resistance (Ω), and Continuity (&lt; 50 Ω beep).
              </li>
              <li>
                • <strong className="font-semibold text-[#F1F5F9]">Rotary Knobs:</strong> Drag vertically or scroll mouse wheel. Hold{' '}
                <code className="px-1.5 py-0.5 rounded bg-[#0c131b] border border-slate-700 font-mono-tabular text-[11px] text-[#F1F5F9]">
                  Shift
                </code>{' '}
                for fine tuning; double-click to reset.
              </li>
              <li>
                • <strong className="font-semibold text-[#F1F5F9]">Diagnose Component:</strong> Enable Fault Injection, probe voltages/DSO traces, then click Diagnose Component and select the faulty part on 2D or 3D.
              </li>
              <li>
                • <strong className="font-semibold text-[#F1F5F9]">Share Lab Link:</strong> Encodes preset, instrument knobs, component overrides, view mode, and Lab 08 temperature into a shareable{' '}
                <code className="px-1 py-0.5 rounded bg-[#0c131b] border border-slate-700 font-mono-tabular text-[11px] text-cyan-200">
                  #lab=
                </code>{' '}
                URL.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
