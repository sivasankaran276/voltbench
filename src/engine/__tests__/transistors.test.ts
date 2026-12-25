import { describe, expect, it } from 'vitest';
import { generateSpiceNetlist } from '../../utils/spiceExport';
import {
  createInitialState,
  runAcBodeSweep,
  runDcSweep,
  solveDC,
  stepTransient,
} from '../index';
import type { Circuit, DcSourceComponent, SimulationResult } from '../types';

function assertAllFinite(record: Record<string, number>, context = ''): void {
  for (const [key, value] of Object.entries(record)) {
    expect(
      Number.isFinite(value),
      `Expected finite value for "${key}"${context ? ` (${context})` : ''}, got ${value}`,
    ).toBe(true);
  }
}

function assertFiniteResult(res: SimulationResult, context = ''): void {
  assertAllFinite(res.nodeVoltages, context);
  for (const [id, ro] of Object.entries(res.components)) {
    expect(Number.isFinite(ro.voltageDrop), `${id}.voltageDrop ${context}`).toBe(true);
    expect(Number.isFinite(ro.current), `${id}.current ${context}`).toBe(true);
    expect(Number.isFinite(ro.power), `${id}.power ${context}`).toBe(true);
    if (ro.vbe !== undefined) expect(Number.isFinite(ro.vbe)).toBe(true);
    if (ro.vbc !== undefined) expect(Number.isFinite(ro.vbc)).toBe(true);
    if (ro.vce !== undefined) expect(Number.isFinite(ro.vce)).toBe(true);
    if (ro.ib !== undefined) expect(Number.isFinite(ro.ib)).toBe(true);
    if (ro.ic !== undefined) expect(Number.isFinite(ro.ic)).toBe(true);
    if (ro.ie !== undefined) expect(Number.isFinite(ro.ie)).toBe(true);
    if (ro.vgs !== undefined) expect(Number.isFinite(ro.vgs)).toBe(true);
    if (ro.vds !== undefined) expect(Number.isFinite(ro.vds)).toBe(true);
    if (ro.id !== undefined) expect(Number.isFinite(ro.id)).toBe(true);
  }
}

