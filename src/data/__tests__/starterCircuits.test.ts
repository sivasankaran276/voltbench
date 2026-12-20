import { describe, expect, it } from 'vitest';
import { runTransient } from '../../engine';
import { getPresetById } from '../starterCircuits';

describe('Starter Lab Circuits', () => {
  it('Lab 04 Full-Wave Bridge Rectifier converges with ~4.4V DC, low ripple, and zero faults', () => {
    const preset = getPresetById('lab04-bridge-rectifier');
    const circuit = preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, false);

    // 50 Hz => 20ms period; run 100ms (5 cycles) with dt = 0.25ms (400 steps)
    const results = runTransient(circuit, 0.1, 0.00025);
    const tail = results.slice(-80); // last 1 full cycle (20 ms)

    let vMin = Infinity;
    let vMax = -Infinity;
    let vSum = 0;

    for (const r of tail) {
      expect(r.converged).toBe(true);
      expect(r.faults).toHaveLength(0);
      const vOut = r.nodeVoltages['v_out'];
      if (vOut < vMin) vMin = vOut;
      if (vOut > vMax) vMax = vOut;
      vSum += vOut;
    }

    const vDc = vSum / tail.length;
    const ripple = vMax - vMin;

    // 12 Vpp = 6 V peak, minus 2*0.7V diode drop => ~4.6 V peak, ~4.35 V DC, ~0.35-0.55 Vpp ripple
    expect(vDc).toBeGreaterThan(4.0);
    expect(vDc).toBeLessThan(4.7);
    expect(ripple).toBeGreaterThan(0.15);
    expect(ripple).toBeLessThan(0.8);
  });

  it('Lab 04 Fault Injection triggers OVERHEAT fault on overloaded R1', () => {
    const preset = getPresetById('lab04-bridge-rectifier');
    const faultCircuit = preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, true);

    const results = runTransient(faultCircuit, 0.06, 0.00025);
    const hasOverheat = results.some((r) =>
      r.faults.some((f) => f.type === 'OVERHEAT' && f.componentId === 'R1'),
    );
    expect(hasOverheat).toBe(true);
  });

  it('Lab 05 Inverting Op-Amp clips cleanly with RAIL_CLIPPING when fault is injected', () => {
    const preset = getPresetById('lab05-opamp-clipper');
    const faultCircuit = preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, true);

    // 100 Hz => quarter cycle = 2.5 ms where Vin = +2V and ideal Vout = -20V (clips at -9V rail)
    const results = runTransient(faultCircuit, 0.01, 0.00025);
    const hasClip = results.some((r) =>
      r.faults.some((f) => f.type === 'RAIL_CLIPPING' && f.componentId === 'U1'),
    );
    expect(hasClip).toBe(true);
  });

  it('Lab 01 Bench PSU & LED stays safe by default and flags LED_OVERCURRENT on fault', () => {
    const preset = getPresetById('lab01-psu-led');
    const healthy = runTransient(
      preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, false),
      0.02,
      0.0005,
    );
    const steady = healthy[healthy.length - 1];
    expect(steady.converged).toBe(true);
    expect(steady.faults).toHaveLength(0);
    expect(steady.components['LED1'].conducting).toBe(true);
    expect(steady.components['LED1'].burnedOut).toBe(false);

    const faulty = runTransient(
      preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, true),
      0.02,
      0.0005,
    );
    expect(faulty[faulty.length - 1].faults.some((f) => f.type === 'LED_OVERCURRENT')).toBe(true);
  });
});
