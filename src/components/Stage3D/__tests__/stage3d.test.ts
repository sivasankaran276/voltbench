import { describe, expect, it } from 'vitest';
import { getDiyStarterState } from '../../../data/diyCircuits';
import type { BenchPsuSettings, FunctionGenSettings } from '../../../data/starterCircuits';
import { buildDiyBreadboardLayout } from '../diyBenchAdapter';
import {
  BB_CENTER_2D_X,
  BB_CENTER_2D_Y,
  BB_TOP_Y,
  computeBreadboardHolePositions3D,
  point2DTo3D,
} from '../coordUtils';
import {
  DEFAULT_CUTAWAY_PARAMS,
  createCutawaySolver,
  resolveCutawayReadout,
  stepCutawaySolver,
} from '../cutawayPhysics';

const DEFAULT_PSU: BenchPsuSettings = {
  voltage: 6.0,
  currentLimit: 2.0,
  enabled: true,
};

const DEFAULT_FG: FunctionGenSettings = {
  waveform: 'sine',
  frequency: 50,
  amplitudeVpp: 12.0,
  enabled: true,
};

describe('Stage3D coordinate utils & cutaway MNA physics', () => {
  it('generates 800 finite breadboard tie-point holes centered on the 3D bench', () => {
    const holes = computeBreadboardHolePositions3D();
    expect(holes).toHaveLength(800);
    for (const [x, y, z] of holes) {
      expect(Number.isFinite(x)).toBe(true);
      expect(Number.isFinite(y)).toBe(true);
      expect(Number.isFinite(z)).toBe(true);
    }
    const center = point2DTo3D({ x: BB_CENTER_2D_X, y: BB_CENTER_2D_Y });
    expect(center[0]).toBeCloseTo(0, 6);
    expect(center[1]).toBeCloseTo(BB_TOP_Y, 6);
    expect(center[2]).toBeCloseTo(0, 6);
  });

  it('solves Single-Phase Transformer cutaway with exact Vs = n * Vp coupling', () => {
    const params = { ...DEFAULT_CUTAWAY_PARAMS, turnsRatio: 0.5 };
    const solver = createCutawaySolver('transformer', DEFAULT_PSU, DEFAULT_FG, params);
    // Advance slightly off zero crossing
    stepCutawaySolver(solver, DEFAULT_PSU, DEFAULT_FG, params, 0.016, 0.5);
    const readout = resolveCutawayReadout('transformer', null, solver.lastResult);

    expect(readout).toBeDefined();
    expect(readout?.type).toBe('transformer');
    const vp = readout?.primaryVoltage ?? 0;
    const vs = readout?.secondaryVoltage ?? 0;
    expect(Math.abs(vp)).toBeGreaterThan(0.1);
    expect(vs).toBeCloseTo(vp * 0.5, 3);
  });

  it('solves SPDT Relay cutaway with pull-in (30mA) and drop-out (15mA) hysteresis', () => {
    const lowPsu: BenchPsuSettings = { voltage: 1.0, currentLimit: 1.0, enabled: true };
    const midPsu: BenchPsuSettings = { voltage: 2.2, currentLimit: 1.0, enabled: true };
    const highPsu: BenchPsuSettings = { voltage: 5.0, currentLimit: 1.0, enabled: true };

    // Starts released at 1.0V (10mA < 30mA pull-in)
    const solver = createCutawaySolver('relay', lowPsu, DEFAULT_FG, DEFAULT_CUTAWAY_PARAMS);
    let readout = resolveCutawayReadout('relay', null, solver.lastResult);
    expect(readout?.energized).toBe(false);
    expect(readout?.activeContact).toBe('NC');

    // Raise to 5.0V (50mA >= 30mA) -> pulls in to NO
    stepCutawaySolver(solver, highPsu, DEFAULT_FG, DEFAULT_CUTAWAY_PARAMS, 0.016, 0.5);
    readout = resolveCutawayReadout('relay', null, solver.lastResult);
    expect(readout?.energized).toBe(true);
    expect(readout?.activeContact).toBe('NO');

    // Drop to 2.2V (22mA, between 15mA drop-out and 30mA pull-in) -> stays latched in NO!
    stepCutawaySolver(solver, midPsu, DEFAULT_FG, DEFAULT_CUTAWAY_PARAMS, 0.016, 0.5);
    readout = resolveCutawayReadout('relay', null, solver.lastResult);
    expect(readout?.energized).toBe(true);
    expect(readout?.activeContact).toBe('NO');

    // Drop to 1.0V (10mA < 15mA drop-out) -> releases back to NC
    stepCutawaySolver(solver, lowPsu, DEFAULT_FG, DEFAULT_CUTAWAY_PARAMS, 0.016, 0.5);
    readout = resolveCutawayReadout('relay', null, solver.lastResult);
    expect(readout?.energized).toBe(false);
    expect(readout?.activeContact).toBe('NC');
  });

  it('solves Brushed DC Motor cutaway angular velocity omega and reverses with polarity', () => {
    const fwdParams = { ...DEFAULT_CUTAWAY_PARAMS, motorPolarity: 1 as const };
    const solver = createCutawaySolver('dc_motor', DEFAULT_PSU, DEFAULT_FG, fwdParams);
    for (let i = 0; i < 20; i++) {
      stepCutawaySolver(solver, DEFAULT_PSU, DEFAULT_FG, fwdParams, 0.016, 0.6);
    }
    const fwdReadout = resolveCutawayReadout('dc_motor', null, solver.lastResult);
    expect(fwdReadout?.omega).toBeGreaterThan(20);
    expect(fwdReadout?.backEmf).toBeGreaterThan(1.0);

    // Flip polarity -> motor decelerates and reverses omega < 0
    const revParams = { ...DEFAULT_CUTAWAY_PARAMS, motorPolarity: -1 as const };
    for (let i = 0; i < 60; i++) {
      stepCutawaySolver(solver, DEFAULT_PSU, DEFAULT_FG, revParams, 0.02, 0.8);
    }
    const revReadout = resolveCutawayReadout('dc_motor', null, solver.lastResult);
    expect(revReadout?.omega).toBeLessThan(-20);
  });

  it('maps DIY Sandbox circuits dynamically into 3D Bench placements and arched jumper wires', () => {
    const zenerDiy = getDiyStarterState('zener-5v1');
    const layout = buildDiyBreadboardLayout(zenerDiy);

    expect(layout.components).toHaveLength(zenerDiy.components.length);
    expect(layout.wires).toHaveLength(zenerDiy.wires.length);
    for (const placement of layout.components) {
      expect(Number.isFinite(placement.center.x)).toBe(true);
      expect(Number.isFinite(placement.center.y)).toBe(true);
    }
    expect(layout.components.some((c) => c.kind === 'zener')).toBe(true);
    expect(layout.components.some((c) => c.kind === 'dc_source')).toBe(true);
    expect(layout.components.some((c) => c.kind === 'ground')).toBe(true);
  });

  it('maps NPN BJT and N-MOSFET DIY components to dedicated 3D transistor kinds with finite p1/p2/p3', () => {
    const bjtDiy = getDiyStarterState('bjt-switch');
    const withNmos = {
      ...bjtDiy,
      components: [
        ...bjtDiy.components,
        {
          id: 'M1',
          type: 'nmos' as const,
          x: 680,
          y: 280,
          rotation: 0 as const,
          params: { vth: 2.0, kp: 0.02, lambda: 0.02, maxPower: 1.0 },
        },
      ],
    };
    const layout = buildDiyBreadboardLayout(withNmos);
    const q1 = layout.components.find((c) => c.componentId === 'Q1');
    const m1 = layout.components.find((c) => c.componentId === 'M1');
    expect(q1?.kind).toBe('npn_bjt');
    expect(q1?.p3).toBeDefined();
    expect(Number.isFinite(q1!.p3!.x)).toBe(true);
    expect(Number.isFinite(q1!.p3!.y)).toBe(true);

    expect(m1?.kind).toBe('nmos');
    expect(m1?.p3).toBeDefined();
    expect(Number.isFinite(m1!.p3!.x)).toBe(true);
    expect(Number.isFinite(m1!.p3!.y)).toBe(true);
  });
});
