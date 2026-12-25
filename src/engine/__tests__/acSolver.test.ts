import { describe, expect, it } from 'vitest';
import { compileDiyCircuit, getDiyStarterState } from '../../data/diyCircuits';
import { getPresetById } from '../../data/starterCircuits';
import {
  cAbs,
  cAdd,
  cDiv,
  cMul,
  complex,
  runAcBodeSweep,
  sampleBodeAtFrequency,
  solveAcFrequencyPoint,
  solveComplexLinearSystem,
} from '../index';
import type { Circuit } from '../index';

function assertFiniteBodeResult(result: ReturnType<typeof runAcBodeSweep>) {
  expect(Number.isFinite(result.passbandGainDb)).toBe(true);
  if (result.cutoffHz !== null) expect(Number.isFinite(result.cutoffHz)).toBe(true);
  if (result.cutoffPhaseDeg !== null) expect(Number.isFinite(result.cutoffPhaseDeg)).toBe(true);
  if (result.peakFrequencyHz !== null) expect(Number.isFinite(result.peakFrequencyHz)).toBe(true);
  if (result.upperCutoffHz !== null) expect(Number.isFinite(result.upperCutoffHz)).toBe(true);
  for (const pt of result.points) {
    expect(Number.isFinite(pt.frequencyHz)).toBe(true);
    expect(Number.isFinite(pt.magnitude)).toBe(true);
    expect(Number.isFinite(pt.magnitudeDb)).toBe(true);
    expect(Number.isFinite(pt.phaseDeg)).toBe(true);
    expect(Number.isFinite(pt.wrappedPhaseDeg)).toBe(true);
    expect(Number.isFinite(pt.h.re)).toBe(true);
    expect(Number.isFinite(pt.h.im)).toBe(true);
  }
}

describe('Complex Linear Algebra Solver (complexMatrix.ts)', () => {
  it('solves 2x2 and 3x3 complex systems with machine-precision residual', () => {
    const A = [
      [complex(2, 1), complex(1, -1)],
      [complex(-1, 2), complex(3, 1)],
    ];
    const xTrue = [complex(1, -2), complex(0.5, 1.5)];
    const b = [
      cAdd(cMul(A[0][0], xTrue[0]), cMul(A[0][1], xTrue[1])),
      cAdd(cMul(A[1][0], xTrue[0]), cMul(A[1][1], xTrue[1])),
    ];

    const res = solveComplexLinearSystem(A, b);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    for (let i = 0; i < 2; i++) {
      expect(res.solution[i].re).toBeCloseTo(xTrue[i].re, 12);
      expect(res.solution[i].im).toBeCloseTo(xTrue[i].im, 12);
    }

    // 3x3 system requiring partial pivoting (zero diagonal in row 0)
    const A3 = [
      [complex(0, 0), complex(1, 2), complex(-1, 0)],
      [complex(2, -1), complex(0, 3), complex(1, 1)],
      [complex(1, 0), complex(-2, 1), complex(3, -2)],
    ];
    const x3 = [complex(2, 1), complex(-1, 0.5), complex(0.25, -1.5)];
    const b3 = A3.map((row) =>
      row.reduce((acc, coeff, j) => cAdd(acc, cMul(coeff, x3[j])), complex(0, 0)),
    );

    const res3 = solveComplexLinearSystem(A3, b3);
    expect(res3.ok).toBe(true);
    if (!res3.ok) return;

    for (let i = 0; i < 3; i++) {
      expect(res3.solution[i].re).toBeCloseTo(x3[i].re, 12);
      expect(res3.solution[i].im).toBeCloseTo(x3[i].im, 12);
    }
  });

  it('guards against singular matrices, dimension mismatches, and non-finite entries', () => {
    const singular = [
      [complex(1, 1), complex(2, 2)],
      [complex(2, 2), complex(4, 4)],
    ];
    const resSing = solveComplexLinearSystem(singular, [complex(1, 0), complex(2, 0)]);
    expect(resSing.ok).toBe(false);

    const resDim = solveComplexLinearSystem([[complex(1, 0)]], [complex(1, 0), complex(2, 0)]);
    expect(resDim.ok).toBe(false);

    const resNaN = solveComplexLinearSystem([[complex(Number.NaN, 0)]], [complex(1, 0)]);
    expect(resNaN.ok).toBe(false);

    const divZero = cDiv(complex(1, 0), complex(0, 0));
    expect(Number.isNaN(divZero.re)).toBe(true);
    expect(Number.isNaN(divZero.im)).toBe(true);
    expect(cAbs(complex(3, 4))).toBeCloseTo(5, 12);
  });
});

