import { describe, expect, it } from 'vitest';
import {
  getBreadboardLayout,
  getSchematicLayout,
} from '../../components/Stage2D/circuitLayouts';
import { runAcBodeSweep, runTransient, solveDC } from '../../engine';
import {
  STARTER_LAB_PRESETS,
  computeLab08SensorResistance,
  computeVirtualAdcReadout,
  getPresetById,
} from '../starterCircuits';

describe('All 10 VoltBench Lab Presets & Physics Verification', () => {
  it('registers all 10 complete labs with synced 2D layouts and Lab Manual entries', () => {
    expect(STARTER_LAB_PRESETS).toHaveLength(10);
    for (const preset of STARTER_LAB_PRESETS) {
      expect(preset.objectives.length).toBeGreaterThanOrEqual(2);
      expect(preset.formulas.length).toBeGreaterThanOrEqual(2);
      expect(preset.vivaQuestions.length).toBeGreaterThanOrEqual(2);

      const bb = getBreadboardLayout(preset.id);
      const sch = getSchematicLayout(preset.id);
      expect(bb.presetId).toBe(preset.id);
      expect(sch.presetId).toBe(preset.id);
      expect(bb.components.length).toBeGreaterThan(0);
      expect(sch.components.length).toBeGreaterThan(0);
    }
  });

  it('Lab 01 Voltage Divider stays safe by default and triggers OVERHEAT when R2 is lowered', () => {
    const preset = getPresetById('lab01-voltage-divider');
    const healthy = solveDC(preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, false));
    expect(healthy.converged).toBe(true);
    expect(healthy.faults).toHaveLength(0);
    // V_PSU = 12V, R1 = 120, R2 = 470 -> V_div = 12 * 470 / 590 = 9.559 V
    expect(healthy.nodeVoltages['v_div']).toBeCloseTo(9.559, 2);

    // Lower R2 to 100 Ω -> triggers OVERHEAT (> 0.25 W)
    const base = preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, false);
    const loweredR2 = {
      ...base,
      components: base.components.map((c) =>
        c.id === 'R2' && c.type === 'resistor' ? { ...c, resistance: 100 } : c,
      ),
    };
    const overheated = solveDC(loweredR2);
    expect(overheated.converged).toBe(true);
    expect(overheated.faults.some((f) => f.type === 'OVERHEAT')).toBe(true);
  });

  it('Lab 02 RC Low-Pass Filter attenuates CH2 strongly above fc (~159 Hz)', () => {
    const preset = getPresetById('lab02-rc-lowpass');

    const measurePeakRatio = (freq: number): number => {
      const fg = { ...preset.defaultFuncGen, frequency: freq };
      const circuit = preset.buildCircuit(preset.defaultPsu, fg, false);
      const dt = 1 / (freq * 80);
      const results = runTransient(circuit, 6 / freq, dt);
      const tail = results.slice(-80);
      let maxIn = 0;
      let maxOut = 0;
      for (const r of tail) {
        expect(r.converged).toBe(true);
        maxIn = Math.max(maxIn, Math.abs(r.nodeVoltages['v_in']));
        maxOut = Math.max(maxOut, Math.abs(r.nodeVoltages['v_out']));
      }
      return maxOut / maxIn;
    };

    const lowFreqGain = measurePeakRatio(20); // f << fc -> ~0.99
    const cutoffGain = measurePeakRatio(160); // f ≈ fc -> ~0.707
    const highFreqGain = measurePeakRatio(1000); // f >> fc -> ~0.16

    expect(lowFreqGain).toBeGreaterThan(0.95);
    expect(cutoffGain).toBeGreaterThan(0.64);
    expect(cutoffGain).toBeLessThan(0.77);
    expect(highFreqGain).toBeLessThan(0.22);
    expect(lowFreqGain).toBeGreaterThan(cutoffGain);
    expect(cutoffGain).toBeGreaterThan(highFreqGain);
  });

  it('Lab 03 LED Safety Lab starts with instant LED_OVERCURRENT at 47Ω and recovers safely at 220Ω', () => {
    const preset = getPresetById('lab03-led-safety');
    const unsafeCircuit = preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, false);
    const unsafeRun = runTransient(unsafeCircuit, 0.02, 0.0005);
    const unsafeSteady = unsafeRun[unsafeRun.length - 1];

    expect(unsafeSteady.converged).toBe(true);
    expect(unsafeSteady.components['LED1'].burnedOut).toBe(true);
    expect(unsafeSteady.faults.some((f) => f.type === 'LED_OVERCURRENT')).toBe(true);

    // Student raises R1 to 220 Ω -> I_LED = (5 - 2)/220 = 13.6 mA < 20 mA (SAFE)
    const safeCircuit = {
      ...unsafeCircuit,
      components: unsafeCircuit.components.map((c) =>
        c.id === 'R1' && c.type === 'resistor' ? { ...c, resistance: 220 } : c,
      ),
    };
    const safeRun = runTransient(safeCircuit, 0.02, 0.0005);
    const safeSteady = safeRun[safeRun.length - 1];
    expect(safeSteady.converged).toBe(true);
    expect(safeSteady.faults).toHaveLength(0);
    expect(safeSteady.components['LED1'].conducting).toBe(true);
    expect(safeSteady.components['LED1'].burnedOut).toBe(false);
  });

  it('Lab 04 Full-Wave Bridge Rectifier converges with ~4.4V DC, low ripple, and zero faults', () => {
    const preset = getPresetById('lab04-bridge-rectifier');
    const circuit = preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, false);

    const results = runTransient(circuit, 0.1, 0.00025);
    const tail = results.slice(-80);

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

    expect(vDc).toBeGreaterThan(4.0);
    expect(vDc).toBeLessThan(4.7);
    expect(ripple).toBeGreaterThan(0.15);
    expect(ripple).toBeLessThan(0.8);
  });

  it('Lab 05 Inverting Op-Amp clips cleanly with RAIL_CLIPPING when fault is injected', () => {
    const preset = getPresetById('lab05-opamp-clipper');
    const faultCircuit = preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, true);

    const results = runTransient(faultCircuit, 0.01, 0.00025);
    const hasClip = results.some((r) =>
      r.faults.some((f) => f.type === 'RAIL_CLIPPING' && f.componentId === 'U1'),
    );
    expect(hasClip).toBe(true);
  });

  it('Lab 06 Step-Down Transformer maintains exact 2:1 ratio (Vs = 0.5 * Vp)', () => {
    const preset = getPresetById('lab06-stepdown-transformer');
    const circuit = preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, false);
    // Quarter period of 50 Hz = 5 ms where V_AC peaks at +8 V
    const results = runTransient(circuit, 0.02, 0.00025);
    const peakStep = results.reduce((best, cur) =>
      Math.abs(cur.nodeVoltages['v_pri']) > Math.abs(best.nodeVoltages['v_pri']) ? cur : best,
    );

    expect(peakStep.converged).toBe(true);
    expect(peakStep.faults).toHaveLength(0);
    const vp = peakStep.nodeVoltages['v_pri'];
    const vs = peakStep.nodeVoltages['v_sec'];
    expect(Math.abs(vp)).toBeGreaterThan(7.5);
    expect(vs).toBeCloseTo(vp * 0.5, 3);
  });

  it('Lab 07 Relay-Controlled DC Motor energizes K1 and spins up M1 with live RPM & Back-EMF', () => {
    const preset = getPresetById('lab07-relay-motor');
    const energizedCircuit = preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, false);
    const results = runTransient(energizedCircuit, 0.25, 0.001);
    const steady = results[results.length - 1];

    expect(steady.converged).toBe(true);
    expect(steady.components['K1'].energized).toBe(true);
    expect(steady.components['K1'].activeContact).toBe('NO');
    expect(steady.components['M1'].rpm ?? 0).toBeGreaterThan(800);
    expect(steady.components['M1'].backEmf ?? 0).toBeGreaterThan(4.0);

    // Opening SW1 de-energizes K1 to NC and leaves M1 unpowered (0 RPM)
    const openSwCircuit = {
      ...energizedCircuit,
      components: energizedCircuit.components.map((c) =>
        c.id === 'SW1' && c.type === 'switch' ? { ...c, closed: false } : c,
      ),
    };
    const openRun = runTransient(openSwCircuit, 0.1, 0.001);
    const openSteady = openRun[openRun.length - 1];
    expect(openSteady.components['K1'].energized).toBe(false);
    expect(openSteady.components['K1'].activeContact).toBe('NC');
    expect(Math.abs(openSteady.components['M1'].rpm ?? 0)).toBeLessThan(1);
  });

  it('Lab 08 Sensor-to-MCU Chain scales 12-bit ADC linearly and engages 3.3V clamp when overdriven', () => {
    const preset = getPresetById('lab08-sensor-mcu');

    // 0°C -> balanced bridge (R_SENS = 1000 Ω) -> V_ADC ≈ 0 V, count ≈ 0, clamp inactive
    expect(computeLab08SensorResistance(0)).toBe(1000);
    const cold = solveDC(
      preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, false, { lab08TempC: 0 }),
    );
    const coldAdc = computeVirtualAdcReadout(
      cold.nodeVoltages['v_adc'],
      cold.components['D_CLAMP'].conducting,
    );
    expect(cold.converged).toBe(true);
    expect(coldAdc.vAdc).toBeCloseTo(0, 2);
    expect(coldAdc.count).toBeLessThanOrEqual(5);
    expect(coldAdc.clampActive).toBe(false);
    expect(coldAdc.rawBinary).toHaveLength(12);

    // 45°C -> mid-scale linear output (~1.96 V, ~2430 count, clamp inactive)
    const mid = solveDC(
      preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, false, { lab08TempC: 45 }),
    );
    const midAdc = computeVirtualAdcReadout(
      mid.nodeVoltages['v_adc'],
      mid.components['D_CLAMP'].conducting,
    );
    expect(midAdc.vAdc).toBeGreaterThan(1.5);
    expect(midAdc.vAdc).toBeLessThan(2.5);
    expect(midAdc.count).toBeGreaterThan(1800);
    expect(midAdc.count).toBeLessThan(3100);
    expect(midAdc.clampActive).toBe(false);

    // 95°C -> overdriven past 3.3 V -> D_CLAMP conducts, V_ADC clamped near 3.30 V, count = 4095, clampActive = true
    const hot = solveDC(
      preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, false, { lab08TempC: 95 }),
    );
    const hotAdc = computeVirtualAdcReadout(
      hot.nodeVoltages['v_adc'],
      hot.components['D_CLAMP'].conducting,
    );
    expect(hot.converged).toBe(true);
    expect(hot.components['D_CLAMP'].conducting).toBe(true);
    expect(hotAdc.vAdc).toBeGreaterThan(3.25);
    expect(hotAdc.vAdc).toBeLessThan(3.38);
    expect(hotAdc.count).toBe(4095);
    expect(hotAdc.rawBinary).toBe('111111111111');
    expect(hotAdc.clampActive).toBe(true);
  });

  it('Lab 09 CE NPN BJT Amplifier biases in active region, amplifies inverted AC, and rolls off at low frequency', () => {
    const preset = getPresetById('lab09-bjt-ce-amp');
    const circuit = preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, false);
    const dc = solveDC(circuit);
    expect(dc.converged).toBe(true);
    expect(dc.faults).toHaveLength(0);
    const q = dc.components['Q1'];
    expect(q.bjtRegion).toBe('active');
    expect(q.vbe!).toBeGreaterThan(0.6);
    expect(q.vbe!).toBeLessThan(0.8);
    expect(q.ic!).toBeGreaterThan(0.0015);
    expect(q.ic!).toBeLessThan(0.004);
    expect(q.vce!).toBeGreaterThan(2.5);
    expect(q.vce!).toBeLessThan(6.5);

    // Transient AC amplification & 180° phase inversion at 1 kHz
    const freq = preset.defaultFuncGen.frequency;
    const dt = 1 / (freq * 80);
    const results = runTransient(circuit, 6 / freq, dt);
    const tail = results.slice(-80);
    let maxVin = -Infinity;
    let minVin = Infinity;
    let maxVc = -Infinity;
    let minVc = Infinity;
    let vInAtMaxVc = 0;
    for (const r of tail) {
      expect(r.converged).toBe(true);
      const vin = r.nodeVoltages['v_in'];
      const vc = r.nodeVoltages['v_c'];
      if (vin > maxVin) maxVin = vin;
      if (vin < minVin) minVin = vin;
      if (vc > maxVc) {
        maxVc = vc;
        vInAtMaxVc = vin;
      }
      if (vc < minVc) minVc = vc;
    }
    const vInPp = maxVin - minVin;
    const vOutPp = maxVc - minVc;
    expect(vOutPp / vInPp).toBeGreaterThan(3.5);
    // Inverted: collector peaks when input is negative
    expect(vInAtMaxVc).toBeLessThan(0);

    // Bode midband gain & low-frequency C_in roll-off
    const bode = runAcBodeSweep(circuit, {
      startHz: 1,
      stopHz: 100000,
      pointsPerDecade: 20,
      inputNode: preset.ch1Probe.posNode,
      outputNode: preset.ch2Probe.posNode,
    });
    expect(bode.ok).toBe(true);
    const lowPt = bode.points[0];
    const midPt = bode.points.find((p) => p.frequencyHz >= 2000)!;
    expect(midPt.magnitudeDb).toBeGreaterThan(10);
    expect(lowPt.magnitudeDb).toBeLessThan(midPt.magnitudeDb - 6);
  });

  it('Lab 10 N-MOSFET Switch transitions cleanly across Cutoff → Saturation → Triode with zero faults', () => {
    const preset = getPresetById('lab10-nmos-switch');

    const cutoff = solveDC(
      preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, false, { lab10Vgs: 1.0 }),
    );
    expect(cutoff.converged).toBe(true);
    expect(cutoff.faults).toHaveLength(0);
    expect(cutoff.components['M1'].mosfetRegion).toBe('cutoff');
    expect(Math.abs(cutoff.components['M1'].id ?? 0)).toBeLessThan(1e-5);
    // Virtually zero current flows through LED1 during cutoff (< 10 µA)
    expect(Math.abs(cutoff.components['LED1'].current)).toBeLessThan(1e-5);

    const sat = solveDC(
      preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, false, { lab10Vgs: 3.0 }),
    );
    expect(sat.converged).toBe(true);
    expect(sat.faults).toHaveLength(0);
    expect(sat.components['M1'].mosfetRegion).toBe('saturation');
    expect(sat.components['M1'].id!).toBeGreaterThan(0.005);
    expect(sat.components['LED1'].conducting).toBe(true);

    const triode = solveDC(
      preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, false, { lab10Vgs: 5.0 }),
    );
    expect(triode.converged).toBe(true);
    expect(triode.faults).toHaveLength(0);
    expect(triode.components['M1'].mosfetRegion).toBe('triode');
    expect(triode.components['M1'].vds!).toBeLessThan(1.0);
    expect(triode.components['LED1'].conducting).toBe(true);
    expect(triode.components['LED1'].burnedOut).toBe(false);
  });
});
