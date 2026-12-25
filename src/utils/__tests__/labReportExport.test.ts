import { describe, expect, it } from 'vitest';
import {
  DIY_SANDBOX_PRESET,
  compileDiyCircuit,
  getDiyStarterState,
} from '../../data/diyCircuits';
import { STARTER_LAB_PRESETS, getPresetById } from '../../data/starterCircuits';
import { runAcBodeSweep } from '../../engine/acSolver';
import { solveDC } from '../../engine/mnaSolver';
import type { ScopeMetrics } from '../../hooks/useSimulation';
import { computeDcPlotData } from '../dcSweepRenderer';
import {
  buildPrintableReportHtml,
  escapeCsvCell,
  formatObservationCsv,
} from '../labReportExport';
import { generateLabObservationTable } from '../labSweep';
import type { LabObservationTable } from '../labSweep';

function assertTableHygiene(table: LabObservationTable, minRows = 5, maxRows = 7) {
  expect(table.rows.length).toBeGreaterThanOrEqual(minRows);
  expect(table.rows.length).toBeLessThanOrEqual(maxRows);

  // Every table must append Bench Measured and % Error columns
  const lastTwoCols = table.columns.slice(-2);
  expect(lastTwoCols).toEqual(['Bench Measured', '% Error']);

  for (const row of table.rows) {
    expect(row.length).toBe(table.columns.length);
    // Trailing Bench Measured & % Error cells must be empty write-in fields
    expect(row[row.length - 2]).toBe('');
    expect(row[row.length - 1]).toBe('');

    for (const cell of row) {
      expect(cell).not.toMatch(/\bNaN\b|\bInfinity\b|\bundefined\b/i);
    }
  }

  for (const numRow of table.numericRows) {
    for (const val of Object.values(numRow)) {
      expect(Number.isFinite(val)).toBe(true);
    }
  }
}

