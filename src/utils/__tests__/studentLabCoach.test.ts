import { describe, expect, it } from 'vitest';
import {
  formatDmmCurrent,
  formatDmmResistance,
  formatDmmVoltage,
  measureOffPowerResistance,
} from '../dmmMeasurement';
import { STARTER_LAB_PRESETS, getPresetById } from '../../data/starterCircuits';
import {
  createInitialState,
  runAcBodeSweep,
  solveDC,
  stepTransient,
} from '../../engine';
import type { Circuit, SimulationResult } from '../../engine';
import {
  buildPrintableBomHtml,
  formatBuildListCsv,
  formatBuildListMarkdown,
  generateBuildList,
  recommendVoltageRating,
  recommendWattageRating,
} from '../bomExport';
import { evaluateCircuitChecks } from '../circuitChecks';
import {
  CAMPAIGN_STORAGE_KEY,
  TOTAL_CAMPAIGN_LABS,
  evaluateLabGoals,
  getMasteredCount,
  loadCampaignProgress,
  recordLabGoalProgress,
  resetLabCampaignProgress,
} from '../labCampaign';
import {
  BATTERY_PRESETS,
  computePowerBudget,
  formatRuntimeHours,
} from '../powerBudget';

function createMockStorage(): Storage {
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
      map.set(key, value);
    },
  };
}

function settleCircuit(circuit: Circuit, steps = 200, dt = 0.0005): SimulationResult {
  let state = createInitialState(circuit);
  let res = stepTransient(circuit, state, dt);
  for (let i = 1; i < steps; i++) {
    state = res.state;
    res = stepTransient(circuit, state, dt);
  }
  return res;
}

