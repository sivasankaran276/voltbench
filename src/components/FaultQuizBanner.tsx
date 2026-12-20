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
          ? 'bg-emerald-950/85 border-emerald-500/45 text-emerald-100'
          : isRevealed
            ? 'bg-amber-950/85 border-amber-500/45 text-amber-100'
            : quiz.pickingMode
              ? 'bg-cyan-950/90 border-cyan-400/60 text-cyan-100'
              : 'bg-[#211316]/95 border-red-500/45 text-slate-100'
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
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-bold uppercase tracking-wider text-[10.5px] vb-mono text-red-300">
                FAULT QUIZ ACTIVE
              </span>
              {quiz.pickingMode ? (
                <span className="text-[11.5px] font-semibold text-cyan-200">
                  Click the suspected faulty component on the 2D or 3D stage now...
                </span>
              ) : (
                <span className="text-[11.5px] text-slate-200">
                  1 hidden fault injected — probe nodes &amp; waveforms, then click{' '}
                  <strong className="text-cyan-200">Diagnose Component</strong>.
                </span>
              )}
              {quiz.lastWrongComponentId && !quiz.pickingMode && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-900/70 border border-red-400/50 text-[10px] vb-mono text-red-200">
                  <AlertTriangle size={10} />
                  Not {quiz.lastWrongComponentId} — keep probing!
                </span>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span
                className={`font-bold uppercase tracking-wider text-[10.5px] vb-mono ${
                  isSolved ? 'text-emerald-300' : 'text-amber-300'
                }`}
              >
                {isSolved ? 'DIAGNOSIS CORRECT:' : 'FAULT REVEALED:'}
              </span>
              <span className="font-semibold text-[11.5px] text-white">
                {quiz.scenario.title}
              </span>
              <span className="text-[11px] text-slate-200/90">
                — {quiz.scenario.explanation}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Right: Score Counter + Action Buttons */}
      <div className="flex items-center gap-2 shrink-0">
        <span className="px-2 py-0.5 rounded bg-black/35 border border-white/10 text-[10px] vb-mono text-slate-300">
          Score:{' '}
          <strong className="text-emerald-300">{quiz.solvedCount}</strong>
          <span className="text-slate-500 mx-1">·</span>
          Attempts: <strong className="text-slate-100">{quiz.attempts}</strong>
        </span>

        {!isFinished && (
          <>
            {quiz.pickingMode ? (
              <button
                type="button"
                onClick={onCancelDiagnose}
                className="px-2.5 py-1 rounded text-[10.5px] font-semibold bg-slate-800/90 hover:bg-slate-700 text-slate-200 border border-slate-600 flex items-center gap-1 cursor-pointer transition-colors"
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
              className="px-2 py-1 rounded text-[10.5px] font-medium bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-400/45 flex items-center gap-1 cursor-pointer transition-colors"
            >
              <Eye size={12} />
              <span>Reveal Answer</span>
            </button>
          </>
        )}

        <button
          type="button"
          onClick={onNextRandomFault}
          className="px-2.5 py-1 rounded text-[10.5px] font-semibold bg-slate-800/90 hover:bg-slate-700 text-slate-100 border border-slate-600/80 flex items-center gap-1 cursor-pointer transition-colors"
        >
          <RefreshCw size={11} className="text-amber-300" />
          <span>Next Random Fault</span>
        </button>
      </div>
    </div>
  );
}
