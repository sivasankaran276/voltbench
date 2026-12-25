import { describe, expect, it } from 'vitest';
import { compileDiyCircuit, getDiyStarterState } from '../../data/diyCircuits';
import type { DiyCircuitState } from '../../data/diyCircuits';
import { getPresetById } from '../../data/starterCircuits';
import {
  SAVED_CIRCUITS_STORAGE_KEY,
  deleteSavedCircuit,
  duplicateSavedCircuit,
  loadSavedCircuits,
  saveCircuitEntry,
} from '../savedCircuits';
import { formatSpiceValue, generateSpiceNetlist } from '../spiceExport';

function createMockStorage(options?: { throwQuotaOnSet?: boolean }): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? (map.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      if (options?.throwQuotaOnSet) {
        const err = new Error('Storage quota exceeded');
        err.name = 'QuotaExceededError';
        throw err;
      }
      map.set(key, value);
    },
  };
}

function assertValidSpiceNetlist(netlist: string) {
  const lines = netlist
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  expect(lines.length).toBeGreaterThan(3);
  expect(lines[0].startsWith('*')).toBe(true);
  expect(lines[lines.length - 1]).toBe('.end');
  expect(lines.some((l) => l.startsWith('.tran '))).toBe(true);
  expect(netlist).not.toContain('NaN');
  expect(netlist).not.toContain('undefined');

  const elementLines = lines.filter((l) => !l.startsWith('*') && !l.startsWith('.'));
  expect(elementLines.length).toBeGreaterThan(0);

  // Every element card must start with a standard SPICE device prefix (R, C, L, V, D, E, K)
  for (const card of elementLines) {
    expect(card).toMatch(/^[RCLVDEK][A-Za-z0-9_]+\s+\S+\s+\S+/);
  }

  // Must reference ground node 0 in at least one element card
  expect(elementLines.some((card) => /\s0(\s|$)/.test(card))).toBe(true);
}

