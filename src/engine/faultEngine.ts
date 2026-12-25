import {
  getComponentLabel,
  getDiodeParams,
  getNmosParams,
  getNpnBjtParams,
  getOpAmpParams,
  getPotentiometerParams,
  getResistorParams,
} from './models';
import type {
  Circuit,
  CompiledNetlist,
  ComponentReadout,
  Fault,
  SimulationMode,
  SimulationState,
} from './types';

function createDisjointSet() {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let root = parent.get(x);
    if (root === undefined) {
      parent.set(x, x);
      return x;
    }
    while (root !== parent.get(root)) {
      root = parent.get(root)!;
    }
    let cur = x;
    while (cur !== root) {
      const next = parent.get(cur)!;
      parent.set(cur, root);
      cur = next;
    }
    return root;
  };
  const union = (a: string, b: string): boolean => {
    const ra = find(a);
    const rb = find(b);
    if (ra === rb) return false;
    parent.set(rb, ra);
    return true;
  };
  return { find, union };
}

function getGroundNetId(netlist: CompiledNetlist): string | undefined {
  for (const [netId, idx] of netlist.netToIndex.entries()) {
    if (idx === -1) return netId;
  }
  return undefined;
}

/**
 * Runs topological pre-solve checks for shorted voltage sources and floating nodes
 * so the solver can detect illegal topologies before Gaussian elimination and never return NaN.
 */
