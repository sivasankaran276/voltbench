import { generateExplanation } from './explainer';
import { detectPostSolveFaults, detectPreSolveFaults } from './faultEngine';
import { createZeroMatrix, createZeroVector, solveLinearSystem } from './matrix';
import {
  createInitialMotorState,
  extractComponentReadoutsAndAdvanceState,
  getComponentLabel,
  getComponentTerminalNodes,
  needsAuxVariable,
  stampComponent,
  updateNonlinearStates,
} from './models';
import type {
  Circuit,
  CompiledNetlist,
  ComponentReadout,
  Fault,
  NodeReadout,
  SimulationMode,
  SimulationResult,
  SimulationState,
  SolverOptions,
  ZenerState,
} from './types';

export const DEFAULT_GMIN = 1e-9;
export const DEFAULT_MAX_ITERATIONS = 20;
export const DEFAULT_PIVOT_TOLERANCE = 1e-12;

const GROUND_NET_ID = 'GND';

function sanitizeFinite(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

/**
 * Compiles a Circuit (components, optional node metadata, optional wires) into
 * canonical merged electrical nets and MNA matrix row/column indices.
 */
export function compileNetlist(circuit: Circuit): CompiledNetlist {
  const parent = new Map<string, string>();
  const allNodes = new Set<string>();

  const register = (id: string) => {
    allNodes.add(id);
    if (!parent.has(id)) {
      parent.set(id, id);
    }
  };

  const find = (id: string): string => {
    register(id);
    let root = id;
    while (parent.get(root) !== root) {
      root = parent.get(root)!;
    }
    let cur = id;
    while (cur !== root) {
      const next = parent.get(cur)!;
      parent.set(cur, root);
      cur = next;
    }
    return root;
  };

  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) {
      parent.set(rb, ra);
    }
  };

  // Register explicit nodes
  for (const node of circuit.nodes ?? []) {
    register(node.id);
  }

  // Register component terminals
  for (const comp of circuit.components) {
    for (const termNode of getComponentTerminalNodes(comp)) {
      register(termNode);
    }
  }

  // Merge nodes joined by wires
  for (const wire of circuit.wires ?? []) {
    union(wire.from, wire.to);
  }

  // Collect explicit ground references from GroundComponents and CircuitNode.isGround
  const groundSeeds: string[] = [];
  for (const comp of circuit.components) {
    if (comp.type === 'ground') {
      groundSeeds.push(comp.terminals.gnd);
    }
  }
  for (const node of circuit.nodes ?? []) {
    if (node.isGround) {
      groundSeeds.push(node.id);
    }
  }

  const hasGround = groundSeeds.length > 0;
  let groundRoot: string | undefined;
  if (hasGround) {
    for (let i = 1; i < groundSeeds.length; i++) {
      union(groundSeeds[0], groundSeeds[i]);
    }
    groundRoot = find(groundSeeds[0]);
  }

  const nodeToNet = new Map<string, string>();
  const netToIndex = new Map<string, number>();
  const indexToNet: string[] = [];
  const netMembers = new Map<string, string[]>();

  if (hasGround && groundRoot !== undefined) {
    netToIndex.set(GROUND_NET_ID, -1);
    netMembers.set(GROUND_NET_ID, []);
  }

  // Preserve deterministic insertion order across all registered node IDs
  for (const nodeId of allNodes) {
    const root = find(nodeId);
    const canonicalNet =
      hasGround && root === groundRoot ? GROUND_NET_ID : root;
    nodeToNet.set(nodeId, canonicalNet);

    if (!netMembers.has(canonicalNet)) {
      netMembers.set(canonicalNet, []);
    }
    netMembers.get(canonicalNet)!.push(nodeId);

    if (!netToIndex.has(canonicalNet)) {
      const idx = indexToNet.length;
      netToIndex.set(canonicalNet, idx);
      indexToNet.push(canonicalNet);
    }
  }

  return {
    nodeToNet,
    netToIndex,
    indexToNet,
    netMembers,
    hasGround,
    nodeCount: indexToNet.length,
  };
}