describe('SPICE .cir Netlist Exporter (spiceExport.ts)', () => {
  it('formats SPICE engineering values cleanly without using M for mega', () => {
    expect(formatSpiceValue(120)).toBe('120');
    expect(formatSpiceValue(1000)).toBe('1k');
    expect(formatSpiceValue(1e6)).toBe('1MEG');
    expect(formatSpiceValue(1e-6)).toBe('1u');
    expect(formatSpiceValue(100e-6)).toBe('100u');
    expect(formatSpiceValue(1e9)).toBe('1G');
  });

  it('exports valid SPICE .cir netlists for Lab 01, Lab 02, Lab 04, and Lab 06', () => {
    // Lab 01: Voltage Divider
    const lab01 = getPresetById('lab01-voltage-divider');
    const c01 = lab01.buildCircuit(lab01.defaultPsu, lab01.defaultFuncGen, false);
    const cir01 = generateSpiceNetlist(c01, {
      title: lab01.name,
      presetCode: lab01.code,
      timePerDiv: lab01.defaultTimePerDiv,
    });
    assertValidSpiceNetlist(cir01);
    expect(cir01).toContain('V_PSU vcc 0 DC 12');
    expect(cir01).toContain('R1 vcc v_div 120');
    expect(cir01).toContain('R2 v_div 0 470');
    expect(cir01).toContain('.tran 100u 50m');

    // Lab 02: RC Low-Pass Filter
    const lab02 = getPresetById('lab02-rc-lowpass');
    const c02 = lab02.buildCircuit(lab02.defaultPsu, lab02.defaultFuncGen, false);
    const cir02 = generateSpiceNetlist(c02, {
      title: lab02.name,
      timePerDiv: lab02.defaultTimePerDiv,
    });
    assertValidSpiceNetlist(cir02);
    expect(cir02).toMatch(/V_AC v_in 0 SIN\(0 5 160\)/);
    expect(cir02).toContain('R1 v_in v_out 1k');
    expect(cir02).toContain('C1 v_out 0 1u');

    // Lab 04: Full-Wave Bridge Rectifier
    const lab04 = getPresetById('lab04-bridge-rectifier');
    const c04 = lab04.buildCircuit(lab04.defaultPsu, lab04.defaultFuncGen, false);
    const cir04 = generateSpiceNetlist(c04, { title: lab04.name });
    assertValidSpiceNetlist(cir04);
    expect(cir04).toContain('D1 ac_a v_out D1N4007');
    expect(cir04).toContain('D4 0 ac_b D1N4007');
    expect(cir04).toContain('.model D1N4007 D(');
    expect(cir04).toContain('C1 v_out 0 100u');

    // Lab 06: Step-Down Transformer (coupled inductors + K statement)
    const lab06 = getPresetById('lab06-stepdown-transformer');
    const c06 = lab06.buildCircuit(lab06.defaultPsu, lab06.defaultFuncGen, false);
    const cir06 = generateSpiceNetlist(c06, { title: lab06.name });
    assertValidSpiceNetlist(cir06);
    expect(cir06).toContain('L_T1_p v_pri 0 1');
    expect(cir06).toContain('L_T1_s v_sec 0 250m');
    expect(cir06).toContain('K_T1 L_T1_p L_T1_s 0.9999');
    expect(cir06).toContain('R_LOAD v_sec 0 220');
  });

  it('emits clean op-amp E-source and commented electromechanical blocks without syntax errors', () => {
    const lab05 = getPresetById('lab05-opamp-clipper');
    const c05 = lab05.buildCircuit(lab05.defaultPsu, lab05.defaultFuncGen, false);
    const cir05 = generateSpiceNetlist(c05, { title: lab05.name });
    assertValidSpiceNetlist(cir05);
    expect(cir05).toMatch(/E_U1 v_out 0 0 v_inv 100k/);

    const lab07 = getPresetById('lab07-relay-motor');
    const c07 = lab07.buildCircuit(lab07.defaultPsu, lab07.defaultFuncGen, false);
    const cir07 = generateSpiceNetlist(c07, { title: lab07.name });
    assertValidSpiceNetlist(cir07);
    expect(cir07).toContain('* Electromechanical SPDT Relay K1');
    expect(cir07).toContain('* Electromechanical Brushed DC Motor M1');
  });

  it('exports a custom DIY Zener + Potentiometer + LED circuit with .model DZ5V1 and split pot resistors', () => {
    const customDiy: DiyCircuitState = {
      starterId: 'custom',
      components: [
        { id: 'V1', type: 'dc_source', x: 200, y: 240, rotation: 0, params: { voltage: 12, enabled: true } },
        { id: 'POT1', type: 'potentiometer', x: 380, y: 200, rotation: 0, params: { resistance: 1000, position: 0.3 } },
        { id: 'Z1', type: 'zener', x: 540, y: 260, rotation: 270, params: { vf: 0.7, vz: 5.1 } },
        { id: 'LED1', type: 'led', x: 680, y: 260, rotation: 90, params: { vf: 2.0, color: 'green' } },
        { id: 'GND1', type: 'ground', x: 460, y: 400, rotation: 0, params: {} },
      ],
      junctions: [{ id: 'J1', x: 460, y: 340 }],
      wires: [
        { id: 'W1', from: { kind: 'pin', componentId: 'V1', pinId: 'pos' }, to: { kind: 'pin', componentId: 'POT1', pinId: 'a' } },
        { id: 'W2', from: { kind: 'pin', componentId: 'POT1', pinId: 'wiper' }, to: { kind: 'pin', componentId: 'Z1', pinId: 'cathode' } },
        { id: 'W3', from: { kind: 'pin', componentId: 'POT1', pinId: 'wiper' }, to: { kind: 'pin', componentId: 'LED1', pinId: 'anode' } },
        { id: 'W4', from: { kind: 'pin', componentId: 'POT1', pinId: 'b' }, to: { kind: 'junction', junctionId: 'J1' } },
        { id: 'W5', from: { kind: 'pin', componentId: 'Z1', pinId: 'anode' }, to: { kind: 'junction', junctionId: 'J1' } },
        { id: 'W6', from: { kind: 'pin', componentId: 'LED1', pinId: 'cathode' }, to: { kind: 'junction', junctionId: 'J1' } },
        { id: 'W7', from: { kind: 'pin', componentId: 'V1', pinId: 'neg' }, to: { kind: 'junction', junctionId: 'J1' } },
        { id: 'W8', from: { kind: 'junction', junctionId: 'J1' }, to: { kind: 'pin', componentId: 'GND1', pinId: 'gnd' } },
      ],
    };

    const compiled = compileDiyCircuit(customDiy);
    const cir = generateSpiceNetlist(compiled, { title: 'Custom Zener Pot Regulator' });

    assertValidSpiceNetlist(cir);
    expect(cir).toContain('R_POT1_a ');
    expect(cir).toContain('R_POT1_b ');
    expect(cir).toContain(' 300');
    expect(cir).toContain(' 700');
    expect(cir).toContain('D_Z1 0 ');
    expect(cir).toContain('DZ5V1');
    expect(cir).toContain('.model DZ5V1 D(');
    expect(cir).toContain('.model DLED D(');
  });
});

