import { DIY_PRESET_ID } from '../data/diyCircuits';
import {
  computeLab08SensorResistance,
  computeVirtualAdcReadout,
} from '../data/starterCircuits';
import type {
  BenchPsuSettings,
  FunctionGenSettings,
  LabPreset,
} from '../data/starterCircuits';
import {
  createInitialState,
  solveDC,
  stepTransient,
} from '../engine/mnaSolver';
import type { Circuit, CircuitComponent, SimulationResult } from '../engine/types';
import type { ComponentOverride } from './shareUrl';

export interface LabObservationTable {
  presetId: string;
  labCode: string;
  labTitle: string;
  sweepDescription: string;
  columns: string[];
  rows: string[][];
  numericRows: Record<string, number>[];
}

export interface LabSweepInput {
  preset: LabPreset;
  psu?: BenchPsuSettings;
  funcGen?: FunctionGenSettings;
  componentOverrides?: Record<string, ComponentOverride>;
  /** Current compiled circuit (used for DIY Sandbox telemetry table). */
  diyCircuit?: Circuit;
}

const BENCH_COLUMNS = ['Bench Measured', '% Error'] as const;

function withBenchColumns(columns: string[]): string[] {
  return [...columns, ...BENCH_COLUMNS];
}

function withBenchCells(cells: string[]): string[] {
  return [...cells, '', ''];
}

function safeNum(val: number | undefined, fallback = 0): number {
  return val !== undefined && Number.isFinite(val) ? val : fallback;
}

function formatOhms(ohms: number): string {
  if (ohms >= 1e6) return `${Number((ohms / 1e6).toFixed(2))} MΩ`;
  if (ohms >= 1e3) return `${Number((ohms / 1e3).toFixed(2))} kΩ`;
  return `${Number(ohms.toFixed(ohms < 10 ? 1 : 0))} Ω`;
}

function formatFreq(hz: number): string {
  if (hz >= 1000) return `${Number((hz / 1000).toFixed(2))} kHz`;
  return `${Number(hz.toFixed(0))} Hz`;
}

function formatCurrent(amps: number): string {
  const abs = Math.abs(amps);
  if (abs >= 1) return `${amps.toFixed(2)} A`;
  if (abs >= 1e-3) return `${(amps * 1e3).toFixed(2)} mA`;
  if (abs >= 1e-6) return `${(amps * 1e6).toFixed(1)} µA`;
  return '0.00 mA';
}

function formatPower(watts: number): string {
  const abs = Math.abs(watts);
  if (abs >= 1) return `${watts.toFixed(2)} W`;
  if (abs >= 1e-3) return `${(watts * 1e3).toFixed(1)} mW`;
  if (abs >= 1e-6) return `${(watts * 1e6).toFixed(1)} µW`;
  return '0.0 mW';
}

function formatCapacitance(farads: number): string {
  if (farads >= 1e-3) return `${Number((farads * 1e3).toFixed(1))} mF`;
  if (farads >= 1e-6) return `${Number((farads * 1e6).toFixed(1))} µF`;
  if (farads >= 1e-9) return `${Number((farads * 1e9).toFixed(1))} nF`;
  return `${Number((farads * 1e12).toFixed(0))} pF`;
}

function formatInductance(henries: number): string {
  if (henries >= 1) return `${Number(henries.toFixed(2))} H`;
  if (henries >= 1e-3) return `${Number((henries * 1e3).toFixed(1))} mH`;
  return `${Number((henries * 1e6).toFixed(0))} µH`;
}

function formatSignedVolts(v: number, decimals = 2): string {
  const clean = Math.abs(v) < 1e-4 ? 0 : v;
  return clean < 0 ? `−${Math.abs(clean).toFixed(decimals)} V` : `${clean.toFixed(decimals)} V`;
}

function getEffectivePsu(preset: LabPreset, psu?: BenchPsuSettings): BenchPsuSettings {
  if (psu && psu.enabled && Number.isFinite(psu.voltage) && psu.voltage > 0.1) {
    return psu;
  }
  return preset.defaultPsu;
}

function getEffectiveFuncGen(
  preset: LabPreset,
  funcGen?: FunctionGenSettings,
): FunctionGenSettings {
  if (
    funcGen &&
    funcGen.enabled &&
    Number.isFinite(funcGen.amplitudeVpp) &&
    funcGen.amplitudeVpp > 0.05 &&
    Number.isFinite(funcGen.frequency) &&
    funcGen.frequency > 0
  ) {
    return funcGen;
  }
  return preset.defaultFuncGen;
}

