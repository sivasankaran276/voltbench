import {
  DEFAULT_BJT_MAX_POWER,
  DEFAULT_LED_MAX_CURRENT,
  DEFAULT_LED_VF,
  DEFAULT_NMOS_MAX_POWER,
  DEFAULT_POTENTIOMETER_RATED_POWER,
  DEFAULT_RESISTOR_RATED_POWER,
  compileNetlist,
  getComponentLabel,
} from '../engine';
import type {
  AcSourceComponent,
  Circuit,
  CircuitComponent,
  CompiledNetlist,
  DcSourceComponent,
  LedComponent,
  ResistorComponent,
  SimulationResult,
} from '../engine';

export type CircuitCheckSeverity = 'pass' | 'warning' | 'danger';
export type CircuitCheckCategory = 'led' | 'thermal' | 'topology' | 'operating_region';

export interface CircuitCheckItem {
  id: string;
  severity: CircuitCheckSeverity;
  category: CircuitCheckCategory;
  title: string;
  message: string;
  equation?: string;
  componentId?: string;
  nodeId?: string;
}

export interface CircuitChecksSummary {
  checks: CircuitCheckItem[];
  dangerCount: number;
  warningCount: number;
  passCount: number;
  issueCount: number;
  allClear: boolean;
}

const DEFAULT_DIODE_MAX_POWER = 0.5; // 1N4007 / 1N4148 bench class
const DEFAULT_ZENER_MAX_POWER = 0.5; // 1N4733 / BZX55 0.5W class
const E12_STANDARD_OHMS = [
  100, 120, 150, 180, 220, 270, 330, 390, 470, 560, 680, 820, 1000, 1200, 1500, 1800, 2200,
] as const;

function formatOhmsTight(ohms: number): string {
  if (!Number.isFinite(ohms) || ohms <= 0) return '0Ω';
  if (ohms >= 1e6) return `${Number((ohms / 1e6).toFixed(2))}MΩ`;
  if (ohms >= 1e3) return `${Number((ohms / 1e3).toFixed(2))}kΩ`;
  return `${Number(ohms.toFixed(ohms < 10 ? 1 : 0))}Ω`;
}

function formatPowerTight(watts: number): string {
  const abs = Math.abs(watts);
  if (abs >= 1) return `${watts.toFixed(2)} W`;
  if (abs >= 1e-3) return `${(watts * 1e3).toFixed(1)} mW`;
  return `${(watts * 1e6).toFixed(0)} µW`;
}

function formatCurrentTight(amps: number): string {
  const abs = Math.abs(amps);
  if (abs >= 1) return `${amps.toFixed(2)} A`;
  if (abs >= 1e-3) return `${(amps * 1e3).toFixed(1)} mA`;
  if (abs >= 1e-6) return `${(amps * 1e6).toFixed(1)} µA`;
  return '0.0 mA';
}

function pickRecommendedSeriesResistor(vSupply: number, vf: number, targetCurrent = 0.014): number {
  const headroom = Math.max(vSupply - vf, 1.0);
  const raw = headroom / targetCurrent;
  for (const val of E12_STANDARD_OHMS) {
    if (val >= raw) return val;
  }
  return Math.ceil(raw / 100) * 100;
}

/**
 * Checks whether two nets are connected through zero-impedance paths (wires, closed switches,
 * inductors) directly across an enabled voltage source with no series current-limiting resistor.
 */