function makeBjtCommonEmitter(vcc: number, rc: number, rb: number, vbb: number, beta = 100): Circuit {
  return {
    name: 'NPN Common-Emitter',
    components: [
      { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
      { id: 'VCC', type: 'dc_source', terminals: { pos: 'vcc', neg: 'gnd' }, voltage: vcc },
      { id: 'VBB', type: 'dc_source', terminals: { pos: 'vbb', neg: 'gnd' }, voltage: vbb },
      { id: 'RC', type: 'resistor', terminals: { a: 'vcc', b: 'vc' }, resistance: rc, ratedPower: 10 },
      { id: 'RB', type: 'resistor', terminals: { a: 'vbb', b: 'vb' }, resistance: rb, ratedPower: 10 },
      {
        id: 'Q1',
        type: 'npn_bjt',
        label: 'Q1',
        terminals: { collector: 'vc', base: 'vb', emitter: 'gnd' },
        beta,
        betaR: 1,
        is: 1e-14,
        vt: 0.02585,
        vaf: 100,
        maxPower: 0.625,
      },
    ],
  };
}

function makeNmosDirectTest(vgs: number, vds: number, vth = 2.0, kp = 0.02, lambda = 0.02): Circuit {
  return {
    name: 'NMOS Direct Characterization',
    components: [
      { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
      { id: 'VGS', type: 'dc_source', terminals: { pos: 'vg', neg: 'gnd' }, voltage: vgs },
      { id: 'VDS', type: 'dc_source', terminals: { pos: 'vd', neg: 'gnd' }, voltage: vds },
      {
        id: 'M1',
        type: 'nmos',
        label: 'M1',
        terminals: { drain: 'vd', gate: 'vg', source: 'gnd' },
        vth,
        kp,
        lambda,
        maxPower: 1.0,
      },
    ],
  };
}

describe('Stage 3A — NPN BJT Physics (Ebers-Moll + pnjlim)', () => {
  it('verifies cutoff region (V_BB = 0 V)', () => {
    const res = solveDC(makeBjtCommonEmitter(12, 1000, 100_000, 0));
    expect(res.converged).toBe(true);
    assertFiniteResult(res, 'BJT cutoff');
    const q = res.components['Q1'];
    expect(q.bjtRegion).toBe('cutoff');
    expect(Math.abs(q.ic ?? 0)).toBeLessThan(1e-6);
    expect(res.nodeVoltages['vc']).toBeCloseTo(12, 3);
    expect(res.explanation.some((line) => line.includes('Q1') && line.includes('cutoff'))).toBe(true);
  });

  it('verifies forward-active region (V_CC=12V, R_C=1k, R_B=100k, V_BB=5V, beta=100)', () => {
    const res = solveDC(makeBjtCommonEmitter(12, 1000, 100_000, 5, 100));
    expect(res.converged).toBe(true);
    assertFiniteResult(res, 'BJT active');
    const q = res.components['Q1'];

    expect(q.bjtRegion).toBe('active');
    expect(q.vbe!).toBeGreaterThanOrEqual(0.65);
    expect(q.vbe!).toBeLessThanOrEqual(0.75);

    const betaEffExpected = 100 * (1 - q.vbc! / 100);
    const betaMeasured = q.ic! / q.ib!;
    expect(Math.abs(betaMeasured - betaEffExpected) / betaEffExpected).toBeLessThan(0.001);
    expect(Math.abs(betaMeasured - 100) / 100).toBeLessThan(0.15);

    expect(q.vce!).toBeCloseTo(12 - q.ic! * 1000, 4);
    expect(q.vce!).toBeCloseTo(12 - (q.ic! + 1e-9 * q.vce!) * 1000, 9);
    expect(q.ie!).toBeCloseTo(q.ic! + q.ib!, 9);

    expect(
      res.explanation.some(
        (line) =>
          line.includes('active') &&
          line.includes('V_BE') &&
          line.includes('V_CE') &&
          line.includes('I_C'),
      ),
    ).toBe(true);
  });

  it('verifies saturation region (R_B=10k, V_BB=5V, R_C=1k, V_CC=5V)', () => {
    const res = solveDC(makeBjtCommonEmitter(5, 1000, 10_000, 5, 100));
    expect(res.converged).toBe(true);
    assertFiniteResult(res, 'BJT saturation');
    const q = res.components['Q1'];
    expect(q.bjtRegion).toBe('saturation');
    expect(q.vce!).toBeLessThan(0.3);
    expect(res.explanation.some((line) => line.includes('Q1') && line.includes('saturation'))).toBe(true);
  });

  it('triggers OVERHEAT fault when BJT power exceeds maxPower (0.625 W)', () => {
    // Low R_C and strong base drive push dissipation well above 0.625 W
    const res = solveDC(makeBjtCommonEmitter(12, 10, 1000, 5, 100));
    expect(res.converged).toBe(true);
    assertFiniteResult(res, 'BJT overheat');
    const q = res.components['Q1'];
    const expectedP = q.vce! * q.ic! + q.vbe! * q.ib!;
    expect(q.power).toBeCloseTo(expectedP, 6);
    expect(q.power).toBeGreaterThan(0.625);
    expect(q.overheated).toBe(true);
    expect(res.faults.some((f) => f.type === 'OVERHEAT' && f.componentId === 'Q1')).toBe(true);
  });
});

describe('Stage 3A — N-Channel MOSFET Physics (Shichman-Hodges Level-1)', () => {
  it('verifies cutoff region (V_GS < V_TH)', () => {
    const res = solveDC(makeNmosDirectTest(1.0, 5.0));
    expect(res.converged).toBe(true);
    assertFiniteResult(res, 'NMOS cutoff');
    const m = res.components['M1'];
    expect(m.mosfetRegion).toBe('cutoff');
    expect(Math.abs(m.id ?? 0)).toBeLessThan(1e-6);
    expect(res.explanation.some((line) => line.includes('M1') && line.includes('cutoff'))).toBe(true);
  });

  it('verifies saturation region (V_GS=4V, V_TH=2V, V_DS=5V)', () => {
    const vgs = 4;
    const vth = 2;
    const vds = 5;
    const kp = 0.02;
    const lambda = 0.02;
    const expectedId = 0.5 * kp * (vgs - vth) ** 2 * (1 + lambda * vds); // 0.044 A

    const res = solveDC(makeNmosDirectTest(vgs, vds, vth, kp, lambda));
    expect(res.converged).toBe(true);
    assertFiniteResult(res, 'NMOS saturation');
    const m = res.components['M1'];
    expect(m.mosfetRegion).toBe('saturation');
    expect(Math.abs(m.id! - expectedId) / expectedId).toBeLessThan(0.01);
    expect(m.power).toBeCloseTo(vds * m.id!, 6);
    expect(res.explanation.some((line) => line.includes('M1') && line.includes('saturation'))).toBe(true);
  });

  it('verifies triode region (V_GS=5V, V_TH=2V, V_DS=0.5V)', () => {
    const vgs = 5;
    const vth = 2;
    const vds = 0.5;
    const kp = 0.02;
    const lambda = 0.02;
    const expectedId = kp * ((vgs - vth) * vds - 0.5 * vds ** 2) * (1 + lambda * vds); // 0.027775 A

    const res = solveDC(makeNmosDirectTest(vgs, vds, vth, kp, lambda));
    expect(res.converged).toBe(true);
    assertFiniteResult(res, 'NMOS triode');
    const m = res.components['M1'];
    expect(m.mosfetRegion).toBe('triode');
    expect(Math.abs(m.id! - expectedId) / expectedId).toBeLessThan(0.01);
    expect(res.explanation.some((line) => line.includes('M1') && line.includes('triode'))).toBe(true);
  });
});

describe('Stage 3A — Small-Signal AC Linearization for Transistors', () => {
  it('computes accurate midband gain -gm*(Rc||ro) and 180° phase inversion on a CE BJT amplifier', () => {
    const rc = 2200;
    const ceAmp: Circuit = {
      name: 'CE BJT Amplifier',
      components: [
        { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
        { id: 'VCC', type: 'dc_source', terminals: { pos: 'vcc', neg: 'gnd' }, voltage: 12 },
        { id: 'VBB', type: 'dc_source', terminals: { pos: 'vbb', neg: 'gnd' }, voltage: 0.68 },
        {
          id: 'VIN',
          type: 'ac_source',
          terminals: { pos: 'vin', neg: 'gnd' },
          waveform: 'sine',
          amplitude: 0.01,
          frequency: 1000,
        },
        { id: 'CIN', type: 'capacitor', terminals: { a: 'vin', b: 'vb' }, capacitance: 10e-6 },
        { id: 'RB', type: 'resistor', terminals: { a: 'vbb', b: 'vb' }, resistance: 100_000 },
        { id: 'RC', type: 'resistor', terminals: { a: 'vcc', b: 'vc' }, resistance: rc, ratedPower: 1 },
        {
          id: 'Q1',
          type: 'npn_bjt',
          terminals: { collector: 'vc', base: 'vb', emitter: 'gnd' },
          beta: 100,
          is: 1e-14,
          vt: 0.02585,
          vaf: 100,
        },
      ],
    };

    const dc = solveDC(ceAmp);
    expect(dc.converged).toBe(true);
    const q = dc.components['Q1'];
    expect(q.bjtRegion).toBe('active');
    const gm = q.gm!;
    const go = q.go!;
    const ro = 1 / go;
    const rcParallelRo = (rc * ro) / (rc + ro);
    const expectedMagGain = gm * rcParallelRo;

    const bode = runAcBodeSweep(ceAmp, {
      startHz: 100,
      stopHz: 100_000,
      pointsPerDecade: 20,
      acSourceId: 'VIN',
      inputNode: 'vin',
      outputNode: 'vc',
    });
    expect(bode.ok).toBe(true);
    // Midband sample near 10 kHz (well above Cin/RB highpass corner ~1 Hz)
    const midPoint = bode.points.reduce((best, p) =>
      Math.abs(p.frequencyHz - 10_000) < Math.abs(best.frequencyHz - 10_000) ? p : best,
    );
    expect(Math.abs(midPoint.magnitude - expectedMagGain) / expectedMagGain).toBeLessThan(0.05);
    expect(Math.abs(Math.abs(midPoint.wrappedPhaseDeg) - 180)).toBeLessThan(1.0);
  });

  it('computes accurate midband gain -gm*(Rd||ro) and 180° phase inversion on a CS NMOS amplifier', () => {
    const rd = 200;
    const csAmp: Circuit = {
      name: 'CS NMOS Amplifier',
      components: [
        { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
        { id: 'VDD', type: 'dc_source', terminals: { pos: 'vdd', neg: 'gnd' }, voltage: 12 },
        { id: 'VGG', type: 'dc_source', terminals: { pos: 'vgg', neg: 'gnd' }, voltage: 3.5 },
        {
          id: 'VIN',
          type: 'ac_source',
          terminals: { pos: 'vin', neg: 'gnd' },
          waveform: 'sine',
          amplitude: 0.05,
          frequency: 1000,
        },
        { id: 'CIN', type: 'capacitor', terminals: { a: 'vin', b: 'vg' }, capacitance: 10e-6 },
        { id: 'RG', type: 'resistor', terminals: { a: 'vgg', b: 'vg' }, resistance: 100_000 },
        { id: 'RD', type: 'resistor', terminals: { a: 'vdd', b: 'vd' }, resistance: rd, ratedPower: 2 },
        {
          id: 'M1',
          type: 'nmos',
          terminals: { drain: 'vd', gate: 'vg', source: 'gnd' },
          vth: 2.0,
          kp: 0.02,
          lambda: 0.02,
        },
      ],
    };

    const dc = solveDC(csAmp);
    expect(dc.converged).toBe(true);
    const m = dc.components['M1'];
    expect(m.mosfetRegion).toBe('saturation');
    const ro = 1 / m.gds!;
    const rdParallelRo = (rd * ro) / (rd + ro);
    const expectedMagGain = m.gm! * rdParallelRo;

    const bode = runAcBodeSweep(csAmp, {
      startHz: 100,
      stopHz: 100_000,
      pointsPerDecade: 20,
      acSourceId: 'VIN',
      inputNode: 'vin',
      outputNode: 'vd',
    });
    expect(bode.ok).toBe(true);
    const midPoint = bode.points.reduce((best, p) =>
      Math.abs(p.frequencyHz - 10_000) < Math.abs(best.frequencyHz - 10_000) ? p : best,
    );
    expect(Math.abs(midPoint.magnitude - expectedMagGain) / expectedMagGain).toBeLessThan(0.05);
    expect(Math.abs(Math.abs(midPoint.wrappedPhaseDeg) - 180)).toBeLessThan(1.0);
  });
});

describe('Stage 3A — Headless DC Sweep & I-V Curve Tracer', () => {
  it('runs a single transfer sweep (V_out vs V_in) with warm-starting and monotonic drop', () => {
    const inverter = makeBjtCommonEmitter(5, 1000, 10_000, 0, 100);
    const sweep = runDcSweep(inverter, {
      sourceId: 'VBB',
      startV: 0,
      stopV: 5,
      steps: 51,
      nodes: ['vc', 'vb'],
      componentIds: ['Q1', 'RC'],
    });

    expect(sweep.ok).toBe(true);
    expect(sweep.series).toHaveLength(1);
    expect(sweep.points).toHaveLength(51);
    expect(sweep.points[0].nodeVoltages['vc']).toBeCloseTo(5.0, 2);
    expect(sweep.points[sweep.points.length - 1].nodeVoltages['vc']).toBeLessThan(0.3);
    expect(sweep.averageIterations).toBeLessThanOrEqual(5);

    for (let i = 0; i < sweep.points.length; i++) {
      const pt = sweep.points[i];
      expect(pt.converged).toBe(true);
      assertAllFinite(pt.nodeVoltages, `transfer step ${i}`);
      assertAllFinite(pt.branchCurrents, `transfer step ${i}`);
      if (i > 0) {
        expect(pt.nodeVoltages['vc']).toBeLessThanOrEqual(
          sweep.points[i - 1].nodeVoltages['vc'] + 1e-6,
        );
      }
    }
  });

  it('runs a nested 4-curve MOSFET I_D vs V_DS family sweep with finite monotonic curves', () => {
    const mosfetBench = makeNmosDirectTest(2.5, 0);
    const vgsLevels = [2.5, 3.0, 3.5, 4.0];
    const sweep = runDcSweep(mosfetBench, {
      sourceId: 'VDS',
      startV: 0,
      stopV: 8,
      steps: 33,
      secondary: {
        sourceId: 'VGS',
        parameter: 'voltage',
        values: vgsLevels,
        label: 'V_GS',
      },
    });

    expect(sweep.ok).toBe(true);
    expect(sweep.series).toHaveLength(4);

    for (let s = 0; s < sweep.series.length; s++) {
      const curve = sweep.series[s];
      expect(curve.secondaryValue).toBe(vgsLevels[s]);
      expect(curve.points).toHaveLength(33);
      for (let i = 0; i < curve.points.length; i++) {
        const pt = curve.points[i];
        expect(pt.converged).toBe(true);
        const id = pt.mosfetReadouts['M1'].id;
        expect(Number.isFinite(id)).toBe(true);
        if (i > 0) {
          expect(id).toBeGreaterThanOrEqual(curve.points[i - 1].mosfetReadouts['M1'].id - 1e-9);
        }
        if (s > 0 && pt.sweepValue > 0.5) {
          expect(id).toBeGreaterThan(sweep.series[s - 1].points[i].mosfetReadouts['M1'].id);
        }
      }
    }
  });

  it('runs a nested 3-curve BJT I_C vs V_CE family sweep cleanly', () => {
    const bjtBench = makeBjtCommonEmitter(0, 10, 100_000, 1.0, 100);
    const vbbLevels = [1.5, 2.5, 3.5];
    const sweep = runDcSweep(bjtBench, {
      sourceId: 'VCC',
      startV: 0,
      stopV: 10,
      steps: 26,
      secondary: {
        sourceId: 'VBB',
        parameter: 'voltage',
        values: vbbLevels,
        label: 'V_BB',
      },
    });

    expect(sweep.ok).toBe(true);
    expect(sweep.series).toHaveLength(3);
    for (let s = 0; s < sweep.series.length; s++) {
      const curve = sweep.series[s];
      for (let i = 0; i < curve.points.length; i++) {
        const pt = curve.points[i];
        expect(pt.converged).toBe(true);
        expect(Number.isFinite(pt.bjtReadouts['Q1'].ic)).toBe(true);
        if (i > 0) {
          expect(pt.bjtReadouts['Q1'].ic).toBeGreaterThanOrEqual(
            curve.points[i - 1].bjtReadouts['Q1'].ic - 1e-8,
          );
        }
      }
    }
  });
});

describe('Stage 3A — Extreme Stress & Convergence Stability Tests', () => {
  it('handles V_CC = 0 V, V_CC = 50 V, and reversed polarity (V_CC = -12 V) without NaN/Infinity', () => {
    // BJT extremes
    for (const vcc of [0, 50, -12]) {
      const res = solveDC(makeBjtCommonEmitter(vcc, 1000, 100_000, 5, 100));
      assertFiniteResult(res, `BJT V_CC=${vcc}`);
      expect(res.faults.some((f) => f.type === 'SINGULAR_MATRIX')).toBe(false);
    }

    // Reversed-polarity BJT with collector below base by >0.45V and emitter at ground
    const revBjt = solveDC(makeBjtCommonEmitter(-12, 1000, 100_000, 0, 100));
    assertFiniteResult(revBjt, 'BJT reverse polarity V_BB=0');
    expect(revBjt.converged).toBe(true);

    // NMOS extremes including symmetric drain/source reversal (V_DS = -12 V)
    for (const vds of [0, 50, -12]) {
      const res = solveDC(makeNmosDirectTest(4, vds));
      expect(res.converged).toBe(true);
      assertFiniteResult(res, `NMOS V_DS=${vds}`);
      expect(res.faults.some((f) => f.type === 'SINGULAR_MATRIX')).toBe(false);
      if (vds < 0) {
        expect(res.components['M1'].id!).toBeLessThan(0);
      }
    }
  });

  it('survives floating base (npn_bjt) and floating gate (nmos) without singular matrix or NaN', () => {
    const floatingBase: Circuit = {
      components: [
        { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
        { id: 'VCC', type: 'dc_source', terminals: { pos: 'vcc', neg: 'gnd' }, voltage: 12 },
        { id: 'RC', type: 'resistor', terminals: { a: 'vcc', b: 'vc' }, resistance: 1000 },
        {
          id: 'Q1',
          type: 'npn_bjt',
          terminals: { collector: 'vc', base: 'vb_float', emitter: 'gnd' },
        },
      ],
    };
    const resBjt = solveDC(floatingBase);
    assertFiniteResult(resBjt, 'BJT floating base');
    expect(resBjt.faults.some((f) => f.type === 'SINGULAR_MATRIX')).toBe(false);

    const floatingGate: Circuit = {
      components: [
        { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
        { id: 'VDD', type: 'dc_source', terminals: { pos: 'vdd', neg: 'gnd' }, voltage: 12 },
        { id: 'RD', type: 'resistor', terminals: { a: 'vdd', b: 'vd' }, resistance: 1000 },
        {
          id: 'M1',
          type: 'nmos',
          terminals: { drain: 'vd', gate: 'vg_float', source: 'gnd' },
        },
      ],
    };
    const resMos = solveDC(floatingGate);
    assertFiniteResult(resMos, 'NMOS floating gate');
    expect(resMos.faults.some((f) => f.type === 'SINGULAR_MATRIX')).toBe(false);
  });

  it('survives instantaneous 0 V -> 12 V step pulse across 50 transient steps', () => {
    const baseCircuit: Circuit = {
      name: 'Transistor Pulse Stress',
      components: [
        { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
        { id: 'VCC', type: 'dc_source', terminals: { pos: 'vcc', neg: 'gnd' }, voltage: 0 },
        { id: 'VIN', type: 'dc_source', terminals: { pos: 'vin', neg: 'gnd' }, voltage: 0 },
        { id: 'RC', type: 'resistor', terminals: { a: 'vcc', b: 'vc' }, resistance: 1000, ratedPower: 2 },
        { id: 'RB', type: 'resistor', terminals: { a: 'vin', b: 'vb' }, resistance: 10_000, ratedPower: 2 },
        { id: 'Q1', type: 'npn_bjt', terminals: { collector: 'vc', base: 'vb', emitter: 'gnd' } },
        { id: 'RD', type: 'resistor', terminals: { a: 'vcc', b: 'vd' }, resistance: 1000, ratedPower: 2 },
        { id: 'M1', type: 'nmos', terminals: { drain: 'vd', gate: 'vin', source: 'gnd' } },
        { id: 'C_OUT', type: 'capacitor', terminals: { a: 'vc', b: 'gnd' }, capacitance: 1e-6 },
      ],
    };

    let state = createInitialState(baseCircuit);
    const dt = 0.0001;

    for (let step = 0; step < 50; step++) {
      const pulseHigh = step >= 5 && step < 30;
      const vcc = pulseHigh ? 12 : 0;
      const vin = pulseHigh ? 12 : 0;
      const circuit: Circuit = {
        ...baseCircuit,
        components: baseCircuit.components.map((c) => {
          if (c.id === 'VCC') return { ...(c as DcSourceComponent), voltage: vcc };
          if (c.id === 'VIN') return { ...(c as DcSourceComponent), voltage: vin };
          return c;
        }),
      };

      const res = stepTransient(circuit, state, dt);
      assertFiniteResult(res, `pulse step ${step}`);
      expect(res.faults.some((f) => f.type === 'SINGULAR_MATRIX')).toBe(false);
      state = res.state;
    }
  });
});

describe('Stage 3A — SPICE .cir Export for Transistors', () => {
  it('emits valid Q and M cards with .model Q2N2222 NPN(...) and .model M2N7000 NMOS(...)', () => {
    const combo: Circuit = {
      name: 'BJT + NMOS Export Test',
      components: [
        { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
        { id: 'VCC', type: 'dc_source', terminals: { pos: 'vcc', neg: 'gnd' }, voltage: 12 },
        { id: 'RC', type: 'resistor', terminals: { a: 'vcc', b: 'vc' }, resistance: 1000 },
        { id: 'RB', type: 'resistor', terminals: { a: 'vcc', b: 'vb' }, resistance: 100_000 },
        {
          id: 'Q1',
          type: 'npn_bjt',
          terminals: { collector: 'vc', base: 'vb', emitter: 'gnd' },
          beta: 120,
          vaf: 100,
        },
        { id: 'RD', type: 'resistor', terminals: { a: 'vcc', b: 'vd' }, resistance: 1000 },
        {
          id: 'M1',
          type: 'nmos',
          terminals: { drain: 'vd', gate: 'vc', source: 'gnd' },
          vth: 2.0,
          kp: 0.02,
          lambda: 0.02,
        },
      ],
    };

    const cir = generateSpiceNetlist(combo, { title: combo.name });
    expect(cir).not.toContain('NaN');
    expect(cir).not.toContain('undefined');
    expect(cir).toContain('Q1 vc vb 0 Q2N2222');
    expect(cir).toContain('.model Q2N2222 NPN(');
    expect(cir).toContain('Bf=120');
    expect(cir).toContain('M1 vd vc 0 0 M2N7000');
    expect(cir).toContain('.model M2N7000 NMOS(Level=1 Vto=2 Kp=20m Lambda=20m)');
    expect(cir.trim().endsWith('.end')).toBe(true);
  });
});