function replaceComponent(
  circuit: Circuit,
  componentId: string,
  updater: (comp: CircuitComponent) => CircuitComponent | null,
): Circuit {
  const next: CircuitComponent[] = [];
  for (const comp of circuit.components) {
    if (comp.id === componentId) {
      const updated = updater(comp);
      if (updated) next.push(updated);
    } else {
      next.push(comp);
    }
  }
  return { ...circuit, components: next };
}

function sweepLab01(preset: LabPreset, psu: BenchPsuSettings): LabObservationTable {
  const r2Values = [100, 220, 330, 470, 1000, 2200];
  const baseCircuit = preset.buildCircuit(psu, preset.defaultFuncGen, false);
  const rows: string[][] = [];
  const numericRows: Record<string, number>[] = [];

  for (const r2 of r2Values) {
    const swept = replaceComponent(baseCircuit, 'R2', (comp) =>
      comp.type === 'resistor' ? { ...comp, resistance: r2 } : comp,
    );
    const res = solveDC(swept);
    const vOut = safeNum(res.nodeVoltages['v_div']);
    const iLoad = Math.abs(safeNum(res.components['R2']?.current));
    const pR2 = Math.max(0, safeNum(res.components['R2']?.power));
    const r1Hot = res.components['R1']?.overheated === true;
    const r2Hot = res.components['R2']?.overheated === true;

    let status = 'Safe (< 0.25 W)';
    if (r1Hot && r2Hot) {
      status = 'OVERHEAT (R1, R2)';
    } else if (r1Hot) {
      status = 'OVERHEAT (R1)';
    } else if (r2Hot) {
      status = 'OVERHEAT (R2)';
    }

    rows.push(
      withBenchCells([
        formatOhms(r2),
        `${vOut.toFixed(2)} V`,
        `${(iLoad * 1e3).toFixed(2)} mA`,
        `${(pR2 * 1e3).toFixed(1)} mW`,
        status,
      ]),
    );
    numericRows.push({ r2, vOut, iLoad, pR2, overheated: r1Hot || r2Hot ? 1 : 0 });
  }

  return {
    presetId: preset.id,
    labCode: preset.code,
    labTitle: preset.name,
    sweepDescription: `Headless DC sweep of R2 (100 Ω – 2.2 kΩ) at V_PSU = ${psu.voltage.toFixed(1)} V, R1 = 120 Ω`,
    columns: withBenchColumns(['R2', 'V_out (Sim)', 'I_load', 'P_R2', 'Thermal Status']),
    rows,
    numericRows,
  };
}