describe('Local "My Circuits" Save Shelf (savedCircuits.ts)', () => {
  it('saves, loads, duplicates, and deletes custom DIY circuits cleanly', () => {
    const store = createMockStorage();
    const ledStarter = getDiyStarterState('led-5v');
    const zenerStarter = getDiyStarterState('zener-5v1');

    expect(loadSavedCircuits(store)).toEqual([]);

    const save1 = saveCircuitEntry('5V LED Build', ledStarter, { storage: store, now: 1000 });
    expect(save1.ok).toBe(true);
    expect(save1.entry?.name).toBe('5V LED Build');
    expect(save1.entry?.componentCount).toBe(ledStarter.components.length);

    const save2 = saveCircuitEntry('5.1V Zener Bench', zenerStarter, { storage: store, now: 2000 });
    expect(save2.ok).toBe(true);

    // Most recently updated first
    const loaded = loadSavedCircuits(store);
    expect(loaded).toHaveLength(2);
    expect(loaded[0].name).toBe('5.1V Zener Bench');
    expect(loaded[1].name).toBe('5V LED Build');
    expect(loaded[0].state.components).toHaveLength(zenerStarter.components.length);

    // Duplicate
    const dup = duplicateSavedCircuit(save1.entry!.id, store, 3000);
    expect(dup.ok).toBe(true);
    expect(dup.entry?.name).toBe('5V LED Build (Copy)');
    expect(dup.entry?.id).not.toBe(save1.entry!.id);
    expect(loadSavedCircuits(store)).toHaveLength(3);

    // Delete
    const afterDelete = deleteSavedCircuit(save2.entry!.id, store);
    expect(afterDelete).toHaveLength(2);
    expect(afterDelete.some((e) => e.id === save2.entry!.id)).toBe(false);
  });

  it('recovers gracefully from corrupt localStorage payloads without throwing', () => {
    const store = createMockStorage();

    store.setItem(SAVED_CIRCUITS_STORAGE_KEY, '{corrupt json!!!');
    expect(loadSavedCircuits(store)).toEqual([]);

    store.setItem(SAVED_CIRCUITS_STORAGE_KEY, JSON.stringify({ notAnArray: true }));
    expect(loadSavedCircuits(store)).toEqual([]);

    // Mixed valid + invalid array entries should keep only valid sanitized entries
    const validState = getDiyStarterState('led-5v');
    store.setItem(
      SAVED_CIRCUITS_STORAGE_KEY,
      JSON.stringify([
        { id: 'bad1', name: 'Missing state' },
        null,
        { id: 'good1', name: 'Valid Build', updatedAt: 5000, componentCount: 99, state: validState },
      ]),
    );
    const recovered = loadSavedCircuits(store);
    expect(recovered).toHaveLength(1);
    expect(recovered[0].id).toBe('good1');
    expect(recovered[0].componentCount).toBe(validState.components.length);
  });

  it('handles storage quota exceeded errors gracefully without crashing', () => {
    const quotaStore = createMockStorage({ throwQuotaOnSet: true });
    const ledStarter = getDiyStarterState('led-5v');

    const res = saveCircuitEntry('Quota Test', ledStarter, { storage: quotaStore });
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/quota/i);
    expect(res.entries).toEqual([]);
  });
});
