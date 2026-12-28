import {
  DEFAULT_BJT_MAX_POWER,
  DEFAULT_LED_VF,
  DEFAULT_NMOS_MAX_POWER,
  DEFAULT_POTENTIOMETER_RATED_POWER,
  DEFAULT_RESISTOR_RATED_POWER,
  DEFAULT_ZENER_VZ,
  compileNetlist,
} from '../engine';
import type { Circuit, CircuitComponent, SimulationResult } from '../engine';

export interface BomItem {
  partType: string;
  value: string;
  designators: string[];
  quantity: number;
  minRating: string;
  peakPowerMw: number;
  peakVoltageV: number;
  notes: string;
}

export interface WiringStep {
  netId: string;
  netLabel: string;
  isGround: boolean;
  connections: string[];
  instruction: string;
}

export interface BuildListReport {
  title: string;
  presetCode: string;
  bom: BomItem[];
  equipment: string[];
  wiring: WiringStep[];
  totalPartCount: number;
  totalNets: number;
}

function formatOhms(ohms: number): string {
  if (!Number.isFinite(ohms)) return '1 kΩ';
  if (ohms >= 1e6) return `${Number((ohms / 1e6).toFixed(2))} MΩ`;
  if (ohms >= 1e3) return `${Number((ohms / 1e3).toFixed(2))} kΩ`;
  return `${Number(ohms.toFixed(ohms < 10 ? 1 : 0))} Ω`;
}

function formatCap(farads: number): string {
  if (!Number.isFinite(farads)) return '100 µF';
  if (farads >= 1e-3) return `${Number((farads * 1e3).toFixed(1))} mF`;
  if (farads >= 1e-6) return `${Number((farads * 1e6).toFixed(1))} µF`;
  if (farads >= 1e-9) return `${Number((farads * 1e9).toFixed(1))} nF`;
  return `${Number((farads * 1e12).toFixed(0))} pF`;
}

function formatInd(henries: number): string {
  if (!Number.isFinite(henries)) return '10 mH';
  if (henries >= 1) return `${Number(henries.toFixed(2))} H`;
  if (henries >= 1e-3) return `${Number((henries * 1e3).toFixed(1))} mH`;
  return `${Number((henries * 1e6).toFixed(0))} µH`;
}

/**
 * Recommends a practical bench wattage rating with 2× safety derating from live peak power.
 */
export function recommendWattageRating(peakPowerW: number, floorW = 0.25): string {
  const required = Math.max(peakPowerW * 2, floorW);
  if (required <= 0.25) return '1/4 W (0.25 W)';
  if (required <= 0.5) return '1/2 W (0.5 W)';
  if (required <= 1.0) return '1 W';
  if (required <= 2.0) return '2 W';
  if (required <= 5.0) return '5 W (Power)';
  return `${Math.ceil(required)} W (Heatsink)`;
}

/**
 * Recommends a practical capacitor working voltage with 2× safety margin.
 */
export function recommendVoltageRating(peakVoltageV: number, floorV = 16): string {
  const required = Math.max(Math.abs(peakVoltageV) * 2, floorV);
  const standardVoltages = [16, 25, 35, 50, 63, 100, 250, 400];
  for (const v of standardVoltages) {
    if (v >= required) return `${v} V`;
  }
  return `${Math.ceil(required / 50) * 50} V`;
}