describe('Headless Lab Observation Sweep Engine (labSweep.ts)', () => {
  it('generates valid 5-7 row tables with Bench Measured & % Error columns for all 10 starter labs', () => {
    expect(STARTER_LAB_PRESETS.length).toBe(10);
    for (const preset of STARTER_LAB_PRESETS) {
      const table = generateLabObservationTable({ preset });
      assertTableHygiene(table, 5, 7);
    }
  });

  it('Lab 01 (Voltage Divider): V_out increases with R2, I_load decreases, and low R2 flags OVERHEAT', () => {
    const preset = getPresetById('lab01-voltage-divider');
    const table = generateLabObservationTable({ preset });
    expect(table.columns).toEqual([
      'R2',
      'V_out (Sim)',
      'I_load',
      'P_R2',
      'Thermal Status',
      'Bench Measured',
      '% Error',
    ]);

    const nums = table.numericRows;
    for (let i = 1; i < nums.length; i++) {
      expect(nums[i].vOut).toBeGreaterThan(nums[i - 1].vOut);
      expect(nums[i].iLoad).toBeLessThan(nums[i - 1].iLoad);
    }

    // At 12V, R1=120Ω, R2=100Ω exceeds 0.25W while R2=2.2kΩ is Safe
    expect(table.rows[0][4]).toContain('OVERHEAT');
    expect(table.rows[table.rows.length - 1][4]).toContain('Safe');
  });

  it('Lab 02 (RC LPF): V_out and Gain (dB) roll off monotonically from 20 Hz to 5 kHz with ~-3 dB near 160 Hz', () => {
    const preset = getPresetById('lab02-rc-lowpass');
    const table = generateLabObservationTable({ preset });
    expect(table.columns).toEqual([
      'Freq',
      'V_in (Vpp)',
      'V_out (Vpp)',
      'Gain (dB)',
      'Attenuation',
      'Bench Measured',
      '% Error',
    ]);

    const nums = table.numericRows;
    for (let i = 1; i < nums.length; i++) {
      expect(nums[i].vOutVpp).toBeLessThan(nums[i - 1].vOutVpp);
      expect(nums[i].gainDb).toBeLessThan(nums[i - 1].gainDb);
    }

    const cutoffPoint = nums.find((n) => n.freq === 160);
    expect(cutoffPoint).toBeDefined();
    expect(cutoffPoint!.gainDb).toBeGreaterThan(-3.6);
    expect(cutoffPoint!.gainDb).toBeLessThan(-2.5);
  });

  it('Lab 03 (LED Safety): I_LED decreases with R1, flagging 47 Ω as OVERCURRENT and 220 Ω as Safe', () => {
    const preset = getPresetById('lab03-led-safety');
    const table = generateLabObservationTable({ preset });
    expect(table.columns).toEqual([
      'R1',
      'I_LED',
      'V_LED',
      'Safety Status',
      'Bench Measured',
      '% Error',
    ]);

    const nums = table.numericRows;
    for (let i = 1; i < nums.length; i++) {
      expect(nums[i].iLed).toBeLessThan(nums[i - 1].iLed);
    }

    expect(table.rows[0][3]).toContain('OVERCURRENT');
    const row220 = table.rows.find((r) => r[0] === '220 Ω');
    expect(row220?.[3]).toContain('Safe');
  });

  it('Lab 04 (Bridge Rectifier): increasing smoothing capacitance C1 monotonically reduces ripple and raises V_dc', () => {
    const preset = getPresetById('lab04-bridge-rectifier');
    const table = generateLabObservationTable({ preset });
    expect(table.columns).toEqual([
      'C1',
      'V_dc',
      'V_ripple (Vpp)',
      'Ripple %',
      'Bench Measured',
      '% Error',
    ]);
    expect(table.rows.length).toBe(5);
    expect(table.rows[0][0]).toContain('OFF');

    const nums = table.numericRows;
    for (let i = 1; i < nums.length; i++) {
      expect(nums[i].vRipple).toBeLessThan(nums[i - 1].vRipple);
      expect(nums[i].ripplePct).toBeLessThan(nums[i - 1].ripplePct);
      expect(nums[i].vDc).toBeGreaterThan(nums[i - 1].vDc);
    }
  });

  it('Lab 05 (Inverting Op-Amp): output is inverted at Av ≈ -3.3 in linear range and clips when exceeding rail', () => {
    const preset = getPresetById('lab05-opamp-clipper');
    const linearTable = generateLabObservationTable({ preset });
    expect(linearTable.columns).toEqual([
      'V_in',
      'V_out (Sim)',
      'Gain',
      'Clipping Status',
      'Bench Measured',
      '% Error',
    ]);

    // Check inverting gain at default ±9 V rail
    for (const row of linearTable.numericRows) {
      expect(row.vOut).toBeLessThan(0);
      expect(row.gain).toBeCloseTo(-3.3, 1);
    }

    // Lower PSU rail to ±5 V so high V_in (2.0 V, 2.5 V) visibly saturate & report RAIL CLIPPED
    const clippedTable = generateLabObservationTable({
      preset,
      psu: { voltage: 5.0, currentLimit: 1.0, enabled: true },
    });
    expect(clippedTable.rows[0][3]).toBe('Linear');
    expect(clippedTable.rows[clippedTable.rows.length - 1][3]).toContain('CLIPPED');
    expect(clippedTable.numericRows[clippedTable.numericRows.length - 1].vOut).toBeCloseTo(-5.0, 1);
  });

  it('Lab 06 (Step-Down Transformer): V_s scales linearly at 0.5 × V_p across 4 Vpp – 20 Vpp', () => {
    const preset = getPresetById('lab06-stepdown-transformer');
    const table = generateLabObservationTable({ preset });
    expect(table.columns).toEqual([
      'V_p',
      'V_s (Sim)',
      'Turns Ratio',
      'Bench Measured',
      '% Error',
    ]);

    for (const row of table.numericRows) {
      expect(row.turnsRatio).toBeCloseTo(0.5, 2);
    }
    expect(table.numericRows[table.numericRows.length - 1].vsVpp).toBeGreaterThan(
      table.numericRows[0].vsVpp * 4.5,
    );
  });

  it('Lab 07 (Relay-Motor): OPEN switch holds 0 RPM while CLOSED energizes K1 and scales RPM/Back-EMF across 6–18 V', () => {
    const preset = getPresetById('lab07-relay-motor');
    const table = generateLabObservationTable({ preset });
    expect(table.columns).toEqual([
      'V_PSU',
      'Coil State',
      'RPM (Sim)',
      'Back-EMF',
      'Bench Measured',
      '% Error',
    ]);

    const openRows = table.numericRows.filter((r) => r.closed === 0);
    const closedRows = table.numericRows.filter((r) => r.closed === 1);
    expect(openRows.length).toBeGreaterThanOrEqual(2);
    expect(closedRows.length).toBe(4);

    for (const r of openRows) {
      expect(r.energized).toBe(0);
      expect(r.rpm).toBeCloseTo(0, 1);
      expect(r.backEmf).toBeCloseTo(0, 2);
    }

    for (let i = 0; i < closedRows.length; i++) {
      expect(closedRows[i].energized).toBe(1);
      expect(closedRows[i].rpm).toBeGreaterThan(500);
      expect(closedRows[i].backEmf).toBeGreaterThan(4);
      if (i > 0) {
        expect(closedRows[i].rpm).toBeGreaterThan(closedRows[i - 1].rpm);
        expect(closedRows[i].backEmf).toBeGreaterThan(closedRows[i - 1].backEmf);
      }
    }
  });

  it('Lab 08 (Sensor-to-MCU): sweeps 0 °C to 100 °C in 20 °C steps from 0/4095 up to 3.3 V clamped 4095/4095', () => {
    const preset = getPresetById('lab08-sensor-mcu');
    const table = generateLabObservationTable({ preset });
    expect(table.columns).toEqual([
      'Temp',
      'R_sens',
      'V_ADC (Sim)',
      '12-Bit ADC',
      'Clamp',
      'Bench Measured',
      '% Error',
    ]);
    expect(table.rows.length).toBe(6);

    const nums = table.numericRows;
    expect(nums[0].tempC).toBe(0);
    expect(nums[0].rSens).toBe(1000);
    expect(nums[0].adcCount).toBe(0);
    expect(nums[0].clampActive).toBe(0);

    const last = nums[nums.length - 1];
    expect(last.tempC).toBe(100);
    expect(last.rSens).toBe(1400);
    expect(last.vAdc).toBeGreaterThanOrEqual(3.28);
    expect(last.vAdc).toBeLessThanOrEqual(3.35);
    expect(last.adcCount).toBe(4095);
    expect(last.clampActive).toBe(1);

    for (let i = 1; i < nums.length; i++) {
      expect(nums[i].rSens).toBeGreaterThan(nums[i - 1].rSens);
      expect(nums[i].vAdc).toBeGreaterThanOrEqual(nums[i - 1].vAdc);
    }
  });

  it('DIY Sandbox: exports clean branch telemetry table for compiled custom circuits and blank canvas', () => {
    const zenerCircuit = compileDiyCircuit(getDiyStarterState('zener-5v1'));
    const zenerTable = generateLabObservationTable({
      preset: DIY_SANDBOX_PRESET,
      diyCircuit: zenerCircuit,
    });
    expect(zenerTable.columns).toEqual([
      'Component',
      'Value',
      'Current',
      'Power',
      'Status',
      'Bench Measured',
      '% Error',
    ]);
    expect(zenerTable.rows.length).toBe(4); // V1, R1, Z1, R2 (ground excluded)
    assertTableHygiene(zenerTable, 1, 10);
    const zenerRow = zenerTable.rows.find((r) => r[0] === 'Z1');
    expect(zenerRow?.[4]).toBe('Zener Clamping');

    // Blank canvas fallback
    const blankCircuit = compileDiyCircuit(getDiyStarterState('blank'));
    const blankTable = generateLabObservationTable({
      preset: DIY_SANDBOX_PRESET,
      diyCircuit: blankCircuit,
    });
    expect(blankTable.rows.length).toBe(1);
    expect(blankTable.rows[0][0]).toContain('Empty');
    expect(blankTable.columns.slice(-2)).toEqual(['Bench Measured', '% Error']);
  });
});