function sweepLab02(preset: LabPreset, funcGen: FunctionGenSettings): LabObservationTable {
  const frequencies = [20, 80, 160, 500, 1000, 5000];
  const ampVpp = funcGen.amplitudeVpp > 0.1 ? funcGen.amplitudeVpp : preset.defaultFuncGen.amplitudeVpp;
  const rows: string[][] = [];
  const numericRows: Record<string, number>[] = [];

  for (const freq of frequencies) {
    const fg: FunctionGenSettings = {
      waveform: 'sine',
      frequency: freq,
      amplitudeVpp: ampVpp,
      enabled: true,
    };
    const circuit = preset.buildCircuit(preset.defaultPsu, fg, false);
    const r1Comp = circuit.components.find((c) => c.id === 'R1' && c.type === 'resistor');
    const c1Comp = circuit.components.find((c) => c.id === 'C1' && c.type === 'capacitor');
    const tau =
      (r1Comp && r1Comp.type === 'resistor' ? r1Comp.resistance : 1000) *
      (c1Comp && c1Comp.type === 'capacitor' ? c1Comp.capacitance : 1e-6);

    const samplesPerCycle = 64;
    const dt = 1 / (freq * samplesPerCycle);
    const settleCycles = Math.min(40, Math.max(4, Math.ceil(6 * tau * freq)));
    const measureCycles = 2;

    let state = createInitialState(circuit);
    for (let i = 0; i < settleCycles * samplesPerCycle; i++) {
      state = stepTransient(circuit, state, dt).state;
    }

    let vInMin = Infinity;
    let vInMax = -Infinity;
    let vOutMin = Infinity;
    let vOutMax = -Infinity;

    for (let i = 0; i < measureCycles * samplesPerCycle; i++) {
      const res = stepTransient(circuit, state, dt);
      state = res.state;
      const vIn = safeNum(res.nodeVoltages['v_in']);
      const vOut = safeNum(res.nodeVoltages['v_out']);
      if (vIn < vInMin) vInMin = vIn;
      if (vIn > vInMax) vInMax = vIn;
      if (vOut < vOutMin) vOutMin = vOut;
      if (vOut > vOutMax) vOutMax = vOut;
    }

    const vInVpp = Math.max(0, vInMax - vInMin);
    const vOutVpp = Math.max(0, vOutMax - vOutMin);
    const ratio = vInVpp > 1e-6 ? vOutVpp / vInVpp : 0;
    const gainDb = 20 * Math.log10(Math.max(ratio, 1e-6));
    const attenPct = Math.max(0, Math.min(100, (1 - ratio) * 100));

    let regime = 'Passband';
    if (gainDb <= -10) {
      regime = 'Stopband';
    } else if (gainDb <= -2.2 && gainDb >= -4.2) {
      regime = '−3 dB Cutoff';
    } else if (gainDb < -4.2) {
      regime = 'Roll-off';
    }

    rows.push(
      withBenchCells([
        formatFreq(freq),
        `${vInVpp.toFixed(2)} V`,
        `${vOutVpp.toFixed(2)} V`,
        `${gainDb < 0 ? '−' : ''}${Math.abs(gainDb).toFixed(2)} dB`,
        `${attenPct.toFixed(1)}% (${regime})`,
      ]),
    );
    numericRows.push({ freq, vInVpp, vOutVpp, gainDb, attenPct });
  }

  return {
    presetId: preset.id,
    labCode: preset.code,
    labTitle: preset.name,
    sweepDescription: `Headless AC frequency sweep (20 Hz – 5 kHz) at V_in = ${ampVpp.toFixed(1)} Vpp Sine, R1 = 1 kΩ, C1 = 1 µF (fc ≈ 159.2 Hz)`,
    columns: withBenchColumns(['Freq', 'V_in (Vpp)', 'V_out (Vpp)', 'Gain (dB)', 'Attenuation']),
    rows,
    numericRows,
  };
}

function sweepLab03(preset: LabPreset, psu: BenchPsuSettings): LabObservationTable {
  const r1Values = [47, 100, 150, 220, 470, 1000];
  const baseCircuit = preset.buildCircuit(psu, preset.defaultFuncGen, false);
  const rows: string[][] = [];
  const numericRows: Record<string, number>[] = [];

  for (const r1 of r1Values) {
    const swept = replaceComponent(baseCircuit, 'R1', (comp) =>
      comp.type === 'resistor' ? { ...comp, resistance: r1 } : comp,
    );
    const res = solveDC(swept);
    const ledReadout = res.components['LED1'];
    const iLed = Math.max(0, safeNum(ledReadout?.current));
    const vLed = safeNum(ledReadout?.voltageDrop);
    const overcurrent =
      ledReadout?.burnedOut === true || res.faults.some((f) => f.type === 'LED_OVERCURRENT');

    let status = 'Safe (≤ 20 mA)';
    if (overcurrent) {
      status = 'OVERCURRENT (> 20 mA)';
    } else if (iLed < 0.001) {
      status = 'Dim / Cutoff';
    }

    rows.push(
      withBenchCells([
        formatOhms(r1),
        `${(iLed * 1e3).toFixed(2)} mA`,
        `${vLed.toFixed(2)} V`,
        status,
      ]),
    );
    numericRows.push({ r1, iLed, vLed, overcurrent: overcurrent ? 1 : 0 });
  }

  return {
    presetId: preset.id,
    labCode: preset.code,
    labTitle: preset.name,
    sweepDescription: `Headless DC sweep of series resistor R1 (47 Ω – 1 kΩ) at V_PSU = ${psu.voltage.toFixed(1)} V, Vf = 2.0 V, I_max = 20 mA`,
    columns: withBenchColumns(['R1', 'I_LED', 'V_LED', 'Safety Status']),
    rows,
    numericRows,
  };
}

