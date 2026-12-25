import { describe, expect, it } from 'vitest';
import {
  DIY_PRESET_ID,
  compileDiyCircuit,
  getDiyStarterState,
} from '../../data/diyCircuits';
import { STARTER_LAB_PRESETS } from '../../data/starterCircuits';
import { runTransient, solveDC } from '../../engine';
import {
  applyFaultScenario,
  getFaultCandidatesForPreset,
  pickRandomFault,
} from '../faultQuiz';
import {
  buildShareUrl,
  decodeLabStateFromHash,
  encodeLabStateToHash,
} from '../shareUrl';
import type { SharedLabState } from '../shareUrl';

describe('Interactive Fault Injection Quiz Engine', () => {
  it('provides multiple realistic fault candidates for every one of the 10 labs and solves cleanly without NaN', () => {
    for (const preset of STARTER_LAB_PRESETS) {
      const base = preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, false, {
        lab08TempC: 45,
        lab10Vgs: 3.0,
      });
      const candidates = getFaultCandidatesForPreset(preset.id, base);
      expect(candidates.length).toBeGreaterThanOrEqual(2);

      for (const scenario of candidates) {
        const faulted = applyFaultScenario(base, scenario);
        // Secret fault must NEVER leak "FAULT" into component labels
        for (const comp of faulted.components) {
          expect(comp.label ?? '').not.toContain('FAULT');
        }

        // Every faulted circuit must step stably with finite node voltages
        const results = runTransient(faulted, 0.005, 0.0005);
        const last = results[results.length - 1];
        for (const v of Object.values(last.nodeVoltages)) {
          expect(Number.isFinite(v)).toBe(true);
        }
      }
    }
  });

  it('pickRandomFault avoids repeating the previous fault scenario when multiple candidates exist', () => {
    const preset = STARTER_LAB_PRESETS[3]; // Lab 04 Bridge Rectifier
    const base = preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, false);

    const first = pickRandomFault(preset.id, base, null, () => 0.0);
    expect(first).not.toBeNull();

    const second = pickRandomFault(preset.id, base, first!.id, () => 0.0);
    expect(second).not.toBeNull();
    expect(second!.id).not.toBe(first!.id);
  });
});