/**
 * Creates a clean initial simulation state for transient stepping from t = 0.
 * Capacitors start at `initialVoltage ?? 0`, inductors at `initialCurrent ?? 0`,
 * relays start de-energized, and DC motors start at rest (omega = 0).
 */
export function createInitialState(circuit: Circuit): SimulationState {
  const capacitorVoltages: Record<string, number> = {};
  const inductorCurrents: Record<string, number> = {};
  const diodeStates: Record<string, boolean> = {};
  const zenerStates: Record<string, ZenerState> = {};
  const opAmpRegions: Record<string, 'linear' | 'sat_pos' | 'sat_neg'> = {};
  const relayStates: Record<string, boolean> = {};
  const motorStates: Record<string, ReturnType<typeof createInitialMotorState>> = {};
  const bjtStates: SimulationState['bjtStates'] = {};
  const mosfetStates: SimulationState['mosfetStates'] = {};

  for (const comp of circuit.components) {
    switch (comp.type) {
      case 'capacitor':
        capacitorVoltages[comp.id] = comp.initialVoltage ?? 0;
        break;
      case 'inductor':
        inductorCurrents[comp.id] = comp.initialCurrent ?? 0;
        break;
      case 'diode':
      case 'led':
        diodeStates[comp.id] = false;
        break;
      case 'zener':
        zenerStates[comp.id] = 'blocking';
        break;
      case 'opamp':
        opAmpRegions[comp.id] = 'linear';
        break;
      case 'relay':
        relayStates[comp.id] = false;
        break;
      case 'dc_motor':
        motorStates[comp.id] = createInitialMotorState();
        break;
      case 'npn_bjt':
        bjtStates[comp.id] = { vbe: 0, vbc: 0 };
        break;
      case 'nmos':
        mosfetStates[comp.id] = { vgs: 0, vds: 0 };
        break;
    }
  }

  return {
    time: 0,
    stepCount: 0,
    capacitorVoltages,
    inductorCurrents,
    diodeStates,
    zenerStates,
    opAmpRegions,
    relayStates,
    motorStates,
    bjtStates,
    mosfetStates,
  };
}

function cloneState(state: SimulationState): SimulationState {
  const motorStates: SimulationState['motorStates'] = {};
  for (const [id, ms] of Object.entries(state.motorStates)) {
    motorStates[id] = { ...ms };
  }
  const bjtStates: SimulationState['bjtStates'] = {};
  for (const [id, bs] of Object.entries(state.bjtStates ?? {})) {
    bjtStates[id] = { ...bs };
  }
  const mosfetStates: SimulationState['mosfetStates'] = {};
  for (const [id, ms] of Object.entries(state.mosfetStates ?? {})) {
    mosfetStates[id] = { ...ms };
  }
  return {
    time: state.time,
    stepCount: state.stepCount,
    capacitorVoltages: { ...state.capacitorVoltages },
    inductorCurrents: { ...state.inductorCurrents },
    diodeStates: { ...state.diodeStates },
    zenerStates: { ...(state.zenerStates ?? {}) },
    opAmpRegions: { ...state.opAmpRegions },
    relayStates: { ...state.relayStates },
    motorStates,
    bjtStates,
    mosfetStates,
  };
}

function buildZeroFallbackResult(
  circuit: Circuit,
  netlist: CompiledNetlist,
  prevState: SimulationState,
  mode: SimulationMode,
  time: number,
  dt: number,
  iterations: number,
  faults: Fault[],
): SimulationResult {
  const nodeMeta = new Map((circuit.nodes ?? []).map((n) => [n.id, n]));
  const nodeVoltages: Record<string, number> = {};
  const nodes: Record<string, NodeReadout> = {};

  for (const [nodeId, netId] of netlist.nodeToNet.entries()) {
    const isGround = netlist.netToIndex.get(netId) === -1;
    nodeVoltages[nodeId] = 0;
    nodes[nodeId] = {
      nodeId,
      netId,
      voltage: 0,
      isGround,
      label: nodeMeta.get(nodeId)?.label,
    };
  }

  const components: Record<string, ComponentReadout> = {};
  for (const comp of circuit.components) {
    components[comp.id] = {
      componentId: comp.id,
      type: comp.type,
      label: getComponentLabel(comp),
      voltageDrop: 0,
      current: 0,
      power: 0,
    };
  }

  const nextState = cloneState(prevState);
  nextState.time = time;
  if (mode === 'transient') {
    nextState.stepCount += 1;
  }

  const partial = {
    mode,
    time,
    dt,
    converged: false,
    iterations,
    nodeVoltages,
    nodes,
    components,
    faults,
    state: nextState,
  };

  return {
    ...partial,
    explanation: generateExplanation(circuit, partial),
  };
}