function sweepLab04(preset: LabPreset, funcGen: FunctionGenSettings): LabObservationTable {
  const capCases: readonly { label: string; farads: number | null }[] = [
    { label: 'OFF (No Cap)', farads: null },
    { label: '10 µF', farads: 10e-6 },
    { label: '47 µF', farads: 47e-6 },
    { label: '100 µF', farads: 100e-6 },
    { label: '470 µF', farads: 470e-6 },
  ];

  const fg: FunctionGenSettings = {
    waveform: 'sine',
    frequency: funcGen.frequency > 0 ? funcGen.frequency : 50,
    amplitudeVpp: funcGen.amplitudeVpp > 0.5 ? funcGen.amplitudeVpp : 12.0,
    enabled: true,
  };
  const baseCircuit = preset.buildCircuit(preset.defaultPsu, fg, false);
  const samplesPerCycle = 80;
  const dt = 1 / (fg.frequency * samplesPerCycle);
  const settleCycles = 5;
  const measureCycles = 2;

  const rows: string[][] = [];
  const numericRows: Record<string, number>[] = [];

  for (const capCase of capCases) {
    const swept = replaceComponent(baseCircuit, 'C1', (comp) => {
      if (capCase.farads === null) return null;
      return comp.type === 'capacitor' ? { ...comp, capacitance: capCase.farads } : comp;
    });

    let state = createInitialState(swept);
    for (let i = 0; i < settleCycles * samplesPerCycle; i++) {
      state = stepTransient(swept, state, dt).state;
    }

    let vMin = Infinity;
    let vMax = -Infinity;
    let vSum = 0;
    const totalMeasureSteps = measureCycles * samplesPerCycle;

    for (let i = 0; i < totalMeasureSteps; i++) {
      const res = stepTransient(swept, state, dt);
      state = res.state;
      const vOut = safeNum(res.nodeVoltages['v_out']);
      if (vOut < vMin) vMin = vOut;
      if (vOut > vMax) vMax = vOut;
      vSum += vOut;
    }

    const vDc = vSum / totalMeasureSteps;
    const vRipple = Math.max(0, vMax - vMin);
    const ripplePct = vDc > 0.01 ? (vRipple / vDc) * 100 : 0;

    rows.push(
      withBenchCells([
        capCase.label,
        `${vDc.toFixed(2)} V`,
        `${vRipple.toFixed(2)} V`,
        `${ripplePct.toFixed(1)}%`,
      ]),
    );
    numericRows.push({
      capacitanceUf: capCase.farads ? capCase.farads * 1e6 : 0,
      vDc,
      vRipple,
      ripplePct,
    });
  }

  return {
    presetId: preset.id,
    labCode: preset.code,
    labTitle: preset.name,
    sweepDescription: `Headless full-wave rectification sweep across smoothing capacitor C1 at ${fg.amplitudeVpp.toFixed(1)} Vpp / ${formatFreq(fg.frequency)}, R_load = 1 kΩ`,
    columns: withBenchColumns(['C1', 'V_dc', 'V_ripple (Vpp)', 'Ripple %']),
    rows,
    numericRows,
  };
}

function sweepLab05(
  preset: LabPreset,
  psu: BenchPsuSettings,
  overrides?: Record<string, ComponentOverride>,
): LabObservationTable {
  const vinValues = [0.2, 0.5, 1.0, 1.5, 2.0, 2.5];
  const baseCircuit = preset.buildCircuit(psu, preset.defaultFuncGen, false);
  const rfOverride = overrides?.['Rf']?.resistance;
  const rinOverride = overrides?.['Rin']?.resistance;

  const rows: string[][] = [];
  const numericRows: Record<string, number>[] = [];

  for (const vIn of vinValues) {
    let swept = replaceComponent(baseCircuit, 'V_AC', (comp) =>
      comp.type === 'ac_source'
        ? { ...comp, amplitude: 0, dcOffset: vIn, enabled: true }
        : comp,
    );
    if (rfOverride !== undefined) {
      swept = replaceComponent(swept, 'Rf', (comp) =>
        comp.type === 'resistor' ? { ...comp, resistance: Math.max(1, rfOverride) } : comp,
      );
    }
    if (rinOverride !== undefined) {
      swept = replaceComponent(swept, 'Rin', (comp) =>
        comp.type === 'resistor' ? { ...comp, resistance: Math.max(1, rinOverride) } : comp,
      );
    }

    const res = solveDC(swept);
    const vOut = safeNum(res.nodeVoltages['v_out']);
    const gain = vIn > 1e-6 ? vOut / vIn : 0;
    const isClipped =
      res.components['U1']?.clipping === true ||
      res.faults.some((f) => f.type === 'RAIL_CLIPPING');

    rows.push(
      withBenchCells([
        `${vIn.toFixed(2)} V`,
        formatSignedVolts(vOut, 2),
        `${gain < 0 ? '−' : ''}${Math.abs(gain).toFixed(2)}×`,
        isClipped ? `RAIL CLIPPED (±${psu.voltage.toFixed(1)} V)` : 'Linear',
      ]),
    );
    numericRows.push({ vIn, vOut, gain, isClipped: isClipped ? 1 : 0 });
  }

  return {
    presetId: preset.id,
    labCode: preset.code,
    labTitle: preset.name,
    sweepDescription: `Headless inverting transfer sweep of V_in (0.2 V – 2.5 V) at ±${psu.voltage.toFixed(1)} V op-amp rails`,
    columns: withBenchColumns(['V_in', 'V_out (Sim)', 'Gain', 'Clipping Status']),
    rows,
    numericRows,
  };
}