function describeComponentForBom(
  comp: CircuitComponent,
  result: SimulationResult,
): {
  groupKey: string;
  partType: string;
  value: string;
  minRating: string;
  peakPowerMw: number;
  peakVoltageV: number;
  notes: string;
} | null {
  const ro = result.components[comp.id];
  const powerW = Math.max(0, Math.abs(ro?.power ?? 0));
  const peakV = Math.abs(ro?.voltageDrop ?? 0);

  switch (comp.type) {
    case 'ground':
    case 'dc_source':
    case 'ac_source':
      return null;

    case 'resistor': {
      const val = formatOhms(comp.resistance);
      const rating = recommendWattageRating(powerW, comp.ratedPower ?? DEFAULT_RESISTOR_RATED_POWER);
      return {
        groupKey: `resistor|${val}|${rating}`,
        partType: 'Resistor (Axial)',
        value: val,
        minRating: rating,
        peakPowerMw: powerW * 1000,
        peakVoltageV: peakV,
        notes: '±5% or ±1% metal/carbon film',
      };
    }

    case 'potentiometer': {
      const val = formatOhms(comp.resistance);
      const rating = recommendWattageRating(
        powerW,
        comp.ratedPower ?? DEFAULT_POTENTIOMETER_RATED_POWER,
      );
      return {
        groupKey: `pot|${val}|${rating}`,
        partType: 'Potentiometer (Linear)',
        value: val,
        minRating: rating,
        peakPowerMw: powerW * 1000,
        peakVoltageV: peakV,
        notes: `Set wiper to ~${Math.round(comp.position * 100)}%`,
      };
    }

    case 'capacitor': {
      const val = formatCap(comp.capacitance);
      const isElectrolytic = comp.capacitance >= 1e-6;
      const vRating = recommendVoltageRating(peakV, isElectrolytic ? 25 : 50);
      return {
        groupKey: `cap|${val}|${vRating}`,
        partType: isElectrolytic ? 'Capacitor (Electrolytic)' : 'Capacitor (Ceramic/Film)',
        value: val,
        minRating: vRating,
        peakPowerMw: 0,
        peakVoltageV: peakV,
        notes: isElectrolytic ? 'Observe +/− polarity' : 'Non-polarized',
      };
    }

    case 'inductor': {
      const val = formatInd(comp.inductance);
      const iMa = Math.abs(ro?.current ?? 0) * 1000;
      const iRating = iMa > 500 ? `${Math.ceil((iMa * 1.5) / 100) * 100} mA` : '500 mA';
      return {
        groupKey: `ind|${val}|${iRating}`,
        partType: 'Inductor',
        value: val,
        minRating: `${iRating} saturation`,
        peakPowerMw: powerW * 1000,
        peakVoltageV: peakV,
        notes: 'Radial/toroid choke',
      };
    }

    case 'diode':
      return {
        groupKey: 'diode|1N4007',
        partType: 'Silicon Diode',
        value: '1N4007 (Vf ≈ 0.7 V)',
        minRating: '1 A / 1000 V',
        peakPowerMw: powerW * 1000,
        peakVoltageV: peakV,
        notes: 'Cathode marked with silver band',
      };

    case 'zener': {
      const vz = comp.vz ?? DEFAULT_ZENER_VZ;
      const rating = recommendWattageRating(powerW, 0.5);
      return {
        groupKey: `zener|${vz.toFixed(1)}V|${rating}`,
        partType: 'Zener Diode',
        value: `${vz.toFixed(1)} V (1N4733 class)`,
        minRating: rating,
        peakPowerMw: powerW * 1000,
        peakVoltageV: peakV,
        notes: 'Install cathode toward + rail for regulation',
      };
    }

    case 'led': {
      const color = (comp.color ?? 'red').toUpperCase();
      const vf = comp.vf ?? DEFAULT_LED_VF;
      const maxMa = Math.round((comp.maxCurrent ?? 0.02) * 1000);
      return {
        groupKey: `led|${color}|${vf.toFixed(1)}`,
        partType: '5mm LED',
        value: `${color} (Vf ≈ ${vf.toFixed(1)} V)`,
        minRating: `${maxMa} mA max`,
        peakPowerMw: powerW * 1000,
        peakVoltageV: peakV,
        notes: 'Long leg = Anode (+), flat side = Cathode (−)',
      };
    }

    case 'switch':
      return {
        groupKey: 'switch|SPST',
        partType: 'SPST Tactile/Toggle Switch',
        value: 'SPST (1P1T)',
        minRating: '24 V / 1 A',
        peakPowerMw: 0,
        peakVoltageV: peakV,
        notes: comp.closed ? 'Initial state: CLOSED' : 'Initial state: OPEN',
      };

    case 'opamp': {
      const rail = Math.max(Math.abs(comp.vSatPos ?? 12), Math.abs(comp.vSatNeg ?? 12));
      return {
        groupKey: 'opamp|LM741',
        partType: 'Op-Amp IC (DIP-8)',
        value: 'LM741 / TL071',
        minRating: `±${Math.max(12, Math.ceil(rail))} V supply`,
        peakPowerMw: powerW * 1000,
        peakVoltageV: peakV,
        notes: 'Add 0.1 µF supply decoupling caps on real breadboard',
      };
    }

    case 'transformer': {
      const ratioStr =
        comp.turnsRatio < 1
          ? `${Math.round(1 / comp.turnsRatio)}:1 Step-Down`
          : comp.turnsRatio > 1
            ? `1:${Math.round(comp.turnsRatio)} Step-Up`
            : '1:1 Isolation';
      const va = Math.max(1, Math.ceil(powerW * 2));
      return {
        groupKey: `xfmr|${comp.turnsRatio.toFixed(2)}`,
        partType: 'Single-Phase Transformer',
        value: `${ratioStr} (n=${comp.turnsRatio.toFixed(2)})`,
        minRating: `${va} VA / 24 Vrms`,
        peakPowerMw: powerW * 1000,
        peakVoltageV: Math.max(Math.abs(ro?.primaryVoltage ?? 0), Math.abs(ro?.secondaryVoltage ?? 0)),
        notes: 'Laminated E-I core, verify primary/secondary pins',
      };
    }

    case 'relay':
      return {
        groupKey: `relay|${Math.round(comp.coilResistance ?? 100)}`,
        partType: 'SPDT Electromechanical Relay',
        value: `5–6 V Coil (${Math.round(comp.coilResistance ?? 100)} Ω)`,
        minRating: '5 A / 30 V DC contacts',
        peakPowerMw: powerW * 1000,
        peakVoltageV: peakV,
        notes: 'Pair with flyback diode across inductive load',
      };

    case 'dc_motor':
      return {
        groupKey: 'motor|brushed-dc',
        partType: 'Brushed DC Motor',
        value: `6–12 V (Ra=${(comp.ra ?? 2).toFixed(1)} Ω)`,
        minRating: '2 A stall current',
        peakPowerMw: powerW * 1000,
        peakVoltageV: peakV,
        notes: 'Use flyback diode across terminals',
      };

    case 'npn_bjt': {
      const rating = recommendWattageRating(powerW, comp.maxPower ?? DEFAULT_BJT_MAX_POWER);
      return {
        groupKey: `npn|2N2222|${rating}`,
        partType: 'NPN BJT (TO-92)',
        value: `2N2222 / BC547 (β≈${Math.round(comp.beta ?? 100)})`,
        minRating: `${rating} / 40 V V_CEO`,
        peakPowerMw: powerW * 1000,
        peakVoltageV: Math.abs(ro?.vce ?? peakV),
        notes: 'Check E-B-C pinout on datasheet before wiring',
      };
    }

    case 'nmos': {
      const rating = recommendWattageRating(powerW, comp.maxPower ?? DEFAULT_NMOS_MAX_POWER);
      return {
        groupKey: `nmos|2N7000|${rating}`,
        partType: 'N-Channel MOSFET (TO-92)',
        value: `2N7000 (V_TH≈${(comp.vth ?? 2).toFixed(1)} V)`,
        minRating: `${rating} / 60 V V_DS`,
        peakPowerMw: powerW * 1000,
        peakVoltageV: Math.abs(ro?.vds ?? peakV),
        notes: 'ESD sensitive; check S-G-D pinout',
      };
    }
  }
}

