import { AlertTriangle, Cpu, Gauge, Power, SlidersHorizontal, Thermometer } from 'lucide-react';
import {
  computeLab08SensorResistance,
  computeVirtualAdcReadout,
} from '../data/starterCircuits';
import type { LabPreset } from '../data/starterCircuits';
import type { Circuit, SimulationResult } from '../engine';
import type { ComponentOverride } from '../utils/shareUrl';

export interface LabStageOverlayControlsProps {
  preset: LabPreset;
  displayCircuit: Circuit;
  result: SimulationResult;
  lab08TempC: number;
  onChangeLab08TempC: (tempC: number) => void;
  lab10Vgs: number;
  onChangeLab10Vgs: (vgs: number) => void;
  onUpdateComponentOverride: (componentId: string, patch: ComponentOverride) => void;
}

/**
 * Clean inline instrumentation strip rendered above the active stage for specialized labs:
 * - Lab 07: Tactile Relay Coil Switch (SW1) toggle + live K1 Contact & M1 RPM / Back-EMF readout
 * - Lab 08: Temperature Slider (0–100°C) + Live Virtual 12-bit MCU ADC HUD + 3.3V CLAMP ACTIVE badge
 * - Lab 10: Gate Voltage V_GS Slider (0.0–5.0 V) + Live MOSFET V_DS / I_D / P_D / Region HUD
 */
