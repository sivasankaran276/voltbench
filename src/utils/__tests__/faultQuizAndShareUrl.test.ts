import { describe, expect, it } from 'vitest';
import { STARTER_LAB_PRESETS } from '../../data/starterCircuits';
import { runTransient } from '../../engine';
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
  it('provides multiple realistic fault candidates for every one of the 8 labs and solves cleanly without NaN', () => {
    for (const preset of STARTER_LAB_PRESETS) {
      const base = preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, false, {
        lab08TempC: 45,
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

  it('gracefully returns null for empty, malformed, or corrupted URL hashes', () => {
    expect(decodeLabStateFromHash('')).toBeNull();
    expect(decodeLabStateFromHash('#other=123')).toBeNull();
    expect(decodeLabStateFromHash('#lab=')).toBeNull();
    expect(decodeLabStateFromHash('#lab=%%%not-valid-lz-string%%%')).toBeNull();
    expect(decodeLabStateFromHash('#lab=N4Igxg')).toBeNull();
  });
});
