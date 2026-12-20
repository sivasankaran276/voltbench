import {
  BookOpen,
  Check,
  ChevronDown,
  Pause,
  Play,
  Share2,
  StepForward,
  Zap,
} from 'lucide-react';
import { useState } from 'react';
import type { LabPreset } from '../data/starterCircuits';
import type { ViewMode } from '../hooks/useSimulation';
import { TactileToggleSwitch } from './ui/TactileSwitch';

export interface TopCommandBarProps {
  presets: readonly LabPreset[];
  activePresetId: string;
  onSelectPreset: (id: string) => void;
  isRunning: boolean;
  onToggleRun: () => void;
  onSingleStep: () => void;
  speed: number;
  onChangeSpeed: (speed: number) => void;
  simTime: number;
  faultInjection: boolean;
  onToggleFaultInjection: (next: boolean) => void;
  viewMode: ViewMode;
  onChangeViewMode: (mode: ViewMode) => void;
  onShareLabLink: () => Promise<string>;
  onOpenLabManual: () => void;
}

const VIEW_MODES: readonly { id: ViewMode; label: string }[] = [
  { id: '3d', label: '3D Bench' },
  { id: 'breadboard', label: 'Breadboard' },
  { id: 'hybrid', label: 'Hybrid' },
  { id: 'schematic', label: 'Schematic' },
];

function formatSimTimeParts(seconds: number): { value: string; unit: string } {
  if (!Number.isFinite(seconds) || seconds < 0) return { value: '0.0', unit: 'ms' };
  if (seconds >= 1) return { value: seconds.toFixed(2), unit: 's' };
  if (seconds >= 1e-3) return { value: (seconds * 1e3).toFixed(1), unit: 'ms' };
  return { value: (seconds * 1e6).toFixed(0), unit: 'µs' };
}