describe('Shareable Lab Links (#lab=<lz-string>)', () => {
  it('round-trips full lab state including overrides, viewMode, and Lab 08 temperature', () => {
    const original: SharedLabState = {
      presetId: 'lab08-sensor-mcu',
      psu: { voltage: 5.25, currentLimit: 0.75, enabled: true },
      funcGen: { waveform: 'triangle', frequency: 440, amplitudeVpp: 8.5, enabled: false },
      componentOverrides: {
        R_F1: { resistance: 47000 },
        C_LPF: { capacitance: 10e-6, enabled: false },
        SW1: { closed: false },
        T1: { turnsRatio: 2.0 },
      },
      viewMode: 'schematic',
      lab08TempC: 88.5,
      faultInjection: true,
    };

    const hash = encodeLabStateToHash(original);
    expect(hash.startsWith('#lab=')).toBe(true);

    const decoded = decodeLabStateFromHash(hash);
    expect(decoded).not.toBeNull();
    expect(decoded?.presetId).toBe(original.presetId);
    expect(decoded?.psu).toEqual(original.psu);
    expect(decoded?.funcGen).toEqual(original.funcGen);
    expect(decoded?.componentOverrides).toEqual(original.componentOverrides);
    expect(decoded?.viewMode).toBe('schematic');
    expect(decoded?.lab08TempC).toBeCloseTo(88.5, 1);
    expect(decoded?.faultInjection).toBe(true);

    const fullUrl = buildShareUrl(original, 'https://voltbench.edu', '/app');
    expect(fullUrl).toBe(`https://voltbench.edu/app${hash}`);
  });

  it('round-trips complete custom DIY circuit state (components, coordinates, rotations, params, wires, junctions, probes)', () => {
    const zenerStarter = getDiyStarterState('zener-5v1');
    // Add a custom potentiometer to verify all DIY parameters round-trip cleanly
    const customDiy = {
      ...zenerStarter,
      starterId: 'custom' as const,
      components: [
        ...zenerStarter.components,
        {
          id: 'POT1',
          type: 'potentiometer' as const,
          x: 840,
          y: 260,
          rotation: 180 as const,
          params: { resistance: 50000, position: 0.35, ratedPower: 0.5 },
        },
      ],
      ch1Probe: { label: 'Input 12V', posNode: 'V1.pos' },
      ch2Probe: { label: 'Regulated 5.1V', posNode: 'Z1.cathode' },
    };

    const original: SharedLabState = {
      presetId: DIY_PRESET_ID,
      psu: { voltage: 5, currentLimit: 1, enabled: true },
      funcGen: { waveform: 'sine', frequency: 50, amplitudeVpp: 10, enabled: true },
      componentOverrides: {},
      viewMode: '3d',
      lab08TempC: 45,
      diyCircuit: customDiy,
    };

    const hash = encodeLabStateToHash(original);
    expect(hash.startsWith('#lab=')).toBe(true);

    const decoded = decodeLabStateFromHash(hash);
    expect(decoded).not.toBeNull();
    expect(decoded?.presetId).toBe(DIY_PRESET_ID);
    expect(decoded?.viewMode).toBe('3d');
    expect(decoded?.diyCircuit).toBeDefined();
    expect(decoded?.diyCircuit?.components).toHaveLength(customDiy.components.length);
    expect(decoded?.diyCircuit?.wires).toEqual(customDiy.wires);
    expect(decoded?.diyCircuit?.junctions).toEqual(customDiy.junctions);
    expect(decoded?.diyCircuit?.ch1Probe).toEqual(customDiy.ch1Probe);
    expect(decoded?.diyCircuit?.ch2Probe).toEqual(customDiy.ch2Probe);

    const decodedPot = decoded?.diyCircuit?.components.find((c) => c.id === 'POT1');
    expect(decodedPot).toMatchObject({
      type: 'potentiometer',
      x: 840,
      y: 260,
      rotation: 180,
      params: { resistance: 50000, position: 0.35, ratedPower: 0.5 },
    });

    // Verify decoded DIY circuit compiles and solves accurately with MNA
    const compiled = compileDiyCircuit(decoded!.diyCircuit!);
    const res = solveDC(compiled);
    expect(res.converged).toBe(true);
    expect(res.nodeVoltages['Z1.cathode']).toBeGreaterThan(5.05);
    expect(res.nodeVoltages['Z1.cathode']).toBeLessThan(5.2);
  });

  it('verifies all three DIY starter presets compile and solve cleanly without NaN', () => {
    // Blank Canvas
    const blank = solveDC(compileDiyCircuit(getDiyStarterState('blank')));
    expect(blank.converged).toBe(true);
    expect(blank.faults).toHaveLength(0);

    // 5V LED Starter -> ~13.6 mA, illuminated, 0 faults
    const led = solveDC(compileDiyCircuit(getDiyStarterState('led-5v')));
    expect(led.converged).toBe(true);
    expect(led.faults).toHaveLength(0);
    expect(led.components['LED1'].conducting).toBe(true);
    expect(led.components['LED1'].burnedOut).toBe(false);
    expect(led.components['LED1'].current).toBeGreaterThan(0.012);
    expect(led.components['LED1'].current).toBeLessThan(0.016);

    // Zener Regulator Starter -> ~5.10 V regulated, breakdown state, 0 faults
    const zener = solveDC(compileDiyCircuit(getDiyStarterState('zener-5v1')));
    expect(zener.converged).toBe(true);
    expect(zener.faults).toHaveLength(0);
    expect(zener.components['Z1'].zenerState).toBe('breakdown');
    expect(zener.nodeVoltages['Z1.cathode']).toBeCloseTo(5.1, 1);
  });

  it('round-trips transistor parameters (npn_bjt, nmos), bjt-switch starter, and lab10Vgs cleanly', () => {
    const bjtStarter = getDiyStarterState('bjt-switch');
    const customDiy = {
      ...bjtStarter,
      components: [
        ...bjtStarter.components.map((c) =>
          c.id === 'Q1' ? { ...c, params: { beta: 185, vaf: 120, maxPower: 0.75 } } : c,
        ),
        {
          id: 'M1',
          type: 'nmos' as const,
          x: 680,
          y: 280,
          rotation: 90 as const,
          params: { vth: 1.8, kp: 0.035, lambda: 0.04, maxPower: 1.25 },
        },
      ],
    };

    const original: SharedLabState = {
      presetId: DIY_PRESET_ID,
      psu: { voltage: 12, currentLimit: 0.5, enabled: true },
      funcGen: { waveform: 'sine', frequency: 1000, amplitudeVpp: 1.0, enabled: false },
      componentOverrides: {
        Q1: { beta: 185, vaf: 120, maxPower: 0.75 },
        M1: { vth: 1.8, kp: 0.035, lambda: 0.04, maxPower: 1.25 },
      },
      viewMode: 'schematic',
      lab08TempC: 45,
      lab10Vgs: 4.2,
      diyCircuit: customDiy,
    };

    const hash = encodeLabStateToHash(original);
    const decoded = decodeLabStateFromHash(hash);
    expect(decoded).not.toBeNull();
    expect(decoded?.lab10Vgs).toBeCloseTo(4.2, 2);
    expect(decoded?.componentOverrides?.Q1).toEqual({ beta: 185, vaf: 120, maxPower: 0.75 });
    expect(decoded?.componentOverrides?.M1).toEqual({ vth: 1.8, kp: 0.035, lambda: 0.04, maxPower: 1.25 });

    const dq = decoded?.diyCircuit?.components.find((c) => c.id === 'Q1');
    const dm = decoded?.diyCircuit?.components.find((c) => c.id === 'M1');
    expect(dq?.params).toEqual({ beta: 185, vaf: 120, maxPower: 0.75 });
    expect(dm?.params).toEqual({ vth: 1.8, kp: 0.035, lambda: 0.04, maxPower: 1.25 });
  });

  it('gracefully returns null for empty, malformed, or corrupted URL hashes', () => {
    expect(decodeLabStateFromHash('')).toBeNull();
    expect(decodeLabStateFromHash('#other=123')).toBeNull();
    expect(decodeLabStateFromHash('#lab=')).toBeNull();
    expect(decodeLabStateFromHash('#lab=%%%not-valid-lz-string%%%')).toBeNull();
    expect(decodeLabStateFromHash('#lab=N4Igxg')).toBeNull();
  });
});