function sweepLab06(
  preset: LabPreset,
  funcGen: FunctionGenSettings,
  overrides?: Record<string, ComponentOverride>,
): LabObservationTable {
  const vpValues = [4, 8, 12, 16, 20];
  const freq = funcGen.frequency > 0 ? funcGen.frequency : 50;
  const turnsOverride = overrides?.['T1']?.turnsRatio;
  const samplesPerCycle = 64;
  const dt = 1 / (freq * samplesPerCycle);

  const rows: string[][] = [];
  const numericRows: Record<string, number>[] = [];

  for (const vpTarget of vpValues) {
    const fg: FunctionGenSettings = {
      waveform: 'sine',
      frequency: freq,
      amplitudeVpp: vpTarget,
      enabled: true,
    };
    let circuit = preset.buildCircuit(preset.defaultPsu, fg, false);
    if (turnsOverride !== undefined) {
      circuit = replaceComponent(circuit, 'T1', (comp) =>
        comp.type === 'transformer'
          ? { ...comp, turnsRatio: Math.min(Math.max(turnsOverride, 0.1), 10) }
          : comp,
      );
    }

    let state = createInitialState(circuit);
    let vpMin = Infinity;
    let vpMax = -Infinity;
    let vsMin = Infinity;
    let vsMax = -Infinity;

    for (let i = 0; i < 2 * samplesPerCycle; i++) {
      const res = stepTransient(circuit, state, dt);
      state = res.state;
      const vp = safeNum(res.nodeVoltages['v_pri']);
      const vs = safeNum(res.nodeVoltages['v_sec']);
      if (vp < vpMin) vpMin = vp;
      if (vp > vpMax) vpMax = vp;
      if (vs < vsMin) vsMin = vs;
      if (vs > vsMax) vsMax = vs;
    }

    const vpSim = Math.max(0, vpMax - vpMin);
    const vsSim = Math.max(0, vsMax - vsMin);
    const ratio = vpSim > 1e-6 ? vsSim / vpSim : 0;

    rows.push(
      withBenchCells([
        `${vpSim.toFixed(1)} Vpp`,
        `${vsSim.toFixed(2)} Vpp`,
        `n = ${ratio.toFixed(2)}`,
      ]),
    );
    numericRows.push({ vpVpp: vpSim, vsVpp: vsSim, turnsRatio: ratio });
  }

  return {
    presetId: preset.id,
    labCode: preset.code,
    labTitle: preset.name,
    sweepDescription: `Headless primary voltage sweep V_p (4 Vpp – 20 Vpp) at ${formatFreq(freq)} Sine, R_load = 220 Ω`,
    columns: withBenchColumns(['V_p', 'V_s (Sim)', 'Turns Ratio']),
    rows,
    numericRows,
  };
}