export function detectPreSolveFaults(
  circuit: Circuit,
  netlist: CompiledNetlist,
  state: SimulationState,
  mode: SimulationMode = 'dc',
): Fault[] {
  const faults: Fault[] = [];
  const groundNet = getGroundNetId(netlist);

  // 1. Detect shorted voltage sources and rigid voltage-source loops.
  const vLoopSet = createDisjointSet();
  for (const comp of circuit.components) {
    const label = getComponentLabel(comp);
    if (comp.type === 'dc_source' || comp.type === 'ac_source') {
      const netPos = netlist.nodeToNet.get(comp.terminals.pos);
      const netNeg = netlist.nodeToNet.get(comp.terminals.neg);
      if (!netPos || !netNeg) continue;

      if (netPos === netNeg) {
        faults.push({
          type: 'SHORTED_VOLTAGE_SOURCE',
          severity: 'error',
          componentId: comp.id,
          nodeId: comp.terminals.pos,
          message: `Voltage source ${label} is shorted directly across its own terminals.`,
        });
      } else if (!vLoopSet.union(netPos, netNeg)) {
        faults.push({
          type: 'SHORTED_VOLTAGE_SOURCE',
          severity: 'error',
          componentId: comp.id,
          nodeId: comp.terminals.pos,
          message: `Voltage source ${label} forms a shorted voltage-source loop with another source.`,
        });
      }
    } else if (comp.type === 'opamp' && groundNet !== undefined) {
      const netOut = netlist.nodeToNet.get(comp.terminals.out);
      if (!netOut) continue;
      if (netOut === groundNet) {
        faults.push({
          type: 'SHORTED_VOLTAGE_SOURCE',
          severity: 'error',
          componentId: comp.id,
          nodeId: comp.terminals.out,
          message: `Op-amp ${label} output is shorted directly to Ground.`,
        });
      } else if (!vLoopSet.union(netOut, groundNet)) {
        faults.push({
          type: 'SHORTED_VOLTAGE_SOURCE',
          severity: 'error',
          componentId: comp.id,
          nodeId: comp.terminals.out,
          message: `Op-amp ${label} output is shorted against an ideal voltage source.`,
        });
      }
    }
  }

  // 2. Detect missing ground reference and floating nodes.
  if (!netlist.hasGround || groundNet === undefined) {
    if (circuit.components.length > 0) {
      faults.push({
        type: 'FLOATING_NODE',
        severity: 'error',
        message: 'Circuit has no Ground reference; all nodes are floating.',
      });
    }
    return faults;
  }

  // Build undirected conductive adjacency graph from ground.
  const adjacency = new Map<string, Set<string>>();
  const addEdge = (nodeA: string, nodeB: string) => {
    const netA = netlist.nodeToNet.get(nodeA);
    const netB = netlist.nodeToNet.get(nodeB);
    if (!netA || !netB) return;
    if (!adjacency.has(netA)) adjacency.set(netA, new Set());
    if (!adjacency.has(netB)) adjacency.set(netB, new Set());
    adjacency.get(netA)!.add(netB);
    adjacency.get(netB)!.add(netA);
  };

  // Count how many component terminals touch each net, and track open unused relay throws.
  const netTerminalCount = new Map<string, number>();
  const openRelayThrowNets = new Set<string>();
  const touchNet = (nodeId: string) => {
    const net = netlist.nodeToNet.get(nodeId);
    if (!net) return;
    netTerminalCount.set(net, (netTerminalCount.get(net) ?? 0) + 1);
  };

  for (const comp of circuit.components) {
    switch (comp.type) {
      case 'ground':
        touchNet(comp.terminals.gnd);
        break;
      case 'dc_source':
      case 'ac_source':
      case 'dc_motor':
        touchNet(comp.terminals.pos);
        touchNet(comp.terminals.neg);
        addEdge(comp.terminals.pos, comp.terminals.neg);
        break;
      case 'resistor':
      case 'inductor':
        touchNet(comp.terminals.a);
        touchNet(comp.terminals.b);
        addEdge(comp.terminals.a, comp.terminals.b);
        break;
      case 'potentiometer':
        touchNet(comp.terminals.a);
        touchNet(comp.terminals.wiper);
        touchNet(comp.terminals.b);
        addEdge(comp.terminals.a, comp.terminals.wiper);
        addEdge(comp.terminals.wiper, comp.terminals.b);
        break;
      case 'capacitor':
        touchNet(comp.terminals.a);
        touchNet(comp.terminals.b);
        if (mode === 'transient') {
          addEdge(comp.terminals.a, comp.terminals.b);
        }
        break;
      case 'diode':
      case 'zener':
      case 'led':
        touchNet(comp.terminals.anode);
        touchNet(comp.terminals.cathode);
        addEdge(comp.terminals.anode, comp.terminals.cathode);
        break;
      case 'switch':
        touchNet(comp.terminals.a);
        touchNet(comp.terminals.b);
        if (comp.closed) {
          addEdge(comp.terminals.a, comp.terminals.b);
        }
        break;
      case 'opamp':
        touchNet(comp.terminals.nonInverting);
        touchNet(comp.terminals.inverting);
        touchNet(comp.terminals.out);
        // Output is actively driven relative to ground.
        {
          const netOut = netlist.nodeToNet.get(comp.terminals.out);
          if (netOut) {
            if (!adjacency.has(groundNet)) adjacency.set(groundNet, new Set());
            if (!adjacency.has(netOut)) adjacency.set(netOut, new Set());
            adjacency.get(groundNet)!.add(netOut);
            adjacency.get(netOut)!.add(groundNet);
          }
        }
        break;
      case 'transformer':
        touchNet(comp.terminals.p1);
        touchNet(comp.terminals.p2);
        touchNet(comp.terminals.s1);
        touchNet(comp.terminals.s2);
        addEdge(comp.terminals.p1, comp.terminals.p2);
        addEdge(comp.terminals.s1, comp.terminals.s2);
        break;
      case 'relay': {
        touchNet(comp.terminals.coilA);
        touchNet(comp.terminals.coilB);
        touchNet(comp.terminals.common);
        touchNet(comp.terminals.nc);
        touchNet(comp.terminals.no);
        addEdge(comp.terminals.coilA, comp.terminals.coilB);
        const energized = state.relayStates[comp.id] ?? false;
        if (energized) {
          addEdge(comp.terminals.common, comp.terminals.no);
          const ncNet = netlist.nodeToNet.get(comp.terminals.nc);
          if (ncNet) openRelayThrowNets.add(ncNet);
        } else {
          addEdge(comp.terminals.common, comp.terminals.nc);
          const noNet = netlist.nodeToNet.get(comp.terminals.no);
          if (noNet) openRelayThrowNets.add(noNet);
        }
        break;
      }
      case 'npn_bjt':
        touchNet(comp.terminals.collector);
        touchNet(comp.terminals.base);
        touchNet(comp.terminals.emitter);
        addEdge(comp.terminals.base, comp.terminals.emitter);
        addEdge(comp.terminals.base, comp.terminals.collector);
        addEdge(comp.terminals.collector, comp.terminals.emitter);
        break;
      case 'nmos':
        touchNet(comp.terminals.drain);
        touchNet(comp.terminals.gate);
        touchNet(comp.terminals.source);
        addEdge(comp.terminals.drain, comp.terminals.source);
        break;
    }
  }

  // BFS from groundNet
  const visited = new Set<string>([groundNet]);
  const queue: string[] = [groundNet];
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    const neighbors = adjacency.get(current);
    if (!neighbors) continue;
    for (const next of neighbors) {
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }

  for (const netId of netlist.indexToNet) {
    if (visited.has(netId)) continue;
    // Do not falsely flag an unused open SPDT relay throw pin that has nothing else wired to it.
    if (openRelayThrowNets.has(netId) && (netTerminalCount.get(netId) ?? 0) <= 1) {
      continue;
    }
    const members = netlist.netMembers.get(netId) ?? [netId];
    const repNode = members[0] ?? netId;
    faults.push({
      type: 'FLOATING_NODE',
      severity: 'warning',
      nodeId: repNode,
      message: `Node "${repNode}" is floating with no conductive path to Ground.`,
    });
  }

  return faults;
}