function makeCustomDiyLedCircuit(seriesResistorOhms: number | null): Circuit {
  if (seriesResistorOhms === null) {
    return {
      id: 'diy-led-no-resistor',
      name: 'DIY LED Without Resistor',
      nodes: [
        { id: 'gnd', label: 'GND', isGround: true },
        { id: 'vcc', label: '+5V' },
      ],
      components: [
        { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
        {
          id: 'V1',
          type: 'dc_source',
          terminals: { pos: 'vcc', neg: 'gnd' },
          voltage: 5.0,
          enabled: true,
        },
        {
          id: 'LED1',
          type: 'led',
          terminals: { anode: 'vcc', cathode: 'gnd' },
          vf: 2.0,
          maxCurrent: 0.02,
          color: 'red',
        },
      ],
    };
  }

  return {
    id: 'diy-led-safe',
    name: 'DIY Safe 5V LED',
    nodes: [
      { id: 'gnd', label: 'GND', isGround: true },
      { id: 'vcc', label: '+5V' },
      { id: 'led_a', label: 'LED Anode' },
    ],
    components: [
      { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
      {
        id: 'V1',
        type: 'dc_source',
        terminals: { pos: 'vcc', neg: 'gnd' },
        voltage: 5.0,
        enabled: true,
      },
      {
        id: 'R1',
        type: 'resistor',
        terminals: { a: 'vcc', b: 'led_a' },
        resistance: seriesResistorOhms,
        ratedPower: 0.25,
      },
      {
        id: 'LED1',
        type: 'led',
        terminals: { anode: 'led_a', cathode: 'gnd' },
        vf: 2.0,
        maxCurrent: 0.02,
        color: 'red',
      },
    ],
  };
}

describe('Plain-Language Circuit Checks Engine (circuitChecks.ts)', () => {
  it('passes safe DIY LED with 220Ω resistor and shows explicit current equation', () => {
    const circuit = makeCustomDiyLedCircuit(220);
    const res = solveDC(circuit);
    const summary = evaluateCircuitChecks(circuit, res);

    expect(summary.allClear).toBe(true);
    expect(summary.dangerCount).toBe(0);
    const ledCheck = summary.checks.find((c) => c.category === 'led');
    expect(ledCheck).toBeDefined();
    expect(ledCheck?.severity).toBe('pass');
    expect(ledCheck?.componentId).toBe('LED1');
    expect(ledCheck?.message).toContain('13.6 mA');
    expect(ledCheck?.message).toContain('220Ω');
    expect(ledCheck?.message).toContain('Safe');
  });

  it('flags custom DIY LED wired directly across 5V supply with no current-limiting resistor', () => {
    const circuit = makeCustomDiyLedCircuit(null);
    const res = solveDC(circuit);
    const summary = evaluateCircuitChecks(circuit, res);

    expect(summary.allClear).toBe(false);
    expect(summary.dangerCount).toBeGreaterThanOrEqual(1);
    const ledCheck = summary.checks.find((c) => c.category === 'led');
    expect(ledCheck?.severity).toBe('danger');
    expect(ledCheck?.componentId).toBe('LED1');
    expect(ledCheck?.message).toContain('no current-limiting resistor');
    expect(ledCheck?.message).toContain('220Ω');
  });

  it('detects missing GND, thermal overload, and BJT/MOSFET operating regions across all 10 starter labs', () => {
    // Missing GND test
    const floatingCircuit: Circuit = {
      id: 'no-gnd',
      components: [
        { id: 'V1', type: 'dc_source', terminals: { pos: 'a', neg: 'b' }, voltage: 5 },
        { id: 'R1', type: 'resistor', terminals: { a: 'a', b: 'b' }, resistance: 1000 },
      ],
    };
    const floatChecks = evaluateCircuitChecks(floatingCircuit, solveDC(floatingCircuit));
    expect(floatChecks.dangerCount).toBeGreaterThanOrEqual(1);
    expect(floatChecks.checks.some((c) => c.id === 'topo-missing-gnd')).toBe(true);

    // Check all 10 starter labs execute cleanly without NaN or thrown errors
    for (const preset of STARTER_LAB_PRESETS) {
      const circuit = preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, false);
      const res = settleCircuit(circuit, 120, 0.0005);
      const summary = evaluateCircuitChecks(circuit, res);
      expect(summary.checks.length).toBeGreaterThan(0);
      for (const item of summary.checks) {
        expect(item.message).not.toContain('NaN');
      }

      // Lab 03 starts intentionally with 47Ω overcurrent
      if (preset.id === 'lab03-led-safety') {
        expect(summary.dangerCount).toBeGreaterThanOrEqual(1);
        expect(summary.checks.some((c) => c.category === 'led' && c.severity === 'danger')).toBe(
          true,
        );
      }

      // Lab 09 has BJT operating region note
      if (preset.id === 'lab09-bjt-ce-amp') {
        expect(
          summary.checks.some(
            (c) => c.category === 'operating_region' && c.componentId === 'Q1',
          ),
        ).toBe(true);
      }

      // Lab 10 has MOSFET operating region note
      if (preset.id === 'lab10-nmos-switch') {
        expect(
          summary.checks.some(
            (c) => c.category === 'operating_region' && c.componentId === 'M1',
          ),
        ).toBe(true);
      }
    }
  });
});

describe('Battery Runtime & Power Budget Estimator (powerBudget.ts)', () => {
  it('computes accurate power, supply current, shares, and runtime across presets and custom mAh', () => {
    const lab01 = getPresetById('lab01-voltage-divider');
    const c01 = lab01.buildCircuit(lab01.defaultPsu, lab01.defaultFuncGen, false);
    const res01 = solveDC(c01);

    // 12V / (120 + 470) = 20.34 mA, P = 12 * 0.02034 = 244.1 mW
    const budget9v = computePowerBudget(c01, res01, '9v-alkaline');
    expect(budget9v.isAcPowered).toBe(false);
    expect(budget9v.totalSupplyCurrentMa).toBeCloseTo(20.34, 1);
    expect(budget9v.totalSourcePowerMw).toBeCloseTo(244.1, 0);
    expect(budget9v.runtimeHours).toBeCloseTo(550 / 20.34, 0);
    expect(budget9v.shares.length).toBe(2);
    const totalShare = budget9v.shares.reduce((s, item) => s + item.sharePercent, 0);
    expect(totalShare).toBeCloseTo(100, 1);

    // Custom mAh input
    const budgetCustom = computePowerBudget(c01, res01, 'custom', 2000);
    expect(budgetCustom.batteryCapacityMah).toBe(2000);
    expect(budgetCustom.runtimeHours).toBeCloseTo(2000 / 20.34, 0);

    // CR2032 coin cell warns when load exceeds ~15 mA continuous rating
    const budgetCoin = computePowerBudget(c01, res01, 'cr2032-coin');
    expect(budgetCoin.batteryWarning).toContain('CR2032');

    // Verify all 4 built-in presets exist
    expect(BATTERY_PRESETS.map((b) => b.id)).toEqual([
      '9v-alkaline',
      '4xaa-nimh',
      '18650-liion',
      'cr2032-coin',
    ]);
    expect(formatRuntimeHours(null)).toBe('AC Mains / Bench PSU');
  });

  it('automatically marks AC-driven labs as AC Mains / Bench PSU', () => {
    const acLabIds = [
      'lab02-rc-lowpass',
      'lab04-bridge-rectifier',
      'lab06-stepdown-transformer',
    ];
    for (const id of acLabIds) {
      const preset = getPresetById(id);
      const circuit = preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, false);
      const res = settleCircuit(circuit, 60, 0.00025);
      const budget = computePowerBudget(circuit, res, '18650-liion');
      expect(budget.isAcPowered).toBe(true);
      expect(budget.runtimeHours).toBeNull();
      expect(budget.runtimeDisplay).toBe('AC Mains / Bench PSU');
    }
  });
});