export function TopCommandBar({
  presets,
  activePresetId,
  onSelectPreset,
  isRunning,
  onToggleRun,
  onSingleStep,
  speed,
  onChangeSpeed,
  simTime,
  faultInjection,
  onToggleFaultInjection,
  viewMode,
  onChangeViewMode,
  onShareLabLink,
  onOpenLabManual,
}: TopCommandBarProps) {
  const [copied, setCopied] = useState(false);
  const simTimeParts = formatSimTimeParts(simTime);

  const handleShare = async () => {
    await onShareLabLink();
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <header className="h-12 shrink-0 vb-topbar px-3 flex items-center justify-between gap-2.5 overflow-x-auto vb-scroll select-none z-20">
      {/* Left Cluster: Logo + Lab Preset Selector */}
      <div className="flex items-center gap-2.5 shrink-0">
        <div className="flex items-center gap-1.5 pr-1">
          <div className="w-6 h-6 rounded-md bg-gradient-to-br from-amber-400 to-yellow-500 flex items-center justify-center shadow-[0_0_12px_rgba(250,204,21,0.4)]">
            <Zap size={14} className="text-slate-950 fill-slate-950" strokeWidth={2.5} />
          </div>
          <span className="font-display text-[15.5px] font-bold tracking-[-0.02em] text-[#F1F5F9]">
            Volt<span className="text-amber-300">Bench</span>
          </span>
        </div>

        <div className="h-5 w-px bg-slate-700/70" />

        <div className="relative flex items-center">
          <select
            aria-label="Lab Preset"
            value={activePresetId}
            onChange={(e) => onSelectPreset(e.target.value)}
            className="appearance-none bg-[#161c23] hover:bg-[#1b232c] text-[#F1F5F9] text-xs font-medium pl-2.5 pr-7 py-1.5 rounded border border-slate-600/50 shadow-[inset_0_1px_2px_rgba(0,0,0,0.6)] focus:outline-none focus:border-cyan-400/70 cursor-pointer max-w-[270px] truncate"
          >
            {presets.map((preset) => (
              <option key={preset.id} value={preset.id} className="bg-[#161c23] text-[#F1F5F9]">
                {preset.shortName}
              </option>
            ))}
          </select>
          <ChevronDown
            size={13}
            className="pointer-events-none absolute right-2 text-slate-400"
          />
        </div>
      </div>

      {/* Center-Left Cluster: Simulation Controls */}
      <div className="flex items-center gap-2 shrink-0">
        {/* Status Badge */}
        <div
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded border text-[10.5px] font-semibold tracking-[0.08em] font-mono-tabular ${
            isRunning
              ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300 shadow-[inset_0_1px_0_rgba(57,255,156,0.12)]'
              : 'bg-amber-950/50 border-amber-500/40 text-amber-300'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              isRunning
                ? 'bg-[#39FF9C] shadow-[0_0_8px_#39FF9C] animate-pulse'
                : 'bg-amber-400 shadow-[0_0_6px_rgba(245,158,11,0.8)]'
            }`}
          />
          <span>{isRunning ? 'RUNNING' : 'PAUSED'}</span>
        </div>

        {/* Play / Pause */}
        <button
          type="button"
          onClick={onToggleRun}
          title={isRunning ? 'Pause simulation' : 'Resume simulation'}
          className="vb-btn h-7 w-7 rounded flex items-center justify-center text-[#CBD5E1] hover:text-[#F1F5F9] cursor-pointer"
        >
          {isRunning ? <Pause size={13} /> : <Play size={13} className="translate-x-[0.5px]" />}
        </button>

        {/* Single Step (Slow-Mo) */}
        <button
          type="button"
          onClick={onSingleStep}
          title="Pause and advance one slow-motion timestep"
          className="vb-btn h-7 px-2.5 rounded flex items-center gap-1.5 text-[11px] font-medium text-[#CBD5E1] hover:text-[#F1F5F9] cursor-pointer whitespace-nowrap"
        >
          <StepForward size={13} className="text-cyan-300" />
          <span>Single Step (Slow-Mo)</span>
        </button>

        {/* Speed Slider */}
        <div className="flex items-center gap-1.5 pl-1" title={`Simulation speed: ${Math.round(speed * 100)}%`}>
          <input
            type="range"
            aria-label="Simulation speed"
            min={0.05}
            max={1}
            step={0.05}
            value={speed}
            onChange={(e) => onChangeSpeed(Number(e.target.value))}
            className="vb-slider w-20"
          />
        </div>

        {/* Live Time Readout */}
        <div className="px-2.5 py-1 rounded bg-[#0e141a] border border-slate-700/60 shadow-[inset_0_1px_3px_rgba(0,0,0,0.85)] font-mono-tabular whitespace-nowrap min-w-[104px] flex items-baseline justify-center gap-1">
          <span className="text-[9.5px] uppercase tracking-[0.1em] text-[#64748B] font-semibold">
            T
          </span>
          <span className="text-[11.5px] font-semibold text-cyan-200">{simTimeParts.value}</span>
          <span className="text-[9.5px] font-medium text-[#94A3B8]">{simTimeParts.unit}</span>
        </div>
      </div>

      {/* Right Cluster: Fault Injection + 4-Way View Switcher + Share + Lab Manual */}
      <div className="flex items-center gap-2.5 shrink-0">
        <div className="h-5 w-px bg-slate-700/70" />

        {/* Fault Injection Toggle */}
        <div className="flex items-center gap-1.5">
          <span
            className={`panel-silkscreen whitespace-nowrap transition-colors ${
              faultInjection ? '!text-red-400' : ''
            }`}
          >
            Fault Injection
          </span>
          <TactileToggleSwitch
            checked={faultInjection}
            onChange={onToggleFaultInjection}
            danger
            ariaLabel="Toggle Fault Injection"
          />
        </div>

        <div className="h-5 w-px bg-slate-700/70" />

        {/* 4-Way View Switcher */}
        <div
          role="tablist"
          aria-label="Workbench view mode"
          className="flex items-center bg-[#12171e] p-0.5 rounded-md border border-slate-700/70 shadow-[inset_0_1px_3px_rgba(0,0,0,0.8)]"
        >
          {VIEW_MODES.map((tab) => {
            const active = viewMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChangeViewMode(tab.id)}
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-gradient-to-b from-[#34404d] to-[#252d36] text-cyan-200 border border-cyan-400/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_1px_4px_rgba(0,0,0,0.5)]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9] border border-transparent'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Share Lab Link */}
        <button
          type="button"
          onClick={handleShare}
          className={`vb-btn h-7 px-2.5 rounded flex items-center gap-1.5 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
            copied ? 'text-emerald-300 border-emerald-400/50' : 'text-[#CBD5E1] hover:text-[#F1F5F9]'
          }`}
        >
          {copied ? <Check size={13} /> : <Share2 size={13} className="text-[#94A3B8]" />}
          <span>{copied ? 'Copied!' : 'Share Lab Link'}</span>
        </button>

        {/* Crisp Floating Share-Link Toast */}
        {copied && (
          <div
            role="status"
            aria-live="polite"
            className="fixed top-14 right-4 z-50 px-3 py-1.5 rounded-lg bg-emerald-950/95 border border-emerald-400/60 text-emerald-200 text-xs font-semibold flex items-center gap-1.5 shadow-[0_10px_28px_rgba(0,0,0,0.65)] backdrop-blur-md"
          >
            <Check size={14} className="text-emerald-400" />
            <span>Copied! Shareable lab link saved to clipboard.</span>
          </div>
        )}

        {/* Lab Manual */}
        <button
          type="button"
          onClick={onOpenLabManual}
          className="vb-btn h-7 px-2.5 rounded flex items-center gap-1.5 text-[11px] font-medium text-[#CBD5E1] hover:text-[#F1F5F9] cursor-pointer whitespace-nowrap"
        >
          <BookOpen size={13} className="text-amber-300" />
          <span>Lab Manual</span>
        </button>
      </div>
    </header>
  );
}
