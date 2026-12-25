import { Flame, Power, RotateCcw, RotateCw, SlidersHorizontal, Trash2, X } from 'lucide-react';
import type { AcWaveform, CircuitComponent, ComponentReadout } from '../../engine';
import type { ComponentOverride } from '../../hooks/useSimulation';
import type { Point2D } from './breadboardGeometry';
import {
  computeResistorBands,
  formatCapacitance,
  formatCurrent,
  formatInductance,
  formatPower,
  formatResistance,
  formatVoltage,
} from './utils';

export interface ComponentQuickEditProps {
  component: CircuitComponent;
  readout?: ComponentReadout;
  override?: ComponentOverride;
  anchorNorm: Point2D;
  isDiyMode?: boolean;
  onUpdate: (patch: ComponentOverride) => void;
  onReset: () => void;
  onRotate?: () => void;
  onDelete?: () => void;
  onClose: () => void;
}

const RESISTOR_PRESETS = [33, 47, 100, 220, 470, 1000, 3300, 10000] as const;
const POT_TOTAL_PRESETS = [1000, 5000, 10000, 50000, 100000] as const;
const CAPACITOR_PRESETS = [0.1e-6, 1e-6, 4.7e-6, 10e-6, 100e-6, 470e-6] as const;
const INDUCTOR_PRESETS = [1e-3, 10e-3, 47e-3, 100e-3, 470e-3] as const;
const DC_VOLTAGE_PRESETS = [3.3, 5, 9, 12, 15] as const;
const ZENER_VZ_PRESETS = [3.3, 4.7, 5.1, 6.8, 9.1, 12] as const;
const LED_COLORS = ['red', 'green', 'amber', 'cyan'] as const;
const AC_WAVEFORMS: readonly { id: AcWaveform; label: string }[] = [
  { id: 'sine', label: 'Sine' },
  { id: 'square', label: 'Square' },
  { id: 'triangle', label: 'Tri' },
];
const TURNS_RATIO_PRESETS = [
  { value: 0.5, label: '2:1 (0.5)' },
  { value: 1.0, label: '1:1 (1.0)' },
  { value: 2.0, label: '1:2 (2.0)' },
] as const;

const MIN_R_LOG = Math.log10(10); // 10 Ω
const MAX_R_LOG = Math.log10(100000); // 100 kΩ

const MIN_C_LOG = Math.log10(0.1e-6); // 0.1 µF (100 nF)
const MAX_C_LOG = Math.log10(1000e-6); // 1000 µF

const MIN_L_LOG = Math.log10(100e-6); // 100 µH
const MAX_L_LOG = Math.log10(1); // 1 H

const MIN_F_LOG = Math.log10(1); // 1 Hz
const MAX_F_LOG = Math.log10(10000); // 10 kHz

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

function roundNiceInductance(henries: number): number {
  const mh = henries * 1e3;
  if (mh < 1) return Math.max(0.1, Number(mh.toFixed(1))) * 1e-3;
  if (mh < 20) return Math.round(mh) * 1e-3;
  if (mh < 200) return Math.round(mh / 5) * 5e-3;
  return Math.round(mh / 20) * 20e-3;
}

