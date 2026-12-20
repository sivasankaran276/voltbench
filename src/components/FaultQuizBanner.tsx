import {
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  Eye,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { FaultQuizState } from '../utils/faultQuiz';

export interface FaultQuizBannerProps {
  quiz: FaultQuizState;
  onStartDiagnose: () => void;
  onCancelDiagnose: () => void;
  onRevealAnswer: () => void;
  onNextRandomFault: () => void;
}

export function FaultQuizBanner({
  quiz,
  onStartDiagnose,
  onCancelDiagnose,
  onRevealAnswer,
  onNextRandomFault,
}: FaultQuizBannerProps) {
  if (!quiz.active || !quiz.scenario) return null;

  const isSolved = quiz.status === 'solved';
  const isRevealed = quiz.status === 'revealed';
  const isFinished = isSolved || isRevealed;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`shrink-0 px-3 py-1.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs z-20 transition-colors ${
        isSolved
          ? 'bg-emerald-950/88 border-emerald-500/50 text-emerald-100'
          : isRevealed
            ? 'bg-amber-950/88 border-amber-500/50 text-amber-100'
            : quiz.pickingMode
              ? 'bg-cyan-950/92 border-cyan-400/60 text-cyan-100'
              : 'bg-[#211316]/96 border-red-500/50 text-[#F1F5F9]'
      }`}
    >
      {/* Left: Status Icon + Challenge Prompt / Revealed Explanation */}
      <div className="flex items-center gap-2 min-w-0 flex-1">
        {isSolved ? (
          <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />
        ) : isRevealed ? (
          <Eye size={15} className="text-amber-300 shrink-0" />
        ) : quiz.pickingMode ? (
          <Crosshair size={15} className="text-cyan-300 shrink-0 animate-pulse" />
        ) : (
          <ShieldAlert size={15} className="text-red-400 shrink-0 animate-pulse" />
        )}

        <div className="min-w-0 leading-snug">
          {!isFinished ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-red-500/20 border border-red-400/50 font-bold uppercase tracking-[0.1em] text-[9.5px] font-mono-tabular text-red-200">
                FAULT QUIZ ACTIVE
              </span>
              {quiz.pickingMode ? (
                <span className="text-[11.5px] font-semibold text-cyan-200">
                  Click the suspected faulty component on the 2D or 3D stage now…
                </span>
              ) : (
                <span className="text-[11.5px] text-[#CBD5E1]">
                  1 hidden fault injected — probe nodes &amp; waveforms, then click{' '}
                  <strong className="font-semibold text-cyan-200">Diagnose Component</strong>.
                </span>
              )}
              {quiz.lastWrongComponentId && !quiz.pickingMode && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-900/80 border border-red-400/60 text-[10px] font-semibold font-mono-tabular text-red-100">
                  <AlertTriangle size={10} className="text-red-300" />
                  Not {quiz.lastWrongComponentId} — keep probing!
                </span>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span
                className={`inline-flex items-center px-1.5 py-0.5 rounded font-bold uppercase tracking-[0.1em] text-[9.5px] font-mono-tabular border ${
                  isSolved
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                    : 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                }`}
              >
                {isSolved ? 'DIAGNOSIS CORRECT' : 'FAULT REVEALED'}
              </span>
              <span className="font-display font-semibold text-[12px] text-[#F1F5F9]">
                {quiz.scenario.title}
              </span>
              <span className="text-[11px] text-[#CBD5E1]">
                — {quiz.scenario.explanation}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Right: Score Counter + Action Buttons */}
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="px-2 py-0.5 rounded bg-black/40 border border-white/12 text-[10px] font-mono-tabular text-[#94A3B8] inline-flex items-baseline gap-1">
          <span>Score</span>
          <strong className="text-[11px] font-bold text-emerald-300">{quiz.solvedCount}</strong>
          <span className="text-[#475569] mx-0.5">·</span>
          <span>Attempts</span>
          <strong className="text-[11px] font-bold text-[#F1F5F9]">{quiz.attempts}</strong>
        </span>

        {!isFinished && (
          <>
            {quiz.pickingMode ? (
              <button
                type="button"
                onClick={onCancelDiagnose}
                className="px-2.5 py-1 rounded text-[10.5px] font-semibold bg-slate-800/90 hover:bg-slate-700 text-[#CBD5E1] hover:text-[#F1F5F9] border border-slate-600 flex items-center gap-1 cursor-pointer transition-colors"
              >
                <X size={12} />
                <span>Cancel Pick</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onStartDiagnose}
                className="px-2.5 py-1 rounded text-[10.5px] font-semibold bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/60 flex items-center gap-1 cursor-pointer transition-colors shadow-[0_0_10px_rgba(34,211,238,0.18)]"
              >
                <Crosshair size={12} />
                <span>Diagnose Component</span>
              </button>
            )}

            <button
              type="button"
              onClick={onRevealAnswer}
              className="px-2 py-1 rounded text-[10.5px] font-medium bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-400/50 flex items-center gap-1 cursor-pointer transition-colors"
            >
              <Eye size={12} />
              <span>Reveal Answer</span>
            </button>
          </>
        )}

        <button
          type="button"
          onClick={onNextRandomFault}
          className="px-2.5 py-1 rounded text-[10.5px] font-semibold bg-slate-800/90 hover:bg-slate-700 text-[#F1F5F9] border border-slate-600/80 flex items-center gap-1 cursor-pointer transition-colors"
        >
          <RefreshCw size={11} className="text-amber-300" />
          <span>Next Random Fault</span>
        </button>
      </div>
    </div>
  );
}