function solveCore(
  circuit: Circuit,
  prevState: SimulationState,
  mode: SimulationMode,
  time: number,
  dt: number,
  options?: SolverOptions,
): SimulationResult {
  const gmin = options?.gmin ?? DEFAULT_GMIN;
  const maxIterations = Math.max(options?.maxIterations ?? DEFAULT_MAX_ITERATIONS, 1);
  const pivotTolerance = options?.pivotTolerance ?? DEFAULT_PIVOT_TOLERANCE;

  const netlist = compileNetlist(circuit);
  const workingState = cloneState(prevState);
  workingState.time = time;
  if (mode === 'transient') {
    workingState.stepCount += 1;
  }

  // Ensure every component has initialized entries in workingState (in case circuit changed dynamically).
  for (const comp of circuit.components) {
    if (comp.type === 'capacitor' && workingState.capacitorVoltages[comp.id] === undefined) {
      workingState.capacitorVoltages[comp.id] = comp.initialVoltage ?? 0;
    } else if (comp.type === 'inductor' && workingState.inductorCurrents[comp.id] === undefined) {
      workingState.inductorCurrents[comp.id] = comp.initialCurrent ?? 0;
    } else if ((comp.type === 'diode' || comp.type === 'led') && workingState.diodeStates[comp.id] === undefined) {
      workingState.diodeStates[comp.id] = false;
    } else if (comp.type === 'zener' && workingState.zenerStates[comp.id] === undefined) {
      workingState.zenerStates[comp.id] = 'blocking';
    } else if (comp.type === 'opamp' && workingState.opAmpRegions[comp.id] === undefined) {
      workingState.opAmpRegions[comp.id] = 'linear';
    } else if (comp.type === 'relay' && workingState.relayStates[comp.id] === undefined) {
      workingState.relayStates[comp.id] = false;
    } else if (comp.type === 'dc_motor' && workingState.motorStates[comp.id] === undefined) {
      workingState.motorStates[comp.id] = createInitialMotorState();
    } else if (comp.type === 'npn_bjt' && workingState.bjtStates[comp.id] === undefined) {
      workingState.bjtStates[comp.id] = { vbe: 0, vbc: 0 };
    } else if (comp.type === 'nmos' && workingState.mosfetStates[comp.id] === undefined) {
      workingState.mosfetStates[comp.id] = { vgs: 0, vds: 0 };
    }
  }

  // Pre-solve fault checks (shorted voltage sources, floating nodes).
  const preFaults = detectPreSolveFaults(circuit, netlist, workingState, mode);
  const hasShortedSource = preFaults.some((f) => f.type === 'SHORTED_VOLTAGE_SOURCE');
  if (hasShortedSource) {
    return buildZeroFallbackResult(
      circuit,
      netlist,
      prevState,
      mode,
      time,
      dt,
      0,
      preFaults,
    );
  }

  // Assign auxiliary branch current indices
  const auxIndexMap = new Map<string, number>();
  let auxCount = 0;
  for (const comp of circuit.components) {
    if (needsAuxVariable(comp, mode)) {
      auxIndexMap.set(comp.id, netlist.nodeCount + auxCount);
      auxCount += 1;
    }
  }

  const matrixSize = netlist.nodeCount + auxCount;

  const getNodeIndex = (nodeId: string): number => {
    const netId = netlist.nodeToNet.get(nodeId);
    if (!netId) return -1;
    return netlist.netToIndex.get(netId) ?? -1;
  };

  const getAuxIndex = (componentId: string): number => {
    const idx = auxIndexMap.get(componentId);
    if (idx === undefined) {
      throw new Error(`Missing auxiliary branch variable for component "${componentId}"`);
    }
    return idx;
  };

  const hasTransistors = circuit.components.some(
    (c) => c.type === 'npn_bjt' || c.type === 'nmos',
  );
  const primaryMaxIterations =
    options?.maxIterations !== undefined
      ? maxIterations
      : hasTransistors
        ? 50
        : DEFAULT_MAX_ITERATIONS;

  const stepStartRelayStates: Record<string, boolean> = { ...workingState.relayStates };
  const relaySwitchedThisStep = new Set<string>();

  type NewtonPassResult =
    | {
        ok: true;
        converged: boolean;
        iterations: number;
        solution: number[];
        state: SimulationState;
      }
    | {
        ok: false;
        iterations: number;
        reason: string;
      };

  const runNewtonPass = (
    startState: SimulationState,
    passMaxIterations: number,
    dampingFactor: number,
    sourceScale: number,
  ): NewtonPassResult => {
    const passState = cloneState(startState);
    let passSolution: number[] = createZeroVector(matrixSize);
    let passConverged = false;
    let passIterations = 0;

    for (let iter = 0; iter < passMaxIterations; iter++) {
      passIterations = iter + 1;
      const A = createZeroMatrix(matrixSize);
      const b = createZeroVector(matrixSize);

      // Stamp Gmin shunt conductance at every non-ground node for numerical stability.
      for (let i = 0; i < netlist.nodeCount; i++) {
        A[i][i] += gmin;
      }

      // Stamp all circuit components
      for (const comp of circuit.components) {
        stampComponent(comp, {
          A,
          b,
          mode,
          time,
          dt,
          getNodeIndex,
          getAuxIndex,
          state: passState,
          sourceScale,
        });
      }

      const linearResult = solveLinearSystem(A, b, pivotTolerance);
      if (!linearResult.ok) {
        return {
          ok: false,
          iterations: passIterations,
          reason: linearResult.reason,
        };
      }

      passSolution = linearResult.solution;

      const getVoltageLocal = (nodeId: string): number => {
        const idx = getNodeIndex(nodeId);
        return idx < 0 ? 0 : sanitizeFinite(passSolution[idx]);
      };

      const stateChanged = updateNonlinearStates(
        circuit.components,
        passState,
        stepStartRelayStates,
        relaySwitchedThisStep,
        getVoltageLocal,
        dampingFactor,
      );

      if (!stateChanged) {
        passConverged = true;
        break;
      }
    }

    return {
      ok: true,
      converged: passConverged,
      iterations: passIterations,
      solution: passSolution,
      state: passState,
    };
  };

  let activeState = workingState;
  let totalIterations = 0;
  let passResult = runNewtonPass(activeState, primaryMaxIterations, 1.0, 1.0);
  totalIterations += passResult.iterations;

  if (!passResult.ok) {
    const singularFault: Fault = {
      type: 'SINGULAR_MATRIX',
      severity: 'error',
      message: `Circuit equations are singular and cannot be solved (${passResult.reason}).`,
    };
    return buildZeroFallbackResult(
      circuit,
      netlist,
      prevState,
      mode,
      time,
      dt,
      totalIterations,
      [...preFaults, singularFault],
    );
  }

  let solution = passResult.solution;
  let converged = passResult.converged;
  activeState = passResult.state;

  // Damped-step / source-stepping homotopy fallback for tough transistor operating points
  if (!converged && hasTransistors && options?.maxIterations === undefined) {
    if (mode === 'dc') {
      let homState = cloneState(workingState);
      for (const comp of circuit.components) {
        if (comp.type === 'npn_bjt') {
          homState.bjtStates[comp.id] = { vbe: 0, vbc: 0 };
        } else if (comp.type === 'nmos') {
          homState.mosfetStates[comp.id] = { vgs: 0, vds: 0 };
        }
      }

      const alphas = [0.2, 0.4, 0.6, 0.8, 1.0];
      let homOk = true;
      for (const alpha of alphas) {
        const stage = runNewtonPass(homState, 40, 0.6, alpha);
        totalIterations += stage.iterations;
        if (!stage.ok) {
          homOk = false;
          break;
        }
        homState = stage.state;
        solution = stage.solution;
        converged = stage.converged;
      }

      if (homOk) {
        const polish = runNewtonPass(homState, 25, 1.0, 1.0);
        totalIterations += polish.iterations;
        if (polish.ok) {
          activeState = polish.state;
          solution = polish.solution;
          converged = polish.converged;
        }
      }
    } else {
      const damped = runNewtonPass(workingState, 60, 0.5, 1.0);
      totalIterations += damped.iterations;
      if (damped.ok) {
        activeState = damped.state;
        solution = damped.solution;
        converged = damped.converged;
        if (!converged) {
          const polish = runNewtonPass(activeState, 25, 1.0, 1.0);
          totalIterations += polish.iterations;
          if (polish.ok) {
            activeState = polish.state;
            solution = polish.solution;
            converged = polish.converged;
          }
        }
      }
    }
  }

  const iterations = totalIterations;
  const finalState = activeState;

  const getVoltage = (nodeId: string): number => {
    const idx = getNodeIndex(nodeId);
    return idx < 0 ? 0 : sanitizeFinite(solution[idx]);
  };

  const getAuxValue = (componentId: string): number => {
    const idx = auxIndexMap.get(componentId);
    if (idx === undefined) return 0;
    return sanitizeFinite(solution[idx]);
  };

  // Build node voltage map & detailed node readouts
  const nodeMeta = new Map((circuit.nodes ?? []).map((n) => [n.id, n]));
  const nodeVoltages: Record<string, number> = {};
  const nodes: Record<string, NodeReadout> = {};

  for (const [nodeId, netId] of netlist.nodeToNet.entries()) {
    const idx = netlist.netToIndex.get(netId) ?? -1;
    const voltage = idx < 0 ? 0 : sanitizeFinite(solution[idx]);
    nodeVoltages[nodeId] = voltage;
    nodes[nodeId] = {
      nodeId,
      netId,
      voltage,
      isGround: idx < 0,
      label: nodeMeta.get(nodeId)?.label,
    };
  }

  // Extract component readouts and update dynamic state (C, L, DC motor, transistors)
  const components = extractComponentReadoutsAndAdvanceState(
    circuit.components,
    prevState,
    finalState,
    mode,
    dt,
    getVoltage,
    getAuxValue,
  );

  // Sanitize all component readout fields against NaN / Infinity
  for (const readout of Object.values(components)) {
    readout.voltageDrop = sanitizeFinite(readout.voltageDrop);
    readout.current = sanitizeFinite(readout.current);
    readout.power = sanitizeFinite(readout.power);
    if (readout.primaryVoltage !== undefined) {
      readout.primaryVoltage = sanitizeFinite(readout.primaryVoltage);
    }
    if (readout.secondaryVoltage !== undefined) {
      readout.secondaryVoltage = sanitizeFinite(readout.secondaryVoltage);
    }
    if (readout.primaryCurrent !== undefined) {
      readout.primaryCurrent = sanitizeFinite(readout.primaryCurrent);
    }
    if (readout.secondaryCurrent !== undefined) {
      readout.secondaryCurrent = sanitizeFinite(readout.secondaryCurrent);
    }
    if (readout.coilCurrent !== undefined) {
      readout.coilCurrent = sanitizeFinite(readout.coilCurrent);
    }
    if (readout.omega !== undefined) {
      readout.omega = sanitizeFinite(readout.omega);
    }
    if (readout.rpm !== undefined) {
      readout.rpm = sanitizeFinite(readout.rpm);
    }
    if (readout.backEmf !== undefined) {
      readout.backEmf = sanitizeFinite(readout.backEmf);
    }
    if (readout.torque !== undefined) {
      readout.torque = sanitizeFinite(readout.torque);
    }
    if (readout.angle !== undefined) {
      readout.angle = sanitizeFinite(readout.angle);
    }
    if (readout.wiperVoltage !== undefined) {
      readout.wiperVoltage = sanitizeFinite(readout.wiperVoltage);
    }
    if (readout.vbe !== undefined) {
      readout.vbe = sanitizeFinite(readout.vbe);
    }
    if (readout.vbc !== undefined) {
      readout.vbc = sanitizeFinite(readout.vbc);
    }
    if (readout.vce !== undefined) {
      readout.vce = sanitizeFinite(readout.vce);
    }
    if (readout.ib !== undefined) {
      readout.ib = sanitizeFinite(readout.ib);
    }
    if (readout.ic !== undefined) {
      readout.ic = sanitizeFinite(readout.ic);
    }
    if (readout.ie !== undefined) {
      readout.ie = sanitizeFinite(readout.ie);
    }
    if (readout.vgs !== undefined) {
      readout.vgs = sanitizeFinite(readout.vgs);
    }
    if (readout.vds !== undefined) {
      readout.vds = sanitizeFinite(readout.vds);
    }
    if (readout.id !== undefined) {
      readout.id = sanitizeFinite(readout.id);
    }
    if (readout.gm !== undefined) {
      readout.gm = sanitizeFinite(readout.gm);
    }
    if (readout.gpi !== undefined) {
      readout.gpi = sanitizeFinite(readout.gpi);
    }
    if (readout.go !== undefined) {
      readout.go = sanitizeFinite(readout.go);
    }
    if (readout.gmu !== undefined) {
      readout.gmu = sanitizeFinite(readout.gmu);
    }
    if (readout.gds !== undefined) {
      readout.gds = sanitizeFinite(readout.gds);
    }
  }

  // Post-solve fault detection (OVERHEAT, LED_OVERCURRENT, RAIL_CLIPPING)
  const postFaults = detectPostSolveFaults(circuit, components);
  const faults = [...preFaults, ...postFaults];

  const partial = {
    mode,
    time,
    dt,
    converged,
    iterations,
    nodeVoltages,
    nodes,
    components,
    faults,
    state: finalState,
  };

  return {
    ...partial,
    explanation: generateExplanation(circuit, partial),
  };
}