/**
 * Checks solved component readouts for physical/electrical safety faults:
 *   - Resistor power overload (P > Prated, default 0.25 W) -> OVERHEAT
 *   - LED overcurrent (I > maxCurrent, default 20 mA) -> LED_OVERCURRENT
 *   - Op-Amp rail saturation -> RAIL_CLIPPING
 */
export function detectPostSolveFaults(
  circuit: Circuit,
  readouts: Readonly<Record<string, ComponentReadout>>,
): Fault[] {
  const faults: Fault[] = [];

  for (const comp of circuit.components) {
    const readout = readouts[comp.id];
    if (!readout) continue;
    const label = getComponentLabel(comp);

    if (comp.type === 'resistor') {
      const { ratedPower } = getResistorParams(comp);
      if (readout.power > ratedPower + 1e-9) {
        faults.push({
          type: 'OVERHEAT',
          severity: 'warning',
          componentId: comp.id,
          measuredValue: readout.power,
          threshold: ratedPower,
          message: `Resistor ${label} is dissipating ${readout.power.toFixed(2)} W, exceeding its ${ratedPower.toFixed(2)} W rating (OVERHEAT).`,
        });
      }
    } else if (comp.type === 'potentiometer') {
      const { ratedPower } = getPotentiometerParams(comp);
      if (readout.power > ratedPower + 1e-9) {
        faults.push({
          type: 'OVERHEAT',
          severity: 'warning',
          componentId: comp.id,
          measuredValue: readout.power,
          threshold: ratedPower,
          message: `Potentiometer ${label} is dissipating ${readout.power.toFixed(2)} W, exceeding its ${ratedPower.toFixed(2)} W rating (OVERHEAT).`,
        });
      }
    } else if (comp.type === 'led') {
      const { maxCurrent } = getDiodeParams(comp);
      const limit = maxCurrent ?? 0.02;
      if (readout.current > limit + 1e-9) {
        faults.push({
          type: 'LED_OVERCURRENT',
          severity: 'error',
          componentId: comp.id,
          measuredValue: readout.current,
          threshold: limit,
          message: `LED ${label} forward current is ${(readout.current * 1000).toFixed(1)} mA, exceeding the ${(limit * 1000).toFixed(1)} mA maximum rating.`,
        });
      }
    } else if (comp.type === 'opamp') {
      const { vSatPos, vSatNeg } = getOpAmpParams(comp);
      if (readout.opAmpRegion === 'sat_pos') {
        faults.push({
          type: 'RAIL_CLIPPING',
          severity: 'warning',
          componentId: comp.id,
          measuredValue: readout.voltageDrop,
          threshold: vSatPos,
          message: `Op-amp ${label} output is clipped at the +${vSatPos.toFixed(2)} V positive supply rail.`,
        });
      } else if (readout.opAmpRegion === 'sat_neg') {
        faults.push({
          type: 'RAIL_CLIPPING',
          severity: 'warning',
          componentId: comp.id,
          measuredValue: readout.voltageDrop,
          threshold: vSatNeg,
          message: `Op-amp ${label} output is clipped at the ${vSatNeg.toFixed(2)} V negative supply rail.`,
        });
      }
    } else if (comp.type === 'npn_bjt') {
      const { maxPower } = getNpnBjtParams(comp);
      if (readout.power > maxPower + 1e-9) {
        faults.push({
          type: 'OVERHEAT',
          severity: 'warning',
          componentId: comp.id,
          measuredValue: readout.power,
          threshold: maxPower,
          message: `NPN BJT ${label} is dissipating ${readout.power.toFixed(2)} W, exceeding its ${maxPower.toFixed(3)} W rating (OVERHEAT).`,
        });
      }
    } else if (comp.type === 'nmos') {
      const { maxPower } = getNmosParams(comp);
      if (readout.power > maxPower + 1e-9) {
        faults.push({
          type: 'OVERHEAT',
          severity: 'warning',
          componentId: comp.id,
          measuredValue: readout.power,
          threshold: maxPower,
          message: `N-MOSFET ${label} is dissipating ${readout.power.toFixed(2)} W, exceeding its ${maxPower.toFixed(2)} W rating (OVERHEAT).`,
        });
      }
    }
  }

  return faults;
}
