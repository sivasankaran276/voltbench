import {
  cAbs,
  cDiv,
  cIsFinite,
  complex,
  createZeroComplexMatrix,
  createZeroComplexVector,
  solveComplexLinearSystem,
} from './complexMatrix';
import type { Complex } from './complexMatrix';
import { detectPreSolveFaults } from './faultEngine';
import { compileNetlist, solveDC } from './mnaSolver';
import {
  TRANSISTOR_JUNCTION_GMIN,
  evaluateNmos,
  evaluateNpnBjt,
  getDcMotorParams,
  getDiodeParams,
  getOpAmpParams,
  getPotentiometerParams,
  getRelayParams,
  getResistorParams,
  getSwitchParams,
  getZenerParams,
} from './models';
import type {
  Circuit,
  CircuitComponent,
  CompiledNetlist,
  SimulationState,
  ZenerState,
} from './types';

export const DEFAULT_AC_START_HZ = 10;
export const DEFAULT_AC_STOP_HZ = 100000;
export const DEFAULT_AC_POINTS_PER_DECADE = 40;
export const DEFAULT_AC_GMIN = 1e-12;
export const DEFAULT_AC_PIVOT_TOLERANCE = 1e-12;
export const AC_MIN_MAG_DB = -120;

const MINUS_3DB = 20 * Math.log10(Math.SQRT1_2); // ≈ -3.010299956639812 dB
const EMPTY_PROBE_MESSAGE =
  'Attach CH1 (Input) & CH2 (Output) on an AC/Filter circuit to view Bode response';

export interface AcBodeOptions {
  startHz?: number;
  stopHz?: number;
  pointsPerDecade?: number;
  inputNode?: string;
  inputNegNode?: string;
  outputNode?: string;
  outputNegNode?: string;
  acSourceId?: string;
  gmin?: number;
  pivotTolerance?: number;
}

export interface AcBodePoint {
  frequencyHz: number;
  omega: number;
  h: Complex;
  magnitude: number;
  magnitudeDb: number;
  phaseDeg: number;
  wrappedPhaseDeg: number;
}

export type AcBodeStatus =
  | 'ok'
  | 'no_circuit'
  | 'no_ground'
  | 'no_source'
  | 'no_output_probe'
  | 'shorted_source'
  | 'singular';

export type AcResponseType =
  | 'lowpass'
  | 'highpass'
  | 'bandpass'
  | 'bandstop'
  | 'flat'
  | 'none';

export interface AcBodeResult {
  status: AcBodeStatus;
  ok: boolean;
  message: string;
  startHz: number;
  stopHz: number;
  pointsPerDecade: number;
  acSourceId: string | null;
  hasAcSource: boolean;
  inputNode: string | null;
  inputNegNode: string | null;
  outputNode: string | null;
  outputNegNode: string | null;
  points: AcBodePoint[];
  passbandGainDb: number;
  peakFrequencyHz: number | null;
  cutoffHz: number | null;
  cutoffPhaseDeg: number | null;
  upperCutoffHz: number | null;
  responseType: AcResponseType;
  isFrequencyDependent: boolean;
}

interface PreparedAcContext {
  ok: true;
  circuit: Circuit;
  netlist: CompiledNetlist;
  dcState: SimulationState;
  acSourceId: string;
  hasAcSource: boolean;
  inputNode: string | null;
  inputNegNode: string | null;
  outputNode: string | null;
  outputNegNode: string | null;
  auxIndexMap: Map<string, number>;
  matrixSize: number;
  gmin: number;
  pivotTolerance: number;
}

interface PreparedAcError {
  ok: false;
  status: Exclude<AcBodeStatus, 'ok'>;
  message: string;
  acSourceId: string | null;
  hasAcSource: boolean;
}

function getNodeIndexFromNetlist(netlist: CompiledNetlist, nodeId?: string): number {
  if (!nodeId) return -1;
  const netId = netlist.nodeToNet.get(nodeId);
  if (!netId) return -1;
  return netlist.netToIndex.get(netId) ?? -1;
}

