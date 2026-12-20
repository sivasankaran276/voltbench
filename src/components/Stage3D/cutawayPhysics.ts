import {
  DEFAULT_MOTOR_DAMPING,
  DEFAULT_MOTOR_INERTIA,
  DEFAULT_MOTOR_KE,
  DEFAULT_MOTOR_KT,
  DEFAULT_MOTOR_LA,
  DEFAULT_MOTOR_RA,
  DEFAULT_RELAY_COIL_RESISTANCE,
  DEFAULT_RELAY_DROP_OUT_CURRENT,
  DEFAULT_RELAY_PULL_IN_CURRENT,
  createInitialState,
  stepTransient,
} from '../../engine';
import type {
  Circuit,
  ComponentReadout,
  SimulationResult,
  SimulationState,
} from '../../engine';
import type { BenchPsuSettings, FunctionGenSettings } from '../../data/starterCircuits';

export type CutawayDeviceType = 'transformer' | 'relay' | 'dc_motor';

export interface CutawayDeviceParams {
  /** Transformer turns ratio n = Ns / Np (default 0.5 for 2:1 step-down). */
  turnsRatio: number;
  /** DC Motor polarity multiplier (+1 forward, -1 reverse). */
  motorPolarity: 1 | -1;
  /** External mechanical brake torque on DC motor shaft in N*m. */
  motorLoadTorque: number;
}

export const DEFAULT_CUTAWAY_PARAMS: CutawayDeviceParams = {
  turnsRatio: 0.5,
  motorPolarity: 1,
  motorLoadTorque: 0,
};

/**
 * Builds a live MNA circuit for the selected 3D electrical cutaway device driven
 * directly by the Bench Power Supply and Function Generator settings.
 */
