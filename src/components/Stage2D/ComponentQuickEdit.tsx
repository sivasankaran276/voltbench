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

function splitValueUnit(formatted: string): { value: string; unit: string } {
  const clean = formatted.replace(/^-/, '−');
  const idx = clean.indexOf(' ');
  if (idx === -1) return { value: clean, unit: '' };
  return { value: clean.slice(0, idx), unit: clean.slice(idx + 1) };
}

function MetricValue({ formatted, className }: { formatted: string; className: string }) {
  const { value, unit } = splitValueUnit(formatted);
  return (
    <span className="font-mono-tabular inline-flex items-baseline">
      <strong className={className}>{value}</strong>
      {unit && <span className="text-[9.5px] font-medium text-[#94A3B8] ml-0.5">{unit}</span>}
    </span>
  );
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
      className="absolute z-30 w-[246px] rounded-lg bg-[#141c25]/94 backdrop-blur-md border border-cyan-400/35 shadow-[0_14px_36px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.14)] text-[#CBD5E1] select-none"
    >
      {/* Header */}
      <div className="px-2.5 py-1.5 border-b border-slate-700/70 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <SlidersHorizontal size={12} className="text-cyan-300 shrink-0" />
          <span className="text-[12px] font-bold text-[#F1F5F9] font-mono-tabular truncate">
            {component.id}
          </span>
          <span className="panel-silkscreen truncate">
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
            className="p-0.5 rounded text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-slate-700/60 transition-colors cursor-pointer"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      <div className="p-2.5 space-y-2">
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
                <MetricValue
                  formatted={formatResistance(component.resistance)}
                  className="text-[15px] font-bold text-cyan-300"
                />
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
                <div className="flex justify-between text-[9px] font-mono-tabular text-[#64748B] mt-0.5">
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
                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono-tabular border cursor-pointer transition-colors ${
                        active
                          ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/70'
                          : 'bg-slate-800/80 text-[#CBD5E1] border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      {formatResistance(val).replace(' ', '')}
                    </button>
                  );
                })}
              </div>

              {/* Live Thermal / Power Status */}
              <div
                className={`rounded px-2 py-1.5 font-mono-tabular border grid grid-cols-[auto_1fr] items-baseline gap-2 ${
                  overheated
                    ? 'bg-red-950/80 text-red-100 border-red-500/65'
                    : 'bg-slate-900/75 text-[#CBD5E1] border-slate-800'
                }`}
              >
                <span className="flex items-center gap-1 text-[10px] uppercase tracking-[0.06em] text-[#94A3B8]">
                  {overheated && <Flame size={11} className="text-red-400 animate-pulse" />}
                  <span className={overheated ? 'text-red-200 font-semibold' : ''}>Power</span>
                </span>
                <span className="text-right text-[11px]">
                  <MetricValue
                    formatted={formatPower(power)}
                    className={`font-bold ${overheated ? 'text-red-200' : 'text-[#F1F5F9]'}`}
                  />
                  <span className="text-[#64748B] mx-1">/</span>
                  <span className="text-[10px] text-[#94A3B8]">{rated.toFixed(2)} W</span>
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
                <MetricValue
                  formatted={formatCapacitance(component.capacitance)}
                  className="text-[15px] font-bold text-cyan-300"
                />
                <button
                  type="button"
                  onClick={() => onUpdate({ enabled: !isEnabled })}
                  className={`px-2 py-1 rounded text-[9.5px] font-bold font-mono-tabular border flex items-center gap-1 cursor-pointer transition-all ${
                    isEnabled
                      ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/60 shadow-[0_0_10px_rgba(16,185,129,0.2)]'
                      : 'bg-amber-950/85 text-amber-200 border-amber-500/65'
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
                <div className="flex justify-between text-[9px] font-mono-tabular text-[#64748B] mt-0.5">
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
                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono-tabular border cursor-pointer transition-colors ${
                        active
                          ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/70'
                          : 'bg-slate-800/80 text-[#CBD5E1] border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      {formatCapacitance(val).replace(' ', '')}
                    </button>
                  );
                })}
              </div>

              <p className="text-[10.5px] text-[#94A3B8] leading-snug">
                Toggle <strong className="text-[#F1F5F9] font-mono-tabular">{component.id}</strong> off to compare unfiltered vs. RC-smoothed ripple live on the DSO.
              </p>
            </>
          );
        })()}

        {/* SPST SWITCH LIVE TOGGLE */}
        {component.type === 'switch' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="panel-silkscreen">Contact</span>
              <button
                type="button"
                onClick={() => onUpdate({ closed: !component.closed })}
                className={`px-2 py-1 rounded text-[10px] font-bold font-mono-tabular border flex items-center gap-1 cursor-pointer transition-all ${
                  component.closed
                    ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/60'
                    : 'bg-amber-950/85 text-amber-200 border-amber-500/65'
                }`}
              >
                <Power size={11} />
                <span>{component.closed ? 'CLOSED (ON)' : 'OPEN (OFF)'}</span>
              </button>
            </div>
            <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-3 font-mono-tabular">
              <dt className="text-[10px] uppercase tracking-[0.06em] text-[#94A3B8]">Current</dt>
              <dd className="text-right">
                <MetricValue
                  formatted={formatCurrent(readout?.current ?? 0)}
                  className="text-[12px] font-bold text-emerald-300"
                />
              </dd>
            </dl>
          </div>
        )}

        {/* TRANSFORMER TURNS RATIO LIVE TUNER */}
        {component.type === 'transformer' && (
          <div className="space-y-2">
            <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-1 font-mono-tabular">
              <dt className="text-[10px] uppercase tracking-[0.06em] text-[#94A3B8]">Primary Vp</dt>
              <dd className="text-right">
                <MetricValue
                  formatted={formatVoltage(readout?.primaryVoltage ?? 0)}
                  className="text-[12px] font-bold text-yellow-300"
                />
              </dd>
              <dt className="text-[10px] uppercase tracking-[0.06em] text-[#94A3B8]">Secondary Vs</dt>
              <dd className="text-right">
                <MetricValue
                  formatted={formatVoltage(readout?.secondaryVoltage ?? 0)}
                  className="text-[12px] font-bold text-cyan-300"
                />
              </dd>
            </dl>
            <div className="pt-1.5 border-t border-slate-800">
              <div className="panel-silkscreen mb-1.5">Turns Ratio (n = Ns/Np)</div>
              <div className="flex gap-1">
                {TURNS_RATIO_PRESETS.map((opt) => {
                  const active = Math.abs(component.turnsRatio - opt.value) < 0.02;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onUpdate({ turnsRatio: opt.value })}
                      className={`flex-1 px-1.5 py-1 rounded text-[9.5px] font-mono-tabular border cursor-pointer transition-colors ${
                        active
                          ? 'bg-amber-500/25 text-amber-200 border-amber-400/70'
                          : 'bg-slate-800/80 text-[#CBD5E1] border-slate-700 hover:border-slate-500'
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
          <div className="space-y-1.5">
            {component.type === 'relay' ? (
              <>
                <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-1 font-mono-tabular">
                  <dt className="text-[10px] uppercase tracking-[0.06em] text-[#94A3B8]">Coil I</dt>
                  <dd className="text-right">
                    <MetricValue
                      formatted={formatCurrent(readout?.coilCurrent ?? 0)}
                      className="text-[12px] font-bold text-emerald-300"
                    />
                  </dd>
                  <dt className="text-[10px] uppercase tracking-[0.06em] text-[#94A3B8]">Armature</dt>
                  <dd
                    className={`text-right text-[11px] font-bold ${
                      readout?.energized ? 'text-emerald-300' : 'text-amber-300'
                    }`}
                  >
                    {readout?.energized ? 'ENERGIZED (NO)' : 'RELEASED (NC)'}
                  </dd>
                </dl>
                <div className="pt-1.5 border-t border-slate-800 text-[10px] text-[#94A3B8]">
                  Pull-in ≥ 30 mA · Drop-out ≤ 15 mA (hysteresis).
                </div>
              </>
            ) : component.type === 'dc_motor' ? (
              <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-1 font-mono-tabular">
                <dt className="text-[10px] uppercase tracking-[0.06em] text-[#94A3B8]">Shaft Speed</dt>
                <dd className="text-right">
                  <strong className="text-[12.5px] font-bold text-cyan-300">
                    {Math.round(readout?.rpm ?? 0)}
                  </strong>
                  <span className="text-[9.5px] font-medium text-[#94A3B8] ml-0.5">RPM</span>
                </dd>
                <dt className="text-[10px] uppercase tracking-[0.06em] text-[#94A3B8]">Back-EMF Eb</dt>
                <dd className="text-right">
                  <MetricValue
                    formatted={formatVoltage(readout?.backEmf ?? 0)}
                    className="text-[12px] font-bold text-amber-300"
                  />
                </dd>
                <dt className="text-[10px] uppercase tracking-[0.06em] text-[#94A3B8]">Armature Ia</dt>
                <dd className="text-right">
                  <MetricValue
                    formatted={formatCurrent(readout?.current ?? 0)}
                    className="text-[12px] font-bold text-emerald-300"
                  />
                </dd>
              </dl>
            ) : (
              <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-1 font-mono-tabular">
                <dt className="text-[10px] uppercase tracking-[0.06em] text-[#94A3B8]">Voltage</dt>
                <dd className="text-right">
                  <MetricValue
                    formatted={formatVoltage(readout?.voltageDrop ?? 0)}
                    className="text-[12px] font-bold text-cyan-300"
                  />
                </dd>
                <dt className="text-[10px] uppercase tracking-[0.06em] text-[#94A3B8]">Current</dt>
                <dd className="text-right">
                  <MetricValue
                    formatted={formatCurrent(readout?.current ?? 0)}
                    className="text-[12px] font-bold text-emerald-300"
                  />
                </dd>
                <dt className="text-[10px] uppercase tracking-[0.06em] text-[#94A3B8]">Power</dt>
                <dd className="text-right">
                  <MetricValue
                    formatted={formatPower(readout?.power ?? 0)}
                    className="text-[12px] font-bold text-amber-300"
                  />
                </dd>
              </dl>
            )}
            {component.type === 'led' && (
              <div className="pt-1.5 border-t border-slate-800 text-[10px] text-[#94A3B8] leading-snug">
                Max safe current:{' '}
                <strong className="text-[#F1F5F9] font-mono-tabular">
                  {((component.maxCurrent ?? 0.02) * 1000).toFixed(0)} mA
                </strong>
                .
                {readout?.burnedOut && (
                  <span className="mt-1 block px-1.5 py-0.5 rounded bg-red-950/85 border border-red-500/60 text-red-200 font-semibold font-mono-tabular text-[9.5px]">
                    LED_OVERCURRENT — Raise R1 or lower PSU voltage.
                  </span>
                )}
              </div>
            )}
            {component.type === 'opamp' && (
              <div className="pt-1.5 border-t border-slate-800 text-[10px] text-[#94A3B8]">
                Supply rails:{' '}
                <strong className="text-[#F1F5F9] font-mono-tabular">
                  ±{(component.vSatPos ?? 12).toFixed(1)} V
                </strong>{' '}
                · Region:{' '}
                <strong
                  className={`font-mono-tabular ${
                    readout?.clipping ? 'text-amber-300' : 'text-emerald-300'
                  }`}
                >
                  {readout?.opAmpRegion ?? 'linear'}
                </strong>
              </div>
            )}
            {(component.type === 'ac_source' || component.type === 'dc_source') && (
              <div className="pt-1.5 border-t border-slate-800 text-[10px] text-[#94A3B8] leading-snug">
                Use the rotary knobs on the Left Equipment Rack to adjust voltage, amplitude, and frequency live.
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