function acNeedsAuxVariable(comp: CircuitComponent): boolean {
  switch (comp.type) {
    case 'dc_source':
    case 'ac_source':
    case 'inductor':
    case 'opamp':
    case 'transformer':
      return true;
    default:
      return false;
  }
}

function selectExcitationSource(
  components: readonly CircuitComponent[],
  explicitSourceId?: string,
): { sourceId: string; hasAcSource: boolean } | null {
  if (explicitSourceId) {
    const match = components.find(
      (c) =>
        c.id === explicitSourceId &&
        (c.type === 'ac_source' || c.type === 'dc_source'),
    );
    if (match) {
      return { sourceId: match.id, hasAcSource: match.type === 'ac_source' };
    }
  }

  const enabledAc = components.find(
    (c) => c.type === 'ac_source' && c.enabled !== false,
  );
  if (enabledAc) {
    return { sourceId: enabledAc.id, hasAcSource: true };
  }

  const anyAc = components.find((c) => c.type === 'ac_source');
  if (anyAc) {
    return { sourceId: anyAc.id, hasAcSource: true };
  }

  const enabledPsu = components.find(
    (c) => c.type === 'dc_source' && c.id === 'V_PSU' && c.enabled !== false,
  );
  if (enabledPsu) {
    return { sourceId: enabledPsu.id, hasAcSource: false };
  }

  const enabledDc = components.find(
    (c) => c.type === 'dc_source' && c.enabled !== false,
  );
  if (enabledDc) {
    return { sourceId: enabledDc.id, hasAcSource: false };
  }

  const anyDc = components.find((c) => c.type === 'dc_source');
  if (anyDc) {
    return { sourceId: anyDc.id, hasAcSource: false };
  }

  return null;
}

function stampComplexConductance(
  A: Complex[][],
  n1: number,
  n2: number,
  gRe: number,
  gIm = 0,
): void {
  if (n1 >= 0) {
    A[n1][n1].re += gRe;
    A[n1][n1].im += gIm;
  }
  if (n2 >= 0) {
    A[n2][n2].re += gRe;
    A[n2][n2].im += gIm;
  }
  if (n1 >= 0 && n2 >= 0) {
    A[n1][n2].re -= gRe;
    A[n1][n2].im -= gIm;
    A[n2][n1].re -= gRe;
    A[n2][n1].im -= gIm;
  }
}

function stampComplexVccs(
  A: Complex[][],
  outPos: number,
  outNeg: number,
  ctrlPos: number,
  ctrlNeg: number,
  gm: number,
): void {
  if (outPos >= 0 && ctrlPos >= 0) {
    A[outPos][ctrlPos].re += gm;
  }
  if (outPos >= 0 && ctrlNeg >= 0) {
    A[outPos][ctrlNeg].re -= gm;
  }
  if (outNeg >= 0 && ctrlPos >= 0) {
    A[outNeg][ctrlPos].re -= gm;
  }
  if (outNeg >= 0 && ctrlNeg >= 0) {
    A[outNeg][ctrlNeg].re += gm;
  }
}

function wrapPhaseDeg(deg: number): number {
  let w = ((deg % 360) + 360) % 360;
  if (w > 180) w -= 360;
  if (w <= -180) w += 360;
  return w;
}

function computeRawPhaseDeg(h: Complex, magnitude: number): number {
  if (magnitude < 1e-9 || !cIsFinite(h)) return 0;
  // Snap sub-ulp imaginary noise to 0 so pure negative real gains report +180° stably.
  const safeIm = Math.abs(h.im) <= 1e-12 * Math.abs(h.re) ? 0 : h.im;
  const raw = (Math.atan2(safeIm, h.re) * 180) / Math.PI;
  return raw === -180 ? 180 : raw;
}

