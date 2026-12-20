import type { AcWaveform } from '../engine';
import type { FunctionGenSettings } from '../data/starterCircuits';
import { RotaryKnob } from './ui/RotaryKnob';
import { IlluminatedPowerButton } from './ui/TactileSwitch';

export interface FunctionGeneratorProps {
  settings: FunctionGenSettings;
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
  onChange,
  onSelectWaveform,
}: FunctionGeneratorProps) {
  const freqDisplay = formatFrequency(settings.frequency);
  const activeWave = WAVEFORMS.find((w) => w.id === settings.waveform) ?? WAVEFORMS[0];

  return (
    <section className="vb-bezel-panel rounded-lg overflow-hidden shrink-0">
      {/* Header strip */}
      <div className="px-2.5 py-1.5 flex items-center justify-between bg-[#1d242c] border-b border-black/50">
        <span className="text-[11px] font-semibold tracking-wide text-slate-200">
          Compact Function Generator
        </span>
        <span
          className={`text-[9px] font-bold px-1.5 py-0.5 rounded vb-mono tracking-wider ${
            settings.enabled
              ? 'bg-cyan-950/80 text-cyan-300 border border-cyan-500/40'
              : 'bg-slate-800 text-slate-400 border border-slate-700'
          }`}
        >
          {settings.enabled ? 'OUT ON' : 'MUTED'}
        </span>
      </div>

      {/* Faceplate */}
      <div className="vb-faceplate p-2.5 space-y-2.5">
        {/* Recessed LCD Readout */}
        <div className="vb-lcd rounded-md px-2.5 py-2 flex items-center justify-between gap-2">
          <div className="flex flex-col">
            <div className="flex items-baseline gap-1 leading-none">
              <span
                className={`text-[20px] font-bold tracking-tight ${
                  settings.enabled ? 'vb-lcd-green' : 'text-slate-600'
                }`}
              >
                {freqDisplay.value}
              </span>
              <span className="text-[11px] font-semibold text-emerald-400/80">
                {freqDisplay.unit}
              </span>
            </div>
            <div className="flex items-center gap-1.5 mt-1">
              <svg width="22" height="16" viewBox="0 0 22 18" className="shrink-0">
                <path
                  d={activeWave.path}
                  fill="none"
                  stroke={settings.enabled ? '#38BDF8' : '#475569'}
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="text-[10px] text-slate-300/90">{activeWave.label}</span>
            </div>
          </div>

          <div className="text-right border-l border-emerald-500/15 pl-2.5">
            <div className="text-[9px] uppercase tracking-wider text-slate-500">Amp</div>
            <div
              className={`text-[13px] font-bold leading-tight ${
                settings.enabled ? 'vb-lcd-cyan' : 'text-slate-600'
              }`}
            >
              {settings.amplitudeVpp.toFixed(1)}
            </div>
            <div className="text-[9px] text-sky-400/75">Vpp</div>
          </div>
        </div>

        {/* Rotary Knobs + Power */}
        <div className="flex items-center justify-between gap-1">
          <RotaryKnob
            label="Frequency"
            value={settings.frequency}
            min={1}
            max={10000}
            step={1}
            scale="log"
            defaultValue={50}
            size="md"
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
            label="Amplitude"
            value={settings.amplitudeVpp}
            min={0}
            max={20}
            step={0.2}
            defaultValue={12}
            size="md"
            accent="cyan"
            minLabel="0V"
            maxLabel="20V"
            formatValue={(v) => `${v.toFixed(1)} Vpp`}
            onChange={(amplitudeVpp) => onChange({ amplitudeVpp })}
          />

          <div className="flex flex-col items-center gap-1 pr-0.5">
            <span className="text-[10px] font-medium text-slate-300/90">Output</span>
            <IlluminatedPowerButton
              active={settings.enabled}
              onToggle={() => onChange({ enabled: !settings.enabled })}
              label="Function Generator Output"
              accent="cyan"
              size="md"
            />
          </div>
        </div>

        {/* Waveform Selector Buttons */}
        <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-black/30">
          {WAVEFORMS.map((wf) => {
            const active = settings.waveform === wf.id;
            return (
              <button
                key={wf.id}
                type="button"
                onClick={() => onSelectWaveform(wf.id)}
                aria-pressed={active}
                className={`h-7 rounded flex items-center justify-center gap-1 text-[10px] font-semibold vb-mono transition-all cursor-pointer ${
                  active
                    ? 'bg-cyan-950/75 border border-cyan-400/65 text-cyan-200 shadow-[0_0_8px_rgba(34,211,238,0.28),inset_0_1px_0_rgba(255,255,255,0.12)]'
                    : 'bg-[#171d24] border border-slate-700/70 text-slate-400 hover:text-slate-200 hover:border-slate-500'
                }`}
              >
                <svg width="16" height="12" viewBox="0 0 22 18">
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
    </section>
  );
}
