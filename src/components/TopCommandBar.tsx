import {
  BookOpen,
  Check,
  ChevronDown,
  FileDown,
  Gauge,
  Pause,
  Play,
  Share2,
  ShieldAlert,
  StepForward,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { DIY_PRESET_ID } from '../data/diyCircuits';
import type { LabPreset } from '../data/starterCircuits';
import type { ViewMode } from '../hooks/useSimulation';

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
  onOpenExportModal: () => void;
  onOpenLabManual: () => void;
}

const VIEW_MODES: readonly { id: ViewMode; label: string; title: string }[] = [
  { id: '3d', label: '3D', title: '3D Workbench View' },
  { id: 'breadboard', label: 'Breadboard', title: '2D Tactile Breadboard View' },
  { id: 'hybrid', label: 'Hybrid', title: 'Hybrid X-Ray Overlay View' },
  { id: 'schematic', label: 'Schematic', title: 'Live IEEE Schematic View' },
];

const SPEED_PRESETS = [0.1, 0.25, 0.5, 1] as const;

function formatSimTimeParts(seconds: number): { value: string; unit: string } {
  if (!Number.isFinite(seconds) || seconds < 0) return { value: '0.0', unit: 'ms' };
  if (seconds >= 1) return { value: seconds.toFixed(2), unit: 's' };
  if (seconds >= 1e-3) return { value: (seconds * 1e3).toFixed(1), unit: 'ms' };
  return { value: (seconds * 1e6).toFixed(0), unit: 'µs' };
}