function buildEmptyResult(
  status: Exclude<AcBodeStatus, 'ok'>,
  message: string,
  startHz: number,
  stopHz: number,
  pointsPerDecade: number,
  options?: AcBodeOptions,
  sourceInfo?: { sourceId: string | null; hasAcSource: boolean },
): AcBodeResult {
  return {
    status,
    ok: false,
    message,
    startHz,
    stopHz,
    pointsPerDecade,
    acSourceId: sourceInfo?.sourceId ?? null,
    hasAcSource: sourceInfo?.hasAcSource ?? false,
    inputNode: options?.inputNode ?? null,
    inputNegNode: options?.inputNegNode ?? null,
    outputNode: options?.outputNode ?? null,
    outputNegNode: options?.outputNegNode ?? null,
    points: [],
    passbandGainDb: 0,
    peakFrequencyHz: null,
    cutoffHz: null,
    cutoffPhaseDeg: null,
    upperCutoffHz: null,
    responseType: 'none',
    isFrequencyDependent: false,
  };
}

function prepareAcContext(
  circuit: Circuit,
  options?: AcBodeOptions,
): PreparedAcContext | PreparedAcError {
  if (!circuit || circuit.components.length === 0) {
    return {
      ok: false,
      status: 'no_circuit',
      message: EMPTY_PROBE_MESSAGE,
      acSourceId: null,
      hasAcSource: false,
    };
  }

  const netlist = compileNetlist(circuit);
  if (!netlist.hasGround || netlist.nodeCount === 0) {
    return {
      ok: false,
      status: 'no_ground',
      message: 'Add a Ground reference to compute AC Bode response.',
      acSourceId: null,
      hasAcSource: false,
    };
  }

  const source = selectExcitationSource(circuit.components, options?.acSourceId);
  if (!source) {
    return {
      ok: false,
      status: 'no_source',
      message: EMPTY_PROBE_MESSAGE,
      acSourceId: null,
      hasAcSource: false,
    };
  }

  // Solve DC operating point once to linearize diodes, Zeners, op-amps, and relays.
  const dcResult = solveDC(circuit);
  const preFaults = detectPreSolveFaults(circuit, netlist, dcResult.state, 'dc');
  const hasShorted =
    dcResult.faults.some((f) => f.type === 'SHORTED_VOLTAGE_SOURCE') ||
    preFaults.some((f) => f.type === 'SHORTED_VOLTAGE_SOURCE');

  if (hasShorted) {
    return {
      ok: false,
      status: 'shorted_source',
      message: 'Shorted voltage source detected — fix short to compute Bode response.',
      acSourceId: source.sourceId,
      hasAcSource: source.hasAcSource,
    };
  }

  const outPosIdx = getNodeIndexFromNetlist(netlist, options?.outputNode);
  const outNegIdx = getNodeIndexFromNetlist(netlist, options?.outputNegNode);
  if (outPosIdx < 0 && outNegIdx < 0) {
    return {
      ok: false,
      status: 'no_output_probe',
      message: EMPTY_PROBE_MESSAGE,
      acSourceId: source.sourceId,
      hasAcSource: source.hasAcSource,
    };
  }

  const auxIndexMap = new Map<string, number>();
  let auxCount = 0;
  for (const comp of circuit.components) {
    if (acNeedsAuxVariable(comp)) {
      auxIndexMap.set(comp.id, netlist.nodeCount + auxCount);
      auxCount += 1;
    }
  }

  const gmin =
    options?.gmin !== undefined && Number.isFinite(options.gmin) && options.gmin > 0
      ? options.gmin
      : DEFAULT_AC_GMIN;
  const pivotTolerance =
    options?.pivotTolerance !== undefined &&
    Number.isFinite(options.pivotTolerance) &&
    options.pivotTolerance > 0
      ? options.pivotTolerance
      : DEFAULT_AC_PIVOT_TOLERANCE;

  return {
    ok: true,
    circuit,
    netlist,
    dcState: dcResult.state,
    acSourceId: source.sourceId,
    hasAcSource: source.hasAcSource,
    inputNode: options?.inputNode ?? null,
    inputNegNode: options?.inputNegNode ?? null,
    outputNode: options?.outputNode ?? null,
    outputNegNode: options?.outputNegNode ?? null,
    auxIndexMap,
    matrixSize: netlist.nodeCount + auxCount,
    gmin,
    pivotTolerance,
  };
}