export function buildCutawayCircuit(
  device: CutawayDeviceType,
  psu: BenchPsuSettings,
  funcGen: FunctionGenSettings,
  params: CutawayDeviceParams,
): Circuit {
  if (device === 'transformer') {
    const safeTurns = Math.min(Math.max(params.turnsRatio, 0.25), 4);
    return {
      id: 'cutaway-transformer',
      name: 'Single-Phase Transformer Cutaway',
      nodes: [
        { id: 'gnd', label: 'GND', isGround: true },
        { id: 'p_hot', label: 'Primary +' },
        { id: 's_hot', label: 'Secondary +' },
      ],
      components: [
        { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
        {
          id: 'V_AC',
          type: 'ac_source',
          label: 'Function Gen',
          terminals: { pos: 'p_hot', neg: 'gnd' },
          waveform: funcGen.waveform,
          amplitude: funcGen.amplitudeVpp / 2,
          frequency: Math.max(funcGen.frequency, 1),
          enabled: funcGen.enabled,
        },
        {
          id: 'T1',
          type: 'transformer',
          label: 'T1 (Single-Phase)',
          terminals: { p1: 'p_hot', p2: 'gnd', s1: 's_hot', s2: 'gnd' },
          turnsRatio: safeTurns,
        },
        {
          id: 'R_LOAD',
          type: 'resistor',
          label: 'Secondary Load (100Ω)',
          terminals: { a: 's_hot', b: 'gnd' },
          resistance: 100,
          ratedPower: 5,
        },
      ],
    };
  }

  if (device === 'relay') {
    return {
      id: 'cutaway-relay',
      name: 'SPDT Electromagnetic Relay Cutaway',
      nodes: [
        { id: 'gnd', label: 'GND', isGround: true },
        { id: 'v_coil', label: 'Coil +' },
        { id: 'v_com', label: 'COM (+12V)' },
        { id: 'v_nc', label: 'NC Contact' },
        { id: 'v_no', label: 'NO Contact' },
      ],
      components: [
        { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
        {
          id: 'V_COIL',
          type: 'dc_source',
          label: 'Bench PSU (Coil)',
          terminals: { pos: 'v_coil', neg: 'gnd' },
          voltage: psu.voltage,
          currentLimit: psu.currentLimit,
          enabled: psu.enabled,
        },
        {
          id: 'V_CONTACT',
          type: 'dc_source',
          label: 'Load Bus (12V)',
          terminals: { pos: 'v_com', neg: 'gnd' },
          voltage: 12,
          enabled: true,
        },
        {
          id: 'K1',
          type: 'relay',
          label: 'K1 (SPDT Relay)',
          terminals: {
            coilA: 'v_coil',
            coilB: 'gnd',
            common: 'v_com',
            nc: 'v_nc',
            no: 'v_no',
          },
          coilResistance: DEFAULT_RELAY_COIL_RESISTANCE,
          pullInCurrent: DEFAULT_RELAY_PULL_IN_CURRENT,
          dropOutCurrent: DEFAULT_RELAY_DROP_OUT_CURRENT,
        },
        {
          id: 'R_NC',
          type: 'resistor',
          label: 'NC Load',
          terminals: { a: 'v_nc', b: 'gnd' },
          resistance: 470,
          ratedPower: 1,
        },
        {
          id: 'R_NO',
          type: 'resistor',
          label: 'NO Load',
          terminals: { a: 'v_no', b: 'gnd' },
          resistance: 470,
          ratedPower: 1,
        },
      ],
    };
  }

  // Brushed DC Motor
  const driveVoltage = psu.enabled ? psu.voltage * params.motorPolarity : 0;
  return {
    id: 'cutaway-dc-motor',
    name: 'Brushed DC Motor Cutaway',
    nodes: [
      { id: 'gnd', label: 'GND', isGround: true },
      { id: 'v_arm', label: 'Armature +' },
    ],
    components: [
      { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
      {
        id: 'V_ARM',
        type: 'dc_source',
        label: 'Bench PSU (Armature)',
        terminals: { pos: 'v_arm', neg: 'gnd' },
        voltage: driveVoltage,
        currentLimit: psu.currentLimit,
        enabled: psu.enabled,
      },
      {
        id: 'M1',
        type: 'dc_motor',
        label: 'M1 (Brushed DC)',
        terminals: { pos: 'v_arm', neg: 'gnd' },
        ra: DEFAULT_MOTOR_RA,
        la: DEFAULT_MOTOR_LA,
        ke: DEFAULT_MOTOR_KE,
        kt: DEFAULT_MOTOR_KT,
        inertia: DEFAULT_MOTOR_INERTIA,
        damping: DEFAULT_MOTOR_DAMPING,
        loadTorque: Math.max(0, params.motorLoadTorque),
      },
    ],
  };
}

export interface CutawaySolverInstance {
  device: CutawayDeviceType;
  state: SimulationState;
  lastResult: SimulationResult;
}

/** Creates and pre-warms a dedicated MNA solver instance for a cutaway device. */
export function createCutawaySolver(
  device: CutawayDeviceType,
  psu: BenchPsuSettings,
  funcGen: FunctionGenSettings,
  params: CutawayDeviceParams,
): CutawaySolverInstance {
  const circuit = buildCutawayCircuit(device, psu, funcGen, params);
  let state = createInitialState(circuit);
  const dt = device === 'transformer'
    ? Math.min(Math.max(1 / (Math.max(funcGen.frequency, 1) * 60), 1e-5), 0.005)
    : 0.002;

  // Brief warmup so initial motor omega / relay latch / transformer phase start populated
  const warmupSteps = device === 'dc_motor' ? 40 : 8;
  let lastResult = stepTransient(circuit, state, dt);
  state = lastResult.state;
  for (let i = 1; i < warmupSteps; i++) {
    lastResult = stepTransient(circuit, state, dt);
    state = lastResult.state;
  }

  return { device, state, lastResult };
}

/** Steps the cutaway MNA solver forward smoothly in 60fps animation loops. */
export function stepCutawaySolver(
  instance: CutawaySolverInstance,
  psu: BenchPsuSettings,
  funcGen: FunctionGenSettings,
  params: CutawayDeviceParams,
  elapsedSec: number,
  speed: number,
): SimulationResult {
  const circuit = buildCutawayCircuit(instance.device, psu, funcGen, params);
  const clampedElapsed = Math.min(Math.max(elapsedSec, 1 / 240), 0.05);

  if (instance.device === 'transformer') {
    // Visual AC advancement scaled smoothly so 1 Hz .. 10 kHz flux loops are always clear & accurate
    const freq = Math.max(funcGen.frequency, 1);
    const visualCyclesPerSec = Math.min(Math.max(0.35 + Math.log10(freq) * 0.55, 0.35), 2.8) * (0.4 + speed * 1.1);
    const dt = (clampedElapsed * visualCyclesPerSec) / freq;
    const res = stepTransient(circuit, instance.state, Math.max(dt, 1e-6));
    instance.state = res.state;
    instance.lastResult = res;
    return res;
  }

  // Relay & DC motor electromechanical stepping (sub-stepped for smooth transient spin-up)
  const subSteps = 3;
  const dt = (clampedElapsed * (0.5 + speed * 1.2)) / subSteps;
  let res = instance.lastResult;
  for (let i = 0; i < subSteps; i++) {
    res = stepTransient(circuit, instance.state, Math.max(dt, 1e-4));
    instance.state = res.state;
  }
  instance.lastResult = res;
  return res;
}

/** Finds a live ComponentReadout from the main circuit if it contains this device type, else from the cutaway solver. */
export function resolveCutawayReadout(
  device: CutawayDeviceType,
  mainResult: SimulationResult | null,
  cutawayResult: SimulationResult | null,
): ComponentReadout | undefined {
  if (mainResult) {
    const match = Object.values(mainResult.components).find((c) => c.type === device);
    if (match) return match;
  }
  if (cutawayResult) {
    return Object.values(cutawayResult.components).find((c) => c.type === device);
  }
  return undefined;
}