function formatSpeedMultiplier(speed: number): string {
  if (speed >= 0.995) return '1×';
  return `${Number(speed.toFixed(2))}×`;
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
  onOpenExportModal,
  onOpenLabManual,
}: TopCommandBarProps) {
  const [copied, setCopied] = useState(false);
  const [speedOpen, setSpeedOpen] = useState(false);
  const speedPopoverRef = useRef<HTMLDivElement>(null);

  const simTimeParts = formatSimTimeParts(simTime);
  const isDiyMode = activePresetId === DIY_PRESET_ID;
  const activePreset = presets.find((p) => p.id === activePresetId);

  useEffect(() => {
    if (!speedOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (
        speedPopoverRef.current &&
        !speedPopoverRef.current.contains(event.target as Node)
      ) {
        setSpeedOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSpeedOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [speedOpen]);

  const handleShare = async () => {
    await onShareLabLink();
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <header className="h-12 max-h-12 shrink-0 vb-topbar px-2.5 lg:px-3 flex items-center justify-between gap-2 select-none z-30 relative">
      {/* Group 1 (Left): VoltBench Logo + Compact Lab Preset Selector */}
      <div className="flex items-center gap-2 min-w-0 shrink">
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="w-6 h-6 rounded-md bg-gradient-to-br from-amber-400 to-yellow-500 flex items-center justify-center shadow-[0_0_10px_rgba(250,204,21,0.35)]">
            <Zap size={13} className="text-slate-950 fill-slate-950" strokeWidth={2.5} />
          </div>
          <span className="font-display text-[15px] font-bold tracking-[-0.02em] text-[#F1F5F9]">
            Volt<span className="text-amber-300">Bench</span>
          </span>
        </div>

        <div className="h-4 w-px bg-slate-700/70 shrink-0" />

        <div className="relative flex items-center min-w-0">
          <select
            aria-label="Lab Preset"
            title={isDiyMode ? 'DIY Sandbox (Build Your Own)' : (activePreset?.name ?? 'Select Lab Preset')}
            value={activePresetId}
            onChange={(e) => onSelectPreset(e.target.value)}
            className="appearance-none bg-[#161c23] hover:bg-[#1b232c] text-[#F1F5F9] text-[11.5px] font-medium pl-2.5 pr-6 py-1 rounded border border-slate-600/50 shadow-[inset_0_1px_2px_rgba(0,0,0,0.6)] focus:outline-none focus:border-cyan-400/70 cursor-pointer w-[175px] lg:w-[205px] xl:w-[245px] truncate"
          >
            <option value={DIY_PRESET_ID} className="bg-[#161c23] text-cyan-300 font-semibold">
              DIY Sandbox (Build Your Own)
            </option>
            {presets.map((preset) => (
              <option key={preset.id} value={preset.id} className="bg-[#161c23] text-[#F1F5F9]">
                {preset.shortName}
              </option>
            ))}
          </select>
          <ChevronDown
            size={12}
            className="pointer-events-none absolute right-2 text-slate-400"
          />
        </div>
      </div>

      {/* Group 2 (Center-Left): Play/Pause + Single-Step + Speed Popover + Tabular Time */}
      <div className="flex items-center gap-1.5 shrink-0">
        {/* Play / Pause with live status LED */}
        <div className="relative group">
          <button
            type="button"
            onClick={onToggleRun}
            aria-label={isRunning ? 'Pause simulation' : 'Resume simulation'}
            title={isRunning ? 'Pause simulation' : 'Resume simulation'}
            className={`h-7 px-2 rounded flex items-center gap-1.5 border transition-all cursor-pointer ${
              isRunning
                ? 'bg-emerald-950/65 border-emerald-500/45 text-emerald-200 hover:bg-emerald-900/60 shadow-[inset_0_1px_0_rgba(57,255,156,0.14)]'
                : 'bg-amber-950/60 border-amber-500/45 text-amber-200 hover:bg-amber-900/55'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                isRunning
                  ? 'bg-[#39FF9C] shadow-[0_0_6px_#39FF9C] animate-pulse'
                  : 'bg-amber-400 shadow-[0_0_5px_rgba(245,158,11,0.8)]'
              }`}
            />
            {isRunning ? <Pause size={12} /> : <Play size={12} className="translate-x-[0.5px]" />}
          </button>
          <span
            role="tooltip"
            className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute top-full left-1/2 -translate-x-1/2 mt-1.5 px-2 py-1 rounded bg-[#0c1117]/95 border border-slate-700/80 text-[10px] font-medium text-[#F1F5F9] whitespace-nowrap shadow-lg z-50"
          >
            {isRunning ? 'Running — Click to Pause' : 'Paused — Click to Resume'}
          </span>
        </div>

        {/* Single-Step Icon Button */}
        <div className="relative group">
          <button
            type="button"
            onClick={onSingleStep}
            aria-label="Single Step (Slow-Mo)"
            title="Single Step (Slow-Mo)"
            className="vb-btn h-7 w-7 rounded flex items-center justify-center text-cyan-300 hover:text-cyan-200 cursor-pointer"
          >
            <StepForward size={13} />
          </button>
          <span
            role="tooltip"
            className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute top-full left-1/2 -translate-x-1/2 mt-1.5 px-2 py-1 rounded bg-[#0c1117]/95 border border-slate-700/80 text-[10px] font-medium text-[#F1F5F9] whitespace-nowrap shadow-lg z-50"
          >
            Single Step (Slow-Mo)
          </span>
        </div>

        {/* Compact Speed Popover Trigger + Anchored Slider */}
        <div ref={speedPopoverRef} className="relative">
          <button
            type="button"
            onClick={() => setSpeedOpen((prev) => !prev)}
            aria-expanded={speedOpen}
            aria-haspopup="dialog"
            aria-label={`Simulation speed: ${Math.round(speed * 100)}%`}
            title={`Simulation speed: ${Math.round(speed * 100)}%`}
            className={`vb-btn h-7 px-2 rounded flex items-center gap-1 text-[11px] font-mono-tabular font-semibold cursor-pointer ${
              speedOpen
                ? 'border-cyan-400/60 text-cyan-200'
                : 'text-[#CBD5E1] hover:text-[#F1F5F9]'
            }`}
          >
            <Gauge size={12} className="text-cyan-300 shrink-0" />
            <span>{formatSpeedMultiplier(speed)}</span>
          </button>

          {speedOpen && (
            <div
              role="dialog"
              aria-label="Simulation speed control"
              className="absolute top-full left-1/2 -translate-x-1/2 mt-1.5 w-48 p-2.5 rounded-lg bg-[#141b24]/98 border border-slate-600/60 shadow-[0_14px_30px_rgba(0,0,0,0.7)] backdrop-blur-md z-50 space-y-2"
            >
              <div className="flex items-center justify-between text-[10px]">
                <span className="panel-silkscreen text-[#94A3B8]">Sim Speed</span>
                <span className="font-mono-tabular font-semibold text-cyan-200">
                  {Math.round(speed * 100)}% ({formatSpeedMultiplier(speed)})
                </span>
              </div>
              <input
                type="range"
                aria-label="Simulation speed"
                min={0.05}
                max={1}
                step={0.05}
                value={speed}
                onChange={(e) => onChangeSpeed(Number(e.target.value))}
                className="vb-slider w-full"
              />
              <div className="grid grid-cols-4 gap-1">
                {SPEED_PRESETS.map((presetVal) => {
                  const active = Math.abs(speed - presetVal) < 0.01;
                  return (
                    <button
                      key={presetVal}
                      type="button"
                      onClick={() => onChangeSpeed(presetVal)}
                      className={`py-0.5 rounded text-[10px] font-mono-tabular font-semibold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                          : 'bg-[#1a222c] border-slate-700/70 text-[#94A3B8] hover:text-[#F1F5F9]'
                      }`}
                    >
                      {formatSpeedMultiplier(presetVal)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Live Tabular Time Readout */}
        <div
          title="Simulation elapsed time"
          className="h-7 px-2 rounded bg-[#0e141a] border border-slate-700/60 shadow-[inset_0_1px_3px_rgba(0,0,0,0.85)] font-mono-tabular whitespace-nowrap min-w-[78px] flex items-center justify-center gap-1"
        >
          <span className="text-[9px] uppercase tracking-[0.08em] text-[#64748B] font-semibold">
            T
          </span>
          <span className="text-[11px] font-semibold text-cyan-200">{simTimeParts.value}</span>
          <span className="text-[9px] font-medium text-[#94A3B8]">{simTimeParts.unit}</span>
        </div>
      </div>

      {/* Group 3 (Center-Right): Clean View Switcher */}
      <div
        role="tablist"
        aria-label="Workbench view mode"
        className="flex items-center bg-[#12171e] p-0.5 rounded-md border border-slate-700/70 shadow-[inset_0_1px_3px_rgba(0,0,0,0.8)] shrink-0"
      >
        {isDiyMode ? (
          <>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === '3d'}
              title="3D Workbench View (Synced to DIY Circuit)"
              onClick={() => onChangeViewMode('3d')}
              className={`px-2.5 py-1 rounded text-[11px] font-medium transition-all cursor-pointer whitespace-nowrap ${
                viewMode === '3d'
                  ? 'bg-gradient-to-b from-[#34404d] to-[#252d36] text-cyan-200 border border-cyan-400/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_1px_4px_rgba(0,0,0,0.5)]'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9] border border-transparent'
              }`}
            >
              3D Bench
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode !== '3d'}
              title="2D Interactive DIY Circuit Editor"
              onClick={() => onChangeViewMode('schematic')}
              className={`px-2.5 py-1 rounded text-[11px] font-medium transition-all cursor-pointer whitespace-nowrap ${
                viewMode !== '3d'
                  ? 'bg-gradient-to-b from-[#34404d] to-[#252d36] text-cyan-200 border border-cyan-400/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_1px_4px_rgba(0,0,0,0.5)]'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9] border border-transparent'
              }`}
            >
              DIY Editor
            </button>
          </>
        ) : (
          VIEW_MODES.map((tab) => {
            const active = viewMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                title={tab.title}
                onClick={() => onChangeViewMode(tab.id)}
                className={`px-2 xl:px-2.5 py-1 rounded text-[11px] font-medium transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-gradient-to-b from-[#34404d] to-[#252d36] text-cyan-200 border border-cyan-400/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_1px_4px_rgba(0,0,0,0.5)]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9] border border-transparent'
                }`}
              >
                {tab.label}
              </button>
            );
          })
        )}
      </div>

      {/* Group 4 (Right): Compact Faults Toggle Pill + Share & Manual Icon Buttons */}
      <div className="flex items-center gap-1.5 shrink-0">
        {/* Compact Faults Toggle Pill (preset labs only) */}
        {!isDiyMode && (
          <div className="relative group">
            <button
              type="button"
              aria-pressed={faultInjection}
              aria-label="Toggle Fault Injection"
              title="Toggle Fault Injection Quiz"
              onClick={() => onToggleFaultInjection(!faultInjection)}
              className={`h-7 px-2.5 rounded-full border text-[11px] font-semibold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                faultInjection
                  ? 'bg-red-950/85 border-red-400/70 text-red-200 shadow-[0_0_12px_rgba(239,68,68,0.32)]'
                  : 'bg-[#171d24] border-slate-600/60 text-[#CBD5E1] hover:text-[#F1F5F9] hover:border-slate-500'
              }`}
            >
              <ShieldAlert
                size={12}
                className={faultInjection ? 'text-red-400 animate-pulse' : 'text-slate-400'}
              />
              <span>Faults</span>
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  faultInjection ? 'bg-red-400 shadow-[0_0_6px_#f87171]' : 'bg-slate-600'
                }`}
              />
            </button>
            <span
              role="tooltip"
              className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute top-full right-0 mt-1.5 px-2 py-1 rounded bg-[#0c1117]/95 border border-slate-700/80 text-[10px] font-medium text-[#F1F5F9] whitespace-nowrap shadow-lg z-50"
            >
              {faultInjection ? 'Fault Injection: ON' : 'Inject Hidden Fault Quiz'}
            </span>
          </div>
        )}

        <div className="h-4 w-px bg-slate-700/70" />

        {/* Share Icon Button */}
        <div className="relative group">
          <button
            type="button"
            onClick={handleShare}
            aria-label="Share Lab Link"
            title="Share Lab Link"
            className={`vb-btn h-7 w-7 rounded flex items-center justify-center cursor-pointer ${
              copied
                ? 'text-emerald-300 border-emerald-400/60'
                : 'text-[#CBD5E1] hover:text-[#F1F5F9]'
            }`}
          >
            {copied ? <Check size={13} /> : <Share2 size={13} />}
          </button>
          <span
            role="tooltip"
            className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute top-full right-0 mt-1.5 px-2 py-1 rounded bg-[#0c1117]/95 border border-slate-700/80 text-[10px] font-medium text-[#F1F5F9] whitespace-nowrap shadow-lg z-50"
          >
            {copied ? 'Link Copied!' : 'Share Lab Link'}
          </span>
        </div>

        {/* Export Lab Sheet Icon Button */}
        <div className="relative group">
          <button
            type="button"
            onClick={onOpenExportModal}
            aria-label="Export Lab Sheet"
            title="Export Lab Sheet"
            className="vb-btn h-7 w-7 rounded flex items-center justify-center text-cyan-300 hover:text-cyan-200 cursor-pointer"
          >
            <FileDown size={13} />
          </button>
          <span
            role="tooltip"
            className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute top-full right-0 mt-1.5 px-2 py-1 rounded bg-[#0c1117]/95 border border-slate-700/80 text-[10px] font-medium text-[#F1F5F9] whitespace-nowrap shadow-lg z-50"
          >
            Export Lab Sheet
          </span>
        </div>

        {/* Manual Icon Button */}
        <div className="relative group">
          <button
            type="button"
            onClick={onOpenLabManual}
            aria-label="Lab Manual"
            title="Lab Manual"
            className="vb-btn h-7 w-7 rounded flex items-center justify-center text-amber-300 hover:text-amber-200 cursor-pointer"
          >
            <BookOpen size={13} />
          </button>
          <span
            role="tooltip"
            className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute top-full right-0 mt-1.5 px-2 py-1 rounded bg-[#0c1117]/95 border border-slate-700/80 text-[10px] font-medium text-[#F1F5F9] whitespace-nowrap shadow-lg z-50"
          >
            Lab Manual
          </span>
        </div>
      </div>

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
    </header>
  );
}