function solvePreparedFrequencyPoint(
  ctx: PreparedAcContext,
  frequencyHz: number,
): AcBodePoint | null {
  if (!Number.isFinite(frequencyHz) || frequencyHz <= 0) {
    return null;
  }

  const { netlist, dcState, acSourceId, auxIndexMap, matrixSize, gmin, pivotTolerance } = ctx;
  const omega = 2 * Math.PI * frequencyHz;
  const A = createZeroComplexMatrix(matrixSize);
  const b = createZeroComplexVector(matrixSize);

  const getNode = (nodeId: string): number => getNodeIndexFromNetlist(netlist, nodeId);

  // Stamp tiny real Gmin shunt at every non-ground node for floating stability.
  for (let i = 0; i < netlist.nodeCount; i++) {
    A[i][i].re += gmin;
  }

  for (const comp of ctx.circuit.components) {
    switch (comp.type) {
      case 'ground':
        break;

      case 'dc_source':
      case 'ac_source': {
        const pos = getNode(comp.terminals.pos);
        const neg = getNode(comp.terminals.neg);
        const aux = auxIndexMap.get(comp.id);
        if (aux === undefined) break;

        if (pos >= 0) {
          A[pos][aux].re += 1;
          A[aux][pos].re += 1;
        }
        if (neg >= 0) {
          A[neg][aux].re -= 1;
          A[aux][neg].re -= 1;
        }
        // Unit phasor excitation (1 + 0j V) on active AC source; all other independent sources = AC ground.
        if (comp.id === acSourceId) {
          b[aux].re += 1;
        }
        break;
      }

      case 'resistor': {
        const { resistance } = getResistorParams(comp);
        stampComplexConductance(
          A,
          getNode(comp.terminals.a),
          getNode(comp.terminals.b),
          1 / resistance,
        );
        break;
      }

      case 'potentiometer': {
        const { r1, r2 } = getPotentiometerParams(comp);
        const a = getNode(comp.terminals.a);
        const wiper = getNode(comp.terminals.wiper);
        const bNode = getNode(comp.terminals.b);
        stampComplexConductance(A, a, wiper, 1 / r1);
        stampComplexConductance(A, wiper, bNode, 1 / r2);
        break;
      }

      case 'capacitor': {
        const c = Math.max(Number.isFinite(comp.capacitance) ? comp.capacitance : 0, 0);
        // Complex admittance Y_C = Gmin + j*omega*C
        stampComplexConductance(
          A,
          getNode(comp.terminals.a),
          getNode(comp.terminals.b),
          gmin,
          omega * c,
        );
        break;
      }

      case 'inductor': {
        const a = getNode(comp.terminals.a);
        const bNode = getNode(comp.terminals.b);
        const aux = auxIndexMap.get(comp.id);
        if (aux === undefined) break;

        // MNA branch-current row: V_a - V_b - j*omega*L * I_L = 0
        if (a >= 0) {
          A[a][aux].re += 1;
          A[aux][a].re += 1;
        }
        if (bNode >= 0) {
          A[bNode][aux].re -= 1;
          A[aux][bNode].re -= 1;
        }
        const l = Number.isFinite(comp.inductance) ? Math.max(comp.inductance, 0) : 0;
        if (l > 0) {
          A[aux][aux].im -= omega * l;
        } else {
          // Guard zero-valued inductor against singularity with tiny series resistance
          A[aux][aux].re -= 1e-9;
        }
        break;
      }

      case 'switch': {
        const { ron, roff } = getSwitchParams(comp);
        stampComplexConductance(
          A,
          getNode(comp.terminals.a),
          getNode(comp.terminals.b),
          comp.closed ? 1 / ron : 1 / roff,
        );
        break;
      }

      case 'diode':
      case 'led': {
        const { ron, roff } = getDiodeParams(comp);
        const conducting = dcState.diodeStates[comp.id] ?? false;
        stampComplexConductance(
          A,
          getNode(comp.terminals.anode),
          getNode(comp.terminals.cathode),
          conducting ? 1 / ron : 1 / roff,
        );
        break;
      }

      case 'zener': {
        const { ron, rz, roff } = getZenerParams(comp);
        const zState: ZenerState = dcState.zenerStates[comp.id] ?? 'blocking';
        const g =
          zState === 'forward' ? 1 / ron : zState === 'breakdown' ? 1 / rz : 1 / roff;
        stampComplexConductance(
          A,
          getNode(comp.terminals.anode),
          getNode(comp.terminals.cathode),
          g,
        );
        break;
      }

      case 'opamp': {
        const { openLoopGain } = getOpAmpParams(comp);
        const nonInv = getNode(comp.terminals.nonInverting);
        const inv = getNode(comp.terminals.inverting);
        const out = getNode(comp.terminals.out);
        const aux = auxIndexMap.get(comp.id);
        if (aux === undefined) break;

        if (out >= 0) {
          A[out][aux].re += 1;
          A[aux][out].re += 1;
        }

        const region = dcState.opAmpRegions[comp.id] ?? 'linear';
        if (region === 'linear') {
          if (nonInv >= 0) {
            A[aux][nonInv].re -= openLoopGain;
          }
          if (inv >= 0) {
            A[aux][inv].re += openLoopGain;
          }
        }
        // In rail saturation (sat_pos / sat_neg), small-signal V_out = 0 (fixed rail).
        break;
      }

      case 'transformer': {
        const p1 = getNode(comp.terminals.p1);
        const p2 = getNode(comp.terminals.p2);
        const s1 = getNode(comp.terminals.s1);
        const s2 = getNode(comp.terminals.s2);
        const aux = auxIndexMap.get(comp.id);
        if (aux === undefined) break;

        const n = Number.isFinite(comp.turnsRatio) ? comp.turnsRatio : 1;
        if (p1 >= 0) {
          A[p1][aux].re -= n;
          A[aux][p1].re -= n;
        }
        if (p2 >= 0) {
          A[p2][aux].re += n;
          A[aux][p2].re += n;
        }
        if (s1 >= 0) {
          A[s1][aux].re += 1;
          A[aux][s1].re += 1;
        }
        if (s2 >= 0) {
          A[s2][aux].re -= 1;
          A[aux][s2].re -= 1;
        }
        break;
      }

      case 'relay': {
        const { coilResistance, contactRon, contactRoff } = getRelayParams(comp);
        const energized = dcState.relayStates[comp.id] ?? false;
        stampComplexConductance(
          A,
          getNode(comp.terminals.coilA),
          getNode(comp.terminals.coilB),
          1 / coilResistance,
        );
        const common = getNode(comp.terminals.common);
        const nc = getNode(comp.terminals.nc);
        const no = getNode(comp.terminals.no);
        stampComplexConductance(A, common, no, energized ? 1 / contactRon : 1 / contactRoff);
        stampComplexConductance(A, common, nc, energized ? 1 / contactRoff : 1 / contactRon);
        break;
      }

      case 'dc_motor': {
        const { ra, la, ke, kt, inertia, damping } = getDcMotorParams(comp);
        const safeB = Math.max(damping, 1e-9);
        // Back-EMF reflected impedance: (Ke * Kt) / (B + j*omega*J)
        const zBackEmf = cDiv(complex(ke * kt, 0), complex(safeB, omega * inertia));
        const zTotal = complex(ra + zBackEmf.re, omega * la + zBackEmf.im);
        const yMotor = cDiv(complex(1, 0), zTotal);
        if (cIsFinite(yMotor)) {
          stampComplexConductance(
            A,
            getNode(comp.terminals.pos),
            getNode(comp.terminals.neg),
            yMotor.re,
            yMotor.im,
          );
        }
        break;
      }

      case 'npn_bjt': {
        const qPt = dcState.bjtStates?.[comp.id] ?? { vbe: 0, vbc: 0 };
        const model = evaluateNpnBjt(comp, qPt.vbe, qPt.vbc);
        const nodeC = getNode(comp.terminals.collector);
        const nodeB = getNode(comp.terminals.base);
        const nodeE = getNode(comp.terminals.emitter);
        stampComplexConductance(A, nodeB, nodeE, model.gpi);
        stampComplexConductance(A, nodeB, nodeC, model.gmu);
        stampComplexConductance(A, nodeC, nodeE, model.go);
        stampComplexVccs(A, nodeC, nodeE, nodeB, nodeE, model.gm);
        break;
      }

      case 'nmos': {
        const qPt = dcState.mosfetStates?.[comp.id] ?? { vgs: 0, vds: 0 };
        const model = evaluateNmos(comp, qPt.vgs, qPt.vds);
        const nodeD = getNode(comp.terminals.drain);
        const nodeG = getNode(comp.terminals.gate);
        const nodeS = getNode(comp.terminals.source);
        stampComplexConductance(A, nodeG, nodeS, TRANSISTOR_JUNCTION_GMIN);
        stampComplexConductance(A, nodeG, nodeD, TRANSISTOR_JUNCTION_GMIN);
        stampComplexConductance(A, nodeD, nodeS, model.gds + TRANSISTOR_JUNCTION_GMIN);
        stampComplexVccs(A, nodeD, nodeS, nodeG, nodeS, model.gm);
        break;
      }
    }
  }

  const solved = solveComplexLinearSystem(A, b, pivotTolerance);
  if (!solved.ok) {
    return null;
  }

  const getV = (nodeId: string | null): Complex => {
    if (!nodeId) return complex(0, 0);
    const idx = getNode(nodeId);
    return idx < 0 ? complex(0, 0) : solved.solution[idx];
  };

  const outPos = getV(ctx.outputNode);
  const outNeg = getV(ctx.outputNegNode);
  const vOut = complex(outPos.re - outNeg.re, outPos.im - outNeg.im);

  const inPosIdx = ctx.inputNode ? getNode(ctx.inputNode) : -1;
  const inNegIdx = ctx.inputNegNode ? getNode(ctx.inputNegNode) : -1;
  let vIn = complex(1, 0);
  if (inPosIdx >= 0 || inNegIdx >= 0) {
    const inPos = getV(ctx.inputNode);
    const inNeg = getV(ctx.inputNegNode);
    const vInRaw = complex(inPos.re - inNeg.re, inPos.im - inNeg.im);
    if (cAbs(vInRaw) >= 1e-12) {
      vIn = vInRaw;
    }
  }

  const h = cDiv(vOut, vIn);
  if (!cIsFinite(h)) {
    return null;
  }

  const magnitude = cAbs(h);
  const magnitudeDb = Math.max(
    AC_MIN_MAG_DB,
    20 * Math.log10(Math.max(magnitude, 1e-6)),
  );
  const rawPhase = computeRawPhaseDeg(h, magnitude);

  return {
    frequencyHz,
    omega,
    h,
    magnitude,
    magnitudeDb,
    phaseDeg: rawPhase,
    wrappedPhaseDeg: wrapPhaseDeg(rawPhase),
  };
}