function roundNiceFreq(hz: number): number {
  if (hz < 20) return Math.round(hz);
  if (hz < 200) return Math.round(hz / 5) * 5;
  if (hz < 2000) return Math.round(hz / 25) * 25;
  return Math.round(hz / 100) * 100;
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
  isDiyMode = false,
  onUpdate,
  onReset,
  onRotate,
  onDelete,
  onClose,
}: ComponentQuickEditProps) {
  const hasOverride = !isDiyMode && override !== undefined && Object.keys(override).length > 0;

  // Position beside component, flipping left if component sits on the right side
  const preferLeft = anchorNorm.x > 0.62;
  const rawLeftPct = preferLeft
    ? Math.max(2, anchorNorm.x * 100 - 27)
    : Math.min(72, anchorNorm.x * 100 + 3.5);
  const rawTopPct = Math.min(50, Math.max(10, anchorNorm.y * 100 - 10));

  return (
    <aside
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={{
        left: `clamp(12px, ${rawLeftPct.toFixed(1)}%, calc(100% - 268px))`,
        top: `clamp(48px, ${rawTopPct.toFixed(1)}%, calc(100% - 246px))`,
      }}
      className="absolute z-30 w-[256px] rounded-lg bg-[#141c25]/95 backdrop-blur-md border border-cyan-400/35 shadow-[0_14px_36px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.14)] text-[#CBD5E1] select-none"
    >
      {/* Header */}
      <div className="px-2.5 py-1.5 border-b border-slate-700/70 flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <SlidersHorizontal size={12} className="text-cyan-300 shrink-0" />
          <span className="text-[12px] font-bold text-[#F1F5F9] font-mono-tabular truncate">
            {component.id}
          </span>
          <span className="panel-silkscreen truncate">
            {component.type.replace('_', ' ')}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {onRotate && (
            <button
              type="button"
              onClick={onRotate}
              title="Rotate 90° (R)"
              aria-label="Rotate component 90 degrees"
              className="p-1 rounded text-cyan-300 hover:bg-cyan-500/15 transition-colors cursor-pointer"
            >
              <RotateCw size={11} />
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={onDelete}
              title="Delete component (Del)"
              aria-label="Delete component"
              className="p-1 rounded text-red-300 hover:bg-red-500/15 transition-colors cursor-pointer"
            >
              <Trash2 size={11} />
            </button>
          )}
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

        {/* POTENTIOMETER LIVE WIPER & TOTAL R TUNER */}
        {component.type === 'potentiometer' && (() => {
          const posPct = Math.round(component.position * 100);
          const r1 = readout?.r1 ?? Math.max(1e-3, component.resistance * component.position);
          const r2 = readout?.r2 ?? Math.max(1e-3, component.resistance * (1 - component.position));
          return (
            <>
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[9px] uppercase tracking-[0.08em] text-[#94A3B8]">Wiper Position</div>
                  <span className="text-[15px] font-bold font-mono-tabular text-cyan-300">
                    {posPct}%
                  </span>
                </div>
                <div className="text-right font-mono-tabular">
                  <div className="text-[9px] uppercase tracking-[0.08em] text-[#94A3B8]">V_wiper</div>
                  <MetricValue
                    formatted={formatVoltage(readout?.wiperVoltage ?? 0)}
                    className="text-[13px] font-bold text-emerald-300"
                  />
                </div>
              </div>

              <div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={posPct}
                  aria-label={`Adjust ${component.id} wiper position`}
                  onChange={(e) => onUpdate({ position: Number(e.target.value) / 100 })}
                  className="vb-slider w-full"
                />
                <div className="flex justify-between text-[9px] font-mono-tabular text-[#64748B] mt-0.5">
                  <span>0% (A)</span>
                  <span>50%</span>
                  <span>100% (B)</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono-tabular bg-slate-900/75 border border-slate-800 rounded px-2 py-1">
                <div>
                  <span className="text-[#94A3B8]">R1 (A-W): </span>
                  <strong className="text-[#F1F5F9]">{formatResistance(r1)}</strong>
                </div>
                <div className="text-right">
                  <span className="text-[#94A3B8]">R2 (W-B): </span>
                  <strong className="text-[#F1F5F9]">{formatResistance(r2)}</strong>
                </div>
              </div>

              <div className="pt-1 border-t border-slate-800">
                <div className="panel-silkscreen mb-1">Total Resistance</div>
                <div className="flex flex-wrap gap-1">
                  {POT_TOTAL_PRESETS.map((val) => {
                    const active = Math.abs(component.resistance - val) < 10;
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
              </div>
            </>
          );
        })()}

        {/* CAPACITOR LIVE TUNER + ON/OFF BYPASS TOGGLE */}
        {component.type === 'capacitor' && (() => {
          const isEnabled = override?.enabled !== false;
          const logVal = Math.min(
            Math.max(Math.log10(Math.max(component.capacitance, 0.1e-6)), MIN_C_LOG),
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
            </>
          );
        })()}

        {/* INDUCTOR LIVE TUNER */}
        {component.type === 'inductor' && (() => {
          const logVal = Math.min(
            Math.max(Math.log10(Math.max(component.inductance, 100e-6)), MIN_L_LOG),
            MAX_L_LOG,
          );
          return (
            <>
              <div className="flex items-center justify-between">
                <MetricValue
                  formatted={formatInductance(component.inductance)}
                  className="text-[15px] font-bold text-amber-300"
                />
                <MetricValue
                  formatted={formatCurrent(readout?.current ?? 0)}
                  className="text-[12px] font-bold text-emerald-300"
                />
              </div>

              <div>
                <input
                  type="range"
                  min={MIN_L_LOG}
                  max={MAX_L_LOG}
                  step={0.01}
                  value={logVal}
                  aria-label={`Adjust ${component.id} inductance`}
                  onChange={(e) => {
                    const nextH = roundNiceInductance(Math.pow(10, Number(e.target.value)));
                    onUpdate({ inductance: nextH });
                  }}
                  className="vb-slider w-full"
                />
                <div className="flex justify-between text-[9px] font-mono-tabular text-[#64748B] mt-0.5">
                  <span>100 µH</span>
                  <span>10 mH</span>
                  <span>1 H</span>
                </div>
              </div>

              <div className="flex flex-wrap gap-1">
                {INDUCTOR_PRESETS.map((val) => {
                  const active = Math.abs(component.inductance - val) < 1e-4;
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => onUpdate({ inductance: val })}
                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono-tabular border cursor-pointer transition-colors ${
                        active
                          ? 'bg-amber-500/25 text-amber-200 border-amber-400/70'
                          : 'bg-slate-800/80 text-[#CBD5E1] border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      {formatInductance(val).replace(' ', '')}
                    </button>
                  );
                })}
              </div>
            </>
          );
        })()}

        {/* ZENER DIODE BREAKDOWN VOLTAGE TUNER */}
        {component.type === 'zener' && (() => {
          const vz = component.vz ?? 5.1;
          const zState = readout?.zenerState ?? 'blocking';
          return (
            <>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[9px] uppercase tracking-[0.08em] text-[#94A3B8]">Breakdown Vz</div>
                  <MetricValue
                    formatted={`${vz.toFixed(1)} V`}
                    className="text-[15px] font-bold text-cyan-300"
                  />
                </div>
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold font-mono-tabular border ${
                    zState === 'breakdown'
                      ? 'bg-cyan-950/90 text-cyan-200 border-cyan-400/70'
                      : zState === 'forward'
                        ? 'bg-emerald-950/85 text-emerald-300 border-emerald-500/60'
                        : 'bg-slate-800/90 text-slate-300 border-slate-600'
                  }`}
                >
                  {zState === 'breakdown'
                    ? 'REGULATING'
                    : zState === 'forward'
                      ? 'FORWARD (0.7V)'
                      : 'BLOCKING'}
                </span>
              </div>

              <div>
                <input
                  type="range"
                  min={2.4}
                  max={15}
                  step={0.1}
                  value={vz}
                  aria-label={`Adjust ${component.id} Zener breakdown voltage`}
                  onChange={(e) => onUpdate({ vz: Number(Number(e.target.value).toFixed(1)) })}
                  className="vb-slider w-full"
                />
                <div className="flex justify-between text-[9px] font-mono-tabular text-[#64748B] mt-0.5">
                  <span>2.4 V</span>
                  <span>5.1 V</span>
                  <span>15 V</span>
                </div>
              </div>

              <div className="flex flex-wrap gap-1">
                {ZENER_VZ_PRESETS.map((val) => {
                  const active = Math.abs(vz - val) < 0.05;
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => onUpdate({ vz: val })}
                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono-tabular border cursor-pointer transition-colors ${
                        active
                          ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/70'
                          : 'bg-slate-800/80 text-[#CBD5E1] border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      {val}V
                    </button>
                  );
                })}
              </div>

              <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-0.5 font-mono-tabular pt-1 border-t border-slate-800">
                <dt className="text-[9.5px] uppercase tracking-[0.06em] text-[#94A3B8]">Cathode–Anode</dt>
                <dd className="text-right">
                  <MetricValue
                    formatted={formatVoltage(-(readout?.voltageDrop ?? 0))}
                    className="text-[11.5px] font-bold text-cyan-300"
                  />
                </dd>
                <dt className="text-[9.5px] uppercase tracking-[0.06em] text-[#94A3B8]">Current Iz</dt>
                <dd className="text-right">
                  <MetricValue
                    formatted={formatCurrent(Math.abs(readout?.current ?? 0))}
                    className="text-[11.5px] font-bold text-emerald-300"
                  />
                </dd>
              </dl>
            </>
          );
        })()}

        {/* DC SOURCE LIVE TUNER (DIY MODE) */}
        {component.type === 'dc_source' && isDiyMode && (() => {
          const isEnabled = component.enabled !== false;
          return (
            <>
              <div className="flex items-center justify-between gap-2">
                <MetricValue
                  formatted={`${component.voltage.toFixed(1)} V`}
                  className="text-[15px] font-bold text-emerald-300"
                />
                <button
                  type="button"
                  onClick={() => onUpdate({ enabled: !isEnabled })}
                  className={`px-2 py-0.5 rounded text-[9.5px] font-bold font-mono-tabular border flex items-center gap-1 cursor-pointer ${
                    isEnabled
                      ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/60'
                      : 'bg-slate-800 text-slate-400 border-slate-600'
                  }`}
                >
                  <Power size={10} />
                  <span>{isEnabled ? 'ON' : 'OFF'}</span>
                </button>
              </div>
              <div>
                <input
                  type="range"
                  min={0}
                  max={24}
                  step={0.1}
                  value={component.voltage}
                  aria-label={`Adjust ${component.id} DC voltage`}
                  onChange={(e) => onUpdate({ voltage: Number(Number(e.target.value).toFixed(1)) })}
                  className="vb-slider w-full"
                />
                <div className="flex justify-between text-[9px] font-mono-tabular text-[#64748B] mt-0.5">
                  <span>0 V</span>
                  <span>12 V</span>
                  <span>24 V</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-1">
                {DC_VOLTAGE_PRESETS.map((val) => {
                  const active = Math.abs(component.voltage - val) < 0.05;
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => onUpdate({ voltage: val })}
                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono-tabular border cursor-pointer transition-colors ${
                        active
                          ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400/70'
                          : 'bg-slate-800/80 text-[#CBD5E1] border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      {val}V
                    </button>
                  );
                })}
              </div>
              <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-3 font-mono-tabular pt-1 border-t border-slate-800">
                <dt className="text-[9.5px] uppercase tracking-[0.06em] text-[#94A3B8]">Output I</dt>
                <dd className="text-right">
                  <MetricValue
                    formatted={formatCurrent(readout?.current ?? 0)}
                    className="text-[11.5px] font-bold text-cyan-300"
                  />
                </dd>
              </dl>
            </>
          );
        })()}

        {/* AC SOURCE LIVE TUNER (DIY MODE) */}
        {component.type === 'ac_source' && isDiyMode && (() => {
          const isEnabled = component.enabled !== false;
          const logFreq = Math.min(
            Math.max(Math.log10(Math.max(component.frequency, 1)), MIN_F_LOG),
            MAX_F_LOG,
          );
          return (
            <>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  {AC_WAVEFORMS.map((wf) => (
                    <button
                      key={wf.id}
                      type="button"
                      onClick={() => onUpdate({ waveform: wf.id })}
                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-semibold border cursor-pointer ${
                        component.waveform === wf.id
                          ? 'bg-amber-500/25 text-amber-200 border-amber-400/70'
                          : 'bg-slate-800/80 text-[#94A3B8] border-slate-700 hover:text-white'
                      }`}
                    >
                      {wf.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => onUpdate({ enabled: !isEnabled })}
                  className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold font-mono-tabular border cursor-pointer ${
                    isEnabled
                      ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/60'
                      : 'bg-slate-800 text-slate-400 border-slate-600'
                  }`}
                >
                  {isEnabled ? 'ON' : 'OFF'}
                </button>
              </div>

              <div>
                <div className="flex justify-between text-[9.5px] font-mono-tabular mb-0.5">
                  <span className="text-[#94A3B8]">Peak Amp</span>
                  <strong className="text-yellow-300">
                    {component.amplitude.toFixed(1)} Vpk ({(component.amplitude * 2).toFixed(1)} Vpp)
                  </strong>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={15}
                  step={0.5}
                  value={component.amplitude}
                  aria-label={`Adjust ${component.id} amplitude`}
                  onChange={(e) => onUpdate({ amplitude: Number(e.target.value) })}
                  className="vb-slider w-full"
                />
              </div>

              <div>
                <div className="flex justify-between text-[9.5px] font-mono-tabular mb-0.5">
                  <span className="text-[#94A3B8]">Frequency</span>
                  <strong className="text-cyan-300">
                    {component.frequency >= 1000
                      ? `${(component.frequency / 1000).toFixed(2)} kHz`
                      : `${Math.round(component.frequency)} Hz`}
                  </strong>
                </div>
                <input
                  type="range"
                  min={MIN_F_LOG}
                  max={MAX_F_LOG}
                  step={0.01}
                  value={logFreq}
                  aria-label={`Adjust ${component.id} frequency`}
                  onChange={(e) => onUpdate({ frequency: roundNiceFreq(Math.pow(10, Number(e.target.value))) })}
                  className="vb-slider w-full"
                />
              </div>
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
            <div className="pt-1.5 border-t border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="panel-silkscreen">Turns Ratio (n)</span>
                <strong className="text-[11px] font-mono-tabular text-amber-300">
                  {component.turnsRatio.toFixed(2)}
                </strong>
              </div>
              <input
                type="range"
                min={0.2}
                max={4.0}
                step={0.1}
                value={component.turnsRatio}
                aria-label={`Adjust ${component.id} turns ratio`}
                onChange={(e) => onUpdate({ turnsRatio: Number(Number(e.target.value).toFixed(2)) })}
                className="vb-slider w-full"
              />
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

        {/* NPN BJT LIVE TUNER */}
        {component.type === 'npn_bjt' && (() => {
          const beta = component.beta ?? 100;
          const vaf = component.vaf ?? 100;
          const maxPower = component.maxPower ?? 0.625;
          const region = readout?.bjtRegion ?? 'cutoff';
          const power = readout?.power ?? 0;
          const overheated = readout?.overheated === true || power > maxPower;
          return (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="panel-silkscreen">2N2222 NPN</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold font-mono-tabular uppercase border ${
                    overheated
                      ? 'bg-red-950/90 text-red-200 border-red-500/70'
                      : region === 'active'
                        ? 'bg-emerald-950/85 text-emerald-300 border-emerald-500/60'
                        : region === 'saturation'
                          ? 'bg-cyan-950/85 text-cyan-200 border-cyan-400/60'
                          : 'bg-slate-800/90 text-amber-300 border-amber-500/50'
                  }`}
                >
                  {overheated ? 'OVERHEAT' : region.replace('_', ' ')}
                </span>
              </div>

              <dl className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] font-mono-tabular bg-slate-900/75 border border-slate-800 rounded px-2 py-1">
                <div>
                  <span className="text-[#94A3B8]">V_BE </span>
                  <strong className="text-[#F1F5F9]">{(readout?.vbe ?? 0).toFixed(2)}V</strong>
                </div>
                <div className="text-right">
                  <span className="text-[#94A3B8]">V_CE </span>
                  <strong className="text-cyan-300">{(readout?.vce ?? 0).toFixed(2)}V</strong>
                </div>
                <div>
                  <span className="text-[#94A3B8]">I_C </span>
                  <strong className="text-emerald-300">{((readout?.ic ?? 0) * 1000).toFixed(2)}mA</strong>
                </div>
                <div className="text-right">
                  <span className="text-[#94A3B8]">P_D </span>
                  <strong className={overheated ? 'text-red-300' : 'text-amber-300'}>
                    {(power * 1000).toFixed(1)}mW
                  </strong>
                </div>
              </dl>

              <div className="space-y-1.5">
                <div>
                  <div className="flex justify-between text-[9.5px] font-mono-tabular mb-0.5">
                    <span className="text-[#94A3B8]">Current Gain β_F</span>
                    <strong className="text-cyan-300">{Math.round(beta)}</strong>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={400}
                    step={5}
                    value={Math.min(400, Math.max(20, beta))}
                    aria-label={`Adjust ${component.id} beta_F`}
                    onChange={(e) => onUpdate({ beta: Number(e.target.value) })}
                    className="vb-slider w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[9.5px] font-mono-tabular mb-0.5">
                    <span className="text-[#94A3B8]">Early Voltage V_A</span>
                    <strong className="text-amber-300">{Math.round(vaf)} V</strong>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={200}
                    step={5}
                    value={Math.min(200, Math.max(20, vaf))}
                    aria-label={`Adjust ${component.id} Early voltage`}
                    onChange={(e) => onUpdate({ vaf: Number(e.target.value) })}
                    className="vb-slider w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[9.5px] font-mono-tabular mb-0.5">
                    <span className="text-[#94A3B8]">Max Power</span>
                    <strong className={overheated ? 'text-red-300' : 'text-[#F1F5F9]'}>
                      {maxPower.toFixed(2)} W
                    </strong>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={2.0}
                    step={0.05}
                    value={Math.min(2.0, Math.max(0.1, maxPower))}
                    aria-label={`Adjust ${component.id} max power`}
                    onChange={(e) => onUpdate({ maxPower: Number(Number(e.target.value).toFixed(2)) })}
                    className="vb-slider w-full"
                  />
                </div>
              </div>
              {overheated && (
                <div className="px-2 py-1 rounded bg-red-950/85 border border-red-500/60 text-red-200 font-semibold font-mono-tabular text-[9.5px] flex items-center gap-1">
                  <Flame size={11} className="text-red-400 animate-pulse" />
                  <span>OVERHEAT ({formatPower(power)} / {maxPower.toFixed(2)} W)</span>
                </div>
              )}
            </>
          );
        })()}

        {/* N-MOSFET LIVE TUNER */}
        {component.type === 'nmos' && (() => {
          const vth = component.vth ?? 2.0;
          const kpMa = (component.kp ?? 0.02) * 1000;
          const lambda = component.lambda ?? 0.02;
          const maxPower = component.maxPower ?? 1.0;
          const region = readout?.mosfetRegion ?? 'cutoff';
          const power = readout?.power ?? 0;
          const overheated = readout?.overheated === true || power > maxPower;
          return (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="panel-silkscreen">2N7000 NMOS</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold font-mono-tabular uppercase border ${
                    overheated
                      ? 'bg-red-950/90 text-red-200 border-red-500/70'
                      : region === 'saturation'
                        ? 'bg-emerald-950/85 text-emerald-300 border-emerald-500/60'
                        : region === 'triode'
                          ? 'bg-cyan-950/85 text-cyan-200 border-cyan-400/60'
                          : 'bg-slate-800/90 text-amber-300 border-amber-500/50'
                  }`}
                >
                  {overheated ? 'OVERHEAT' : region}
                </span>
              </div>

              <dl className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] font-mono-tabular bg-slate-900/75 border border-slate-800 rounded px-2 py-1">
                <div>
                  <span className="text-[#94A3B8]">V_GS </span>
                  <strong className="text-amber-300">{(readout?.vgs ?? 0).toFixed(2)}V</strong>
                </div>
                <div className="text-right">
                  <span className="text-[#94A3B8]">V_DS </span>
                  <strong className="text-cyan-300">{(readout?.vds ?? 0).toFixed(2)}V</strong>
                </div>
                <div>
                  <span className="text-[#94A3B8]">I_D </span>
                  <strong className="text-emerald-300">{((readout?.id ?? 0) * 1000).toFixed(2)}mA</strong>
                </div>
                <div className="text-right">
                  <span className="text-[#94A3B8]">P_D </span>
                  <strong className={overheated ? 'text-red-300' : 'text-[#F1F5F9]'}>
                    {(power * 1000).toFixed(1)}mW
                  </strong>
                </div>
              </dl>

              <div className="space-y-1.5">
                <div>
                  <div className="flex justify-between text-[9.5px] font-mono-tabular mb-0.5">
                    <span className="text-[#94A3B8]">Threshold V_TH</span>
                    <strong className="text-amber-300">{vth.toFixed(1)} V</strong>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={4.0}
                    step={0.1}
                    value={Math.min(4.0, Math.max(0.5, vth))}
                    aria-label={`Adjust ${component.id} threshold voltage`}
                    onChange={(e) => onUpdate({ vth: Number(Number(e.target.value).toFixed(1)) })}
                    className="vb-slider w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[9.5px] font-mono-tabular mb-0.5">
                    <span className="text-[#94A3B8]">Transconduct. K_n</span>
                    <strong className="text-cyan-300">{kpMa.toFixed(0)} mA/V²</strong>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={100}
                    step={5}
                    value={Math.min(100, Math.max(5, kpMa))}
                    aria-label={`Adjust ${component.id} transconductance`}
                    onChange={(e) => onUpdate({ kp: Number((Number(e.target.value) / 1000).toFixed(4)) })}
                    className="vb-slider w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[9.5px] font-mono-tabular mb-0.5">
                    <span className="text-[#94A3B8]">Channel Mod. λ</span>
                    <strong className="text-violet-300">{lambda.toFixed(3)} V⁻¹</strong>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.1}
                    step={0.005}
                    value={Math.min(0.1, Math.max(0, lambda))}
                    aria-label={`Adjust ${component.id} lambda`}
                    onChange={(e) => onUpdate({ lambda: Number(Number(e.target.value).toFixed(3)) })}
                    className="vb-slider w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[9.5px] font-mono-tabular mb-0.5">
                    <span className="text-[#94A3B8]">Max Power</span>
                    <strong className={overheated ? 'text-red-300' : 'text-[#F1F5F9]'}>
                      {maxPower.toFixed(2)} W
                    </strong>
                  </div>
                  <input
                    type="range"
                    min={0.25}
                    max={3.0}
                    step={0.05}
                    value={Math.min(3.0, Math.max(0.25, maxPower))}
                    aria-label={`Adjust ${component.id} max power`}
                    onChange={(e) => onUpdate({ maxPower: Number(Number(e.target.value).toFixed(2)) })}
                    className="vb-slider w-full"
                  />
                </div>
              </div>
              {overheated && (
                <div className="px-2 py-1 rounded bg-red-950/85 border border-red-500/60 text-red-200 font-semibold font-mono-tabular text-[9.5px] flex items-center gap-1">
                  <Flame size={11} className="text-red-400 animate-pulse" />
                  <span>OVERHEAT ({formatPower(power)} / {maxPower.toFixed(2)} W)</span>
                </div>
              )}
            </>
          );
        })()}

        {/* DIODE / LED / OPAMP / RELAY / MOTOR / PRESET SOURCE / GROUND INSPECTOR */}
        {component.type !== 'resistor' &&
          component.type !== 'potentiometer' &&
          component.type !== 'capacitor' &&
          component.type !== 'inductor' &&
          component.type !== 'zener' &&
          component.type !== 'switch' &&
          component.type !== 'transformer' &&
          component.type !== 'npn_bjt' &&
          component.type !== 'nmos' &&
          !(isDiyMode && (component.type === 'dc_source' || component.type === 'ac_source')) && (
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
              <div className="pt-1.5 border-t border-slate-800 space-y-1.5 text-[10px] text-[#94A3B8] leading-snug">
                {isDiyMode && (
                  <div className="flex items-center justify-between gap-1">
                    <span className="panel-silkscreen">LED Color</span>
                    <div className="flex gap-1">
                      {LED_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => onUpdate({ color: c })}
                          className={`px-1.5 py-0.5 rounded text-[9px] capitalize border cursor-pointer ${
                            (component.color ?? 'red') === c
                              ? 'bg-cyan-500/20 text-white border-cyan-400/70'
                              : 'bg-slate-800/80 text-slate-400 border-slate-700'
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div>
                  Max safe current:{' '}
                  <strong className="text-[#F1F5F9] font-mono-tabular">
                    {((component.maxCurrent ?? 0.02) * 1000).toFixed(0)} mA
                  </strong>
                  .
                  {readout?.burnedOut && (
                    <span className="mt-1 block px-1.5 py-0.5 rounded bg-red-950/85 border border-red-500/60 text-red-200 font-semibold font-mono-tabular text-[9.5px]">
                      LED_OVERCURRENT — Raise series R or lower voltage.
                    </span>
                  )}
                </div>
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