function sweepLab07(preset: LabPreset): LabObservationTable {
  const testPoints: readonly { voltage: number; closed: boolean }[] = [
    { voltage: 6, closed: false },
    { voltage: 6, closed: true },
    { voltage: 9, closed: true },
    { voltage: 12, closed: false },
    { voltage: 12, closed: true },
    { voltage: 18, closed: true },
  ];

  const rows: string[][] = [];
  const numericRows: Record<string, number>[] = [];

  for (const pt of testPoints) {
    const psu: BenchPsuSettings = {
      voltage: pt.voltage,
      currentLimit: 3.0,
      enabled: true,
    };
    const baseCircuit = preset.buildCircuit(psu, preset.defaultFuncGen, false);
    const swept = replaceComponent(baseCircuit, 'SW1', (comp) =>
      comp.type === 'switch' ? { ...comp, closed: pt.closed } : comp,
    );

    const res = solveDC(swept);
    const relayReadout = res.components['K1'];
    const motorReadout = res.components['M1'];
    const energized = relayReadout?.energized === true;
    const contact = relayReadout?.activeContact ?? (energized ? 'NO' : 'NC');
    const rpm = Math.max(0, safeNum(motorReadout?.rpm));
    const backEmf = Math.max(0, safeNum(motorReadout?.backEmf));

    const coilState = pt.closed
      ? energized
        ? `CLOSED · ENERGIZED (${contact})`
        : `CLOSED · IDLE (${contact})`
      : `OPEN · IDLE (${contact})`;

    rows.push(
      withBenchCells([
        `${pt.voltage.toFixed(1)} V`,
        coilState,
        `${Math.round(rpm)} RPM`,
        `${backEmf.toFixed(2)} V`,
      ]),
    );
    numericRows.push({
      voltage: pt.voltage,
      closed: pt.closed ? 1 : 0,
      energized: energized ? 1 : 0,
      rpm,
      backEmf,
    });
  }

  return {
    presetId: preset.id,
    labCode: preset.code,
    labTitle: preset.name,
    sweepDescription:
      'Headless electromechanical steady-state comparison of SW1 OPEN vs. CLOSED across Bench PSU 6 V, 9 V, 12 V, and 18 V',
    columns: withBenchColumns(['V_PSU', 'Coil State', 'RPM (Sim)', 'Back-EMF']),
    rows,
    numericRows,
  };
}

function sweepLab08(preset: LabPreset, psu: BenchPsuSettings): LabObservationTable {
  const temps = [0, 20, 40, 60, 80, 100];
  const rows: string[][] = [];
  const numericRows: Record<string, number>[] = [];

  for (const tempC of temps) {
    const circuit = preset.buildCircuit(psu, preset.defaultFuncGen, false, { lab08TempC: tempC });
    const res = solveDC(circuit);
    const rSens = computeLab08SensorResistance(tempC);
    const vAdc = safeNum(res.nodeVoltages['v_adc']);
    const clampConducting = res.components['D_CLAMP']?.conducting === true;
    const adc = computeVirtualAdcReadout(vAdc, clampConducting);

    rows.push(
      withBenchCells([
        `${tempC} °C`,
        formatOhms(rSens),
        `${adc.vAdc.toFixed(2)} V`,
        `${adc.count} / 4095`,
        adc.clampActive ? 'CLAMPED (3.3 V)' : 'Linear',
      ]),
    );
    numericRows.push({
      tempC,
      rSens,
      vAdc: adc.vAdc,
      adcCount: adc.count,
      clampActive: adc.clampActive ? 1 : 0,
    });
  }

  return {
    presetId: preset.id,
    labCode: preset.code,
    labTitle: preset.name,
    sweepDescription: `Headless Wheatstone-Bridge & 12-bit MCU ADC temperature sweep (0 °C – 100 °C in 20 °C steps) at V_exc = ${psu.voltage.toFixed(1)} V`,
    columns: withBenchColumns(['Temp', 'R_sens', 'V_ADC (Sim)', '12-Bit ADC', 'Clamp']),
    rows,
    numericRows,
  };
}

function sweepLab09(preset: LabPreset, psu: BenchPsuSettings): LabObservationTable {
  const rcValues = [470, 1000, 1800, 2700, 3900, 5600];
  const baseCircuit = preset.buildCircuit(psu, preset.defaultFuncGen, false);
  const rows: string[][] = [];
  const numericRows: Record<string, number>[] = [];

  for (const rc of rcValues) {
    const swept = replaceComponent(baseCircuit, 'R_C', (comp) =>
      comp.type === 'resistor' ? { ...comp, resistance: rc } : comp,
    );
    const res = solveDC(swept);
    const qRo = res.components['Q1'];
    const vce = safeNum(qRo?.vce);
    const ic = Math.max(0, safeNum(qRo?.ic));
    const region = qRo?.bjtRegion ?? 'cutoff';
    // Unbypassed CE voltage gain estimate |Av| ≈ R_C / (R_E + 1/gm)
    const gm = safeNum(qRo?.gm);
    const reEff = 470 + (gm > 1e-6 ? 1 / gm : 1e6);
    const gainAbs = region === 'active' ? rc / reEff : 0;

    rows.push(
      withBenchCells([
        formatOhms(rc),
        `${vce.toFixed(2)} V`,
        `${(ic * 1e3).toFixed(2)} mA`,
        `${gainAbs.toFixed(2)}×`,
        region.replace('_', ' ').toUpperCase(),
      ]),
    );
    numericRows.push({ rc, vce, icMa: ic * 1e3, gainAbs, isActive: region === 'active' ? 1 : 0 });
  }

  return {
    presetId: preset.id,
    labCode: preset.code,
    labTitle: preset.name,
    sweepDescription: `Headless DC bias & gain sweep of collector load R_C (470 Ω – 5.6 kΩ) at V_CC = ${psu.voltage.toFixed(1)} V, R1 = 47 kΩ, R2 = 10 kΩ, R_E = 470 Ω`,
    columns: withBenchColumns(['R_C', 'V_CE', 'I_C', 'Gain |Av|', 'Region']),
    rows,
    numericRows,
  };
}

