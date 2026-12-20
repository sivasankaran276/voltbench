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
        <span className="text-[11px] font-semibold tracking-wide text-slate-200">
          Bench Power Supply
        </span>
        <span
          className={`text-[9px] font-bold px-1.5 py-0.5 rounded vb-mono tracking-wider ${
            !settings.enabled
              ? 'bg-slate-800 text-slate-400 border border-slate-700'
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
          <div className="vb-lcd rounded-md px-2.5 py-2 flex flex-col justify-between gap-1">
            {/* Voltage Line */}
            <div className="flex items-baseline justify-between">
              <span className="text-[9px] uppercase tracking-wider text-slate-500">V</span>
              <div className="relative text-right leading-none">
                <span className="text-[21px] font-bold tracking-tight vb-lcd-dim select-none" aria-hidden="true">
                  88.88
                </span>
                <span
                  className={`absolute inset-0 text-[21px] font-bold tracking-tight text-right ${
                    settings.enabled ? 'vb-lcd-green' : 'text-slate-600'
                  }`}
                >
                  {displayV.toFixed(2)}
                </span>
              </div>
              <span className="text-[11px] font-semibold text-emerald-400/80 ml-1">V</span>
            </div>

            <div className="h-px bg-emerald-500/10" />

            {/* Current Line */}
            <div className="flex items-baseline justify-between">
              <span className="text-[9px] uppercase tracking-wider text-slate-500">I</span>
              <div className="relative text-right leading-none">
                <span className="text-[19px] font-bold tracking-tight vb-lcd-dim select-none" aria-hidden="true">
                  8.88
                </span>
                <span
                  className={`absolute inset-0 text-[19px] font-bold tracking-tight text-right ${
                    !settings.enabled
                      ? 'text-slate-600'
                      : inCurrentLimit
                        ? 'text-amber-400'
                        : 'vb-lcd-cyan'
                  }`}
                >
                  {displayA.toFixed(2)}
                </span>
              </div>
              <span className="text-[11px] font-semibold text-sky-400/80 ml-1">A</span>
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
              <span className="text-[9px] text-slate-400 uppercase tracking-wider">Set / Lim</span>
              <span className="text-[10px] vb-mono text-slate-200">
                {settings.voltage.toFixed(1)}V · {settings.currentLimit.toFixed(2)}A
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
