import { compileNetlist, solveDC } from '../engine';
import type { Circuit, CircuitComponent } from '../engine';

export type DmmMode = 'V' | 'I' | 'OHM' | 'CONT';
export type DmmLeadSlot = 'red' | 'black';

export interface DmmState {
  open: boolean;
  collapsed: boolean;
  mode: DmmMode;
  activeLead: DmmLeadSlot;
  redNodeId: string | null;
  blackNodeId: string | null;
  currentComponentId: string | null;
  muted: boolean;
}

export const INITIAL_DMM_STATE: DmmState = {
  open: false,
  collapsed: false,
  mode: 'V',
  activeLead: 'red',
  redNodeId: null,
  blackNodeId: 'gnd',
  currentComponentId: null,
  muted: false,
};

export const CONTINUITY_THRESHOLD_OHMS = 50;
const DMM_OHM_TEST_VOLTAGE = 0.25; // Below silicon Vf so junctions stay off during passive ohm check
const DMM_OHM_MAX_READABLE = 20e6; // 20 MΩ ceiling -> OL above

/**
 * Measures off-power equivalent resistance between two circuit nodes via a passive DC test solve.
 * Strips independent voltage sources and op-amps (power off) and injects a low 0.25 V test source.
 * Never mutates `mnaSolver.ts` or the active circuit.
 */
export function measureOffPowerResistance(
  circuit: Circuit,
  redNodeId: string,
  blackNodeId: string,
): number {
  const netlist = compileNetlist(circuit);
  const redNet = netlist.nodeToNet.get(redNodeId);
  const blackNet = netlist.nodeToNet.get(blackNodeId);
  if (!redNet || !blackNet) return Infinity;
  if (redNet === blackNet) return 0;

  const passiveComponents: CircuitComponent[] = [];
  for (const comp of circuit.components) {
    switch (comp.type) {
      case 'ground':
      case 'dc_source':
      case 'ac_source':
      case 'opamp':
        // Power-off bench: independent supplies & active op-amp drivers are removed
        break;
      case 'transformer':
        // Model passive winding DC resistance for primary & secondary so neither winding is singular
        passiveComponents.push(
          {
            id: `${comp.id}_pri_dc`,
            type: 'resistor',
            terminals: { a: comp.terminals.p1, b: comp.terminals.p2 },
            resistance: 12,
          },
          {
            id: `${comp.id}_sec_dc`,
            type: 'resistor',
            terminals: { a: comp.terminals.s1, b: comp.terminals.s2 },
            resistance: 12 * Math.max(0.05, comp.turnsRatio * comp.turnsRatio),
          },
        );
        break;
      default:
        passiveComponents.push(comp);
        break;
    }
  }

  passiveComponents.push(
    {
      id: '__DMM_GND',
      type: 'ground',
      terminals: { gnd: blackNodeId },
    },
    {
      id: '__DMM_TEST_V',
      type: 'dc_source',
      terminals: { pos: redNodeId, neg: blackNodeId },
      voltage: DMM_OHM_TEST_VOLTAGE,
      enabled: true,
    },
  );

  const testCircuit: Circuit = {
    id: '__dmm_ohm_test',
    components: passiveComponents,
    nodes: (circuit.nodes ?? []).map((n) => ({ ...n, isGround: false })),
    wires: circuit.wires,
  };

  const res = solveDC(testCircuit);
  const iTest = res.components['__DMM_TEST_V']?.current ?? 0;
  if (!res.converged || !Number.isFinite(iTest)) return Infinity;

  const absI = Math.abs(iTest);
  if (absI < DMM_OHM_TEST_VOLTAGE / DMM_OHM_MAX_READABLE) {
    return Infinity;
  }

  const rEq = DMM_OHM_TEST_VOLTAGE / absI;
  if (!Number.isFinite(rEq) || rEq > DMM_OHM_MAX_READABLE) return Infinity;
  return rEq < 0.05 ? 0 : rEq;
}

export function formatDmmVoltage(volts: number): { value: string; unit: string } {
  if (!Number.isFinite(volts)) return { value: '0.00', unit: 'V' };
  const sign = volts < -1e-5 ? '−' : '+';
  const abs = Math.abs(volts);
  if (abs < 1) {
    return { value: `${sign}${(abs * 1000).toFixed(1)}`, unit: 'mV' };
  }
  return { value: `${sign}${abs.toFixed(abs >= 100 ? 1 : 2)}`, unit: 'V' };
}

export function formatDmmCurrent(amps: number): { value: string; unit: string } {
  if (!Number.isFinite(amps)) return { value: '0.00', unit: 'mA' };
  const sign = amps < -1e-9 ? '−' : '+';
  const abs = Math.abs(amps);
  if (abs < 1e-3) {
    return { value: `${sign}${(abs * 1e6).toFixed(1)}`, unit: 'µA' };
  }
  if (abs < 1) {
    return { value: `${sign}${(abs * 1e3).toFixed(2)}`, unit: 'mA' };
  }
  return { value: `${sign}${abs.toFixed(3)}`, unit: 'A' };
}

export function formatDmmResistance(ohms: number): { value: string; unit: string } {
  if (!Number.isFinite(ohms) || ohms > DMM_OHM_MAX_READABLE) {
    return { value: 'OL', unit: 'Ω' };
  }
  if (ohms >= 1e6) {
    return { value: (ohms / 1e6).toFixed(2), unit: 'MΩ' };
  }
  if (ohms >= 1e3) {
    return { value: (ohms / 1e3).toFixed(2), unit: 'kΩ' };
  }
  return { value: ohms.toFixed(ohms < 10 ? 2 : 1), unit: 'Ω' };
}