function sweepLab10(preset: LabPreset, psu: BenchPsuSettings): LabObservationTable {
  const vgsValues = [0.0, 1.5, 2.5, 3.0, 3.5, 5.0];
  const rows: string[][] = [];
  const numericRows: Record<string, number>[] = [];

  for (const vgs of vgsValues) {
    const circuit = preset.buildCircuit(psu, preset.defaultFuncGen, false, { lab10Vgs: vgs });
    const res = solveDC(circuit);
    const mRo = res.components['M1'];
    const vds = safeNum(mRo?.vds);
    const id = Math.max(0, safeNum(mRo?.id));
    const power = Math.max(0, safeNum(mRo?.power));
    const region = mRo?.mosfetRegion ?? 'cutoff';

    rows.push(
      withBenchCells([
        `${vgs.toFixed(1)} V`,
        `${vds.toFixed(2)} V`,
        `${(id * 1e3).toFixed(2)} mA`,
        `${(power * 1e3).toFixed(1)} mW`,
        region.toUpperCase(),
      ]),
    );
    numericRows.push({ vgs, vds, idMa: id * 1e3, powerMw: power * 1e3 });
  }

  return {
    presetId: preset.id,
    labCode: preset.code,
    labTitle: preset.name,
    sweepDescription: `Headless Gate Voltage V_GS sweep (0.0 V – 5.0 V) at V_DD = ${psu.voltage.toFixed(1)} V, R_D = 560 Ω, V_TH = 2.0 V`,
    columns: withBenchColumns(['V_GS', 'V_DS', 'I_D', 'P_D', 'Region']),
    rows,
    numericRows,
  };
}

function describeComponentValue(comp: CircuitComponent): string {
  switch (comp.type) {
    case 'dc_source':
      return `${comp.voltage.toFixed(1)} V DC`;
    case 'ac_source':
      return `${(comp.amplitude * 2).toFixed(1)} Vpp · ${formatFreq(comp.frequency)}`;
    case 'resistor':
      return formatOhms(comp.resistance);
    case 'potentiometer':
      return `${formatOhms(comp.resistance)} (${Math.round(comp.position * 100)}%)`;
    case 'capacitor':
      return formatCapacitance(comp.capacitance);
    case 'inductor':
      return formatInductance(comp.inductance);
    case 'switch':
      return comp.closed ? 'CLOSED' : 'OPEN';
    case 'diode':
      return `Vf = ${(comp.vf ?? 0.7).toFixed(1)} V`;
    case 'zener':
      return `Vz = ${(comp.vz ?? 5.1).toFixed(1)} V`;
    case 'led':
      return `${comp.color ?? 'red'} LED (Vf ${(comp.vf ?? 2.0).toFixed(1)} V)`;
    case 'opamp':
      return `±${(comp.vSatPos ?? 12).toFixed(1)} V Rail`;
    case 'transformer':
      return `n = ${comp.turnsRatio.toFixed(2)}`;
    case 'relay':
      return `${formatOhms(comp.coilResistance ?? 100)} Coil`;
    case 'dc_motor':
      return 'Brushed DC';
    case 'npn_bjt':
      return `β = ${comp.beta ?? 100}`;
    case 'nmos':
      return `Vth = ${(comp.vth ?? 2.0).toFixed(1)} V`;
    case 'ground':
      return '0 V Ref';
  }
}