function findDirectSourceAcrossNets(
  circuit: Circuit,
  netlist: CompiledNetlist,
  anodeNet: string | undefined,
  cathodeNet: string | undefined,
): { sourceId: string; voltage: number } | null {
  if (!anodeNet || !cathodeNet || anodeNet === cathodeNet) return null;

  // Build adjacency of low-impedance pass-through links (closed switches, inductors)
  const lowZAdj = new Map<string, Set<string>>();
  const addLowZ = (a: string, b: string) => {
    const na = netlist.nodeToNet.get(a);
    const nb = netlist.nodeToNet.get(b);
    if (!na || !nb || na === nb) return;
    if (!lowZAdj.has(na)) lowZAdj.set(na, new Set());
    if (!lowZAdj.has(nb)) lowZAdj.set(nb, new Set());
    lowZAdj.get(na)!.add(nb);
    lowZAdj.get(nb)!.add(na);
  };

  for (const c of circuit.components) {
    if (c.type === 'switch' && c.closed) {
      addLowZ(c.terminals.a, c.terminals.b);
    } else if (c.type === 'inductor') {
      addLowZ(c.terminals.a, c.terminals.b);
    }
  }

  const reachable = (start: string): Set<string> => {
    const visited = new Set<string>([start]);
    const queue = [start];
    for (let i = 0; i < queue.length; i++) {
      const cur = queue[i];
      for (const next of lowZAdj.get(cur) ?? []) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    return visited;
  };

  const anodeCluster = reachable(anodeNet);
  const cathodeCluster = reachable(cathodeNet);

  for (const comp of circuit.components) {
    if (comp.type === 'dc_source' && comp.enabled !== false) {
      const posNet = netlist.nodeToNet.get(comp.terminals.pos);
      const negNet = netlist.nodeToNet.get(comp.terminals.neg);
      if (posNet && negNet && anodeCluster.has(posNet) && cathodeCluster.has(negNet)) {
        return { sourceId: comp.id, voltage: comp.voltage };
      }
    } else if (comp.type === 'ac_source' && comp.enabled !== false) {
      const posNet = netlist.nodeToNet.get(comp.terminals.pos);
      const negNet = netlist.nodeToNet.get(comp.terminals.neg);
      if (
        posNet &&
        negNet &&
        ((anodeCluster.has(posNet) && cathodeCluster.has(negNet)) ||
          (anodeCluster.has(negNet) && cathodeCluster.has(posNet)))
      ) {
        return { sourceId: comp.id, voltage: comp.amplitude + Math.abs(comp.dcOffset ?? 0) };
      }
    }
  }

  return null;
}

/**
 * Finds a series current-limiting resistor adjacent to the LED's anode or cathode net.
 */
function findSeriesResistorForLed(
  circuit: Circuit,
  netlist: CompiledNetlist,
  led: LedComponent,
): { resistor: ResistorComponent; otherNodeId: string; ledFarNodeId: string } | null {
  const anodeNet = netlist.nodeToNet.get(led.terminals.anode);
  const cathodeNet = netlist.nodeToNet.get(led.terminals.cathode);
  if (!anodeNet || !cathodeNet) return null;

  for (const comp of circuit.components) {
    if (comp.type !== 'resistor') continue;
    const netA = netlist.nodeToNet.get(comp.terminals.a);
    const netB = netlist.nodeToNet.get(comp.terminals.b);
    if (!netA || !netB) continue;
    // Skip resistors strictly in parallel across the LED itself
    if (
      (netA === anodeNet && netB === cathodeNet) ||
      (netA === cathodeNet && netB === anodeNet)
    ) {
      continue;
    }

    if (netA === anodeNet && netB !== cathodeNet) {
      return { resistor: comp, otherNodeId: comp.terminals.b, ledFarNodeId: led.terminals.cathode };
    }
    if (netB === anodeNet && netA !== cathodeNet) {
      return { resistor: comp, otherNodeId: comp.terminals.a, ledFarNodeId: led.terminals.cathode };
    }
    if (netA === cathodeNet && netB !== anodeNet) {
      return { resistor: comp, otherNodeId: comp.terminals.b, ledFarNodeId: led.terminals.anode };
    }
    if (netB === cathodeNet && netA !== anodeNet) {
      return { resistor: comp, otherNodeId: comp.terminals.a, ledFarNodeId: led.terminals.anode };
    }
  }

  return null;
}

function evaluateLedCheck(
  circuit: Circuit,
  netlist: CompiledNetlist,
  led: LedComponent,
  result: SimulationResult,
): CircuitCheckItem {
  const readout = result.components[led.id];
  const vf = led.vf ?? DEFAULT_LED_VF;
  const maxCurrent = led.maxCurrent ?? DEFAULT_LED_MAX_CURRENT;
  const maxMa = maxCurrent * 1000;
  const current = readout?.current ?? 0;
  const currentMa = current * 1000;
  const vDrop = readout?.voltageDrop ?? 0;

  const anodeNet = netlist.nodeToNet.get(led.terminals.anode);
  const cathodeNet = netlist.nodeToNet.get(led.terminals.cathode);

  const directSource = findDirectSourceAcrossNets(circuit, netlist, anodeNet, cathodeNet);
  if (directSource) {
    const vSrc = Math.max(Math.abs(directSource.voltage), 5.0);
    const recommendedR = pickRecommendedSeriesResistor(vSrc, vf);
    const eq = `R_min = (${vSrc.toFixed(1)}V − ${vf.toFixed(1)}V) ÷ ${maxMa.toFixed(0)} mA`;
    return {
      id: `led-${led.id}`,
      severity: 'danger',
      category: 'led',
      title: `${led.id} missing series resistor`,
      message: `${led.id} has no current-limiting resistor — add ≥ ${formatOhmsTight(recommendedR)} in series`,
      equation: eq,
      componentId: led.id,
    };
  }

  const seriesInfo = findSeriesResistorForLed(circuit, netlist, led);
  if (seriesInfo) {
    const { resistor, otherNodeId, ledFarNodeId } = seriesInfo;
    const vOther = result.nodeVoltages[otherNodeId] ?? 0;
    const vFar = result.nodeVoltages[ledFarNodeId] ?? 0;
    const vBranch = Math.abs(vOther - vFar);
    const rText = formatOhmsTight(resistor.resistance);
    const eq = `(${vBranch.toFixed(1)}V − ${vf.toFixed(1)}V) ÷ ${rText}`;

    if (current > maxCurrent + 1e-6) {
      const rMin = Math.ceil(Math.max(vBranch - vf, 0.5) / maxCurrent);
      return {
        id: `led-${led.id}`,
        severity: 'danger',
        category: 'led',
        title: `${led.id} overcurrent`,
        message: `${led.id}: ${currentMa.toFixed(1)} mA · ${eq} — Overcurrent (max ${maxMa.toFixed(0)} mA); raise ${resistor.id} ≥ ${formatOhmsTight(rMin)}`,
        equation: eq,
        componentId: led.id,
      };
    }

    if (readout?.conducting && current > maxCurrent * 0.85) {
      return {
        id: `led-${led.id}`,
        severity: 'warning',
        category: 'led',
        title: `${led.id} near current limit`,
        message: `${led.id}: ${currentMa.toFixed(1)} mA · ${eq} — Near ${maxMa.toFixed(0)} mA limit`,
        equation: eq,
        componentId: led.id,
      };
    }

    if (readout?.conducting) {
      return {
        id: `led-${led.id}`,
        severity: 'pass',
        category: 'led',
        title: `${led.id} safe current`,
        message: `${led.id}: ${currentMa.toFixed(1)} mA · ${eq} — Safe`,
        equation: eq,
        componentId: led.id,
      };
    }

    return {
      id: `led-${led.id}`,
      severity: 'pass',
      category: 'led',
      title: `${led.id} off`,
      message: `${led.id}: 0.0 mA · V_LED = ${vDrop.toFixed(2)}V < ${vf.toFixed(1)}V — Off (Safe)`,
      equation: `V_LED = ${vDrop.toFixed(2)}V < Vf (${vf.toFixed(1)}V)`,
      componentId: led.id,
    };
  }

  // Fallback when LED is driven through active elements without an adjacent resistor
  if (current > maxCurrent + 1e-6) {
    return {
      id: `led-${led.id}`,
      severity: 'danger',
      category: 'led',
      title: `${led.id} overcurrent`,
      message: `${led.id}: ${currentMa.toFixed(1)} mA exceeds ${maxMa.toFixed(0)} mA max — add a series limiting resistor`,
      equation: `I_LED = ${currentMa.toFixed(1)} mA > ${maxMa.toFixed(0)} mA`,
      componentId: led.id,
    };
  }

  if (readout?.conducting) {
    return {
      id: `led-${led.id}`,
      severity: 'pass',
      category: 'led',
      title: `${led.id} safe current`,
      message: `${led.id}: ${currentMa.toFixed(1)} mA · Vf = ${vDrop.toFixed(2)}V — Safe`,
      equation: `I_LED = ${currentMa.toFixed(1)} mA ≤ ${maxMa.toFixed(0)} mA`,
      componentId: led.id,
    };
  }

  return {
    id: `led-${led.id}`,
    severity: 'pass',
    category: 'led',
    title: `${led.id} off`,
    message: `${led.id}: 0.0 mA · V_LED = ${vDrop.toFixed(2)}V < ${vf.toFixed(1)}V — Off`,
    equation: `V_LED = ${vDrop.toFixed(2)}V`,
    componentId: led.id,
  };
}

function getThermalRating(comp: CircuitComponent): { maxPower: number; kindName: string } | null {
  switch (comp.type) {
    case 'resistor':
      return { maxPower: comp.ratedPower ?? DEFAULT_RESISTOR_RATED_POWER, kindName: 'Resistor' };
    case 'potentiometer':
      return {
        maxPower: comp.ratedPower ?? DEFAULT_POTENTIOMETER_RATED_POWER,
        kindName: 'Potentiometer',
      };
    case 'diode':
      return { maxPower: DEFAULT_DIODE_MAX_POWER, kindName: 'Diode' };
    case 'zener':
      return { maxPower: DEFAULT_ZENER_MAX_POWER, kindName: 'Zener' };
    case 'npn_bjt':
      return { maxPower: comp.maxPower ?? DEFAULT_BJT_MAX_POWER, kindName: 'NPN BJT' };
    case 'nmos':
      return { maxPower: comp.maxPower ?? DEFAULT_NMOS_MAX_POWER, kindName: 'N-MOSFET' };
    default:
      return null;
  }
}

function evaluateThermalCheck(
  comp: CircuitComponent,
  result: SimulationResult,
): CircuitCheckItem | null {
  const rating = getThermalRating(comp);
  if (!rating) return null;

  const readout = result.components[comp.id];
  if (!readout) return null;

  const power = Math.max(0, Math.abs(readout.power));
  const pct = (power / rating.maxPower) * 100;
  const pctStr = pct >= 10 ? `${Math.round(pct)}%` : `${pct.toFixed(1)}%`;

  let eq: string;
  if (comp.type === 'resistor') {
    eq = `P = I² × R = (${formatCurrentTight(Math.abs(readout.current))})² × ${formatOhmsTight(comp.resistance)} = ${formatPowerTight(power)}`;
  } else if (comp.type === 'npn_bjt') {
    const vce = Math.abs(readout.vce ?? readout.voltageDrop);
    const ic = Math.abs(readout.ic ?? readout.current);
    eq = `P = V_CE × I_C = ${vce.toFixed(2)}V × ${formatCurrentTight(ic)} = ${formatPowerTight(power)}`;
  } else if (comp.type === 'nmos') {
    const vds = Math.abs(readout.vds ?? readout.voltageDrop);
    const id = Math.abs(readout.id ?? readout.current);
    eq = `P = V_DS × I_D = ${vds.toFixed(2)}V × ${formatCurrentTight(id)} = ${formatPowerTight(power)}`;
  } else {
    eq = `P = V × I = ${Math.abs(readout.voltageDrop).toFixed(2)}V × ${formatCurrentTight(Math.abs(readout.current))} = ${formatPowerTight(power)}`;
  }

  if (power > rating.maxPower + 1e-9) {
    return {
      id: `thermal-${comp.id}`,
      severity: 'danger',
      category: 'thermal',
      title: `${comp.id} thermal overload`,
      message: `${comp.id}: ${formatPowerTight(power)} (${pctStr} of ${rating.maxPower.toFixed(2)} W max) — Overheating`,
      equation: eq,
      componentId: comp.id,
    };
  }

  if (pct >= 70) {
    return {
      id: `thermal-${comp.id}`,
      severity: 'warning',
      category: 'thermal',
      title: `${comp.id} high thermal load`,
      message: `${comp.id}: ${formatPowerTight(power)} (${pctStr} of ${rating.maxPower.toFixed(2)} W max) — Low headroom`,
      equation: eq,
      componentId: comp.id,
    };
  }

  return {
    id: `thermal-${comp.id}`,
    severity: 'pass',
    category: 'thermal',
    title: `${comp.id} thermal headroom OK`,
    message: `${comp.id}: ${formatPowerTight(power)} (${pctStr} of ${rating.maxPower.toFixed(2)} W) — Cool`,
    equation: eq,
    componentId: comp.id,
  };
}

const SEVERITY_ORDER: Record<CircuitCheckSeverity, number> = {
  danger: 0,
  warning: 1,
  pass: 2,
};

/**
 * Inspects a live solved SimulationResult and active Circuit to produce plain-English
 * pass/warning/danger engineering checks with explicit equations.
 */
export function evaluateCircuitChecks(
  circuit: Circuit,
  result: SimulationResult,
): CircuitChecksSummary {
  const checks: CircuitCheckItem[] = [];
  const netlist = compileNetlist(circuit);

  // 1. Topology & Solver Diagnostics (Missing GND, Shorted Sources, Floating Nodes, Open Loop)
  if (!netlist.hasGround && circuit.components.length > 0) {
    checks.push({
      id: 'topo-missing-gnd',
      severity: 'danger',
      category: 'topology',
      title: 'Missing Ground reference',
      message: 'No Ground (GND) reference found — add a Ground symbol so node voltages have a 0 V reference.',
      equation: 'V_ref(GND) = 0.00 V required',
    });
  }

  for (const fault of result.faults) {
    if (fault.type === 'SHORTED_VOLTAGE_SOURCE') {
      checks.push({
        id: `topo-short-${fault.componentId ?? fault.nodeId ?? checks.length}`,
        severity: 'danger',
        category: 'topology',
        title: 'Supply short circuit',
        message: fault.message,
        equation: 'I_short → ∞ (zero-impedance loop)',
        componentId: fault.componentId,
        nodeId: fault.nodeId,
      });
    } else if (fault.type === 'FLOATING_NODE' && netlist.hasGround) {
      checks.push({
        id: `topo-float-${fault.nodeId ?? checks.length}`,
        severity: 'warning',
        category: 'topology',
        title: `Floating node ${fault.nodeId ?? ''}`.trim(),
        message: fault.message,
        equation: 'No DC path to GND (R → ∞)',
        nodeId: fault.nodeId,
        componentId: fault.componentId,
      });
    } else if (fault.type === 'SINGULAR_MATRIX') {
      checks.push({
        id: `topo-singular-${checks.length}`,
        severity: 'danger',
        category: 'topology',
        title: 'Unsolvable circuit topology',
        message: fault.message,
        componentId: fault.componentId,
      });
    } else if (fault.type === 'RAIL_CLIPPING') {
      checks.push({
        id: `op-clip-${fault.componentId ?? checks.length}`,
        severity: 'warning',
        category: 'operating_region',
        title: `${fault.componentId ?? 'Op-Amp'} rail clipping`,
        message: fault.message,
        equation:
          fault.threshold !== undefined
            ? `V_out clamped at ${fault.threshold >= 0 ? '+' : '−'}${Math.abs(fault.threshold).toFixed(1)} V`
            : undefined,
        componentId: fault.componentId,
      });
    }
  }

  // Detect open-loop / zero-current condition on enabled sources when loads are present
  const enabledSources = circuit.components.filter(
    (c): c is DcSourceComponent | AcSourceComponent =>
      (c.type === 'dc_source' || c.type === 'ac_source') && c.enabled !== false,
  );
  const nonSourceParts = circuit.components.filter(
    (c) => c.type !== 'ground' && c.type !== 'dc_source' && c.type !== 'ac_source',
  );
  if (netlist.hasGround && result.converged && enabledSources.length > 0 && nonSourceParts.length > 0) {
    const primarySource = enabledSources[0];
    const srcRo = result.components[primarySource.id];
    const hasOpenSwitch = circuit.components.some((c) => c.type === 'switch' && !c.closed);
    const hasActiveVoltage =
      primarySource.type === 'dc_source'
        ? Math.abs(primarySource.voltage) > 0.05
        : primarySource.amplitude > 0.05;
    if (
      hasActiveVoltage &&
      srcRo &&
      Math.abs(srcRo.current) < 1e-7 &&
      !circuit.components.some((c) => c.type === 'nmos' || c.type === 'npn_bjt' || c.type === 'capacitor')
    ) {
      const openSw = circuit.components.find((c) => c.type === 'switch' && !c.closed);
      checks.push({
        id: `topo-openloop-${primarySource.id}`,
        severity: 'warning',
        category: 'topology',
        title: hasOpenSwitch ? 'Open switch in circuit' : 'Open-loop / zero current',
        message: hasOpenSwitch
          ? `${getComponentLabel(openSw!)} is OPEN — ${primarySource.id} delivers 0.0 mA.`
          : `${primarySource.id} delivers 0.0 mA — check for open loop or missing return wire to GND.`,
        equation: `I(${primarySource.id}) = 0.0 mA`,
        componentId: openSw?.id ?? primarySource.id,
      });
    }
  }

  // 2. LED Safety Checks
  for (const comp of circuit.components) {
    if (comp.type === 'led') {
      checks.push(evaluateLedCheck(circuit, netlist, comp, result));
    }
  }

  // 3. Power & Thermal Headroom Checks (Resistors, Pots, Diodes, Zeners, BJTs, MOSFETs)
  for (const comp of circuit.components) {
    const thermal = evaluateThermalCheck(comp, result);
    if (thermal) {
      checks.push(thermal);
    }
  }

  // 4. BJT & MOSFET Operating-Region Sanity Notes
  for (const comp of circuit.components) {
    const ro = result.components[comp.id];
    if (!ro) continue;

    if (comp.type === 'npn_bjt') {
      const region = ro.bjtRegion ?? 'cutoff';
      const vbe = ro.vbe ?? 0;
      const vce = ro.vce ?? 0;
      const ic = ro.ic ?? ro.current;
      if (region === 'active') {
        checks.push({
          id: `region-${comp.id}`,
          severity: 'pass',
          category: 'operating_region',
          title: `${comp.id} Forward-Active`,
          message: `${comp.id} (NPN): Forward-Active · V_BE = ${vbe.toFixed(2)}V, V_CE = ${vce.toFixed(2)}V, I_C = ${formatCurrentTight(ic)} — Linear bias OK`,
          equation: `V_BE = ${vbe.toFixed(2)}V ≥ 0.45V, V_CE = ${vce.toFixed(2)}V`,
          componentId: comp.id,
        });
      } else if (region === 'saturation') {
        checks.push({
          id: `region-${comp.id}`,
          severity: 'warning',
          category: 'operating_region',
          title: `${comp.id} Saturated`,
          message: `${comp.id} (NPN): Saturated · V_CE = ${vce.toFixed(2)}V, V_BE = ${vbe.toFixed(2)}V — Fully ON (clips if used as linear amp)`,
          equation: `V_CE = ${vce.toFixed(2)}V (both junctions forward-biased)`,
          componentId: comp.id,
        });
      } else if (region === 'reverse_active') {
        checks.push({
          id: `region-${comp.id}`,
          severity: 'warning',
          category: 'operating_region',
          title: `${comp.id} Reverse-Active`,
          message: `${comp.id} (NPN): Reverse-Active · V_BC > V_BE — Verify Collector/Emitter orientation`,
          equation: `V_BE = ${vbe.toFixed(2)}V, V_BC = ${(ro.vbc ?? 0).toFixed(2)}V`,
          componentId: comp.id,
        });
      } else {
        checks.push({
          id: `region-${comp.id}`,
          severity: 'warning',
          category: 'operating_region',
          title: `${comp.id} Cutoff`,
          message: `${comp.id} (NPN): Cutoff · V_BE = ${vbe.toFixed(2)}V < 0.45V, I_C = ${formatCurrentTight(ic)} — Transistor OFF`,
          equation: `V_BE = ${vbe.toFixed(2)}V < 0.45V`,
          componentId: comp.id,
        });
      }
    } else if (comp.type === 'nmos') {
      const region = ro.mosfetRegion ?? 'cutoff';
      const vgs = ro.vgs ?? 0;
      const vds = ro.vds ?? 0;
      const id = ro.id ?? ro.current;
      const vth = comp.vth ?? 2.0;
      const vov = vgs - vth;

      if (region === 'cutoff') {
        checks.push({
          id: `region-${comp.id}`,
          severity: 'pass',
          category: 'operating_region',
          title: `${comp.id} Cutoff (OFF)`,
          message: `${comp.id} (NMOS): Cutoff · V_GS = ${vgs.toFixed(2)}V < V_TH (${vth.toFixed(1)}V), I_D = ${formatCurrentTight(id)} — Switch OFF`,
          equation: `V_GS (${vgs.toFixed(2)}V) < V_TH (${vth.toFixed(1)}V)`,
          componentId: comp.id,
        });
      } else if (region === 'triode') {
        checks.push({
          id: `region-${comp.id}`,
          severity: 'pass',
          category: 'operating_region',
          title: `${comp.id} Triode (Ohmic ON)`,
          message: `${comp.id} (NMOS): Triode (ON) · V_DS = ${vds.toFixed(2)}V < V_ov (${vov.toFixed(2)}V), I_D = ${formatCurrentTight(id)} — Low-resistance switch`,
          equation: `V_DS (${vds.toFixed(2)}V) < V_GS − V_TH (${vov.toFixed(2)}V)`,
          componentId: comp.id,
        });
      } else {
        checks.push({
          id: `region-${comp.id}`,
          severity: 'pass',
          category: 'operating_region',
          title: `${comp.id} Saturation`,
          message: `${comp.id} (NMOS): Saturation · V_DS = ${vds.toFixed(2)}V ≥ V_ov (${vov.toFixed(2)}V), I_D = ${formatCurrentTight(id)} — Current-source region`,
          equation: `V_DS (${vds.toFixed(2)}V) ≥ V_GS − V_TH (${vov.toFixed(2)}V)`,
          componentId: comp.id,
        });
      }
    }
  }

  checks.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);

  let dangerCount = 0;
  let warningCount = 0;
  let passCount = 0;
  for (const item of checks) {
    if (item.severity === 'danger') dangerCount += 1;
    else if (item.severity === 'warning') warningCount += 1;
    else passCount += 1;
  }

  const issueCount = dangerCount + warningCount;
  return {
    checks,
    dangerCount,
    warningCount,
    passCount,
    issueCount,
    allClear: issueCount === 0,
  };
}
