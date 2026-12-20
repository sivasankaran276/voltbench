import type { BenchPsuSettings } from '../data/starterCircuits';
import { RotaryKnob } from './ui/RotaryKnob';
import { IlluminatedPowerButton } from './ui/TactileSwitch';

export interface BenchPowerSupplyProps {
  settings: BenchPsuSettings;
  measuredVoltage: number;
  measuredCurrent: number;
  inCurrentLimit: boolean;
  isActiveInLab: boolean;
  onChange: (patch: Partial<BenchPsuSettings>) => void;
}

export function BenchPowerSupply({
  settings,
  measuredVoltage,
  measuredCurrent,
  inCurrentLimit,
  isActiveInLab,
  onChange,
}: BenchPowerSupplyProps) {
  const displayV = settings.enabled ? measuredVoltage : 0;
  const displayA = settings.enabled ? measuredCurrent : 0;

  return (
    <section className="vb-bezel-panel rounded-lg overflow-hidden shrink-0">
      {/* Header strip */}
      <div className="px-2.5 py-1.5 flex items-center justify-between bg-[#1d242c] border-b border-black/50">
        <span className="panel-silkscreen text-[#CBD5E1]">
          Bench Power Supply
        </span>
        <span
          className={`text-[9px] font-bold px-1.5 py-0.5 rounded font-mono-tabular tracking-[0.08em] ${
            !settings.enabled
              ? 'bg-slate-800 text-[#94A3B8] border border-slate-700'
              : inCurrentLimit
                ? 'bg-amber-950/80 text-amber-300 border border-amber-500/50'
                : isActiveInLab
                  ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-500/40'
                  : 'bg-slate-800/80 text-cyan-300 border border-cyan-500/30'
          }`}
        >
          {!settings.enabled ? 'STANDBY' : inCurrentLimit ? 'CC LIMIT' : isActiveInLab ? 'CV LIVE' : 'CV READY'}
        </span>
      </div>

      {/* Machined Aluminum Faceplate */}
      <div className="vb-faceplate p-2.5 space-y-2.5">
        <div className="grid grid-cols-[1fr_auto] gap-2.5 items-center">
          {/* Dual Recessed LCD Display */}
          <div className="vb-lcd rounded-md px-2.5 py-2 flex flex-col justify-between gap-1.5">
            {/* Voltage Line */}
            <div className="flex items-baseline justify-between gap-1">
              <span className="text-[9px] font-semibold uppercase tracking-[0.12em] text-[#64748B]">
                V
              </span>
              <div className="relative text-right leading-none font-mono-tabular">
                <span
                  className="text-[22px] font-bold tracking-tight vb-lcd-dim select-none"
                  aria-hidden="true"
                >
                  88.88
                </span>
                <span
                  className={`absolute inset-0 text-[22px] font-bold text-right ${
                    settings.enabled ? 'lcd-digits vb-lcd-green' : 'font-mono-tabular text-[#475569]'
                  }`}
                >
                  {displayV.toFixed(2)}
                </span>
              </div>
              <span className="text-[10.5px] font-medium text-emerald-400/70 font-mono-tabular ml-0.5">
                V
              </span>
            </div>

            <div className="h-px bg-emerald-500/10" />

            {/* Current Line */}
            <div className="flex items-baseline justify-between gap-1">
              <span className="text-[9px] font-semibold uppercase tracking-[0.12em] text-[#64748B]">
                I
              </span>
              <div className="relative text-right leading-none font-mono-tabular">
                <span
                  className="text-[19px] font-bold tracking-tight vb-lcd-dim select-none"
                  aria-hidden="true"
                >
                  8.88
                </span>
                <span
                  className={`absolute inset-0 text-[19px] font-bold text-right ${
                    !settings.enabled
                      ? 'font-mono-tabular text-[#475569]'
                      : inCurrentLimit
                        ? 'lcd-digits vb-lcd-amber'
                        : 'lcd-digits vb-lcd-cyan'
                  }`}
                >
                  {displayA.toFixed(2)}
                </span>
              </div>
              <span
                className={`text-[10.5px] font-medium font-mono-tabular ml-0.5 ${
                  inCurrentLimit && settings.enabled ? 'text-amber-400/75' : 'text-sky-400/70'
                }`}
              >
                A
              </span>
            </div>
          </div>

          {/* Right Rotary Knobs */}
          <div className="flex flex-col gap-1.5 items-center">
            <RotaryKnob
              label="Voltage"
              value={settings.voltage}
              min={0}
              max={24}
              step={0.1}
              defaultValue={5.0}
              size="sm"
              accent="green"
              formatValue={(v) => `${v.toFixed(1)} V`}
              onChange={(voltage) => onChange({ voltage })}
            />
            <RotaryKnob
              label="Curr Limit"
              value={settings.currentLimit}
              min={0.05}
              max={5.0}
              step={0.05}
              defaultValue={1.0}
              size="sm"
              accent="cyan"
              formatValue={(v) => `${v.toFixed(2)} A`}
              onChange={(currentLimit) => onChange({ currentLimit })}
            />
          </div>
        </div>

        {/* Bottom Strip: Illuminated Power Button + Setpoint + Banana Jacks */}
        <div className="flex items-center justify-between pt-1 border-t border-black/30">
          <div className="flex items-center gap-2">
            <IlluminatedPowerButton
              active={settings.enabled}
              onToggle={() => onChange({ enabled: !settings.enabled })}
              label="Bench Power Supply Output"
              accent="green"
              size="sm"
            />
            <div className="flex flex-col leading-tight">
              <span className="text-[8.5px] font-semibold text-[#94A3B8] uppercase tracking-[0.12em]">
                Set / Lim
              </span>
              <span className="text-[10.5px] font-mono-tabular text-[#F1F5F9] font-semibold">
                {settings.voltage.toFixed(1)}
                <span className="text-[9px] font-medium text-[#94A3B8] ml-0.5">V</span>
                <span className="text-[#64748B] mx-1">·</span>
                {settings.currentLimit.toFixed(2)}
                <span className="text-[9px] font-medium text-[#94A3B8] ml-0.5">A</span>
              </span>
            </div>
          </div>

          {/* Banana Binding Posts (+ Red, - Black) */}
          <div className="flex items-center gap-2">
            <div className="flex flex-col items-center">
              <span className="text-[9px] font-bold text-red-400 leading-none mb-0.5">+</span>
              <div className="w-4 h-4 rounded-full bg-gradient-to-b from-red-500 to-red-700 border border-red-300/40 shadow-[inset_0_2px_4px_rgba(0,0,0,0.85),0_1px_2px_rgba(0,0,0,0.7)] flex items-center justify-center">
                <div className="w-1.5 h-1.5 rounded-full bg-[#090c10]" />
              </div>
            </div>
            <div className="flex flex-col items-center">
              <span className="text-[9px] font-bold text-slate-400 leading-none mb-0.5">−</span>
              <div className="w-4 h-4 rounded-full bg-gradient-to-b from-slate-600 to-slate-900 border border-slate-400/30 shadow-[inset_0_2px_4px_rgba(0,0,0,0.9),0_1px_2px_rgba(0,0,0,0.7)] flex items-center justify-center">
                <div className="w-1.5 h-1.5 rounded-full bg-[#050709]" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