function describeComponentStatus(comp: CircuitComponent, res: SimulationResult): string {
  const ro = res.components[comp.id];
  if (!ro) return 'Unconnected';
  if (ro.burnedOut) return 'OVERCURRENT';
  if (ro.overheated) return 'OVERHEAT';
  if (ro.clipping) return 'CLIPPED';
  if (comp.type === 'zener') {
    if (ro.zenerState === 'breakdown') return 'Zener Clamping';
    if (ro.zenerState === 'forward') return 'Forward';
    return 'Blocking';
  }
  if (comp.type === 'diode' || comp.type === 'led') {
    return ro.conducting ? 'Conducting' : 'Blocking';
  }
  if (comp.type === 'relay') {
    return ro.energized ? `Energized (${ro.activeContact ?? 'NO'})` : `Idle (${ro.activeContact ?? 'NC'})`;
  }
  if (comp.type === 'dc_motor') {
    return `${Math.round(safeNum(ro.rpm))} RPM`;
  }
  if (comp.type === 'switch') {
    return comp.closed ? 'Closed' : 'Open';
  }
  if (comp.type === 'npn_bjt') {
    return ro.bjtRegion ?? 'cutoff';
  }
  if (comp.type === 'nmos') {
    return ro.mosfetRegion ?? 'cutoff';
  }
  return 'Nominal';
}

function buildDiyTelemetryTable(preset: LabPreset, diyCircuit?: Circuit): LabObservationTable {
  const nonGround = (diyCircuit?.components ?? []).filter((c) => c.type !== 'ground');

  if (!diyCircuit || nonGround.length === 0) {
    return {
      presetId: DIY_PRESET_ID,
      labCode: preset.code,
      labTitle: preset.name,
      sweepDescription: 'DIY Sandbox component & branch telemetry (place components to populate readings)',
      columns: withBenchColumns(['Component', 'Value', 'Current', 'Power', 'Status']),
      rows: [withBenchCells(['(Empty Canvas)', '—', '0.00 mA', '0.0 mW', 'Place components'])],
      numericRows: [],
    };
  }

  // Solve headless DC (or short transient if circuit contains an active AC source)
  const acSource = diyCircuit.components.find(
    (c) => c.type === 'ac_source' && c.enabled !== false && c.frequency > 0,
  );
  let res: SimulationResult;
  if (acSource && acSource.type === 'ac_source') {
    const dt = 1 / (acSource.frequency * 64);
    let state = createInitialState(diyCircuit);
    let last = solveDC(diyCircuit);
    for (let i = 0; i < 64; i++) {
      last = stepTransient(diyCircuit, state, dt);
      state = last.state;
    }
    res = last;
  } else {
    res = solveDC(diyCircuit);
  }

  const rows: string[][] = [];
  const numericRows: Record<string, number>[] = [];

  for (const comp of nonGround) {
    const ro = res.components[comp.id];
    const current = Math.abs(safeNum(ro?.current));
    const power = Math.max(0, safeNum(ro?.power));
    const status = describeComponentStatus(comp, res);

    rows.push(
      withBenchCells([
        comp.id,
        describeComponentValue(comp),
        formatCurrent(current),
        formatPower(power),
        status,
      ]),
    );
    numericRows.push({ current, power });
  }

  return {
    presetId: DIY_PRESET_ID,
    labCode: preset.code,
    labTitle: preset.name,
    sweepDescription: `Headless branch telemetry across ${nonGround.length} placed DIY component${nonGround.length === 1 ? '' : 's'}`,
    columns: withBenchColumns(['Component', 'Value', 'Current', 'Power', 'Status']),
    rows,
    numericRows,
  };
}

/**
 * Headless verification sweep generator backed directly by `mnaSolver.ts`.
 * Never mutates or resets the live interactive simulation loop.
 */
export function generateLabObservationTable(input: LabSweepInput): LabObservationTable {
  const { preset, componentOverrides, diyCircuit } = input;
  const psu = getEffectivePsu(preset, input.psu);
  const funcGen = getEffectiveFuncGen(preset, input.funcGen);

  switch (preset.id) {
    case 'lab01-voltage-divider':
      return sweepLab01(preset, psu);
    case 'lab02-rc-lowpass':
      return sweepLab02(preset, funcGen);
    case 'lab03-led-safety':
      return sweepLab03(preset, psu);
    case 'lab04-bridge-rectifier':
      return sweepLab04(preset, funcGen);
    case 'lab05-opamp-clipper':
      return sweepLab05(preset, psu, componentOverrides);
    case 'lab06-stepdown-transformer':
      return sweepLab06(preset, funcGen, componentOverrides);
    case 'lab07-relay-motor':
      return sweepLab07(preset);
    case 'lab08-sensor-mcu':
      return sweepLab08(preset, psu);
    case 'lab09-bjt-ce-amp':
      return sweepLab09(preset, psu);
    case 'lab10-nmos-switch':
      return sweepLab10(preset, psu);
    case DIY_PRESET_ID:
      return buildDiyTelemetryTable(preset, diyCircuit);
    default:
      return sweepLab01(preset, psu);
  }
}