/**
 * Solves a single AC small-signal frequency point (returns `null` if unsolvable).
 */
export function solveAcFrequencyPoint(
  circuit: Circuit,
  frequencyHz: number,
  options?: AcBodeOptions,
): AcBodePoint | null {
  const ctx = prepareAcContext(circuit, options);
  if (!ctx.ok) return null;
  return solvePreparedFrequencyPoint(ctx, frequencyHz);
}

interface CrossingInfo {
  direction: 'up' | 'down';
  frequencyHz: number;
  phaseDeg: number;
}

function findHalfPowerCrossings(
  points: readonly AcBodePoint[],
  targetDb: number,
): CrossingInfo[] {
  const crossings: CrossingInfo[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const d0 = p0.magnitudeDb - targetDb;
    const d1 = p1.magnitudeDb - targetDb;

    if (d0 >= 0 && d1 < 0) {
      const denom = p1.magnitudeDb - p0.magnitudeDb;
      const t = Math.abs(denom) > 1e-12 ? (targetDb - p0.magnitudeDb) / denom : 0;
      const logF0 = Math.log10(p0.frequencyHz);
      const logF1 = Math.log10(p1.frequencyHz);
      const frequencyHz = Math.pow(10, logF0 + t * (logF1 - logF0));
      const phaseDeg = p0.phaseDeg + t * (p1.phaseDeg - p0.phaseDeg);
      crossings.push({ direction: 'down', frequencyHz, phaseDeg });
    } else if (d0 < 0 && d1 >= 0) {
      const denom = p1.magnitudeDb - p0.magnitudeDb;
      const t = Math.abs(denom) > 1e-12 ? (targetDb - p0.magnitudeDb) / denom : 0;
      const logF0 = Math.log10(p0.frequencyHz);
      const logF1 = Math.log10(p1.frequencyHz);
      const frequencyHz = Math.pow(10, logF0 + t * (logF1 - logF0));
      const phaseDeg = p0.phaseDeg + t * (p1.phaseDeg - p0.phaseDeg);
      crossings.push({ direction: 'up', frequencyHz, phaseDeg });
    }
  }
  return crossings;
}

