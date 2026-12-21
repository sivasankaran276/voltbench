import { ChevronDown, ChevronRight } from 'lucide-react';
import type { AcWaveform } from '../engine';
import type { FunctionGenSettings } from '../data/starterCircuits';
import { RotaryKnob } from './ui/RotaryKnob';
import { IlluminatedPowerButton } from './ui/TactileSwitch';

export interface FunctionGeneratorProps {
  settings: FunctionGenSettings;
  isActiveInLab?: boolean;
  expanded?: boolean;
  onToggleExpanded?: () => void;
  onChange: (patch: Partial<FunctionGenSettings>) => void;
  onSelectWaveform: (waveform: AcWaveform) => void;
}

const WAVEFORMS: readonly { id: AcWaveform; label: string; short: string; path: string }[] = [
  {
    id: 'sine',
    label: 'AC Sine',
    short: 'SIN',
    path: 'M 2 9 C 5 2, 8 2, 11 9 C 14 16, 17 16, 20 9',
  },
  {
    id: 'square',
    label: 'AC Square',
    short: 'SQR',
    path: 'M 2 13 L 2 5 L 11 5 L 11 13 L 20 13 L 20 5',
  },
  {
    id: 'triangle',
    label: 'AC Triangle',
    short: 'TRI',
    path: 'M 2 9 L 6.5 3.5 L 15.5 14.5 L 20 9',
  },
];

function formatFrequency(hz: number): { value: string; unit: string } {
  if (hz >= 1000) {
    return { value: (hz / 1000).toFixed(2), unit: 'kHz' };
  }
  return { value: hz >= 100 ? hz.toFixed(0) : hz.toFixed(1), unit: 'Hz' };
}

