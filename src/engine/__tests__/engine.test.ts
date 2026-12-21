import { describe, expect, it } from 'vitest';
import {
  createInitialState,
  evaluateAcSource,
  runTransient,
  solveDC,
  solveLinearSystem,
  stepTransient,
} from '../index';
import type { Circuit, DcSourceComponent } from '../types';

function assertAllFinite(record: Record<string, number>): void {
  for (const [key, value] of Object.entries(record)) {
    expect(Number.isFinite(value), `Expected finite value for "${key}", got ${value}`).toBe(true);
  }
}

describe('VoltBench Physics Engine', () => {
  describe('Matrix Solver (Gaussian Elimination with Partial Pivoting)', () => {
    it('solves well-conditioned linear systems accurately without mutating inputs', () => {
      const A = [
        [0, 2, 1],
        [1, -2, -3],
        [-1, 1, 2],
      ];
      const b = [-8, 0, 3];
      const aSnapshot = structuredClone(A);
      const bSnapshot = [...b];

      const res = solveLinearSystem(A, b);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.solution[0]).toBeCloseTo(-4, 9);
        expect(res.solution[1]).toBeCloseTo(-5, 9);
        expect(res.solution[2]).toBeCloseTo(2, 9);
      }
      expect(A).toEqual(aSnapshot);
      expect(b).toEqual(bSnapshot);
    });

    it('detects singular matrices cleanly without returning NaN', () => {
      const A = [
        [1, 2],
        [2, 4],
      ];
      const b = [3, 6];
      const res = solveLinearSystem(A, b);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.singular).toBe(true);
      }
    });
  });

  describe('Core Required Physics Verifications', () => {
    it('10V across two 1kOhm resistors gives 5.0V +/- 0.01V at midpoint', () => {
      const circuit: Circuit = {
        name: 'Voltage Divider',
        components: [
          { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
          {
            id: 'V1',
            type: 'dc_source',
            label: 'V1',
            terminals: { pos: 'vin', neg: 'gnd' },
            voltage: 10,
          },
          {
            id: 'R1',
            type: 'resistor',
            label: 'R1',
            terminals: { a: 'vin', b: 'mid' },
            resistance: 1000,
          },
          {
            id: 'R2',
            type: 'resistor',
            label: 'R2',
            terminals: { a: 'mid', b: 'gnd' },
            resistance: 1000,
          },
        ],
      };

      const res = solveDC(circuit);
      expect(res.converged).toBe(true);
      expect(res.faults).toHaveLength(0);
      expect(Math.abs(res.nodeVoltages['mid'] - 5.0)).toBeLessThanOrEqual(0.01);
      expect(res.nodeVoltages['vin']).toBeCloseTo(10.0, 5);
      expect(res.components['R1'].current).toBeCloseTo(0.005, 5);
      expect(res.components['V1'].current).toBeCloseTo(0.005, 5);
      expect(res.explanation.length).toBeGreaterThanOrEqual(3);
      expect(res.explanation.length).toBeLessThanOrEqual(4);
    });

    it('RC step response (R = 1kOhm, C = 100uF) reaches ~63.2% of Vin at t = 100ms via transient stepping', () => {
      const vin = 10;
      const circuit: Circuit = {
        name: 'RC Step Response',
        components: [
          { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
          {
            id: 'V1',
            type: 'dc_source',
            label: 'V1',
            terminals: { pos: 'in', neg: 'gnd' },
            voltage: vin,
          },
          {
            id: 'R1',
            type: 'resistor',
            label: 'R1',
            terminals: { a: 'in', b: 'vc' },
            resistance: 1000,
          },
          {
            id: 'C1',
            type: 'capacitor',
            label: 'C1',
            terminals: { a: 'vc', b: 'gnd' },
            capacitance: 100e-6,
            initialVoltage: 0,
          },
        ],
      };

      // tau = R * C = 1000 * 100e-6 = 0.1 s = 100 ms
      // Use dt = 0.5 ms (200 steps) for high Backward Euler accuracy
      const steps = runTransient(circuit, 0.1, 0.0005);
      const atTau = steps[steps.length - 1];

      expect(atTau.converged).toBe(true);
      expect(atTau.time).toBeCloseTo(0.1, 6);
      const ratio = atTau.nodeVoltages['vc'] / vin;
      // Exact 1 - e^-1 = 0.63212; Backward Euler with 200 steps gives ~0.6312
      expect(ratio).toBeGreaterThan(0.625);
      expect(ratio).toBeLessThan(0.64);
      expect(atTau.components['C1'].current).toBeGreaterThan(0);
      expect(atTau.explanation.length).toBeGreaterThanOrEqual(3);
      expect(atTau.explanation.length).toBeLessThanOrEqual(4);
    });

    it('100Ohm resistor across 10V (1W > 0.25W) triggers OVERHEAT warning', () => {
      const circuit: Circuit = {
        name: 'Overheated Resistor',
        components: [
          { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
          {
            id: 'V1',
            type: 'dc_source',
            terminals: { pos: 'vcc', neg: 'gnd' },
            voltage: 10,
          },
          {
            id: 'R1',
            type: 'resistor',
            label: 'R1',
            terminals: { a: 'vcc', b: 'gnd' },
            resistance: 100,
            // Default ratedPower is 0.25 W
          },
        ],
      };

      const res = solveDC(circuit);
      expect(res.converged).toBe(true);
      expect(res.components['R1'].power).toBeCloseTo(1.0, 4);
      expect(res.components['R1'].overheated).toBe(true);

      const overheatFault = res.faults.find(
        (f) => f.type === 'OVERHEAT' && f.componentId === 'R1',
      );
      expect(overheatFault).toBeDefined();
      expect(overheatFault?.severity).toBe('warning');
      expect(overheatFault?.measuredValue).toBeCloseTo(1.0, 4);
      expect(overheatFault?.threshold).toBeCloseTo(0.25, 4);
    });

    it('inverting op-amp (gain -10, Vin = 2V, rails +/-12V) clips at -12V and flags RAIL_CLIPPING', () => {
      const circuit: Circuit = {
        name: 'Inverting Op-Amp Clipper',
        components: [
          { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
          {
            id: 'Vin',
            type: 'dc_source',
            terminals: { pos: 'in', neg: 'gnd' },
            voltage: 2,
          },
          {
            id: 'Rin',
            type: 'resistor',
            terminals: { a: 'in', b: 'inv' },
            resistance: 1000,
          },
          {
            id: 'Rf',
            type: 'resistor',
            terminals: { a: 'inv', b: 'out' },
            resistance: 10000,
          },
          {
            id: 'U1',
            type: 'opamp',
            label: 'U1',
            terminals: {
              nonInverting: 'gnd',
              inverting: 'inv',
              out: 'out',
            },
            openLoopGain: 1e5,
            vSatPos: 12,
            vSatNeg: -12,
          },
        ],
      };

      const res = solveDC(circuit);
      expect(res.converged).toBe(true);
      expect(res.nodeVoltages['out']).toBeCloseTo(-12.0, 4);
      expect(res.components['U1'].opAmpRegion).toBe('sat_neg');
      expect(res.components['U1'].clipping).toBe(true);

      const clipFault = res.faults.find(
        (f) => f.type === 'RAIL_CLIPPING' && f.componentId === 'U1',
      );
      expect(clipFault).toBeDefined();

      // Verify linear (non-clipping) behavior when Vin = 0.5V -> Vout = -5.0V
      const linearCircuit: Circuit = {
        ...circuit,
        components: circuit.components.map((c) =>
          c.id === 'Vin' ? { ...(c as DcSourceComponent), voltage: 0.5 } : c,
        ),
      };
      const linearRes = solveDC(linearCircuit);
      expect(linearRes.converged).toBe(true);
      expect(linearRes.nodeVoltages['out']).toBeCloseTo(-5.0, 2);
      expect(linearRes.components['U1'].opAmpRegion).toBe('linear');
      expect(linearRes.faults.some((f) => f.type === 'RAIL_CLIPPING')).toBe(false);
    });

    it('2:1 step-down transformer gives half voltage on secondary (and Ip = -n*Is)', () => {
      const circuit: Circuit = {
        name: '2:1 Step-Down Transformer',
        components: [
          { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
          {
            id: 'V1',
            type: 'ac_source',
            label: 'V1',
            terminals: { pos: 'p1', neg: 'gnd' },
            waveform: 'sine',
            amplitude: 20, // 20V peak
            frequency: 50,
          },
          {
            id: 'T1',
            type: 'transformer',
            label: 'T1',
            terminals: { p1: 'p1', p2: 'gnd', s1: 's1', s2: 'gnd' },
            turnsRatio: 0.5, // 2:1 step-down (Vs = 0.5 * Vp)
          },
          {
            id: 'RL',
            type: 'resistor',
            label: 'RL',
            terminals: { a: 's1', b: 'gnd' },
            resistance: 1000,
            ratedPower: 1,
          },
        ],
      };

      // Step to quarter period of 50Hz: t = 5ms => sin(2*pi*50*0.005) = sin(pi/2) = +1 => Vp = 20V
      const res = stepTransient(circuit, createInitialState(circuit), 0.005);
      expect(res.converged).toBe(true);
      expect(res.nodeVoltages['p1']).toBeCloseTo(20.0, 4);
      expect(res.nodeVoltages['s1']).toBeCloseTo(10.0, 4);
      expect(res.components['T1'].primaryVoltage).toBeCloseTo(20.0, 4);
      expect(res.components['T1'].secondaryVoltage).toBeCloseTo(10.0, 4);

      // Verify Ip = -n * Is
      const isVal = res.components['T1'].secondaryCurrent!;
      const ipVal = res.components['T1'].primaryCurrent!;
      expect(Math.abs(isVal)).toBeCloseTo(0.01, 5); // 10V / 1kOhm = 10mA
      expect(ipVal).toBeCloseTo(-0.5 * isVal, 6);
    });

    it('SPDT relay switches from NC to NO when coil current exceeds pull-in threshold and obeys hysteresis', () => {
      const makeRelayCircuit = (coilVoltage: number): Circuit => ({
        name: 'SPDT Relay Control',
        components: [
          { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
          {
            id: 'Vcoil',
            type: 'dc_source',
            terminals: { pos: 'coil_in', neg: 'gnd' },
            voltage: coilVoltage,
          },
          {
            id: 'Vload',
            type: 'dc_source',
            terminals: { pos: 'com', neg: 'gnd' },
            voltage: 12,
          },
          {
            id: 'K1',
            type: 'relay',
            label: 'K1',
            terminals: {
              coilA: 'coil_in',
              coilB: 'gnd',
              common: 'com',
              nc: 'nc_node',
              no: 'no_node',
            },
            coilResistance: 100, // 100 Ohm => 3V = 30mA pull-in, 1.5V = 15mA drop-out
            pullInCurrent: 0.03,
            dropOutCurrent: 0.015,
          },
          {
            id: 'Rnc',
            type: 'resistor',
            terminals: { a: 'nc_node', b: 'gnd' },
            resistance: 1000,
          },
          {
            id: 'Rno',
            type: 'resistor',
            terminals: { a: 'no_node', b: 'gnd' },
            resistance: 1000,
          },
        ],
      });

      // Step 1: Coil at 1V (10mA < 30mA pull-in) -> stays de-energized (NC active)
      let state = createInitialState(makeRelayCircuit(1));
      const rLow = stepTransient(makeRelayCircuit(1), state, 0.001);
      expect(rLow.converged).toBe(true);
      expect(rLow.components['K1'].energized).toBe(false);
      expect(rLow.components['K1'].activeContact).toBe('NC');
      expect(rLow.nodeVoltages['nc_node']).toBeCloseTo(12.0, 2);
      expect(rLow.nodeVoltages['no_node']).toBeCloseTo(0.0, 3);
      state = rLow.state;

      // Step 2: Coil rises to 5V (50mA >= 30mA pull-in) -> switches to NO!
      const rHigh = stepTransient(makeRelayCircuit(5), state, 0.001);
      expect(rHigh.converged).toBe(true);
      expect(rHigh.components['K1'].energized).toBe(true);
      expect(rHigh.components['K1'].activeContact).toBe('NO');
      expect(rHigh.nodeVoltages['no_node']).toBeCloseTo(12.0, 2);
      expect(rHigh.nodeVoltages['nc_node']).toBeCloseTo(0.0, 3);
      state = rHigh.state;

      // Step 3: Hysteresis check — coil drops to 2V (20mA: between 15mA drop-out and 30mA pull-in) -> stays energized!
      const rHold = stepTransient(makeRelayCircuit(2), state, 0.001);
      expect(rHold.components['K1'].energized).toBe(true);
      expect(rHold.components['K1'].activeContact).toBe('NO');
      state = rHold.state;

      // Step 4: Coil drops to 1V (10mA <= 15mA drop-out) -> releases back to NC!
      const rDrop = stepTransient(makeRelayCircuit(1), state, 0.001);
      expect(rDrop.components['K1'].energized).toBe(false);
      expect(rDrop.components['K1'].activeContact).toBe('NC');
      expect(rDrop.nodeVoltages['nc_node']).toBeCloseTo(12.0, 2);
      expect(rDrop.nodeVoltages['no_node']).toBeCloseTo(0.0, 3);
    });

    it('DC motor spins up to positive steady-state omega with positive Back-EMF', () => {
      const circuit: Circuit = {
        name: 'Brushed DC Motor Spin-Up',
        components: [
          { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
          {
            id: 'V1',
            type: 'dc_source',
            label: 'V1',
            terminals: { pos: 'vcc', neg: 'gnd' },
            voltage: 12,
          },
          {
            id: 'M1',
            type: 'dc_motor',
            label: 'M1',
            terminals: { pos: 'vcc', neg: 'gnd' },
            ra: 2.0,
            la: 0.005,
            ke: 0.05,
            kt: 0.05,
            inertia: 1e-4,
            damping: 1e-4,
          },
        ],
      };

      // Analytical steady-state:
      // R_eq_ss = Ra + Ke*Kt/B = 2 + (0.05*0.05)/1e-4 = 27 Ohm
      // Ia_ss = 12 / 27 = 0.4444 A
      // omega_ss = Kt * Ia_ss / B = 222.22 rad/s
      // Eb_ss = Ke * omega_ss = 11.111 V
      const results = runTransient(circuit, 0.8, 0.002);
      const first = results[0].components['M1'];
      const steady = results[results.length - 1].components['M1'];

      expect(results[results.length - 1].converged).toBe(true);
      expect(steady.omega!).toBeGreaterThan(first.omega!);
      expect(steady.omega!).toBeGreaterThan(200);
      expect(steady.omega!).toBeCloseTo(222.22, 0);
      expect(steady.backEmf!).toBeGreaterThan(10);
      expect(steady.backEmf!).toBeCloseTo(11.111, 1);
      // Startup inrush current exceeds steady-state current due to rising Back-EMF
      expect(first.current).toBeGreaterThan(steady.current);
      expect(steady.current).toBeCloseTo(12 / 27, 2);
      expect(results[results.length - 1].explanation.length).toBeGreaterThanOrEqual(3);
      expect(results[results.length - 1].explanation.length).toBeLessThanOrEqual(4);
    });
  });

  describe('Additional Device Models, Fault Engine & Explainer Coverage', () => {
    it('models diode forward conduction (Vf = 0.7V) and reverse blocking', () => {
      const forwardCircuit: Circuit = {
        components: [
          { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
          { id: 'V1', type: 'dc_source', terminals: { pos: 'in', neg: 'gnd' }, voltage: 5 },
          { id: 'R1', type: 'resistor', terminals: { a: 'in', b: 'anode' }, resistance: 1000 },
          { id: 'D1', type: 'diode', terminals: { anode: 'anode', cathode: 'gnd' }, vf: 0.7 },
        ],
      };
      const fwd = solveDC(forwardCircuit);
      expect(fwd.converged).toBe(true);
      expect(fwd.components['D1'].conducting).toBe(true);
      expect(fwd.nodeVoltages['anode']).toBeCloseTo(0.7, 2);
      expect(fwd.components['D1'].current).toBeCloseTo(0.0043, 4);

      const reverseCircuit: Circuit = {
        components: [
          { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
          { id: 'V1', type: 'dc_source', terminals: { pos: 'in', neg: 'gnd' }, voltage: -5 },
          { id: 'R1', type: 'resistor', terminals: { a: 'in', b: 'anode' }, resistance: 1000 },
          { id: 'D1', type: 'diode', terminals: { anode: 'anode', cathode: 'gnd' }, vf: 0.7 },
        ],
      };
      const rev = solveDC(reverseCircuit);
      expect(rev.converged).toBe(true);
      expect(rev.components['D1'].conducting).toBe(false);
      expect(Math.abs(rev.components['D1'].current)).toBeLessThan(1e-8);
    });

    it('detects LED_OVERCURRENT when LED current exceeds 20mA and stays safe below 20mA', () => {
      const makeLedCircuit = (resistorOhm: number): Circuit => ({
        components: [
          { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
          { id: 'V1', type: 'dc_source', terminals: { pos: 'vcc', neg: 'gnd' }, voltage: 5 },
          { id: 'R1', type: 'resistor', terminals: { a: 'vcc', b: 'anode' }, resistance: resistorOhm },
          { id: 'LED1', type: 'led', terminals: { anode: 'anode', cathode: 'gnd' } },
        ],
      });

      const unsafe = solveDC(makeLedCircuit(100)); // (5 - 2) / 100 = 30mA > 20mA
      expect(unsafe.components['LED1'].conducting).toBe(true);
      expect(unsafe.components['LED1'].burnedOut).toBe(true);
      expect(unsafe.faults.some((f) => f.type === 'LED_OVERCURRENT')).toBe(true);

      const safe = solveDC(makeLedCircuit(300)); // (5 - 2) / 300 = 10mA < 20mA
      expect(safe.components['LED1'].conducting).toBe(true);
      expect(safe.components['LED1'].burnedOut).toBe(false);
      expect(safe.faults.some((f) => f.type === 'LED_OVERCURRENT')).toBe(false);
    });

    it('models RL step response, SPST switches, AC waveforms, and wire net merging', () => {
      // AC waveforms
      const sineSrc = {
        id: 'AC1',
        type: 'ac_source' as const,
        terminals: { pos: 'a', neg: 'gnd' },
        waveform: 'sine' as const,
        amplitude: 10,
        frequency: 100,
      };
      expect(evaluateAcSource(sineSrc, 0.0025, 'transient')).toBeCloseTo(10, 6);
      expect(evaluateAcSource({ ...sineSrc, waveform: 'square' }, 0.002, 'transient')).toBeCloseTo(10, 6);
      expect(evaluateAcSource({ ...sineSrc, waveform: 'square' }, 0.007, 'transient')).toBeCloseTo(-10, 6);
      expect(evaluateAcSource({ ...sineSrc, waveform: 'triangle' }, 0.0025, 'transient')).toBeCloseTo(10, 6);
      expect(evaluateAcSource({ ...sineSrc, waveform: 'triangle' }, 0.0075, 'transient')).toBeCloseTo(-10, 6);

      // RL transient with wire connecting V1 to R1 and closed switch
      // R = 10 Ohm, L = 0.1 H => tau = L/R = 10 ms; I(tau) = 1A * (1 - e^-1) = 0.632 A
      const rlCircuit: Circuit = {
        components: [
          { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
          { id: 'V1', type: 'dc_source', terminals: { pos: 'src_out', neg: 'gnd' }, voltage: 10 },
          { id: 'SW1', type: 'switch', terminals: { a: 'sw_in', b: 'r_in' }, closed: true },
          { id: 'R1', type: 'resistor', terminals: { a: 'r_in', b: 'l_in' }, resistance: 10, ratedPower: 20 },
          { id: 'L1', type: 'inductor', terminals: { a: 'l_in', b: 'gnd' }, inductance: 0.1 },
        ],
        wires: [{ id: 'W1', from: 'src_out', to: 'sw_in' }],
      };

      const rlSteps = runTransient(rlCircuit, 0.01, 0.0001);
      const atTau = rlSteps[rlSteps.length - 1];
      expect(atTau.components['L1'].current).toBeGreaterThan(0.62);
      expect(atTau.components['L1'].current).toBeLessThan(0.645);
    });

    it('detects floating nodes and shorted voltage sources without ever returning NaN', () => {
      // Floating node circuit
      const floatingCircuit: Circuit = {
        components: [
          { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
          { id: 'V1', type: 'dc_source', terminals: { pos: 'vcc', neg: 'gnd' }, voltage: 5 },
          { id: 'R1', type: 'resistor', terminals: { a: 'vcc', b: 'gnd' }, resistance: 1000 },
          { id: 'R_float', type: 'resistor', terminals: { a: 'iso1', b: 'iso2' }, resistance: 1000 },
        ],
      };
      const floatRes = solveDC(floatingCircuit);
      assertAllFinite(floatRes.nodeVoltages);
      expect(floatRes.faults.some((f) => f.type === 'FLOATING_NODE')).toBe(true);

      // Directly shorted voltage source
      const shortedCircuit: Circuit = {
        components: [
          { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
          { id: 'V1', type: 'dc_source', terminals: { pos: 'n1', neg: 'gnd' }, voltage: 10 },
        ],
        wires: [{ id: 'W_short', from: 'n1', to: 'gnd' }],
      };
      const shortRes = solveDC(shortedCircuit);
      expect(shortRes.converged).toBe(false);
      assertAllFinite(shortRes.nodeVoltages);
      expect(shortRes.faults.some((f) => f.type === 'SHORTED_VOLTAGE_SOURCE')).toBe(true);
      expect(shortRes.explanation.length).toBeGreaterThanOrEqual(3);
      expect(shortRes.explanation.length).toBeLessThanOrEqual(4);
    });

    it('potentiometer divides voltage cleanly across midpoint and arbitrary wiper positions', () => {
      const buildPotCircuit = (position: number): Circuit => ({
        name: 'Potentiometer Divider',
        components: [
          { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
          {
            id: 'V1',
            type: 'dc_source',
            label: 'V1',
            terminals: { pos: 'vcc', neg: 'gnd' },
            voltage: 10,
          },
          {
            id: 'POT1',
            type: 'potentiometer',
            label: 'POT1',
            terminals: { a: 'vcc', wiper: 'v_w', b: 'gnd' },
            resistance: 10000,
            position,
          },
        ],
      });

      // Midpoint (position = 0.5) -> R1 = 5k, R2 = 5k -> V_wiper = 5.0 V
      const mid = solveDC(buildPotCircuit(0.5));
      expect(mid.converged).toBe(true);
      expect(mid.faults).toHaveLength(0);
      expect(mid.nodeVoltages['v_w']).toBeCloseTo(5.0, 3);
      expect(mid.components['POT1'].r1).toBeCloseTo(5000, 1);
      expect(mid.components['POT1'].r2).toBeCloseTo(5000, 1);
      expect(mid.explanation.some((line) => line.includes('Potentiometer') && line.includes('50%'))).toBe(true);

      // position = 0.25 -> R1 = 2.5k, R2 = 7.5k -> V_wiper = 10 * 7.5 / 10 = 7.5 V
      const quarter = solveDC(buildPotCircuit(0.25));
      expect(quarter.converged).toBe(true);
      expect(quarter.nodeVoltages['v_w']).toBeCloseTo(7.5, 3);

      // position = 0.80 -> R1 = 8k, R2 = 2k -> V_wiper = 10 * 2 / 10 = 2.0 V
      const eighty = solveDC(buildPotCircuit(0.8));
      expect(eighty.converged).toBe(true);
      expect(eighty.nodeVoltages['v_w']).toBeCloseTo(2.0, 3);

      // Extreme endpoints stay numerically finite via max(1e-3, ...)
      const zero = solveDC(buildPotCircuit(0));
      const full = solveDC(buildPotCircuit(1));
      assertAllFinite(zero.nodeVoltages);
      assertAllFinite(full.nodeVoltages);
      expect(zero.nodeVoltages['v_w']).toBeCloseTo(10.0, 2);
      expect(full.nodeVoltages['v_w']).toBeCloseTo(0.0, 2);
    });

    it('Zener diode regulates reverse breakdown at 5.1V, blocks below Vz, and conducts forward at 0.7V', () => {
      const buildZenerReg = (vin: number): Circuit => ({
        name: 'Zener 5.1V Regulator',
        components: [
          { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
          {
            id: 'V1',
            type: 'dc_source',
            label: 'V1',
            terminals: { pos: 'vin', neg: 'gnd' },
            voltage: vin,
          },
          {
            id: 'R1',
            type: 'resistor',
            label: 'R1',
            terminals: { a: 'vin', b: 'vout' },
            resistance: 220,
            ratedPower: 1.0,
          },
          {
            id: 'Z1',
            type: 'zener',
            label: 'Z1',
            terminals: { anode: 'gnd', cathode: 'vout' },
            vf: 0.7,
            vz: 5.1,
          },
          {
            id: 'RL',
            type: 'resistor',
            label: 'RL',
            terminals: { a: 'vout', b: 'gnd' },
            resistance: 1000,
          },
        ],
      });

      // 12V input -> Zener enters reverse breakdown and regulates vout ≈ 5.1 V
      const reg = solveDC(buildZenerReg(12));
      expect(reg.converged).toBe(true);
      expect(reg.faults).toHaveLength(0);
      expect(reg.nodeVoltages['vout']).toBeGreaterThan(5.05);
      expect(reg.nodeVoltages['vout']).toBeLessThan(5.2);
      expect(reg.components['Z1'].zenerState).toBe('breakdown');
      expect(reg.components['Z1'].conducting).toBe(true);
      expect(reg.components['Z1'].current).toBeLessThan(-0.02); // Reverse shunt current > 20 mA
      expect(reg.explanation.some((line) => line.includes('Zener') && line.includes('breakdown'))).toBe(true);

      // 4V input -> below 5.1V Zener breakdown (divider gives 4 * 1000 / 1220 ≈ 3.28 V) -> blocking
      const belowVz = solveDC(buildZenerReg(4));
      expect(belowVz.converged).toBe(true);
      expect(belowVz.components['Z1'].zenerState).toBe('blocking');
      expect(belowVz.components['Z1'].conducting).toBe(false);
      expect(belowVz.nodeVoltages['vout']).toBeCloseTo((4 * 1000) / 1220, 2);

      // -5V input -> Zener is forward-biased (anode=GND > cathode=vout) -> clamps at ~ -0.7 V
      const fwd = solveDC(buildZenerReg(-5));
      expect(fwd.converged).toBe(true);
      expect(fwd.components['Z1'].zenerState).toBe('forward');
      expect(fwd.components['Z1'].conducting).toBe(true);
      expect(fwd.nodeVoltages['vout']).toBeCloseTo(-0.7, 1);
    });
  });
});