/**
 * Runs a log-spaced complex-impedance AC small-signal Bode frequency sweep.
 *
 * Linearizes switches, diodes, LEDs, Zeners, op-amps, and relays around the
 * circuit's DC operating point (solved once via `solveDC`), then stamps exact
 * reactive admittances/branch equations at each `ω = 2πf`.
 */
export function runAcBodeSweep(
  circuit: Circuit,
  options?: AcBodeOptions,
): AcBodeResult {
  const startHzRaw = options?.startHz ?? DEFAULT_AC_START_HZ;
  const stopHzRaw = options?.stopHz ?? DEFAULT_AC_STOP_HZ;
  const startHz = Number.isFinite(startHzRaw) && startHzRaw > 0 ? startHzRaw : DEFAULT_AC_START_HZ;
  const stopHz =
    Number.isFinite(stopHzRaw) && stopHzRaw > startHz
      ? stopHzRaw
      : Math.max(startHz * 10, DEFAULT_AC_STOP_HZ);
  const pointsPerDecade = Math.max(
    4,
    Math.min(200, Math.round(options?.pointsPerDecade ?? DEFAULT_AC_POINTS_PER_DECADE)),
  );

  const ctx = prepareAcContext(circuit, options);
  if (!ctx.ok) {
    return buildEmptyResult(
      ctx.status,
      ctx.message,
      startHz,
      stopHz,
      pointsPerDecade,
      options,
      { sourceId: ctx.acSourceId, hasAcSource: ctx.hasAcSource },
    );
  }

  const decades = Math.log10(stopHz / startHz);
  const totalPoints = Math.max(2, Math.round(decades * pointsPerDecade) + 1);
  const logStart = Math.log10(startHz);
  const logStop = Math.log10(stopHz);

  const points: AcBodePoint[] = [];
  let prevRawPhase: number | null = null;
  let prevUnwrappedPhase: number | null = null;

  for (let i = 0; i < totalPoints; i++) {
    const frac = i / (totalPoints - 1);
    const freq = Math.pow(10, logStart + frac * (logStop - logStart));
    const pt = solvePreparedFrequencyPoint(ctx, freq);
    if (!pt) continue;

    // Unwrap phase continuously across consecutive frequencies
    const rawDeg = pt.phaseDeg;
    if (prevRawPhase !== null && prevUnwrappedPhase !== null) {
      let delta = rawDeg - prevRawPhase;
      while (delta > 180) delta -= 360;
      while (delta < -180) delta += 360;
      pt.phaseDeg = prevUnwrappedPhase + delta;
    }
    prevRawPhase = rawDeg;
    prevUnwrappedPhase = pt.phaseDeg;
    pt.wrappedPhaseDeg = wrapPhaseDeg(pt.phaseDeg);

    points.push(pt);
  }

  if (points.length < 2) {
    return buildEmptyResult(
      'singular',
      'Circuit matrix is singular across the selected frequency span.',
      startHz,
      stopHz,
      pointsPerDecade,
      options,
      { sourceId: ctx.acSourceId, hasAcSource: ctx.hasAcSource },
    );
  }

  let maxDb = -Infinity;
  let minDb = Infinity;
  let peakIdx = 0;
  for (let i = 0; i < points.length; i++) {
    const db = points[i].magnitudeDb;
    if (db > maxDb) {
      maxDb = db;
      peakIdx = i;
    }
    if (db < minDb) {
      minDb = db;
    }
  }

  const passbandGainDb = Number.isFinite(maxDb) ? maxDb : 0;
  const spanDb = maxDb - minDb;
  const isFrequencyDependent = spanDb >= 0.5;

  let responseType: AcResponseType = 'flat';
  let cutoffHz: number | null = null;
  let cutoffPhaseDeg: number | null = null;
  let upperCutoffHz: number | null = null;
  let peakFrequencyHz: number | null = null;

  if (isFrequencyDependent) {
    const targetDb = passbandGainDb + MINUS_3DB;
    const crossings = findHalfPowerCrossings(points, targetDb);
    const up = crossings.filter((c) => c.direction === 'up');
    const down = crossings.filter((c) => c.direction === 'down');

    if (up.length === 0 && down.length === 1) {
      responseType = 'lowpass';
      cutoffHz = down[0].frequencyHz;
      cutoffPhaseDeg = down[0].phaseDeg;
    } else if (up.length === 1 && down.length === 0) {
      responseType = 'highpass';
      cutoffHz = up[0].frequencyHz;
      cutoffPhaseDeg = up[0].phaseDeg;
    } else if (up.length >= 1 && down.length >= 1) {
      if (crossings[0].direction === 'up') {
        responseType = 'bandpass';
        cutoffHz = up[0].frequencyHz;
        cutoffPhaseDeg = up[0].phaseDeg;
        upperCutoffHz = down[down.length - 1].frequencyHz;
        peakFrequencyHz = points[peakIdx].frequencyHz;
      } else {
        responseType = 'bandstop';
        cutoffHz = down[0].frequencyHz;
        cutoffPhaseDeg = down[0].phaseDeg;
        upperCutoffHz = up[up.length - 1].frequencyHz;
      }
    } else {
      // Slope present without a -3 dB crossing inside the selected span
      responseType =
        points[0].magnitudeDb >= points[points.length - 1].magnitudeDb
          ? 'lowpass'
          : 'highpass';
    }
  }

  return {
    status: 'ok',
    ok: true,
    message: 'OK',
    startHz,
    stopHz,
    pointsPerDecade,
    acSourceId: ctx.acSourceId,
    hasAcSource: ctx.hasAcSource,
    inputNode: ctx.inputNode,
    inputNegNode: ctx.inputNegNode,
    outputNode: ctx.outputNode,
    outputNegNode: ctx.outputNegNode,
    points,
    passbandGainDb,
    peakFrequencyHz,
    cutoffHz,
    cutoffPhaseDeg,
    upperCutoffHz,
    responseType,
    isFrequencyDependent,
  };
}