describe('AC Small-Signal Frequency Sweep Engine (acSolver.ts)', () => {
  it('Lab 02 RC Low-Pass Filter matches textbook -3.01 dB, -45.0°, fc, and -20 dB/dec slope', () => {
    const preset = getPresetById('lab02-rc-lowpass');
    const circuit = preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, false);
    const R = 1000;
    const C = 1e-6;
    const fcAnalytical = 1 / (2 * Math.PI * R * C);

    const atFc = solveAcFrequencyPoint(circuit, fcAnalytical, {
      inputNode: preset.ch1Probe.posNode,
      outputNode: preset.ch2Probe.posNode,
    });
    expect(atFc).not.toBeNull();
    expect(Math.abs(atFc!.magnitudeDb - -3.0103)).toBeLessThan(0.05);
    expect(Math.abs(atFc!.phaseDeg - -45.0)).toBeLessThan(0.5);

    const sweep = runAcBodeSweep(circuit, {
      startHz: 10,
      stopHz: 100000,
      pointsPerDecade: 60,
      inputNode: preset.ch1Probe.posNode,
      outputNode: preset.ch2Probe.posNode,
    });
    expect(sweep.ok).toBe(true);
    expect(sweep.responseType).toBe('lowpass');
    expect(sweep.cutoffHz).not.toBeNull();
    expect(sweep.cutoffPhaseDeg).not.toBeNull();
    assertFiniteBodeResult(sweep);

    const fcErrorPct = Math.abs(sweep.cutoffHz! - fcAnalytical) / fcAnalytical;
    expect(fcErrorPct).toBeLessThan(0.01);
    expect(Math.abs(sweep.cutoffPhaseDeg! - -45.0)).toBeLessThan(0.5);

    // Stopband roll-off slope from 10*fc to 100*fc must be -20.0 dB/dec ± 0.2 dB
    const p10 = sampleBodeAtFrequency(sweep, 10 * fcAnalytical);
    const p100 = sampleBodeAtFrequency(sweep, 100 * fcAnalytical);
    expect(p10).not.toBeNull();
    expect(p100).not.toBeNull();
    const slopePerDec = p100!.magnitudeDb - p10!.magnitudeDb;
    expect(Math.abs(slopePerDec - -20.0)).toBeLessThan(0.2);
  });

  it('RC High-Pass Filter matches textbook -3.01 dB and +45.0° at fc = 1/(2πRC)', () => {
    const R = 1000;
    const C = 1e-6;
    const fcAnalytical = 1 / (2 * Math.PI * R * C);

    const rcHighPass: Circuit = {
      id: 'rc-highpass',
      name: 'RC High-Pass Filter',
      components: [
        { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
        {
          id: 'V_AC',
          type: 'ac_source',
          terminals: { pos: 'v_in', neg: 'gnd' },
          waveform: 'sine',
          amplitude: 5,
          frequency: fcAnalytical,
        },
        { id: 'C1', type: 'capacitor', terminals: { a: 'v_in', b: 'v_out' }, capacitance: C },
        { id: 'R1', type: 'resistor', terminals: { a: 'v_out', b: 'gnd' }, resistance: R },
      ],
    };

    const atFc = solveAcFrequencyPoint(rcHighPass, fcAnalytical, {
      inputNode: 'v_in',
      outputNode: 'v_out',
    });
    expect(atFc).not.toBeNull();
    expect(Math.abs(atFc!.magnitudeDb - -3.0103)).toBeLessThan(0.05);
    expect(Math.abs(atFc!.phaseDeg - 45.0)).toBeLessThan(0.5);

    const sweep = runAcBodeSweep(rcHighPass, {
      startHz: 1,
      stopHz: 100000,
      pointsPerDecade: 60,
      inputNode: 'v_in',
      outputNode: 'v_out',
    });
    expect(sweep.ok).toBe(true);
    expect(sweep.responseType).toBe('highpass');
    expect(sweep.cutoffHz).not.toBeNull();
    expect(Math.abs(sweep.cutoffHz! - fcAnalytical) / fcAnalytical).toBeLessThan(0.01);
    expect(Math.abs(sweep.cutoffPhaseDeg! - 45.0)).toBeLessThan(0.5);
    assertFiniteBodeResult(sweep);
  });

  it('Series RLC Bandpass / Resonant Filter peaks at 0 dB with 0° phase at f0 = 1/(2π√(LC))', () => {
    const L = 10e-3; // 10 mH
    const C = 1e-6; // 1 µF
    const R = 100; // 100 Ω
    const f0 = 1 / (2 * Math.PI * Math.sqrt(L * C));

    const rlcBandpass: Circuit = {
      id: 'rlc-bandpass',
      name: 'Series RLC Bandpass Filter',
      components: [
        { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
        {
          id: 'V_AC',
          type: 'ac_source',
          terminals: { pos: 'v_in', neg: 'gnd' },
          waveform: 'sine',
          amplitude: 5,
          frequency: f0,
        },
        { id: 'L1', type: 'inductor', terminals: { a: 'v_in', b: 'n1' }, inductance: L },
        { id: 'C1', type: 'capacitor', terminals: { a: 'n1', b: 'v_out' }, capacitance: C },
        { id: 'R1', type: 'resistor', terminals: { a: 'v_out', b: 'gnd' }, resistance: R },
      ],
    };

    const atF0 = solveAcFrequencyPoint(rlcBandpass, f0, {
      inputNode: 'v_in',
      outputNode: 'v_out',
    });
    expect(atF0).not.toBeNull();
    expect(Math.abs(atF0!.magnitudeDb - 0)).toBeLessThan(0.05);
    expect(Math.abs(atF0!.phaseDeg - 0)).toBeLessThan(1.0);

    const sweep = runAcBodeSweep(rlcBandpass, {
      startHz: 100,
      stopHz: 20000,
      pointsPerDecade: 60,
      inputNode: 'v_in',
      outputNode: 'v_out',
    });
    expect(sweep.ok).toBe(true);
    expect(sweep.responseType).toBe('bandpass');
    expect(sweep.peakFrequencyHz).not.toBeNull();
    expect(Math.abs(sweep.peakFrequencyHz! - f0) / f0).toBeLessThan(0.05);
    expect(Math.abs(sweep.passbandGainDb)).toBeLessThan(0.05);
    assertFiniteBodeResult(sweep);
  });

  it('Lab 05 Inverting Op-Amp produces flat gain 20*log10(Rf/Rin) and ±180° phase inversion', () => {
    const preset = getPresetById('lab05-opamp-clipper');
    const circuit = preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, false);
    const expectedDb = 20 * Math.log10(3300 / 1000); // ≈ +10.37 dB

    const sweep = runAcBodeSweep(circuit, {
      startHz: 10,
      stopHz: 100000,
      pointsPerDecade: 40,
      inputNode: preset.ch1Probe.posNode,
      outputNode: preset.ch2Probe.posNode,
    });
    expect(sweep.ok).toBe(true);
    expect(sweep.responseType).toBe('flat');
    expect(sweep.isFrequencyDependent).toBe(false);
    expect(sweep.cutoffHz).toBeNull();
    assertFiniteBodeResult(sweep);

    for (const pt of sweep.points) {
      expect(Math.abs(pt.magnitudeDb - expectedDb)).toBeLessThan(0.1);
      expect(Math.abs(Math.abs(pt.wrappedPhaseDeg) - 180)).toBeLessThan(0.5);
    }
  });

  it('handles blank DIY canvas, missing ground, zero-valued parts, and open circuits cleanly', () => {
    // 1. Blank DIY canvas
    const blankCircuit = compileDiyCircuit(getDiyStarterState('blank'));
    const blankRes = runAcBodeSweep(blankCircuit, {
      inputNode: 'v_in',
      outputNode: 'v_out',
    });
    expect(blankRes.ok).toBe(false);
    expect(blankRes.status).toBe('no_circuit');
    assertFiniteBodeResult(blankRes);

    // 2. Missing ground
    const noGround: Circuit = {
      components: [
        { id: 'R1', type: 'resistor', terminals: { a: 'a', b: 'b' }, resistance: 1000 },
      ],
    };
    const ngRes = runAcBodeSweep(noGround, { inputNode: 'a', outputNode: 'b' });
    expect(ngRes.ok).toBe(false);
    expect(ngRes.status).toBe('no_ground');
    assertFiniteBodeResult(ngRes);

    // 3. Zero-valued components (R=0, C=0, L=0)
    const zeroParts: Circuit = {
      components: [
        { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
        {
          id: 'V1',
          type: 'ac_source',
          terminals: { pos: 'v_in', neg: 'gnd' },
          waveform: 'sine',
          amplitude: 5,
          frequency: 100,
        },
        { id: 'L1', type: 'inductor', terminals: { a: 'v_in', b: 'n1' }, inductance: 0 },
        { id: 'C1', type: 'capacitor', terminals: { a: 'n1', b: 'v_out' }, capacitance: 0 },
        { id: 'R1', type: 'resistor', terminals: { a: 'v_out', b: 'gnd' }, resistance: 0 },
      ],
    };
    const zeroRes = runAcBodeSweep(zeroParts, {
      inputNode: 'v_in',
      outputNode: 'v_out',
    });
    expect(zeroRes.ok).toBe(true);
    assertFiniteBodeResult(zeroRes);

    // 4. Open circuit (open switch separating output)
    const openCircuit: Circuit = {
      components: [
        { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
        {
          id: 'V1',
          type: 'ac_source',
          terminals: { pos: 'v_in', neg: 'gnd' },
          waveform: 'sine',
          amplitude: 5,
          frequency: 100,
        },
        { id: 'SW1', type: 'switch', terminals: { a: 'v_in', b: 'v_out' }, closed: false },
        { id: 'R1', type: 'resistor', terminals: { a: 'v_out', b: 'gnd' }, resistance: 1000 },
      ],
    };
    const openRes = runAcBodeSweep(openCircuit, {
      inputNode: 'v_in',
      outputNode: 'v_out',
    });
    expect(openRes.ok).toBe(true);
    assertFiniteBodeResult(openRes);
    expect(openRes.passbandGainDb).toBeLessThan(-60);

    // 5. Missing output probe (unset / ground)
    const lab02 = getPresetById('lab02-rc-lowpass');
    const noProbe = runAcBodeSweep(
      lab02.buildCircuit(lab02.defaultPsu, lab02.defaultFuncGen, false),
      { inputNode: 'v_in', outputNode: 'gnd' },
    );
    expect(noProbe.ok).toBe(false);
    expect(noProbe.status).toBe('no_output_probe');
    assertFiniteBodeResult(noProbe);
  });
});