describe('Live-Checked Guided Lab Objectives & Campaign (labCampaign.ts)', () => {
  it('defines 2-3 live-evaluated goals for every starter lab (Labs 01-10)', () => {
    expect(STARTER_LAB_PRESETS.length).toBe(TOTAL_CAMPAIGN_LABS);
    for (const preset of STARTER_LAB_PRESETS) {
      const circuit = preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, false);
      const res = settleCircuit(circuit, 120, 0.0005);
      const evalRes = evaluateLabGoals(preset.id, circuit, res);
      expect(evalRes.totalCount).toBeGreaterThanOrEqual(2);
      expect(evalRes.totalCount).toBeLessThanOrEqual(3);
    }
  });

  it('evaluates Lab 01 target 6V, Lab 02 Bode -3dB cutoff, Lab 04 ripple, Lab 09 CE bias, and Lab 10 MOSFET states', () => {
    // Lab 01: tune V_PSU to 7.5 V -> TP2 = 7.5 * 470 / 590 = 5.97 V (hits 6.0 V ± 0.5 V goal)
    const lab01 = getPresetById('lab01-voltage-divider');
    const c01 = lab01.buildCircuit({ ...lab01.defaultPsu, voltage: 7.5 }, lab01.defaultFuncGen, false);
    const eval01 = evaluateLabGoals(lab01.id, c01, solveDC(c01));
    expect(eval01.goals.find((g) => g.id === 'l1-tune-6v')?.met).toBe(true);

    // Lab 02: AC Bode sweep hits ~159 Hz -3 dB cutoff
    const lab02 = getPresetById('lab02-rc-lowpass');
    const c02 = lab02.buildCircuit(lab02.defaultPsu, lab02.defaultFuncGen, false);
    const bode02 = runAcBodeSweep(c02, {
      startHz: 10,
      stopHz: 10000,
      pointsPerDecade: 30,
      inputNode: 'v_in',
      outputNode: 'v_out',
    });
    const eval02 = evaluateLabGoals(lab02.id, c02, solveDC(c02), bode02);
    expect(eval02.goals.find((g) => g.id === 'l2-cutoff-3db')?.met).toBe(true);
    expect(eval02.goals.find((g) => g.id === 'l2-stopband')?.met).toBe(true);

    // Lab 04: Increasing C1 to 470µF drops ripple below 0.30 Vpp
    const lab04 = getPresetById('lab04-bridge-rectifier');
    const c04Base = lab04.buildCircuit(lab04.defaultPsu, lab04.defaultFuncGen, false);
    const c04LowRipple: Circuit = {
      ...c04Base,
      components: c04Base.components.map((c) =>
        c.id === 'C1' && c.type === 'capacitor' ? { ...c, capacitance: 470e-6 } : c,
      ),
    };
    const res04 = settleCircuit(c04LowRipple, 240, 0.00025);
    const eval04 = evaluateLabGoals(lab04.id, c04LowRipple, res04);
    expect(eval04.goals.find((g) => g.id === 'l4-low-ripple')?.met).toBe(true);

    // Lab 09: Verify active CE bias & Bode gain
    const lab09 = getPresetById('lab09-bjt-ce-amp');
    const c09 = lab09.buildCircuit(lab09.defaultPsu, lab09.defaultFuncGen, false);
    const res09 = solveDC(c09);
    const bode09 = runAcBodeSweep(c09, {
      startHz: 10,
      stopHz: 100000,
      pointsPerDecade: 25,
      inputNode: 'v_in',
      outputNode: 'v_c',
    });
    const eval09 = evaluateLabGoals(lab09.id, c09, res09, bode09);
    expect(eval09.goals.find((g) => g.id === 'l9-active-bias')?.met).toBe(true);
    expect(eval09.goals.find((g) => g.id === 'l9-collector-current')?.met).toBe(true);
    expect(eval09.goals.find((g) => g.id === 'l9-ac-gain')?.met).toBe(true);

    // Lab 10: Toggle MOSFET across Cutoff (0V), Saturation (3.0V), and Triode (5.0V) + persist mastery
    const lab10 = getPresetById('lab10-nmos-switch');
    const storage = createMockStorage();
    let progress = loadCampaignProgress(storage);
    expect(getMasteredCount(progress)).toBe(0);

    for (const vgs of [0.0, 3.0, 5.0]) {
      const c10 = lab10.buildCircuit(lab10.defaultPsu, lab10.defaultFuncGen, false, {
        lab10Vgs: vgs,
      });
      const eval10 = evaluateLabGoals(lab10.id, c10, solveDC(c10));
      const updated = recordLabGoalProgress(progress, lab10.id, eval10, storage);
      progress = updated.progress;
    }

    expect(getMasteredCount(progress)).toBe(1);
    expect(progress.completedLabs).toContain(lab10.id);
    expect(storage.getItem(CAMPAIGN_STORAGE_KEY)).toBeTruthy();

    // Reload from localStorage and verify persistence
    const reloaded = loadCampaignProgress(storage);
    expect(reloaded.completedLabs).toEqual([lab10.id]);

    const cleared = resetLabCampaignProgress(storage);
    expect(getMasteredCount(cleared)).toBe(0);
  });
});

