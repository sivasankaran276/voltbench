import { Flame, Power, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import type { CircuitComponent, ComponentReadout } from '../../engine';
import type { ComponentOverride } from '../../hooks/useSimulation';
import type { Point2D } from './breadboardGeometry';
import {
  computeResistorBands,
  formatCapacitance,
  formatCurrent,
  formatPower,
  formatResistance,
  formatVoltage,
} from './utils';

export interface ComponentQuickEditProps {
  component: CircuitComponent;
  readout?: ComponentReadout;
  override?: ComponentOverride;
  anchorNorm: Point2D;
  onUpdate: (patch: ComponentOverride) => void;
  onReset: () => void;
  onClose: () => void;
}

const RESISTOR_PRESETS = [33, 47, 100, 220, 470, 1000, 3300, 10000] as const;
const CAPACITOR_PRESETS = [0.1e-6, 1e-6, 4.7e-6, 10e-6, 100e-6, 470e-6] as const;
const TURNS_RATIO_PRESETS = [
  { value: 0.5, label: '2:1 (0.5)' },
  { value: 1.0, label: '1:1 (1.0)' },
  { value: 2.0, label: '1:2 (2.0)' },
] as const;

const MIN_R_LOG = Math.log10(10); // 10 Ω
const MAX_R_LOG = Math.log10(100000); // 100 kΩ

const MIN_C_LOG = Math.log10(0.1e-6); // 0.1 µF (100 nF)
const MAX_C_LOG = Math.log10(1000e-6); // 1000 µF

function roundNiceResistance(val: number): number {
  if (val < 100) return Math.round(val);
  if (val < 1000) return Math.round(val / 10) * 10;
  if (val < 10000) return Math.round(val / 100) * 100;
  return Math.round(val / 500) * 500;
}

function roundNiceCapacitance(farads: number): number {
  const uf = farads * 1e6;
  if (uf < 1) return Math.max(0.1, Number(uf.toFixed(1))) * 1e-6;
  const roundedUf = uf < 20 ? Math.round(uf) : uf < 200 ? Math.round(uf / 5) * 5 : Math.round(uf / 20) * 20;
  return Math.max(0.1, roundedUf) * 1e-6;
}

export function ComponentQuickEdit({
  component,
  readout,
  override,
  anchorNorm,
  onUpdate,
  onReset,
  onClose,
}: ComponentQuickEditProps) {
  const hasOverride = override !== undefined && Object.keys(override).length > 0;

  // Position beside component, flipping left if component sits on the right side
  const preferLeft = anchorNorm.x > 0.62;
  const rawLeftPct = preferLeft
    ? Math.max(2, anchorNorm.x * 100 - 27)
    : Math.min(72, anchorNorm.x * 100 + 3.5);
  const rawTopPct = Math.min(54, Math.max(10, anchorNorm.y * 100 - 10));

  return (
    <aside
      onClick={(e) => e.stopPropagation()}
      style={{
        left: `clamp(12px, ${rawLeftPct.toFixed(1)}%, calc(100% - 258px))`,
        top: `clamp(48px, ${rawTopPct.toFixed(1)}%, calc(100% - 216px))`,
      }}
      className="absolute z-30 w-[246px] rounded-lg bg-[#141c25]/94 backdrop-blur-md border border-cyan-400/35 shadow-[0_14px_36px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.14)] text-slate-200 select-none"
    >
      {/* Header */}
      <div className="px-3 py-2 border-b border-slate-700/70 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <SlidersHorizontal size={12} className="text-cyan-300 shrink-0" />
          <span className="text-[11.5px] font-bold text-slate-100 vb-mono truncate">
            {component.id}
          </span>
          <span className="text-[9.5px] uppercase tracking-wider text-slate-400 truncate">
            {component.type.replace('_', ' ')}
          </span>
        </div>
        <div className="flex items-center gap-1">
          {hasOverride && (
            <button
              type="button"
              onClick={onReset}
              title="Reset to lab default"
              className="p-1 rounded text-amber-300 hover:bg-amber-500/15 transition-colors cursor-pointer"
            >
              <RotateCcw size={11} />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            title="Close quick-edit"
            className="p-0.5 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-700/60 transition-colors cursor-pointer"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      <div className="p-3 space-y-2.5">
        {/* RESISTOR LIVE TUNER */}
        {component.type === 'resistor' && (() => {
          const bands = computeResistorBands(component.resistance);
          const logVal = Math.min(
            Math.max(Math.log10(Math.max(component.resistance, 10)), MIN_R_LOG),
            MAX_R_LOG,
          );
          const power = readout?.power ?? 0;
          const rated = component.ratedPower ?? 0.25;
          const overheated = readout?.overheated === true || power > rated;

          return (
            <>
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-cyan-300 vb-mono">
                  {formatResistance(component.resistance)}
                </span>
                {/* Live 4-band color preview */}
                <div
                  className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#d9b37c]/90 border border-amber-900/50"
                  title={bands.map((b) => b.name).join(' · ')}
                >
                  {bands.map((b, i) => (
                    <span
                      key={i}
                      style={{ backgroundColor: b.hex }}
                      className="w-2 h-3.5 rounded-[1px] border border-black/30"
                    />
                  ))}
                </div>
              </div>

              <div>
                <input
                  type="range"
                  min={MIN_R_LOG}
                  max={MAX_R_LOG}
                  step={0.01}
                  value={logVal}
                  aria-label={`Adjust ${component.id} resistance`}
                  onChange={(e) => {
                    const nextOhms = roundNiceResistance(Math.pow(10, Number(e.target.value)));
                    onUpdate({ resistance: nextOhms });
                  }}
                  className="vb-slider w-full"
                />
                <div className="flex justify-between text-[9px] vb-mono text-slate-500 mt-0.5">
                  <span>10 Ω</span>
                  <span>1 kΩ</span>
                  <span>100 kΩ</span>
                </div>
              </div>

              {/* Quick standard value chips */}
              <div className="flex flex-wrap gap-1">
                {RESISTOR_PRESETS.map((val) => {
                  const active = Math.abs(component.resistance - val) < 1;
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => onUpdate({ resistance: val })}
                      className={`px-1.5 py-0.5 rounded text-[9.5px] vb-mono border cursor-pointer transition-colors ${
                        active
                          ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/70'
                          : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      {formatResistance(val).replace(' ', '')}
                    </button>
                  );
                })}
              </div>

              {/* Live Thermal / Power Status */}
              <div
                className={`rounded px-2 py-1.5 text-[10.5px] vb-mono border flex items-center justify-between ${
                  overheated
                    ? 'bg-red-950/75 text-red-200 border-red-500/60'
                    : 'bg-slate-900/75 text-slate-300 border-slate-800'
                }`}
              >
                <span className="flex items-center gap-1">
                  {overheated && <Flame size={11} className="text-red-400 animate-pulse" />}
                  <span>Power</span>
                </span>
                <span className="font-bold">
                  {formatPower(power)} / {rated.toFixed(2)}W
                </span>
              </div>
            </>
          );
        })()}

        {/* CAPACITOR LIVE TUNER + ON/OFF BYPASS TOGGLE */}
        {component.type === 'capacitor' && (() => {
          const isEnabled = override?.enabled !== false;
          const logVal = Math.min(
            Math.max(Math.log10(Math.max(component.capacitance, 1e-6)), MIN_C_LOG),
            MAX_C_LOG,
          );

          return (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-cyan-300 vb-mono">
                  {formatCapacitance(component.capacitance)}
                </span>
                <button
                  type="button"
                  onClick={() => onUpdate({ enabled: !isEnabled })}
                  className={`px-2 py-1 rounded text-[10px] font-bold vb-mono border flex items-center gap-1 cursor-pointer transition-all ${
                    isEnabled
                      ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/60 shadow-[0_0_10px_rgba(16,185,129,0.2)]'
                      : 'bg-amber-950/80 text-amber-300 border-amber-500/60'
                  }`}
                >
                  <Power size={10} />
                  <span>{isEnabled ? 'IN CIRCUIT' : 'BYPASSED'}</span>
                </button>
              </div>

              <div className={isEnabled ? '' : 'opacity-45 pointer-events-none'}>
                <input
                  type="range"
                  min={MIN_C_LOG}
                  max={MAX_C_LOG}
                  step={0.01}
                  value={logVal}
                  aria-label={`Adjust ${component.id} capacitance`}
                  onChange={(e) => {
                    const nextF = roundNiceCapacitance(Math.pow(10, Number(e.target.value)));
                    onUpdate({ capacitance: nextF });
                  }}
                  className="vb-slider w-full"
                />
                <div className="flex justify-between text-[9px] vb-mono text-slate-500 mt-0.5">
                  <span>100 nF</span>
                  <span>10 µF</span>
                  <span>1000 µF</span>
                </div>
              </div>

              <div className={`flex flex-wrap gap-1 ${isEnabled ? '' : 'opacity-45 pointer-events-none'}`}>
                {CAPACITOR_PRESETS.map((val) => {
                  const active = Math.abs(component.capacitance - val) < 1e-7;
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => onUpdate({ capacitance: val })}
                      className={`px-1.5 py-0.5 rounded text-[9.5px] vb-mono border cursor-pointer transition-colors ${
                        active
                          ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/70'
                          : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      {formatCapacitance(val).replace(' ', '')}
                    </button>
                  );
                })}
              </div>

              <p className="text-[10px] text-slate-400 leading-snug">
                Toggle <strong className="text-slate-200">{component.id}</strong> off to compare unfiltered vs. RC-smoothed ripple live on the DSO.
              </p>
            </>
          );
        })()}

        {/* SPST SWITCH LIVE TOGGLE */}
        {component.type === 'switch' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">Contact State</span>
              <button
                type="button"
                onClick={() => onUpdate({ closed: !component.closed })}
                className={`px-2.5 py-1 rounded text-[10.5px] font-bold vb-mono border flex items-center gap-1 cursor-pointer transition-all ${
                  component.closed
                    ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/60'
                    : 'bg-amber-950/80 text-amber-300 border-amber-500/60'
                }`}
              >
                <Power size={11} />
                <span>{component.closed ? 'CLOSED (ON)' : 'OPEN (OFF)'}</span>
              </button>
            </div>
            <div className="flex justify-between text-[11px] vb-mono">
              <span className="text-slate-400">Branch Current</span>
              <span className="text-emerald-300 font-semibold">
                {formatCurrent(readout?.current ?? 0)}
              </span>
            </div>
          </div>
        )}

        {/* TRANSFORMER TURNS RATIO LIVE TUNER */}
        {component.type === 'transformer' && (
          <div className="space-y-2">
            <div className="flex justify-between text-[11px] vb-mono">
              <span className="text-slate-400">Primary Vp</span>
              <span className="text-yellow-300 font-semibold">
                {formatVoltage(readout?.primaryVoltage ?? 0)}
              </span>
            </div>
            <div className="flex justify-between text-[11px] vb-mono">
              <span className="text-slate-400">Secondary Vs</span>
              <span className="text-cyan-300 font-semibold">
                {formatVoltage(readout?.secondaryVoltage ?? 0)}
              </span>
            </div>
            <div className="pt-1 border-t border-slate-800">
              <div className="text-[10px] text-slate-400 mb-1">Turns Ratio (n = Ns/Np)</div>
              <div className="flex gap-1">
                {TURNS_RATIO_PRESETS.map((opt) => {
                  const active = Math.abs(component.turnsRatio - opt.value) < 0.02;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onUpdate({ turnsRatio: opt.value })}
                      className={`flex-1 px-1.5 py-1 rounded text-[9.5px] vb-mono border cursor-pointer transition-colors ${
                        active
                          ? 'bg-amber-500/25 text-amber-200 border-amber-400/70'
                          : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* DIODE / LED / OPAMP / RELAY / MOTOR / SOURCE INSPECTOR */}
        {component.type !== 'resistor' &&
          component.type !== 'capacitor' &&
          component.type !== 'switch' &&
          component.type !== 'transformer' && (
          <div className="space-y-1.5 text-[11px] vb-mono">
            {component.type === 'relay' ? (
              <>
                <div className="flex justify-between">
                  <span className="text-slate-400">Coil Current</span>
                  <span className="text-emerald-300 font-semibold">
                    {formatCurrent(readout?.coilCurrent ?? 0)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Armature</span>
                  <span className={readout?.energized ? 'text-emerald-300 font-bold' : 'text-amber-300 font-bold'}>
                    {readout?.energized ? 'ENERGIZED (NO)' : 'RELEASED (NC)'}
                  </span>
                </div>
                <div className="pt-1 border-t border-slate-800 text-[10px] text-slate-400 font-sans">
                  Pull-in ≥ 30 mA · Drop-out ≤ 15 mA (hysteresis).
                </div>
              </>
            ) : component.type === 'dc_motor' ? (
              <>
                <div className="flex justify-between">
                  <span className="text-slate-400">Shaft Speed</span>
                  <span className="text-cyan-300 font-bold">
                    {Math.round(readout?.rpm ?? 0)} RPM
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Back-EMF Eb</span>
                  <span className="text-amber-300 font-semibold">
                    {formatVoltage(readout?.backEmf ?? 0)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Armature Ia</span>
                  <span className="text-emerald-300 font-semibold">
                    {formatCurrent(readout?.current ?? 0)}
                  </span>
                </div>
              </>
            ) : (
              <>
                <div className="flex justify-between">
                  <span className="text-slate-400">Voltage Drop</span>
                  <span className="text-cyan-300 font-semibold">
                    {formatVoltage(readout?.voltageDrop ?? 0)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Current</span>
                  <span className="text-emerald-300 font-semibold">
                    {formatCurrent(readout?.current ?? 0)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Power</span>
                  <span className="text-amber-300 font-semibold">
                    {formatPower(readout?.power ?? 0)}
                  </span>
                </div>
              </>
            )}
            {component.type === 'led' && (
              <div className="pt-1 border-t border-slate-800 text-[10px] text-slate-400 font-sans">
                Max safe current: <strong className="text-slate-200">{((component.maxCurrent ?? 0.02) * 1000).toFixed(0)} mA</strong>.
                {readout?.burnedOut && (
                  <span className="text-red-300 block mt-0.5 font-semibold">
                    LED_OVERCURRENT! Raise R1 or lower PSU voltage.
                  </span>
                )}
              </div>
            )}
            {component.type === 'opamp' && (
              <div className="pt-1 border-t border-slate-800 text-[10px] text-slate-400 font-sans">
                Supply rails: <strong className="text-slate-200">±{(component.vSatPos ?? 12).toFixed(1)} V</strong> ·
                Region: <strong className={readout?.clipping ? 'text-amber-300' : 'text-emerald-300'}>
                  {readout?.opAmpRegion ?? 'linear'}
                </strong>
              </div>
            )}
            {(component.type === 'ac_source' || component.type === 'dc_source') && (
              <div className="pt-1 border-t border-slate-800 text-[10px] text-slate-400 font-sans">
                Use the rotary knobs on the Left Equipment Rack to adjust voltage, amplitude, and frequency live.
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