export function LabStageOverlayControls({
  preset,
  displayCircuit,
  result,
  lab08TempC,
  onChangeLab08TempC,
  lab10Vgs,
  onChangeLab10Vgs,
  onUpdateComponentOverride,
}: LabStageOverlayControlsProps) {
  if (preset.hasSensorAdcHud) {
    const rSens = computeLab08SensorResistance(lab08TempC);
    const vAdc = result.nodeVoltages['v_adc'] ?? 0;
    const clampConducting = result.components['D_CLAMP']?.conducting === true;
    const adc = computeVirtualAdcReadout(vAdc, clampConducting);

    return (
      <div className="shrink-0 px-3 py-1.5 bg-[#121922]/95 border-b border-slate-700/70 flex flex-wrap items-center justify-between gap-3 text-xs z-10">
        {/* Temperature Sensor Control */}
        <div className="flex items-center gap-2.5 min-w-[260px]">
          <div className="flex items-center gap-1.5 text-amber-300 panel-silkscreen !text-amber-300 whitespace-nowrap">
            <Thermometer size={13} />
            <span>Sensor Temp</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={lab08TempC}
            aria-label="Lab 08 Sensor Temperature"
            onChange={(e) => onChangeLab08TempC(Number(e.target.value))}
            className="vb-slider w-32 sm:w-40"
          />
          <div className="px-2 py-0.5 rounded bg-[#0b1416] border border-slate-700/80 font-mono-tabular flex items-baseline gap-1.5 whitespace-nowrap">
            <span className="inline-flex items-baseline">
              <strong className="text-[12px] font-bold text-amber-300">
                {lab08TempC.toFixed(0)}
              </strong>
              <span className="text-[9.5px] text-[#94A3B8] ml-0.5">°C</span>
            </span>
            <span className="text-[#475569]">·</span>
            <span className="inline-flex items-baseline">
              <span className="text-[9.5px] text-[#94A3B8] mr-1">R_SENS</span>
              <strong className="text-[11.5px] font-semibold text-[#F1F5F9]">
                {(rSens / 1000).toFixed(2)}
              </strong>
              <span className="text-[9.5px] text-[#94A3B8] ml-0.5">kΩ</span>
            </span>
          </div>
        </div>

        {/* Virtual 12-Bit MCU ADC Recessed LCD HUD */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2.5 px-2.5 py-1 rounded-md vb-lcd border border-cyan-500/30">
            <div className="flex items-center gap-1 panel-silkscreen !text-cyan-300">
              <Cpu size={12} />
              <span>12-bit MCU ADC</span>
            </div>
            <span className="h-3.5 w-px bg-slate-700" />
            <div className="font-mono-tabular flex items-baseline gap-3">
              <span className="inline-flex items-baseline">
                <span className="text-[9.5px] uppercase tracking-[0.06em] text-[#94A3B8] mr-1">
                  V_ADC
                </span>
                <strong
                  className={`text-[12px] font-bold lcd-digits ${
                    adc.clampActive ? 'vb-lcd-amber' : 'vb-lcd-green'
                  }`}
                >
                  {adc.vAdc.toFixed(2)}
                </strong>
                <span className="text-[9.5px] text-[#94A3B8] ml-0.5">V</span>
              </span>
              <span className="inline-flex items-baseline">
                <span className="text-[9.5px] uppercase tracking-[0.06em] text-[#94A3B8] mr-1">
                  DEC
                </span>
                <strong className="text-[12px] font-bold lcd-digits vb-lcd-cyan">
                  {adc.count}
                </strong>
                <span className="text-[#64748B] text-[9.5px] ml-0.5">/4095</span>
              </span>
              <span className="hidden md:inline-flex items-baseline">
                <span className="text-[9.5px] uppercase tracking-[0.06em] text-[#94A3B8] mr-1">
                  BIN
                </span>
                <strong className="text-[11px] font-semibold text-emerald-300 tracking-[0.08em]">
                  {adc.binary}
                </strong>
              </span>
            </div>
          </div>

          {adc.clampActive && (
            <div
              role="alert"
              className="px-2 py-1 rounded-md bg-amber-950/90 border border-amber-400/70 text-[10px] font-bold font-mono-tabular text-amber-200 flex items-center gap-1 shadow-[0_0_12px_rgba(245,158,11,0.35)] animate-pulse"
            >
              <AlertTriangle size={12} className="text-amber-400" />
              <span>3.3 V CLAMP ACTIVE</span>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (preset.hasRelaySwitchControl) {
    const swComp = displayCircuit.components.find((c) => c.id === 'SW1' && c.type === 'switch');
    const swClosed = swComp && swComp.type === 'switch' ? swComp.closed : true;
    const relayReadout = result.components['K1'];
    const motorReadout = result.components['M1'];
    const energized = relayReadout?.energized === true;
    const contact = relayReadout?.activeContact ?? (energized ? 'NO' : 'NC');
    const rpm = Math.round(motorReadout?.rpm ?? 0);
    const backEmf = motorReadout?.backEmf ?? 0;

    return (
      <div className="shrink-0 px-3 py-1.5 bg-[#121922]/95 border-b border-slate-700/70 flex flex-wrap items-center justify-between gap-2 text-xs z-10">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onUpdateComponentOverride('SW1', { closed: !swClosed })}
            className={`px-2.5 py-1 rounded text-[11px] font-bold font-mono-tabular border flex items-center gap-1.5 cursor-pointer transition-all ${
              swClosed
                ? 'bg-emerald-950/85 text-emerald-300 border-emerald-500/60 shadow-[0_0_10px_rgba(16,185,129,0.22)]'
                : 'bg-slate-800/90 text-amber-300 border-amber-500/50 hover:bg-slate-700/80'
            }`}
          >
            <Power size={12} />
            <span>SW1 Coil Switch: {swClosed ? 'CLOSED (ENERGIZE)' : 'OPEN (RELEASE)'}</span>
          </button>
          <span className="text-[11px] text-[#94A3B8] hidden sm:inline">
            Toggle SW1 or sweep Bench PSU across 1.5 V–3.0 V to trigger SPDT relay hysteresis.
          </span>
        </div>

        <div className="flex items-center gap-3 px-2.5 py-1 rounded-md vb-lcd border border-slate-700/70 font-mono-tabular">
          <span className="inline-flex items-baseline gap-1">
            <span className="text-[9.5px] uppercase tracking-[0.06em] text-[#94A3B8]">K1</span>
            <strong
              className={`text-[11.5px] font-bold ${
                energized ? 'lcd-digits vb-lcd-green' : 'text-amber-300'
              }`}
            >
              {energized ? 'ENERGIZED' : 'IDLE'}
            </strong>
            <span className="text-[9.5px] text-[#94A3B8]">({contact})</span>
          </span>
          <span className="h-3.5 w-px bg-slate-700" />
          <span className="inline-flex items-center gap-1">
            <Gauge size={12} className="text-cyan-400" />
            <span className="inline-flex items-baseline">
              <strong className="text-[12px] font-bold lcd-digits vb-lcd-cyan">{rpm}</strong>
              <span className="text-[9.5px] text-[#94A3B8] ml-1">RPM</span>
            </span>
          </span>
          <span className="h-3.5 w-px bg-slate-700" />
          <span className="inline-flex items-baseline">
            <span className="text-[9.5px] uppercase tracking-[0.06em] text-[#94A3B8] mr-1">
              Back-EMF
            </span>
            <strong className="text-[12px] font-bold lcd-digits vb-lcd-amber">
              {backEmf.toFixed(2)}
            </strong>
            <span className="text-[9.5px] text-[#94A3B8] ml-0.5">V</span>
          </span>
        </div>
      </div>
    );
  }

  if (preset.hasMosfetGateControl) {
    const mRo = result.components['M1'];
    const vgsMeasured = mRo?.vgs ?? lab10Vgs;
    const vdsMeasured = mRo?.vds ?? 0;
    const idMa = (mRo?.id ?? 0) * 1000;
    const pdMw = (mRo?.power ?? 0) * 1000;
    const region = mRo?.mosfetRegion ?? 'cutoff';
    const regionColor =
      region === 'saturation'
        ? 'bg-emerald-950/85 text-emerald-300 border-emerald-500/60'
        : region === 'triode'
          ? 'bg-cyan-950/85 text-cyan-200 border-cyan-400/60'
          : 'bg-slate-800/90 text-amber-300 border-amber-500/50';
    const QUICK_VGS = [0, 2.5, 3.0, 5.0] as const;

    return (
      <div className="shrink-0 px-3 py-1.5 bg-[#121922]/95 border-b border-slate-700/70 flex flex-wrap items-center justify-between gap-3 text-xs z-10">
        {/* Gate Voltage V_GS Control */}
        <div className="flex items-center gap-2 min-w-[260px]">
          <div className="flex items-center gap-1.5 panel-silkscreen !text-amber-300 whitespace-nowrap">
            <SlidersHorizontal size={13} />
            <span>Gate V_GS</span>
          </div>
          <input
            type="range"
            min={0}
            max={5}
            step={0.1}
            value={lab10Vgs}
            aria-label="Lab 10 MOSFET Gate Voltage V_GS"
            onChange={(e) => onChangeLab10Vgs(Number(Number(e.target.value).toFixed(1)))}
            className="vb-slider w-28 sm:w-36"
          />
          <div className="px-2 py-0.5 rounded bg-[#0b1416] border border-slate-700/80 font-mono-tabular whitespace-nowrap">
            <strong className="text-[12px] font-bold text-amber-300">
              {lab10Vgs.toFixed(1)}
            </strong>
            <span className="text-[9.5px] text-[#94A3B8] ml-0.5">V</span>
          </div>
          <div className="hidden md:flex items-center gap-1">
            {QUICK_VGS.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => onChangeLab10Vgs(v)}
                className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono-tabular border cursor-pointer transition-colors ${
                  Math.abs(lab10Vgs - v) < 0.05
                    ? 'bg-amber-500/25 text-amber-200 border-amber-400/70'
                    : 'bg-slate-800/80 text-[#CBD5E1] border-slate-700 hover:border-slate-500'
                }`}
              >
                {v === 0 ? '0V' : `${v.toFixed(1)}V`}
              </button>
            ))}
          </div>
        </div>

        {/* Live MOSFET Telemetry HUD */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2.5 px-2.5 py-1 rounded-md vb-lcd border border-cyan-500/30 font-mono-tabular">
            <span className="inline-flex items-baseline">
              <span className="text-[9.5px] uppercase tracking-[0.06em] text-[#94A3B8] mr-1">
                V_GS
              </span>
              <strong className="text-[11.5px] font-bold lcd-digits vb-lcd-amber">
                {vgsMeasured.toFixed(2)}
              </strong>
              <span className="text-[9px] text-[#94A3B8] ml-0.5">V</span>
            </span>
            <span className="h-3.5 w-px bg-slate-700" />
            <span className="inline-flex items-baseline">
              <span className="text-[9.5px] uppercase tracking-[0.06em] text-[#94A3B8] mr-1">
                V_DS
              </span>
              <strong className="text-[11.5px] font-bold lcd-digits vb-lcd-cyan">
                {vdsMeasured.toFixed(2)}
              </strong>
              <span className="text-[9px] text-[#94A3B8] ml-0.5">V</span>
            </span>
            <span className="h-3.5 w-px bg-slate-700" />
            <span className="inline-flex items-baseline">
              <span className="text-[9.5px] uppercase tracking-[0.06em] text-[#94A3B8] mr-1">
                I_D
              </span>
              <strong className="text-[11.5px] font-bold lcd-digits vb-lcd-green">
                {idMa.toFixed(2)}
              </strong>
              <span className="text-[9px] text-[#94A3B8] ml-0.5">mA</span>
            </span>
            <span className="h-3.5 w-px bg-slate-700 hidden sm:inline-block" />
            <span className="hidden sm:inline-flex items-baseline">
              <span className="text-[9.5px] uppercase tracking-[0.06em] text-[#94A3B8] mr-1">
                P_D
              </span>
              <strong className="text-[11.5px] font-bold text-[#F1F5F9]">
                {pdMw.toFixed(1)}
              </strong>
              <span className="text-[9px] text-[#94A3B8] ml-0.5">mW</span>
            </span>
          </div>

          <span
            className={`px-2 py-1 rounded-md border text-[10px] font-bold font-mono-tabular uppercase tracking-[0.06em] ${regionColor}`}
          >
            {region}
          </span>
        </div>
      </div>
    );
  }

  return null;
}