describe('Build It For Real BOM & Wiring Export (bomExport.ts)', () => {
  it('generates grouped BOM, derated ratings, Markdown, CSV, and printable HTML across all 10 labs + DIY', () => {
    expect(recommendWattageRating(0.05)).toBe('1/4 W (0.25 W)');
    expect(recommendWattageRating(0.3)).toBe('1 W');
    expect(recommendVoltageRating(12)).toBe('25 V');

    // Lab 04 groups 4 identical 1N4007 diodes into Qty 4
    const lab04 = getPresetById('lab04-bridge-rectifier');
    const c04 = lab04.buildCircuit(lab04.defaultPsu, lab04.defaultFuncGen, false);
    const report04 = generateBuildList(c04, settleCircuit(c04, 120, 0.00025), {
      title: lab04.name,
      presetCode: lab04.code,
    });
    const diodeRow = report04.bom.find((item) => item.partType === 'Silicon Diode');
    expect(diodeRow?.quantity).toBe(4);
    expect(diodeRow?.designators).toEqual(['D1', 'D2', 'D3', 'D4']);
    expect(report04.wiring.length).toBeGreaterThanOrEqual(3);

    const md = formatBuildListMarkdown(report04);
    expect(md).toContain('# Build It For Real');
    expect(md).toContain('## Bill of Materials (BOM)');
    expect(md).toContain('## Pin-to-Pin Wiring Checklist');
    expect(md).toContain('- [ ]');

    const csv = formatBuildListCsv(report04);
    expect(csv).toContain('BOM,4,Silicon Diode');
    expect(csv).toContain('WIRING,');

    const html = buildPrintableBomHtml(report04);
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('Pin-to-Pin Wiring Checklist');

    // Custom DIY LED circuit
    const diySafe = makeCustomDiyLedCircuit(220);
    const diyReport = generateBuildList(diySafe, solveDC(diySafe), {
      title: 'DIY Safe LED',
      presetCode: 'DIY',
    });
    expect(diyReport.totalPartCount).toBe(2); // R1 + LED1
    expect(diyReport.equipment.length).toBe(1); // V1 DC supply

    // Smoke test all 10 starter labs
    for (const preset of STARTER_LAB_PRESETS) {
      const circuit = preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, false);
      const report = generateBuildList(circuit, solveDC(circuit), {
        title: preset.name,
        presetCode: preset.code,
      });
      expect(report.bom.length).toBeGreaterThan(0);
      expect(report.wiring.length).toBeGreaterThan(0);
    }
  });
});