/**
 * Solves the DC operating point of a circuit (capacitors open, inductors shorted,
 * AC sources at their DC offset, motors at mechanical steady state).
 */
export function solveDC(
  circuit: Circuit,
  options?: SolverOptions,
  initialState?: SimulationState,
): SimulationResult {
  const baseState = initialState ?? createInitialState(circuit);
  return solveCore(circuit, baseState, 'dc', baseState.time, 0, options);
}

/**
 * Advances the circuit simulation by one Backward Euler transient timestep `dt` (seconds).
 */
export function stepTransient(
  circuit: Circuit,
  prevState: SimulationState,
  dt: number,
  options?: SolverOptions,
): SimulationResult {
  if (!Number.isFinite(dt) || dt <= 0) {
    throw new Error(`Transient timestep dt must be a positive finite number (received ${dt})`);
  }
  const nextTime = prevState.time + dt;
  return solveCore(circuit, prevState, 'transient', nextTime, dt, options);
}

/**
 * Convenience helper to run multiple consecutive Backward Euler transient steps
 * over `duration` seconds using step size `dt`.
 */
export function runTransient(
  circuit: Circuit,
  duration: number,
  dt: number,
  initialState?: SimulationState,
  options?: SolverOptions,
): SimulationResult[] {
  const steps = Math.max(1, Math.round(duration / dt));
  const results: SimulationResult[] = [];
  let state = initialState ?? createInitialState(circuit);

  for (let i = 0; i < steps; i++) {
    const res = stepTransient(circuit, state, dt, options);
    results.push(res);
    state = res.state;
  }

  return results;
}