function getComponentTerminalPinList(comp: CircuitComponent): Array<{ pinLabel: string; nodeId: string }> {
  switch (comp.type) {
    case 'ground':
      return [{ pinLabel: 'GND', nodeId: comp.terminals.gnd }];
    case 'dc_source':
    case 'ac_source':
    case 'dc_motor':
      return [
        { pinLabel: '+', nodeId: comp.terminals.pos },
        { pinLabel: '−', nodeId: comp.terminals.neg },
      ];
    case 'resistor':
    case 'capacitor':
    case 'inductor':
    case 'switch':
      return [
        { pinLabel: 'A', nodeId: comp.terminals.a },
        { pinLabel: 'B', nodeId: comp.terminals.b },
      ];
    case 'potentiometer':
      return [
        { pinLabel: 'A', nodeId: comp.terminals.a },
        { pinLabel: 'Wiper', nodeId: comp.terminals.wiper },
        { pinLabel: 'B', nodeId: comp.terminals.b },
      ];
    case 'diode':
    case 'zener':
    case 'led':
      return [
        { pinLabel: 'Anode (+)', nodeId: comp.terminals.anode },
        { pinLabel: 'Cathode (−)', nodeId: comp.terminals.cathode },
      ];
    case 'opamp':
      return [
        { pinLabel: 'IN+', nodeId: comp.terminals.nonInverting },
        { pinLabel: 'IN−', nodeId: comp.terminals.inverting },
        { pinLabel: 'OUT', nodeId: comp.terminals.out },
      ];
    case 'transformer':
      return [
        { pinLabel: 'P1', nodeId: comp.terminals.p1 },
        { pinLabel: 'P2', nodeId: comp.terminals.p2 },
        { pinLabel: 'S1', nodeId: comp.terminals.s1 },
        { pinLabel: 'S2', nodeId: comp.terminals.s2 },
      ];
    case 'relay':
      return [
        { pinLabel: 'Coil+', nodeId: comp.terminals.coilA },
        { pinLabel: 'Coil−', nodeId: comp.terminals.coilB },
        { pinLabel: 'COM', nodeId: comp.terminals.common },
        { pinLabel: 'NC', nodeId: comp.terminals.nc },
        { pinLabel: 'NO', nodeId: comp.terminals.no },
      ];
    case 'npn_bjt':
      return [
        { pinLabel: 'C', nodeId: comp.terminals.collector },
        { pinLabel: 'B', nodeId: comp.terminals.base },
        { pinLabel: 'E', nodeId: comp.terminals.emitter },
      ];
    case 'nmos':
      return [
        { pinLabel: 'D', nodeId: comp.terminals.drain },
        { pinLabel: 'G', nodeId: comp.terminals.gate },
        { pinLabel: 'S', nodeId: comp.terminals.source },
      ];
  }
}

