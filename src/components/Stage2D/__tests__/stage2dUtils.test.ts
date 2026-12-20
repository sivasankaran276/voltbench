import { describe, expect, it } from 'vitest';
import { getBreadboardLayout, getSchematicLayout } from '../circuitLayouts';
import { computeResistorBands, voltageToColor } from '../utils';

describe('Stage2D Utilities & Layouts', () => {
  it('computes accurate 4-band EIA resistor color codes across decades', () => {
    expect(computeResistorBands(1000).map((b) => b.name)).toEqual([
      'Brown',
      'Black',
      'Red',
      'Gold',
    ]);
    expect(computeResistorBands(220).map((b) => b.name)).toEqual([
      'Red',
      'Red',
      'Brown',
      'Gold',
    ]);
    expect(computeResistorBands(33).map((b) => b.name)).toEqual([
      'Orange',
      'Orange',
      'Black',
      'Gold',
    ]);
    expect(computeResistorBands(3300).map((b) => b.name)).toEqual([
      'Orange',
      'Orange',
      'Red',
      'Gold',
    ]);
    expect(computeResistorBands(10000).map((b) => b.name)).toEqual([
      'Brown',
      'Black',
      'Orange',
      'Gold',
    ]);
    expect(computeResistorBands(4.7).map((b) => b.name)).toEqual([
      'Yellow',
      'Violet',
      'Gold',
      'Gold',
    ]);
  });

  it('color-codes schematic voltages cleanly (warm positive, slate 0V, cool negative)', () => {
    expect(voltageToColor(0, true)).toBe('#94a3b8');
    expect(voltageToColor(0.05, false)).toBe('#94a3b8');
    expect(voltageToColor(5.0, false)).toMatch(/^rgb\(24\d, /);
    expect(voltageToColor(-5.0, false)).toMatch(/^rgb\(5\d, 1[5-8]\d, 24\d\)$/);
  });

  it('provides valid breadboard and schematic layouts for all starter labs', () => {
    for (const id of ['lab04-bridge-rectifier', 'lab05-opamp-clipper', 'lab01-psu-led']) {
      const bb = getBreadboardLayout(id);
      const sch = getSchematicLayout(id);
      expect(bb.components.length).toBeGreaterThanOrEqual(3);
      expect(bb.nodes.length).toBeGreaterThanOrEqual(3);
      expect(sch.components.length).toBeGreaterThanOrEqual(4);
      expect(sch.nodes.length).toBeGreaterThanOrEqual(3);
    }
  });
});