export function FunctionGenerator({
  settings,
  isActiveInLab = true,
  expanded = true,
  onToggleExpanded,
  onChange,
  onSelectWaveform,
}: FunctionGeneratorProps) {
  const freqDisplay = formatFrequency(settings.frequency);
  const activeWave = WAVEFORMS.find((w) => w.id === settings.waveform) ?? WAVEFORMS[0];

  const statusText = !settings.enabled ? 'MUTED' : isActiveInLab ? 'OUT ON' : 'READY';
  const statusClass = !settings.enabled
    ? 'bg-slate-800 text-[#94A3B8] border border-slate-700'
    : isActiveInLab
      ? 'bg-cyan-950/80 text-cyan-300 border border-cyan-500/40'
      : 'bg-slate-800/80 text-cyan-300/80 border border-cyan-500/30';

  return (
    <section className="vb-bezel-panel rounded-lg overflow-hidden shrink-0">
      {/* Accordion Header Strip (doubles as slim live-readout bar when collapsed) */}
      <button
        type="button"
        onClick={onToggleExpanded}
        aria-expanded={expanded}
        className={`w-full px-2.5 py-1.5 flex items-center justify-between gap-1.5 bg-[#1d242c] text-left transition-colors ${
          expanded ? 'border-b border-black/50' : ''
        } ${onToggleExpanded ? 'cursor-pointer hover:bg-[#232b34]' : ''}`}
      >
        <div className="flex items-center gap-1 min-w-0">
          {onToggleExpanded && (
            <span className="text-[#94A3B8] shrink-0">
              {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            </span>
          )}
          <span className="panel-silkscreen text-[#CBD5E1] truncate">
            {expanded ? 'Function Generator' : 'Func Gen'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!expanded && (
            <span className="text-[10px] font-mono-tabular font-semibold">
              <span className={settings.enabled ? 'text-emerald-300' : 'text-[#64748B]'}>
                {freqDisplay.value}
                {freqDisplay.unit}
              </span>
              <span className="text-[#475569] mx-0.5">·</span>
              <span className={settings.enabled ? 'text-cyan-300' : 'text-[#64748B]'}>
                {settings.amplitudeVpp.toFixed(0)}Vpp
              </span>
            </span>
          )}
          <span
            className={`text-[8.5px] font-bold px-1.5 py-0.5 rounded font-mono-tabular tracking-[0.06em] ${statusClass}`}
          >
            {statusText}
          </span>
        </div>
      </button>

      {/* Faceplate */}
      {expanded && (
        <div className="vb-faceplate p-2 space-y-2">
          {/* Recessed LCD Readout */}
          <div className="vb-lcd rounded-md px-2 py-1.5 flex items-center justify-between gap-2">
            <div className="flex flex-col min-w-0">
              <div className="flex items-baseline gap-1 leading-none">
                <span
                  className={`text-[19px] font-bold ${
                    settings.enabled ? 'lcd-digits vb-lcd-green' : 'font-mono-tabular text-[#475569]'
                  }`}
                >
                  {freqDisplay.value}
                </span>
                <span className="text-[9.5px] font-medium text-emerald-400/70 font-mono-tabular">
                  {freqDisplay.unit}
                </span>
              </div>
              <div className="flex items-center gap-1.5 mt-1">
                <svg width="20" height="14" viewBox="0 0 22 18" className="shrink-0">
                  <path
                    d={activeWave.path}
                    fill="none"
                    stroke={settings.enabled ? '#38BDF8' : '#475569'}
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="text-[9.5px] font-medium text-[#CBD5E1] truncate">
                  {activeWave.label}
                </span>
              </div>
            </div>

            <div className="text-right border-l border-emerald-500/15 pl-2 shrink-0">
              <div className="text-[8px] font-semibold uppercase tracking-[0.12em] text-[#64748B]">
                Amp
              </div>
              <div className="flex items-baseline justify-end gap-0.5 leading-tight mt-0.5">
                <span
                  className={`text-[13.5px] font-bold ${
                    settings.enabled ? 'lcd-digits vb-lcd-cyan' : 'font-mono-tabular text-[#475569]'
                  }`}
                >
                  {settings.amplitudeVpp.toFixed(1)}
                </span>
                <span className="text-[8.5px] font-medium text-sky-400/70 font-mono-tabular">
                  Vpp
                </span>
              </div>
            </div>
          </div>

          {/* Rotary Knobs + Power */}
          <div className="flex items-center justify-between gap-1 px-0.5">
            <RotaryKnob
              label="Freq"
              value={settings.frequency}
              min={1}
              max={10000}
              step={1}
              scale="log"
              defaultValue={50}
              size="sm"
              accent="green"
              minLabel="1Hz"
              maxLabel="10k"
              formatValue={(v) => {
                const f = formatFrequency(v);
                return `${f.value} ${f.unit}`;
              }}
              onChange={(frequency) => onChange({ frequency })}
            />

            <RotaryKnob
              label="Amp"
              value={settings.amplitudeVpp}
              min={0}
              max={20}
              step={0.2}
              defaultValue={12}
              size="sm"
              accent="cyan"
              minLabel="0V"
              maxLabel="20V"
              formatValue={(v) => `${v.toFixed(1)} Vpp`}
              onChange={(amplitudeVpp) => onChange({ amplitudeVpp })}
            />

            <div className="flex flex-col items-center gap-1">
              <span className="text-[9px] font-semibold uppercase tracking-[0.1em] text-[#94A3B8]">
                Out
              </span>
              <IlluminatedPowerButton
                active={settings.enabled}
                onToggle={() => onChange({ enabled: !settings.enabled })}
                label="Function Generator Output"
                accent="cyan"
                size="sm"
              />
            </div>
          </div>

          {/* Waveform Selector Buttons */}
          <div className="grid grid-cols-3 gap-1 pt-1.5 border-t border-black/30">
            {WAVEFORMS.map((wf) => {
              const active = settings.waveform === wf.id;
              return (
                <button
                  key={wf.id}
                  type="button"
                  onClick={() => onSelectWaveform(wf.id)}
                  aria-pressed={active}
                  className={`h-6 rounded flex items-center justify-center gap-1 text-[9.5px] font-semibold font-mono-tabular transition-all cursor-pointer ${
                    active
                      ? 'bg-cyan-950/75 border border-cyan-400/65 text-cyan-200 shadow-[0_0_8px_rgba(34,211,238,0.28),inset_0_1px_0_rgba(255,255,255,0.12)]'
                      : 'bg-[#171d24] border border-slate-700/70 text-[#94A3B8] hover:text-[#F1F5F9] hover:border-slate-500'
                  }`}
                >
                  <svg width="14" height="11" viewBox="0 0 22 18">
                    <path
                      d={wf.path}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <span>{wf.short}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