describe('Handheld DMM Off-Power Resistance & Auto-Ranging (MultimeterWidget.tsx)', () => {
  it('measures exact off-power equivalent resistance on Lab 01 & Lab 03 and detects OL/shorts', () => {
    const lab01 = getPresetById('lab01-voltage-divider');
    const c01 = lab01.buildCircuit(lab01.defaultPsu, lab01.defaultFuncGen, false);

    // R1 = 120Ω (vcc -> v_div), R2 = 470Ω (v_div -> gnd)
    expect(measureOffPowerResistance(c01, 'vcc', 'v_div')).toBeCloseTo(120, 0);
    expect(measureOffPowerResistance(c01, 'v_div', 'gnd')).toBeCloseTo(470, 0);
    expect(measureOffPowerResistance(c01, 'vcc', 'gnd')).toBeCloseTo(590, 0);
    expect(measureOffPowerResistance(c01, 'gnd', 'gnd')).toBe(0);

    // Lab 03 starter R1 = 47Ω (< 50Ω continuity threshold!)
    const lab03 = getPresetById('lab03-led-safety');
    const c03 = lab03.buildCircuit(lab03.defaultPsu, lab03.defaultFuncGen, false);
    const r47 = measureOffPowerResistance(c03, 'vcc', 'led_a');
    expect(r47).toBeCloseTo(47, 0);
    expect(r47).toBeLessThan(50);

    // Auto-ranging display formatters
    expect(formatDmmVoltage(0.325)).toEqual({ value: '+325.0', unit: 'mV' });
    expect(formatDmmVoltage(-9.56)).toEqual({ value: '−9.56', unit: 'V' });
    expect(formatDmmCurrent(0.0136)).toEqual({ value: '+13.60', unit: 'mA' });
    expect(formatDmmCurrent(0.00025)).toEqual({ value: '+250.0', unit: 'µA' });
    expect(formatDmmResistance(47)).toEqual({ value: '47.0', unit: 'Ω' });
    expect(formatDmmResistance(4700)).toEqual({ value: '4.70', unit: 'kΩ' });
    expect(formatDmmResistance(Infinity)).toEqual({ value: 'OL', unit: 'Ω' });
  });
});