/**
 * Builds a physical Bill of Materials (BOM) and pin-to-pin wiring checklist from any active
 * VoltBench circuit and live SimulationResult.
 */
export function generateBuildList(
  circuit: Circuit,
  result: SimulationResult,
  meta?: { title?: string; presetCode?: string },
): BuildListReport {
  const bomGroups = new Map<string, BomItem>();
  const equipment: string[] = [];

  for (const comp of circuit.components) {
    if (comp.type === 'dc_source' && comp.enabled !== false) {
      equipment.push(
        `DC Power Supply (${comp.id}): ${comp.voltage.toFixed(1)} V DC` +
          (comp.currentLimit ? `, current limit ${comp.currentLimit.toFixed(2)} A` : ''),
      );
      continue;
    }
    if (comp.type === 'ac_source' && comp.enabled !== false) {
      equipment.push(
        `Function Generator (${comp.id}): ${(comp.amplitude * 2).toFixed(1)} Vpp ${comp.waveform} @ ${comp.frequency} Hz`,
      );
      continue;
    }

    const desc = describeComponentForBom(comp, result);
    if (!desc) continue;

    const existing = bomGroups.get(desc.groupKey);
    if (existing) {
      existing.designators.push(comp.id);
      existing.quantity += 1;
      existing.peakPowerMw = Math.max(existing.peakPowerMw, desc.peakPowerMw);
      existing.peakVoltageV = Math.max(existing.peakVoltageV, desc.peakVoltageV);
    } else {
      bomGroups.set(desc.groupKey, {
        partType: desc.partType,
        value: desc.value,
        designators: [comp.id],
        quantity: 1,
        minRating: desc.minRating,
        peakPowerMw: desc.peakPowerMw,
        peakVoltageV: desc.peakVoltageV,
        notes: desc.notes,
      });
    }
  }

  const bom = Array.from(bomGroups.values());
  const totalPartCount = bom.reduce((sum, item) => sum + item.quantity, 0);

  // Pin-to-pin wiring checklist grouped by canonical electrical net
  const netlist = compileNetlist(circuit);
  const nodeLabelById = new Map<string, string>();
  for (const n of circuit.nodes ?? []) {
    if (n.label) nodeLabelById.set(n.id, n.label);
  }

  const netPins = new Map<string, string[]>();
  for (const comp of circuit.components) {
    if (comp.type === 'ground') continue;
    for (const pin of getComponentTerminalPinList(comp)) {
      const canonicalNet = netlist.nodeToNet.get(pin.nodeId);
      if (!canonicalNet) continue;
      const list = netPins.get(canonicalNet) ?? [];
      list.push(`${comp.id}.${pin.pinLabel}`);
      netPins.set(canonicalNet, list);
    }
  }

  const wiring: WiringStep[] = [];
  for (const [canonicalNet, connections] of netPins.entries()) {
    if (connections.length < 2 && canonicalNet !== 'GND') continue;
    const isGround = canonicalNet === 'GND' || netlist.netToIndex.get(canonicalNet) === -1;
    const members = netlist.netMembers.get(canonicalNet) ?? [canonicalNet];
    const explicitLabel = members.map((m) => nodeLabelById.get(m)).find(Boolean);
    const netLabel = isGround
      ? 'GND (0 V Common Rail)'
      : (explicitLabel ?? members.find((m) => !m.includes('.')) ?? canonicalNet);

    wiring.push({
      netId: canonicalNet,
      netLabel,
      isGround,
      connections,
      instruction: isGround
        ? `Tie ${connections.join(', ')} to breadboard Ground (−) rail`
        : `Connect ${connections.join(' ↔ ')} on shared node ${netLabel}`,
    });
  }

  // Sort GND first, then power rails, then signal nodes
  wiring.sort((a, b) => {
    if (a.isGround !== b.isGround) return a.isGround ? -1 : 1;
    return a.netLabel.localeCompare(b.netLabel);
  });

  return {
    title: meta?.title ?? circuit.name ?? 'VoltBench Circuit',
    presetCode: meta?.presetCode ?? circuit.id ?? 'CUSTOM',
    bom,
    equipment,
    wiring,
    totalPartCount,
    totalNets: wiring.length,
  };
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function formatBuildListMarkdown(report: BuildListReport): string {
  const lines: string[] = [
    `# Build It For Real — ${report.title}`,
    '',
    `**Preset:** ${report.presetCode} · **Total Parts:** ${report.totalPartCount} · **Electrical Nets:** ${report.totalNets}`,
    '',
  ];

  if (report.equipment.length > 0) {
    lines.push('## Bench Equipment');
    for (const eq of report.equipment) {
      lines.push(`- ${eq}`);
    }
    lines.push('');
  }

  lines.push('## Bill of Materials (BOM)');
  lines.push('| Qty | Part Type | Value / Spec | Designators | Min Rating | Notes |');
  lines.push('| --- | --- | --- | --- | --- | --- |');
  for (const item of report.bom) {
    lines.push(
      `| ${item.quantity} | ${item.partType} | ${item.value} | ${item.designators.join(', ')} | ${item.minRating} | ${item.notes} |`,
    );
  }
  lines.push('');

  lines.push('## Pin-to-Pin Wiring Checklist');
  for (const step of report.wiring) {
    lines.push(`- [ ] **${step.netLabel}:** ${step.instruction}`);
  }
  lines.push('');

  return lines.join('\n');
}

export function formatBuildListCsv(report: BuildListReport): string {
  const lines: string[] = [];
  lines.push(
    ['Section', 'Qty', 'Part Type / Net', 'Value / Connections', 'Designators', 'Min Rating', 'Notes']
      .map(escapeCsvCell)
      .join(','),
  );

  for (const item of report.bom) {
    lines.push(
      [
        'BOM',
        String(item.quantity),
        item.partType,
        item.value,
        item.designators.join(' '),
        item.minRating,
        item.notes,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }

  for (const step of report.wiring) {
    lines.push(
      [
        'WIRING',
        String(step.connections.length),
        step.netLabel,
        step.connections.join(' <-> '),
        '',
        step.isGround ? 'GND Rail' : 'Node',
        step.instruction,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }

  return lines.join('\r\n');
}

function makeSlug(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function triggerDownload(blob: Blob, filename: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadBuildListMarkdown(report: BuildListReport): void {
  const md = formatBuildListMarkdown(report);
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8;' });
  triggerDownload(blob, `voltbench-${makeSlug(report.presetCode)}-bom-wiring.md`);
}

export function downloadBuildListCsv(report: BuildListReport): void {
  const csv = formatBuildListCsv(report);
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, `voltbench-${makeSlug(report.presetCode)}-bom-wiring.csv`);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates an ink-friendly printable HTML sheet for the BOM & Pin-to-Pin Wiring Checklist.
 */
export function buildPrintableBomHtml(report: BuildListReport): string {
  const bomRows = report.bom
    .map(
      (item) => `<tr>
        <td>${item.quantity}</td>
        <td>${escapeHtml(item.partType)}</td>
        <td><strong>${escapeHtml(item.value)}</strong></td>
        <td>${escapeHtml(item.designators.join(', '))}</td>
        <td>${escapeHtml(item.minRating)}</td>
        <td>${escapeHtml(item.notes)}</td>
      </tr>`,
    )
    .join('');

  const wiringItems = report.wiring
    .map(
      (step) => `<li class="wire-item">
        <span class="check-box">☐</span>
        <div>
          <strong>${escapeHtml(step.netLabel)}:</strong>
          <span>${escapeHtml(step.instruction)}</span>
        </div>
      </li>`,
    )
    .join('');

  const equipItems = report.equipment
    .map((eq) => `<li>${escapeHtml(eq)}</li>`)
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>VoltBench Build List — ${escapeHtml(report.title)}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    body { font-family: "IBM Plex Sans", system-ui, sans-serif; color: #0f172a; margin: 0; font-size: 9.5pt; line-height: 1.4; }
    header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 2px solid #0f172a; padding-bottom: 6px; margin-bottom: 12px; }
    h1 { font-size: 14pt; margin: 0; }
    .meta { font-family: "JetBrains Mono", ui-monospace, monospace; font-size: 8.5pt; color: #475569; }
    h2 { font-size: 9.5pt; text-transform: uppercase; letter-spacing: 0.08em; border-bottom: 1px solid #cbd5e1; padding-bottom: 3px; margin: 14px 0 8px 0; color: #334155; }
    table { width: 100%; border-collapse: collapse; font-size: 8.8pt; }
    th, td { border: 1px solid #94a3b8; padding: 5px 7px; text-align: left; }
    th { background: #f1f5f9; font-weight: 700; }
    td:first-child { text-align: center; font-weight: 700; font-family: "JetBrains Mono", ui-monospace, monospace; }
    ul.wire-list { list-style: none; padding: 0; margin: 0; }
    li.wire-item { display: flex; align-items: flex-start; gap: 8px; padding: 4px 0; border-bottom: 1px dashed #cbd5e1; }
    .check-box { font-size: 12pt; line-height: 1; }
    ul.equip-list { margin: 4px 0 0 18px; padding: 0; }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>Build It For Real — ${escapeHtml(report.title)}</h1>
      <div class="meta">VoltBench Hardware Bench BOM &amp; Wiring Checklist</div>
    </div>
    <div class="meta">${escapeHtml(report.presetCode)} · ${report.totalPartCount} parts · ${report.totalNets} nets</div>
  </header>
  ${
    report.equipment.length > 0
      ? `<section><h2>Bench Equipment</h2><ul class="equip-list">${equipItems}</ul></section>`
      : ''
  }
  <section>
    <h2>Bill of Materials (BOM)</h2>
    <table>
      <thead>
        <tr>
          <th>Qty</th>
          <th>Part Type</th>
          <th>Value / Spec</th>
          <th>Designators</th>
          <th>Min Rating</th>
          <th>Notes</th>
        </tr>
      </thead>
      <tbody>${bomRows}</tbody>
    </table>
  </section>
  <section>
    <h2>Pin-to-Pin Wiring Checklist</h2>
    <ul class="wire-list">${wiringItems}</ul>
  </section>
</body>
</html>`;
}

export function openPrintableBomSheet(report: BuildListReport): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const html = buildPrintableBomHtml(report);
  const popup = window.open('', '_blank', 'width=880,height=980');
  if (popup) {
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
    popup.focus();
    window.setTimeout(() => {
      try {
        popup.print();
      } catch {
        // Ignore if popup was closed early
      }
    }, 300);
    return true;
  }
  return false;
}