describe('CSV & Printable Report Exporters (labReportExport.ts)', () => {
  it('escapes RFC-4180 CSV cells with commas, quotes, and newlines properly', () => {
    expect(escapeCsvCell('100 Ω')).toBe('100 Ω');
    expect(escapeCsvCell('OVERHEAT (R1, R2)')).toBe('"OVERHEAT (R1, R2)"');
    expect(escapeCsvCell('Say "Hi"')).toBe('"Say ""Hi"""');
    expect(escapeCsvCell('Line1\nLine2')).toBe('"Line1\nLine2"');
  });

  it('formats Lab 01 observation table into valid RFC-4180 CSV with empty trailing Bench Measured & % Error columns', () => {
    const preset = getPresetById('lab01-voltage-divider');
    const table = generateLabObservationTable({ preset });
    const csv = formatObservationCsv(table);
    const lines = csv.split('\r\n');

    expect(lines.length).toBe(table.rows.length + 1);
    expect(lines[0]).toBe('R2,V_out (Sim),I_load,P_R2,Thermal Status,Bench Measured,% Error');
    // Row 0 contains "OVERHEAT (R1, R2)" which has a comma and must be quoted
    expect(lines[1]).toContain('"OVERHEAT (R1, R2)"');
    // Every data line must end with two empty trailing fields (",,")
    for (let i = 1; i < lines.length; i++) {
      expect(lines[i].endsWith(',,')).toBe(true);
    }
  });

  it('builds a clean white-paper printable HTML report with escaped student fields, formulas, table, and 3-line Viva notes box', () => {
    const preset = getPresetById('lab08-sensor-mcu');
    const table = generateLabObservationTable({ preset });
    const mockMetrics: ScopeMetrics = {
      ch1Vpp: 0,
      ch1Vdc: 2.5,
      ch1Freq: 0,
      ch2Vpp: 0,
      ch2Vdc: 2.02,
      ch2Ripple: 0,
      isClipping: false,
      clipReason: null,
    };

    const html = buildPrintableReportHtml({
      preset,
      table,
      student: {
        name: 'Priya <ECE>',
        rollNo: '24EE108',
        batchDept: 'EEE "B1"',
      },
      stageSvg: null,
      dsoPng: null,
      ch1Label: 'V_sens',
      ch2Label: 'V_ADC',
      metrics: mockMetrics,
      generatedAt: new Date('2026-12-21T14:30:00Z'),
    });

    expect(html).toContain('<!doctype html>');
    expect(html).toContain('@media print');
    expect(html).toContain('Priya &lt;ECE&gt;');
    expect(html).toContain('EEE &quot;B1&quot;');
    expect(html).toContain('24EE108');
    expect(html).toContain('Bench Measured');
    expect(html).toContain('% Error');
    expect(html).toContain('Viva Notes &amp; Conclusion');
    // Exactly 3 ruled note lines
    expect(html.match(/class="note-line"/g)?.length).toBe(3);
  });

  it('builds printable report HTML with Bode plot header and -3 dB metadata when scopeMode is bode', () => {
    const preset = getPresetById('lab02-rc-lowpass');
    const circuit = preset.buildCircuit(preset.defaultPsu, preset.defaultFuncGen, false);
    const bode = runAcBodeSweep(circuit, {
      startHz: 10,
      stopHz: 100000,
      pointsPerDecade: 40,
      inputNode: preset.ch1Probe.posNode,
      outputNode: preset.ch2Probe.posNode,
    });
    const table = generateLabObservationTable({ preset });
    const mockMetrics: ScopeMetrics = {
      ch1Vpp: 10,
      ch1Vdc: 0,
      ch1Freq: 160,
      ch2Vpp: 7.05,
      ch2Vdc: 0,
      ch2Ripple: 7.05,
      isClipping: false,
      clipReason: null,
    };

    const html = buildPrintableReportHtml({
      preset,
      table,
      student: { name: 'Rohan', rollNo: '24EC01', batchDept: 'ECE' },
      stageSvg: null,
      dsoPng: {
        dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
        width: 800,
        height: 280,
        mode: 'bode',
      },
      ch1Label: preset.ch1Probe.label,
      ch2Label: preset.ch2Probe.label,
      metrics: mockMetrics,
      bodeResult: bode,
      generatedAt: new Date('2026-12-25T10:00:00Z'),
    });

    expect(html).toContain('Live Bode Frequency Response');
    expect(html).toContain('Mag / Phase');
    expect(html).toContain('H(f) = CH2 / CH1');
    expect(html).toContain('fc (−3 dB):');
  });

  it('Lab 09 & Lab 10: generates valid headless sweeps, DC I–V plot data, and DC printable report HTML', () => {
    const lab09 = getPresetById('lab09-bjt-ce-amp');
    const t09 = generateLabObservationTable({ preset: lab09 });
    assertTableHygiene(t09, 5, 7);
    expect(t09.columns).toEqual([
      'R_C',
      'V_CE',
      'I_C',
      'Gain |Av|',
      'Region',
      'Bench Measured',
      '% Error',
    ]);
    expect(t09.numericRows.some((r) => r.isActive === 1)).toBe(true);

    const lab10 = getPresetById('lab10-nmos-switch');
    const t10 = generateLabObservationTable({ preset: lab10 });
    assertTableHygiene(t10, 5, 7);
    expect(t10.columns).toEqual([
      'V_GS',
      'V_DS',
      'I_D',
      'P_D',
      'Region',
      'Bench Measured',
      '% Error',
    ]);
    expect(t10.rows[0][4]).toBe('CUTOFF');
    expect(t10.rows[t10.rows.length - 1][4]).toBe('TRIODE');

    // DC Sweep plot data for Lab 09 & Lab 10
    const c09 = lab09.buildCircuit(lab09.defaultPsu, lab09.defaultFuncGen, false);
    const res09 = solveDC(c09);
    const dc09 = computeDcPlotData(c09, res09, lab09.ch1Probe, lab09.ch2Probe, 'output_iv');
    expect(dc09.ok).toBe(true);
    expect(dc09.series).toHaveLength(4);
    expect(dc09.qPoint).not.toBeNull();
    expect(dc09.qPoint?.region).toBe('active');

    const c10 = lab10.buildCircuit(lab10.defaultPsu, lab10.defaultFuncGen, false, { lab10Vgs: 3.0 });
    const res10 = solveDC(c10);
    const dc10Iv = computeDcPlotData(c10, res10, lab10.ch1Probe, lab10.ch2Probe, 'output_iv');
    expect(dc10Iv.ok).toBe(true);
    expect(dc10Iv.series).toHaveLength(4);
    expect(dc10Iv.qPoint?.region).toBe('saturation');

    const dc10Xfer = computeDcPlotData(c10, res10, lab10.ch1Probe, lab10.ch2Probe, 'transfer');
    expect(dc10Xfer.ok).toBe(true);
    expect(dc10Xfer.vthMarker).toBeCloseTo(2.0, 2);

    const mockMetrics: ScopeMetrics = {
      ch1Vpp: 0,
      ch1Vdc: 3.0,
      ch1Freq: 0,
      ch2Vpp: 0,
      ch2Vdc: res10.nodeVoltages['v_d'],
      ch2Ripple: 0,
      isClipping: false,
      clipReason: null,
    };
    const html = buildPrintableReportHtml({
      preset: lab10,
      table: t10,
      student: { name: 'Kiran', rollNo: '24EC09', batchDept: 'ECE' },
      stageSvg: null,
      dsoPng: {
        dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
        width: 800,
        height: 280,
        mode: 'dc',
      },
      ch1Label: lab10.ch1Probe.label,
      ch2Label: lab10.ch2Probe.label,
      metrics: mockMetrics,
      dcPlotData: dc10Iv,
      generatedAt: new Date('2026-12-25T10:00:00Z'),
    });
    expect(html).toContain('DC Sweep / I–V Characteristics');
    expect(html).toContain('DC I–V');
    expect(html).toContain('4 curves');
  });
});