/**
 * Interpolates Bode magnitude (dB) and unwrapped phase (deg) at an arbitrary frequency
 * inside the swept range using log-frequency interpolation.
 */
export function sampleBodeAtFrequency(
  result: AcBodeResult,
  frequencyHz: number,
): { frequencyHz: number; magnitudeDb: number; phaseDeg: number } | null {
  const pts = result.points;
  if (!result.ok || pts.length === 0 || !Number.isFinite(frequencyHz) || frequencyHz <= 0) {
    return null;
  }

  if (frequencyHz <= pts[0].frequencyHz) {
    return {
      frequencyHz: pts[0].frequencyHz,
      magnitudeDb: pts[0].magnitudeDb,
      phaseDeg: pts[0].phaseDeg,
    };
  }
  const last = pts[pts.length - 1];
  if (frequencyHz >= last.frequencyHz) {
    return {
      frequencyHz: last.frequencyHz,
      magnitudeDb: last.magnitudeDb,
      phaseDeg: last.phaseDeg,
    };
  }

  // Binary search in sorted log-frequency points
  let lo = 0;
  let hi = pts.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].frequencyHz <= frequencyHz) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const p0 = pts[lo];
  const p1 = pts[hi];
  const logF0 = Math.log10(p0.frequencyHz);
  const logF1 = Math.log10(p1.frequencyHz);
  const t =
    logF1 > logF0 ? (Math.log10(frequencyHz) - logF0) / (logF1 - logF0) : 0;

  return {
    frequencyHz,
    magnitudeDb: p0.magnitudeDb + t * (p1.magnitudeDb - p0.magnitudeDb),
    phaseDeg: p0.phaseDeg + t * (p1.phaseDeg - p0.phaseDeg),
  };
}
