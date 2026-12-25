import {
  DEFAULT_DIODE_VF,
  DEFAULT_LED_MAX_CURRENT,
  DEFAULT_LED_VF,
  DEFAULT_MOTOR_DAMPING,
  DEFAULT_MOTOR_INERTIA,
  DEFAULT_MOTOR_KE,
  DEFAULT_MOTOR_KT,
  DEFAULT_MOTOR_LA,
  DEFAULT_MOTOR_RA,
  DEFAULT_OPAMP_AOL,
  DEFAULT_OPAMP_VSAT_NEG,
  DEFAULT_OPAMP_VSAT_POS,
  DEFAULT_POTENTIOMETER_RATED_POWER,
  DEFAULT_RELAY_COIL_RESISTANCE,
  DEFAULT_RELAY_DROP_OUT_CURRENT,
  DEFAULT_RELAY_PULL_IN_CURRENT,
  DEFAULT_RESISTOR_RATED_POWER,
  DEFAULT_ZENER_VF,
  DEFAULT_ZENER_VZ,
} from '../engine';
import type {
  AcWaveform,
  Circuit,
  CircuitComponent,
  CircuitNode,
  ComponentType,
  Wire,
} from '../engine';
import type { Point2D } from '../components/Stage2D/breadboardGeometry';
import type { LabPreset, ScopeProbeDef } from './starterCircuits';

export const DIY_PRESET_ID = 'diy-sandbox';
export const DIY_GRID_SIZE = 20;
export const DIY_VIEWBOX = { width: 1000, height: 560 } as const;

export type DiyRotation = 0 | 90 | 180 | 270;
export type DiyStarterId = 'blank' | 'led-5v' | 'zener-5v1' | 'bjt-switch';

export interface DiyComponentParams {
  voltage?: number;
  amplitude?: number;
  frequency?: number;
  waveform?: AcWaveform;
  resistance?: number;
  ratedPower?: number;
  position?: number;
  capacitance?: number;
  inductance?: number;
  vf?: number;
  vz?: number;
  maxCurrent?: number;
  color?: string;
  closed?: boolean;
  turnsRatio?: number;
  vSatPos?: number;
  vSatNeg?: number;
  enabled?: boolean;
  beta?: number;
  vaf?: number;
  vth?: number;
  kp?: number;
  lambda?: number;
  maxPower?: number;
}

export interface DiyPlacedComponent {
  id: string;
  type: ComponentType;
  x: number;
  y: number;
  rotation: DiyRotation;
  params: DiyComponentParams;
}

export interface DiyJunction {
  id: string;
  x: number;
  y: number;
}

export type DiyWireEndpoint =
  | { kind: 'pin'; componentId: string; pinId: string }
  | { kind: 'junction'; junctionId: string };

export interface DiyWire {
  id: string;
  from: DiyWireEndpoint;
  to: DiyWireEndpoint;
}

export interface DiyCircuitState {
  starterId?: DiyStarterId | 'custom';
  components: DiyPlacedComponent[];
  wires: DiyWire[];
  junctions: DiyJunction[];
  ch1Probe?: ScopeProbeDef;
  ch2Probe?: ScopeProbeDef;
}

export interface DiyPinDef {
  pinId: string;
  label: string;
  localX: number;
  localY: number;
  /** Outward lead direction in local coordinates for clean orthogonal wire routing. */
  dirX: number;
  dirY: number;
}

export interface DiyWorldPin extends DiyPinDef {
  componentId: string;
  nodeId: string;
  x: number;
  y: number;
  worldDirX: number;
  worldDirY: number;
}

export const DIY_COMPONENT_PREFIX: Record<ComponentType, string> = {
  ground: 'GND',
  dc_source: 'V',
  ac_source: 'AC',
  resistor: 'R',
  potentiometer: 'POT',
  capacitor: 'C',
  inductor: 'L',
  switch: 'SW',
  diode: 'D',
  zener: 'Z',
  led: 'LED',
  opamp: 'U',
  transformer: 'T',
  relay: 'K',
  dc_motor: 'M',
  npn_bjt: 'Q',
  nmos: 'M',
};

export const DIY_LOCAL_PINS: Record<ComponentType, readonly DiyPinDef[]> = {
  ground: [{ pinId: 'gnd', label: 'GND', localX: 0, localY: -20, dirX: 0, dirY: -1 }],
  dc_source: [
    { pinId: 'pos', label: '+', localX: 0, localY: -40, dirX: 0, dirY: -1 },
    { pinId: 'neg', label: '−', localX: 0, localY: 40, dirX: 0, dirY: 1 },
  ],
  ac_source: [
    { pinId: 'pos', label: '+', localX: 0, localY: -40, dirX: 0, dirY: -1 },
    { pinId: 'neg', label: '−', localX: 0, localY: 40, dirX: 0, dirY: 1 },
  ],
  resistor: [
    { pinId: 'a', label: 'A', localX: -40, localY: 0, dirX: -1, dirY: 0 },
    { pinId: 'b', label: 'B', localX: 40, localY: 0, dirX: 1, dirY: 0 },
  ],
  potentiometer: [
    { pinId: 'a', label: 'A', localX: -40, localY: 0, dirX: -1, dirY: 0 },
    { pinId: 'b', label: 'B', localX: 40, localY: 0, dirX: 1, dirY: 0 },
    { pinId: 'wiper', label: 'W', localX: 0, localY: -40, dirX: 0, dirY: -1 },
  ],
  capacitor: [
    { pinId: 'a', label: '+', localX: -40, localY: 0, dirX: -1, dirY: 0 },
    { pinId: 'b', label: '−', localX: 40, localY: 0, dirX: 1, dirY: 0 },
  ],
  inductor: [
    { pinId: 'a', label: '1', localX: -40, localY: 0, dirX: -1, dirY: 0 },
    { pinId: 'b', label: '2', localX: 40, localY: 0, dirX: 1, dirY: 0 },
  ],
  switch: [
    { pinId: 'a', label: '1', localX: -40, localY: 0, dirX: -1, dirY: 0 },
    { pinId: 'b', label: '2', localX: 40, localY: 0, dirX: 1, dirY: 0 },
  ],
  diode: [
    { pinId: 'anode', label: 'A', localX: -40, localY: 0, dirX: -1, dirY: 0 },
    { pinId: 'cathode', label: 'K', localX: 40, localY: 0, dirX: 1, dirY: 0 },
  ],
  zener: [
    { pinId: 'anode', label: 'A', localX: -40, localY: 0, dirX: -1, dirY: 0 },
    { pinId: 'cathode', label: 'K', localX: 40, localY: 0, dirX: 1, dirY: 0 },
  ],
  led: [
    { pinId: 'anode', label: 'A', localX: -40, localY: 0, dirX: -1, dirY: 0 },
    { pinId: 'cathode', label: 'K', localX: 40, localY: 0, dirX: 1, dirY: 0 },
  ],
  opamp: [
    { pinId: 'inverting', label: '−', localX: -40, localY: -20, dirX: -1, dirY: 0 },
    { pinId: 'nonInverting', label: '+', localX: -40, localY: 20, dirX: -1, dirY: 0 },
    { pinId: 'out', label: 'OUT', localX: 40, localY: 0, dirX: 1, dirY: 0 },
  ],
  transformer: [
    { pinId: 'p1', label: 'P1', localX: -40, localY: -20, dirX: -1, dirY: 0 },
    { pinId: 'p2', label: 'P2', localX: -40, localY: 20, dirX: -1, dirY: 0 },
    { pinId: 's1', label: 'S1', localX: 40, localY: -20, dirX: 1, dirY: 0 },
    { pinId: 's2', label: 'S2', localX: 40, localY: 20, dirX: 1, dirY: 0 },
  ],
  relay: [
    { pinId: 'coilA', label: 'C+', localX: -40, localY: -20, dirX: -1, dirY: 0 },
    { pinId: 'coilB', label: 'C−', localX: -40, localY: 20, dirX: -1, dirY: 0 },
    { pinId: 'no', label: 'NO', localX: 40, localY: -20, dirX: 1, dirY: 0 },
    { pinId: 'common', label: 'COM', localX: 40, localY: 0, dirX: 1, dirY: 0 },
    { pinId: 'nc', label: 'NC', localX: 40, localY: 20, dirX: 1, dirY: 0 },
  ],
  dc_motor: [
    { pinId: 'pos', label: '+', localX: -40, localY: 0, dirX: -1, dirY: 0 },
    { pinId: 'neg', label: '−', localX: 40, localY: 0, dirX: 1, dirY: 0 },
  ],
  npn_bjt: [
    { pinId: 'base', label: 'B', localX: -40, localY: 0, dirX: -1, dirY: 0 },
    { pinId: 'collector', label: 'C', localX: 20, localY: -40, dirX: 0, dirY: -1 },
    { pinId: 'emitter', label: 'E', localX: 20, localY: 40, dirX: 0, dirY: 1 },
  ],
  nmos: [
    { pinId: 'gate', label: 'G', localX: -40, localY: 0, dirX: -1, dirY: 0 },
    { pinId: 'drain', label: 'D', localX: 20, localY: -40, dirX: 0, dirY: -1 },
    { pinId: 'source', label: 'S', localX: 20, localY: 40, dirX: 0, dirY: 1 },
  ],
};

export function snapToDiyGrid(val: number): number {
  return Math.round(val / DIY_GRID_SIZE) * DIY_GRID_SIZE;
}

export function clampDiyCoords(x: number, y: number): Point2D {
  return {
    x: Math.min(Math.max(snapToDiyGrid(x), 60), DIY_VIEWBOX.width - 60),
    y: Math.min(Math.max(snapToDiyGrid(y), 60), DIY_VIEWBOX.height - 60),
  };
}

export interface DiyPinWorldPosition {
  x: number;
  y: number;
  dirX: number;
  dirY: number;
  pin: DiyPinDef;
}

export interface DiyCompiledNetlist {
  /** Canonical Union-Find map from every valid pin/junction node ID to its merged net ID (`GND` or deterministic root). */
  nodeToNet: Map<string, string>;
  /** All member pin/junction node IDs in each canonical net, in deterministic order. */
  netMembers: Map<string, string[]>;
  /** Wires whose endpoints both resolve to existing component pins or junctions. */
  validWires: DiyWire[];
  /** Junctions referenced by at least one valid wire. */
  activeJunctions: DiyJunction[];
  /** True when at least one ground component exists in the circuit. */
  hasGround: boolean;
}

function normalizeZero(n: number): number {
  return n === 0 ? 0 : n;
}

export function normalizeDiyRotation(rotation: number): DiyRotation {
  const mod = ((Math.round(rotation / 90) * 90) % 360 + 360) % 360;
  if (mod === 90 || mod === 180 || mod === 270) return mod;
  return 0;
}

export function rotateLocalPoint(dx: number, dy: number, rotation: DiyRotation): Point2D {
  switch (normalizeDiyRotation(rotation)) {
    case 90:
      return { x: normalizeZero(-dy), y: normalizeZero(dx) };
    case 180:
      return { x: normalizeZero(-dx), y: normalizeZero(-dy) };
    case 270:
      return { x: normalizeZero(dy), y: normalizeZero(-dx) };
    default:
      return { x: normalizeZero(dx), y: normalizeZero(dy) };
  }
}

/**
 * Single source of truth for any DIY component terminal pin's world SVG coordinates
 * and outward lead direction across 0°/90°/180°/270° rotations.
 */
export function getPinWorldPosition(
  component: DiyPlacedComponent,
  pinId: string,
): DiyPinWorldPosition | null {
  const defs = DIY_LOCAL_PINS[component.type];
  const pin = defs.find((p) => p.pinId === pinId);
  if (!pin) return null;
  const rot = normalizeDiyRotation(component.rotation);
  const off = rotateLocalPoint(pin.localX, pin.localY, rot);
  const dir = rotateLocalPoint(pin.dirX, pin.dirY, rot);
  return {
    x: normalizeZero(component.x + off.x),
    y: normalizeZero(component.y + off.y),
    dirX: dir.x,
    dirY: dir.y,
    pin,
  };
}

export function getDiyComponentPins(comp: DiyPlacedComponent): DiyWorldPin[] {
  const defs = DIY_LOCAL_PINS[comp.type];
  const pins: DiyWorldPin[] = [];
  for (const pin of defs) {
    const world = getPinWorldPosition(comp, pin.pinId);
    if (!world) continue;
    pins.push({
      ...pin,
      componentId: comp.id,
      nodeId: `${comp.id}.${pin.pinId}`,
      x: world.x,
      y: world.y,
      worldDirX: world.dirX,
      worldDirY: world.dirY,
    });
  }
  return pins;
}

export function areDiyEndpointsEqual(a: DiyWireEndpoint, b: DiyWireEndpoint): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'pin' && b.kind === 'pin') {
    return a.componentId === b.componentId && a.pinId === b.pinId;
  }
  if (a.kind === 'junction' && b.kind === 'junction') {
    return a.junctionId === b.junctionId;
  }
  return false;
}

export function isValidDiyEndpoint(
  endpoint: DiyWireEndpoint,
  components: readonly DiyPlacedComponent[],
  junctions: readonly DiyJunction[],
): boolean {
  if (endpoint.kind === 'junction') {
    return junctions.some((j) => j.id === endpoint.junctionId);
  }
  const comp = components.find((c) => c.id === endpoint.componentId);
  if (!comp) return false;
  return getPinWorldPosition(comp, endpoint.pinId) !== null;
}

export function hasDiyWireBetween(
  wires: readonly DiyWire[],
  from: DiyWireEndpoint,
  to: DiyWireEndpoint,
): boolean {
  return wires.some(
    (w) =>
      (areDiyEndpointsEqual(w.from, from) && areDiyEndpointsEqual(w.to, to)) ||
      (areDiyEndpointsEqual(w.from, to) && areDiyEndpointsEqual(w.to, from)),
  );
}

export function getDiyEndpointNodeId(endpoint: DiyWireEndpoint): string {
  return endpoint.kind === 'pin'
    ? `${endpoint.componentId}.${endpoint.pinId}`
    : `J_${endpoint.junctionId}`;
}

export function resolveDiyEndpointPoint(
  endpoint: DiyWireEndpoint,
  components: readonly DiyPlacedComponent[],
  junctions: readonly DiyJunction[],
): { pos: Point2D; dirX: number; dirY: number } | null {
  if (endpoint.kind === 'junction') {
    const j = junctions.find((item) => item.id === endpoint.junctionId);
    if (!j) return null;
    return { pos: { x: j.x, y: j.y }, dirX: 0, dirY: 0 };
  }
  const comp = components.find((c) => c.id === endpoint.componentId);
  if (!comp) return null;
  const world = getPinWorldPosition(comp, endpoint.pinId);
  if (!world) return null;
  return {
    pos: { x: world.x, y: world.y },
    dirX: world.dirX,
    dirY: world.dirY,
  };
}

export function clampDiyJunctionCoords(x: number, y: number): Point2D {
  return {
    x: Math.min(Math.max(snapToDiyGrid(x), DIY_GRID_SIZE), DIY_VIEWBOX.width - DIY_GRID_SIZE),
    y: Math.min(Math.max(snapToDiyGrid(y), DIY_GRID_SIZE), DIY_VIEWBOX.height - DIY_GRID_SIZE),
  };
}

/**
 * Adds a wire between two endpoints, rejecting self-wires, invalid endpoints,
 * and duplicate identical wires (regardless of endpoint ordering).
 */
export function addDiyWireToState(
  state: DiyCircuitState,
  from: DiyWireEndpoint,
  to: DiyWireEndpoint,
): { state: DiyCircuitState; added: boolean; wire: DiyWire | null } {
  if (areDiyEndpointsEqual(from, to)) {
    return { state, added: false, wire: null };
  }
  if (
    !isValidDiyEndpoint(from, state.components, state.junctions) ||
    !isValidDiyEndpoint(to, state.components, state.junctions)
  ) {
    return { state, added: false, wire: null };
  }
  if (hasDiyWireBetween(state.wires, from, to)) {
    return { state, added: false, wire: null };
  }

  const wire: DiyWire = {
    id: nextDiyWireId(state.wires),
    from: { ...from },
    to: { ...to },
  };
  return {
    state: {
      ...state,
      starterId: 'custom',
      wires: [...state.wires, wire],
    },
    added: true,
    wire,
  };
}

/**
 * Splits an existing wire at `(x, y)` via a shared T-junction solder dot
 * and connects `from` to that junction.
 */
export function splitDiyWireAndConnectInState(
  state: DiyCircuitState,
  wireId: string,
  x: number,
  y: number,
  from: DiyWireEndpoint,
): { state: DiyCircuitState; added: boolean; junction: DiyJunction | null } {
  const targetWire = state.wires.find((w) => w.id === wireId);
  if (!targetWire) {
    return { state, added: false, junction: null };
  }
  if (!isValidDiyEndpoint(from, state.components, state.junctions)) {
    return { state, added: false, junction: null };
  }
  // Prevent degenerate self-loop when tapping directly onto a wire incident to `from`
  if (areDiyEndpointsEqual(from, targetWire.from) || areDiyEndpointsEqual(from, targetWire.to)) {
    return { state, added: false, junction: null };
  }

  const pos = clampDiyJunctionCoords(x, y);
  const junctionId = nextDiyJunctionId(state.junctions);
  const junction: DiyJunction = { id: junctionId, x: pos.x, y: pos.y };
  const junctionEp: DiyWireEndpoint = { kind: 'junction', junctionId };

  const remaining = state.wires.filter((w) => w.id !== wireId);
  const wAId = nextDiyWireId(remaining);
  const wA: DiyWire = { id: wAId, from: { ...targetWire.from }, to: junctionEp };
  const wBId = nextDiyWireId([...remaining, wA]);
  const wB: DiyWire = { id: wBId, from: junctionEp, to: { ...targetWire.to } };
  const wCId = nextDiyWireId([...remaining, wA, wB]);
  const wC: DiyWire = { id: wCId, from: { ...from }, to: junctionEp };

  return {
    state: {
      ...state,
      starterId: 'custom',
      junctions: [...state.junctions, junction],
      wires: [...remaining, wA, wB, wC],
    },
    added: true,
    junction,
  };
}

/**
 * Iteratively cleans up orphaned wires, degree-0/degree-1 dangling junctions (and their
 * stub wires), and collapses degree-2 pass-through junctions into unbroken wires without
 * breaking any remaining connected branches.
 */
export function pruneDanglingJunctions(state: DiyCircuitState): DiyCircuitState {
  let junctions = state.junctions.map((j) => ({ ...j }));
  let wires = state.wires.filter(
    (w) =>
      !areDiyEndpointsEqual(w.from, w.to) &&
      isValidDiyEndpoint(w.from, state.components, junctions) &&
      isValidDiyEndpoint(w.to, state.components, junctions),
  );

  let changed = true;
  while (changed) {
    changed = false;
    const degree = new Map<string, DiyWire[]>();
    for (const j of junctions) {
      degree.set(j.id, []);
    }
    for (const w of wires) {
      if (w.from.kind === 'junction') degree.get(w.from.junctionId)?.push(w);
      if (w.to.kind === 'junction') degree.get(w.to.junctionId)?.push(w);
    }

    for (const j of junctions) {
      const incident = degree.get(j.id) ?? [];
      if (incident.length === 0) {
        junctions = junctions.filter((item) => item.id !== j.id);
        changed = true;
        break;
      }
      if (incident.length === 1) {
        const stubId = incident[0].id;
        wires = wires.filter((w) => w.id !== stubId);
        junctions = junctions.filter((item) => item.id !== j.id);
        changed = true;
        break;
      }
      if (incident.length === 2) {
        const [w1, w2] = incident;
        const ep1 =
          w1.from.kind === 'junction' && w1.from.junctionId === j.id ? w1.to : w1.from;
        const ep2 =
          w2.from.kind === 'junction' && w2.from.junctionId === j.id ? w2.to : w2.from;
        const withoutPair = wires.filter((w) => w.id !== w1.id && w.id !== w2.id);
        if (!areDiyEndpointsEqual(ep1, ep2) && !hasDiyWireBetween(withoutPair, ep1, ep2)) {
          withoutPair.push({ id: w1.id, from: { ...ep1 }, to: { ...ep2 } });
        }
        wires = withoutPair;
        junctions = junctions.filter((item) => item.id !== j.id);
        changed = true;
        break;
      }
    }
  }

  return {
    ...state,
    wires,
    junctions,
  };
}

/**
 * Deletes a placed component, removes all wires attached to its pins, and prunes
 * any resulting dangling junctions without breaking other connected branches.
 */
export function deleteDiyComponentFromState(
  state: DiyCircuitState,
  componentId: string,
): DiyCircuitState {
  const nextComponents = state.components.filter((c) => c.id !== componentId);
  const nextWires = state.wires.filter(
    (w) =>
      !(w.from.kind === 'pin' && w.from.componentId === componentId) &&
      !(w.to.kind === 'pin' && w.to.componentId === componentId),
  );
  return pruneDanglingJunctions({
    ...state,
    starterId: 'custom',
    components: nextComponents,
    wires: nextWires,
  });
}

/**
 * Deletes a wire and prunes any dangling/redundant junctions without breaking
 * other connected branches.
 */
export function deleteDiyWireFromState(
  state: DiyCircuitState,
  wireId: string,
): DiyCircuitState {
  const nextWires = state.wires.filter((w) => w.id !== wireId);
  return pruneDanglingJunctions({
    ...state,
    starterId: 'custom',
    wires: nextWires,
  });
}

/**
 * Routes a clean 90-degree orthogonal polyline between two points, respecting pin exit directions
 * so wires never double back through component bodies.
 */
export function routeOrthogonalWire(
  from: Point2D,
  to: Point2D,
  fromDir?: Point2D,
  toDir?: Point2D,
): Point2D[] {
  if (Math.abs(from.x - to.x) < 1 && Math.abs(from.y - to.y) < 1) {
    return [from, to];
  }
  if (Math.abs(from.x - to.x) < 1 || Math.abs(from.y - to.y) < 1) {
    return [from, to];
  }

  const pts: Point2D[] = [from];
  const fdx = fromDir?.x ?? 0;
  const fdy = fromDir?.y ?? 0;
  const tdx = toDir?.x ?? 0;
  const tdy = toDir?.y ?? 0;

  // Prefer horizontal-first if starting horizontally (or target enters vertically)
  const preferHorizontalFirst =
    Math.abs(fdx) > Math.abs(fdy)
      ? true
      : Math.abs(fdy) > Math.abs(fdx)
        ? false
        : Math.abs(tdy) > Math.abs(tdx);

  const bendA: Point2D = preferHorizontalFirst
    ? { x: to.x, y: from.y }
    : { x: from.x, y: to.y };

  // Avoid immediately reversing into a pin's body if a simple 1-bend would go backwards
  const goesBackwards =
    (fdx !== 0 && Math.sign(bendA.x - from.x) === -Math.sign(fdx)) ||
    (fdy !== 0 && Math.sign(bendA.y - from.y) === -Math.sign(fdy));

  if (goesBackwards) {
    const stubX = from.x + fdx * DIY_GRID_SIZE;
    const stubY = from.y + fdy * DIY_GRID_SIZE;
    const stub: Point2D = { x: stubX, y: stubY };
    pts.push(stub);
    if (Math.abs(fdx) > 0) {
      pts.push({ x: stubX, y: to.y });
    } else {
      pts.push({ x: to.x, y: stubY });
    }
  } else {
    pts.push(bendA);
  }

  pts.push(to);

  // Deduplicate consecutive identical points
  const deduped: Point2D[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const prev = deduped[deduped.length - 1];
    if (Math.abs(pts[i].x - prev.x) > 0.5 || Math.abs(pts[i].y - prev.y) > 0.5) {
      deduped.push(pts[i]);
    }
  }
  return deduped;
}

export function getDefaultParamsForType(type: ComponentType): DiyComponentParams {
  switch (type) {
    case 'ground':
      return {};
    case 'dc_source':
      return { voltage: 5, enabled: true };
    case 'ac_source':
      return { waveform: 'sine', amplitude: 5, frequency: 50, enabled: true };
    case 'resistor':
      return { resistance: 1000, ratedPower: DEFAULT_RESISTOR_RATED_POWER };
    case 'potentiometer':
      return {
        resistance: 10000,
        position: 0.5,
        ratedPower: DEFAULT_POTENTIOMETER_RATED_POWER,
      };
    case 'capacitor':
      return { capacitance: 100e-6, enabled: true };
    case 'inductor':
      return { inductance: 10e-3 };
    case 'switch':
      return { closed: true };
    case 'diode':
      return { vf: DEFAULT_DIODE_VF };
    case 'zener':
      return { vf: DEFAULT_ZENER_VF, vz: DEFAULT_ZENER_VZ };
    case 'led':
      return { vf: DEFAULT_LED_VF, maxCurrent: DEFAULT_LED_MAX_CURRENT, color: 'red' };
    case 'opamp':
      return { vSatPos: DEFAULT_OPAMP_VSAT_POS, vSatNeg: DEFAULT_OPAMP_VSAT_NEG };
    case 'transformer':
      return { turnsRatio: 0.5 };
    case 'relay':
      return {};
    case 'dc_motor':
      return {};
    case 'npn_bjt':
      return { beta: 100, vaf: 100, maxPower: 0.625 };
    case 'nmos':
      return { vth: 2.0, kp: 0.02, lambda: 0.02, maxPower: 1.0 };
  }
}

export function nextDiyComponentId(
  type: ComponentType,
  existing: readonly DiyPlacedComponent[],
): string {
  const prefix = DIY_COMPONENT_PREFIX[type];
  const used = new Set(existing.map((c) => c.id));
  let idx = 1;
  while (used.has(`${prefix}${idx}`)) {
    idx += 1;
  }
  return `${prefix}${idx}`;
}

export function nextDiyWireId(existing: readonly DiyWire[]): string {
  const used = new Set(existing.map((w) => w.id));
  let idx = 1;
  while (used.has(`W${idx}`)) {
    idx += 1;
  }
  return `W${idx}`;
}

export function nextDiyJunctionId(existing: readonly DiyJunction[]): string {
  const used = new Set(existing.map((j) => j.id));
  let idx = 1;
  while (used.has(`J${idx}`)) {
    idx += 1;
  }
  return `J${idx}`;
}

export function createDiyComponent(
  type: ComponentType,
  x: number,
  y: number,
  existing: readonly DiyPlacedComponent[],
  rotation: DiyRotation = 0,
): DiyPlacedComponent {
  const clamped = clampDiyCoords(x, y);
  return {
    id: nextDiyComponentId(type, existing),
    type,
    x: clamped.x,
    y: clamped.y,
    rotation,
    params: getDefaultParamsForType(type),
  };
}

function formatOhmsCompact(ohms: number): string {
  if (ohms >= 1e6) return `${Number((ohms / 1e6).toFixed(2))}MΩ`;
  if (ohms >= 1e3) return `${Number((ohms / 1e3).toFixed(2))}kΩ`;
  return `${Number(ohms.toFixed(ohms < 10 ? 1 : 0))}Ω`;
}

function formatCapCompact(farads: number): string {
  if (farads >= 1e-3) return `${Number((farads * 1e3).toFixed(1))}mF`;
  if (farads >= 1e-6) return `${Number((farads * 1e6).toFixed(1))}µF`;
  if (farads >= 1e-9) return `${Number((farads * 1e9).toFixed(1))}nF`;
  return `${Number((farads * 1e12).toFixed(0))}pF`;
}

function formatIndCompact(henries: number): string {
  if (henries >= 1) return `${Number(henries.toFixed(2))}H`;
  if (henries >= 1e-3) return `${Number((henries * 1e3).toFixed(1))}mH`;
  return `${Number((henries * 1e6).toFixed(0))}µH`;
}

/**
 * Deterministic Union-Find netlist compiler for DIY Sandbox circuits.
 * Merges every valid wire binding (`pin <-> pin`, `pin <-> junction`, `junction <-> junction`)
 * and all Ground references into canonical electrical nets.
 */
export function compileDiyNetlist(diy: DiyCircuitState): DiyCompiledNetlist {
  const parent = new Map<string, string>();
  const allNodes: string[] = [];
  const registered = new Set<string>();

  const register = (id: string) => {
    if (!registered.has(id)) {
      registered.add(id);
      allNodes.push(id);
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

  // Deterministic tie-breaking: always attach lexicographically larger root under smaller root
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra === rb) return;
    if (ra < rb) {
      parent.set(rb, ra);
    } else {
      parent.set(ra, rb);
    }
  };

  // 1. Register all pins of placed components and collect ground seeds
  const groundSeeds: string[] = [];
  for (const placed of diy.components) {
    for (const pin of DIY_LOCAL_PINS[placed.type]) {
      const nodeId = `${placed.id}.${pin.pinId}`;
      register(nodeId);
      if (placed.type === 'ground') {
        groundSeeds.push(nodeId);
      }
    }
  }

  // 2. Validate wires (only wires whose both endpoints exist in components/junctions)
  const validWires: DiyWire[] = [];
  const referencedJunctionIds = new Set<string>();
  for (const w of diy.wires) {
    if (areDiyEndpointsEqual(w.from, w.to)) continue;
    if (
      !isValidDiyEndpoint(w.from, diy.components, diy.junctions) ||
      !isValidDiyEndpoint(w.to, diy.components, diy.junctions)
    ) {
      continue;
    }
    validWires.push(w);
    if (w.from.kind === 'junction') referencedJunctionIds.add(w.from.junctionId);
    if (w.to.kind === 'junction') referencedJunctionIds.add(w.to.junctionId);
  }

  // 3. Register active junctions (exclude zero-degree orphan junctions so they never cause floating faults)
  const activeJunctions = diy.junctions.filter((j) => referencedJunctionIds.has(j.id));
  for (const j of activeJunctions) {
    register(`J_${j.id}`);
  }

  // 4. Union every valid wire binding (pin<->pin, pin<->junction, junction<->junction)
  for (const w of validWires) {
    union(getDiyEndpointNodeId(w.from), getDiyEndpointNodeId(w.to));
  }

  // 5. Union all ground symbols into a single canonical GND net
  const hasGround = groundSeeds.length > 0;
  let groundRoot: string | undefined;
  if (hasGround) {
    for (let i = 1; i < groundSeeds.length; i++) {
      union(groundSeeds[0], groundSeeds[i]);
    }
    groundRoot = find(groundSeeds[0]);
  }

  // 6. Build deterministic nodeToNet and netMembers tables
  const nodeToNet = new Map<string, string>();
  const netMembers = new Map<string, string[]>();
  for (const nodeId of allNodes) {
    const root = find(nodeId);
    const canonicalNet = hasGround && root === groundRoot ? 'GND' : root;
    nodeToNet.set(nodeId, canonicalNet);
    let members = netMembers.get(canonicalNet);
    if (!members) {
      members = [];
      netMembers.set(canonicalNet, members);
    }
    members.push(nodeId);
  }

  return {
    nodeToNet,
    netMembers,
    validWires,
    activeJunctions,
    hasGround,
  };
}

/**
 * Auto-assigns meaningful CH1/CH2 scope probes on Blank Canvas builds (or when a
 * probed component is deleted) while preserving any valid user-assigned probes.
 */
export function inferDiyAutoProbes(
  diy: DiyCircuitState,
  currentCh1: ScopeProbeDef,
  currentCh2: ScopeProbeDef,
): { ch1Probe: ScopeProbeDef; ch2Probe: ScopeProbeDef; changed: boolean } {
  const netlist = compileDiyNetlist(diy);
  const wiredNodeIds = new Set<string>();
  for (const w of netlist.validWires) {
    wiredNodeIds.add(getDiyEndpointNodeId(w.from));
    wiredNodeIds.add(getDiyEndpointNodeId(w.to));
  }

  const isProbeUsable = (probe: ScopeProbeDef): boolean => {
    if (probe.posNode === 'gnd') {
      return !probe.label.includes('Unassigned');
    }
    return netlist.nodeToNet.has(probe.posNode);
  };

  let nextCh1 = currentCh1;
  let nextCh2 = currentCh2;

  const ch1NeedsAuto = !isProbeUsable(currentCh1);
  if (ch1NeedsAuto) {
    const sourceComp = diy.components.find(
      (c) =>
        (c.type === 'dc_source' || c.type === 'ac_source') &&
        wiredNodeIds.has(`${c.id}.pos`) &&
        netlist.nodeToNet.get(`${c.id}.pos`) !== 'GND',
    );
    if (sourceComp) {
      nextCh1 = { label: `${sourceComp.id}+`, posNode: `${sourceComp.id}.pos` };
    } else {
      const anyWired = Array.from(wiredNodeIds).find(
        (id) => !id.startsWith('J_') && netlist.nodeToNet.get(id) !== 'GND',
      );
      nextCh1 = anyWired
        ? { label: anyWired, posNode: anyWired }
        : { label: 'CH1 (Unassigned)', posNode: 'gnd' };
    }
  }

  const ch1Net = netlist.nodeToNet.get(nextCh1.posNode);
  const ch2NeedsAuto = !isProbeUsable(currentCh2);
  if (ch2NeedsAuto) {
    const candidateSpecs: Array<{
      type: ComponentType;
      pinId: string;
      suffix: string;
    }> = [
      { type: 'led', pinId: 'anode', suffix: 'A' },
      { type: 'zener', pinId: 'cathode', suffix: 'K' },
      { type: 'opamp', pinId: 'out', suffix: 'OUT' },
      { type: 'potentiometer', pinId: 'wiper', suffix: 'W' },
      { type: 'diode', pinId: 'cathode', suffix: 'K' },
      { type: 'capacitor', pinId: 'a', suffix: '+' },
      { type: 'resistor', pinId: 'b', suffix: 'B' },
      { type: 'inductor', pinId: 'b', suffix: '2' },
      { type: 'dc_motor', pinId: 'pos', suffix: '+' },
      { type: 'transformer', pinId: 's1', suffix: 'S1' },
      { type: 'relay', pinId: 'common', suffix: 'COM' },
      { type: 'npn_bjt', pinId: 'collector', suffix: 'C' },
      { type: 'nmos', pinId: 'drain', suffix: 'D' },
    ];

    let found: ScopeProbeDef | null = null;
    for (const spec of candidateSpecs) {
      const match = diy.components.find((c) => {
        if (c.type !== spec.type) return false;
        const nodeId = `${c.id}.${spec.pinId}`;
        if (!wiredNodeIds.has(nodeId)) return false;
        const net = netlist.nodeToNet.get(nodeId);
        return net !== undefined && net !== 'GND' && net !== ch1Net;
      });
      if (match) {
        found = { label: `${match.id}.${spec.suffix}`, posNode: `${match.id}.${spec.pinId}` };
        break;
      }
    }

    if (!found) {
      const anyOther = Array.from(wiredNodeIds).find((id) => {
        if (id.startsWith('J_')) return false;
        const net = netlist.nodeToNet.get(id);
        return net !== undefined && net !== 'GND' && net !== ch1Net;
      });
      if (anyOther) {
        found = { label: anyOther, posNode: anyOther };
      }
    }

    nextCh2 = found ?? { label: 'CH2 (Unassigned)', posNode: 'gnd' };
  }

  const changed =
    nextCh1.posNode !== currentCh1.posNode ||
    nextCh1.label !== currentCh1.label ||
    nextCh2.posNode !== currentCh2.posNode ||
    nextCh2.label !== currentCh2.label;

  return { ch1Probe: nextCh1, ch2Probe: nextCh2, changed };
}

/**
 * Compiles a visual DIY Sandbox circuit into a pure MNA-ready engine `Circuit`.
 */
export function compileDiyCircuit(diy: DiyCircuitState): Circuit {
  const netlist = compileDiyNetlist(diy);
  const components: CircuitComponent[] = [];
  const nodes: CircuitNode[] = [];

  for (const placed of diy.components) {
    const p = placed.params;
    const id = placed.id;

    // Register descriptive node metadata for every pin
    for (const pin of DIY_LOCAL_PINS[placed.type]) {
      nodes.push({
        id: `${id}.${pin.pinId}`,
        label: placed.type === 'ground' ? 'GND' : `${id}.${pin.label}`,
        isGround: placed.type === 'ground',
      });
    }

    switch (placed.type) {
      case 'ground':
        components.push({
          id,
          type: 'ground',
          label: id,
          terminals: { gnd: `${id}.gnd` },
        });
        break;
      case 'dc_source':
        components.push({
          id,
          type: 'dc_source',
          label: `${id} (${(p.voltage ?? 5).toFixed(1)}V)`,
          terminals: { pos: `${id}.pos`, neg: `${id}.neg` },
          voltage: p.voltage ?? 5,
          enabled: p.enabled !== false,
        });
        break;
      case 'ac_source':
        components.push({
          id,
          type: 'ac_source',
          label: `${id} (${p.frequency ?? 50}Hz)`,
          terminals: { pos: `${id}.pos`, neg: `${id}.neg` },
          waveform: p.waveform ?? 'sine',
          amplitude: p.amplitude ?? 5,
          frequency: p.frequency ?? 50,
          enabled: p.enabled !== false,
        });
        break;
      case 'resistor': {
        const r = Math.max(p.resistance ?? 1000, 1);
        components.push({
          id,
          type: 'resistor',
          label: `${id} (${formatOhmsCompact(r)})`,
          terminals: { a: `${id}.a`, b: `${id}.b` },
          resistance: r,
          ratedPower: p.ratedPower ?? DEFAULT_RESISTOR_RATED_POWER,
        });
        break;
      }
      case 'potentiometer': {
        const r = Math.max(p.resistance ?? 10000, 10);
        const pos = Math.min(Math.max(p.position ?? 0.5, 0), 1);
        components.push({
          id,
          type: 'potentiometer',
          label: `${id} (${formatOhmsCompact(r)} · ${Math.round(pos * 100)}%)`,
          terminals: { a: `${id}.a`, wiper: `${id}.wiper`, b: `${id}.b` },
          resistance: r,
          position: pos,
          ratedPower: p.ratedPower ?? DEFAULT_POTENTIOMETER_RATED_POWER,
        });
        break;
      }
      case 'capacitor': {
        const c = Math.max(p.capacitance ?? 100e-6, 1e-12);
        if (p.enabled !== false) {
          components.push({
            id,
            type: 'capacitor',
            label: `${id} (${formatCapCompact(c)})`,
            terminals: { a: `${id}.a`, b: `${id}.b` },
            capacitance: c,
            initialVoltage: 0,
          });
        }
        break;
      }
      case 'inductor': {
        const l = Math.max(p.inductance ?? 10e-3, 1e-9);
        components.push({
          id,
          type: 'inductor',
          label: `${id} (${formatIndCompact(l)})`,
          terminals: { a: `${id}.a`, b: `${id}.b` },
          inductance: l,
          initialCurrent: 0,
        });
        break;
      }
      case 'switch':
        components.push({
          id,
          type: 'switch',
          label: `${id} (${p.closed !== false ? 'CLOSED' : 'OPEN'})`,
          terminals: { a: `${id}.a`, b: `${id}.b` },
          closed: p.closed !== false,
        });
        break;
      case 'diode':
        components.push({
          id,
          type: 'diode',
          label: `${id} (1N4007)`,
          terminals: { anode: `${id}.anode`, cathode: `${id}.cathode` },
          vf: p.vf ?? DEFAULT_DIODE_VF,
        });
        break;
      case 'zener': {
        const vz = Math.max(p.vz ?? DEFAULT_ZENER_VZ, 1.2);
        components.push({
          id,
          type: 'zener',
          label: `${id} (${vz.toFixed(1)}V)`,
          terminals: { anode: `${id}.anode`, cathode: `${id}.cathode` },
          vf: p.vf ?? DEFAULT_ZENER_VF,
          vz,
        });
        break;
      }
      case 'led':
        components.push({
          id,
          type: 'led',
          label: `${id} (LED)`,
          terminals: { anode: `${id}.anode`, cathode: `${id}.cathode` },
          vf: p.vf ?? DEFAULT_LED_VF,
          maxCurrent: p.maxCurrent ?? DEFAULT_LED_MAX_CURRENT,
          color: p.color ?? 'red',
        });
        break;
      case 'opamp':
        components.push({
          id,
          type: 'opamp',
          label: `${id} (LM741)`,
          terminals: {
            nonInverting: `${id}.nonInverting`,
            inverting: `${id}.inverting`,
            out: `${id}.out`,
          },
          openLoopGain: DEFAULT_OPAMP_AOL,
          vSatPos: p.vSatPos ?? DEFAULT_OPAMP_VSAT_POS,
          vSatNeg: p.vSatNeg ?? DEFAULT_OPAMP_VSAT_NEG,
        });
        break;
      case 'transformer': {
        const n = Math.min(Math.max(p.turnsRatio ?? 0.5, 0.1), 10);
        components.push({
          id,
          type: 'transformer',
          label: `${id} (n=${n.toFixed(2)})`,
          terminals: {
            p1: `${id}.p1`,
            p2: `${id}.p2`,
            s1: `${id}.s1`,
            s2: `${id}.s2`,
          },
          turnsRatio: n,
        });
        break;
      }
      case 'relay':
        components.push({
          id,
          type: 'relay',
          label: `${id} (SPDT)`,
          terminals: {
            coilA: `${id}.coilA`,
            coilB: `${id}.coilB`,
            common: `${id}.common`,
            nc: `${id}.nc`,
            no: `${id}.no`,
          },
          coilResistance: DEFAULT_RELAY_COIL_RESISTANCE,
          pullInCurrent: DEFAULT_RELAY_PULL_IN_CURRENT,
          dropOutCurrent: DEFAULT_RELAY_DROP_OUT_CURRENT,
        });
        break;
      case 'dc_motor':
        components.push({
          id,
          type: 'dc_motor',
          label: `${id} (Motor)`,
          terminals: { pos: `${id}.pos`, neg: `${id}.neg` },
          ra: DEFAULT_MOTOR_RA,
          la: DEFAULT_MOTOR_LA,
          ke: DEFAULT_MOTOR_KE,
          kt: DEFAULT_MOTOR_KT,
          inertia: DEFAULT_MOTOR_INERTIA,
          damping: DEFAULT_MOTOR_DAMPING,
          loadTorque: 0,
        });
        break;
      case 'npn_bjt':
        components.push({
          id,
          type: 'npn_bjt',
          label: `${id} (2N2222)`,
          terminals: {
            collector: `${id}.collector`,
            base: `${id}.base`,
            emitter: `${id}.emitter`,
          },
          beta: p.beta ?? 100,
          vaf: p.vaf ?? 100,
          maxPower: p.maxPower ?? 0.625,
        });
        break;
      case 'nmos':
        components.push({
          id,
          type: 'nmos',
          label: `${id} (2N7000)`,
          terminals: {
            drain: `${id}.drain`,
            gate: `${id}.gate`,
            source: `${id}.source`,
          },
          vth: p.vth ?? 2.0,
          kp: p.kp ?? 0.02,
          lambda: p.lambda ?? 0.02,
          maxPower: p.maxPower ?? 1.0,
        });
        break;
    }
  }

  for (const j of netlist.activeJunctions) {
    nodes.push({ id: `J_${j.id}`, label: `Node ${j.id}` });
  }

  const wires: Wire[] = netlist.validWires.map((w) => ({
    id: w.id,
    from: getDiyEndpointNodeId(w.from),
    to: getDiyEndpointNodeId(w.to),
  }));

  return {
    id: DIY_PRESET_ID,
    name: 'DIY Circuit Sandbox',
    nodes,
    components,
    wires,
  };
}

/**
 * Compiles a visual DIY Sandbox circuit for display (keeps bypassed capacitors visible).
 */
export function compileDiyDisplayCircuit(diy: DiyCircuitState): Circuit {
  const base = compileDiyCircuit({
    ...diy,
    components: diy.components.map((c) =>
      c.type === 'capacitor' ? { ...c, params: { ...c.params, enabled: true } } : c,
    ),
  });
  return base;
}

export interface DiyStarterDefinition {
  id: DiyStarterId;
  label: string;
  description: string;
  createState: () => DiyCircuitState;
}

export const DIY_STARTERS: readonly DiyStarterDefinition[] = [
  {
    id: 'blank',
    label: 'Blank Canvas',
    description: 'Start from an empty dark-studio grid and wire any custom circuit.',
    createState: () => ({
      starterId: 'blank',
      components: [],
      wires: [],
      junctions: [],
      ch1Probe: { label: 'CH1 (Unassigned)', posNode: 'gnd' },
      ch2Probe: { label: 'CH2 (Unassigned)', posNode: 'gnd' },
    }),
  },
  {
    id: 'led-5v',
    label: '5V LED Starter',
    description: '5 V DC supply driving a 220 Ω current-limiting resistor and red LED (13.6 mA).',
    createState: () => ({
      starterId: 'led-5v',
      components: [
        { id: 'V1', type: 'dc_source', x: 260, y: 260, rotation: 0, params: { voltage: 5, enabled: true } },
        { id: 'R1', type: 'resistor', x: 460, y: 180, rotation: 0, params: { resistance: 220, ratedPower: 0.25 } },
        { id: 'LED1', type: 'led', x: 640, y: 260, rotation: 90, params: { vf: 2.0, maxCurrent: 0.02, color: 'red' } },
        { id: 'GND1', type: 'ground', x: 460, y: 400, rotation: 0, params: {} },
      ],
      junctions: [{ id: 'J1', x: 460, y: 340 }],
      wires: [
        { id: 'W1', from: { kind: 'pin', componentId: 'V1', pinId: 'pos' }, to: { kind: 'pin', componentId: 'R1', pinId: 'a' } },
        { id: 'W2', from: { kind: 'pin', componentId: 'R1', pinId: 'b' }, to: { kind: 'pin', componentId: 'LED1', pinId: 'anode' } },
        { id: 'W3', from: { kind: 'pin', componentId: 'LED1', pinId: 'cathode' }, to: { kind: 'junction', junctionId: 'J1' } },
        { id: 'W4', from: { kind: 'pin', componentId: 'V1', pinId: 'neg' }, to: { kind: 'junction', junctionId: 'J1' } },
        { id: 'W5', from: { kind: 'junction', junctionId: 'J1' }, to: { kind: 'pin', componentId: 'GND1', pinId: 'gnd' } },
      ],
      ch1Probe: { label: 'V1+', posNode: 'V1.pos' },
      ch2Probe: { label: 'LED1.A', posNode: 'LED1.anode' },
    }),
  },
  {
    id: 'zener-5v1',
    label: 'Zener Regulator Starter',
    description: '12 V DC rail regulated cleanly to 5.1 V by a reverse-biased Zener diode and 1 kΩ load.',
    createState: () => ({
      starterId: 'zener-5v1',
      components: [
        { id: 'V1', type: 'dc_source', x: 200, y: 260, rotation: 0, params: { voltage: 12, enabled: true } },
        { id: 'R1', type: 'resistor', x: 380, y: 180, rotation: 0, params: { resistance: 220, ratedPower: 0.25 } },
        { id: 'Z1', type: 'zener', x: 540, y: 260, rotation: 270, params: { vf: 0.7, vz: 5.1 } },
        { id: 'R2', type: 'resistor', x: 720, y: 260, rotation: 90, params: { resistance: 1000, ratedPower: 0.25 } },
        { id: 'GND1', type: 'ground', x: 540, y: 400, rotation: 0, params: {} },
      ],
      junctions: [
        { id: 'J1', x: 540, y: 180 },
        { id: 'J2', x: 540, y: 340 },
      ],
      wires: [
        { id: 'W1', from: { kind: 'pin', componentId: 'V1', pinId: 'pos' }, to: { kind: 'pin', componentId: 'R1', pinId: 'a' } },
        { id: 'W2', from: { kind: 'pin', componentId: 'R1', pinId: 'b' }, to: { kind: 'junction', junctionId: 'J1' } },
        { id: 'W3', from: { kind: 'junction', junctionId: 'J1' }, to: { kind: 'pin', componentId: 'Z1', pinId: 'cathode' } },
        { id: 'W4', from: { kind: 'junction', junctionId: 'J1' }, to: { kind: 'pin', componentId: 'R2', pinId: 'a' } },
        { id: 'W5', from: { kind: 'pin', componentId: 'Z1', pinId: 'anode' }, to: { kind: 'junction', junctionId: 'J2' } },
        { id: 'W6', from: { kind: 'pin', componentId: 'R2', pinId: 'b' }, to: { kind: 'junction', junctionId: 'J2' } },
        { id: 'W7', from: { kind: 'pin', componentId: 'V1', pinId: 'neg' }, to: { kind: 'junction', junctionId: 'J2' } },
        { id: 'W8', from: { kind: 'junction', junctionId: 'J2' }, to: { kind: 'pin', componentId: 'GND1', pinId: 'gnd' } },
      ],
      ch1Probe: { label: 'V1+ (12V)', posNode: 'V1.pos' },
      ch2Probe: { label: 'Vreg (Z1.K)', posNode: 'Z1.cathode' },
    }),
  },
  {
    id: 'bjt-switch',
    label: 'BJT Switch Starter',
    description: '5 V NPN BJT (2N2222) low-side LED switch with 10 kΩ base drive and 220 Ω collector load.',
    createState: () => ({
      starterId: 'bjt-switch',
      components: [
        { id: 'V1', type: 'dc_source', x: 180, y: 280, rotation: 0, params: { voltage: 5, enabled: true } },
        { id: 'R1', type: 'resistor', x: 340, y: 280, rotation: 0, params: { resistance: 10000, ratedPower: 0.25 } },
        { id: 'R2', type: 'resistor', x: 360, y: 140, rotation: 0, params: { resistance: 220, ratedPower: 0.25 } },
        { id: 'LED1', type: 'led', x: 480, y: 180, rotation: 90, params: { vf: 2.0, maxCurrent: 0.02, color: 'red' } },
        { id: 'Q1', type: 'npn_bjt', x: 460, y: 280, rotation: 0, params: { beta: 100, vaf: 100, maxPower: 0.625 } },
        { id: 'GND1', type: 'ground', x: 340, y: 420, rotation: 0, params: {} },
      ],
      junctions: [
        { id: 'J1', x: 260, y: 140 },
        { id: 'J2', x: 340, y: 380 },
      ],
      wires: [
        { id: 'W1', from: { kind: 'pin', componentId: 'V1', pinId: 'pos' }, to: { kind: 'junction', junctionId: 'J1' } },
        { id: 'W2', from: { kind: 'junction', junctionId: 'J1' }, to: { kind: 'pin', componentId: 'R2', pinId: 'a' } },
        { id: 'W3', from: { kind: 'junction', junctionId: 'J1' }, to: { kind: 'pin', componentId: 'R1', pinId: 'a' } },
        { id: 'W4', from: { kind: 'pin', componentId: 'R2', pinId: 'b' }, to: { kind: 'pin', componentId: 'LED1', pinId: 'anode' } },
        { id: 'W5', from: { kind: 'pin', componentId: 'LED1', pinId: 'cathode' }, to: { kind: 'pin', componentId: 'Q1', pinId: 'collector' } },
        { id: 'W6', from: { kind: 'pin', componentId: 'R1', pinId: 'b' }, to: { kind: 'pin', componentId: 'Q1', pinId: 'base' } },
        { id: 'W7', from: { kind: 'pin', componentId: 'Q1', pinId: 'emitter' }, to: { kind: 'junction', junctionId: 'J2' } },
        { id: 'W8', from: { kind: 'pin', componentId: 'V1', pinId: 'neg' }, to: { kind: 'junction', junctionId: 'J2' } },
        { id: 'W9', from: { kind: 'junction', junctionId: 'J2' }, to: { kind: 'pin', componentId: 'GND1', pinId: 'gnd' } },
      ],
      ch1Probe: { label: 'Base (Q1.B)', posNode: 'Q1.base' },
      ch2Probe: { label: 'Collector (Q1.C)', posNode: 'Q1.collector' },
    }),
  },
];

export function getDiyStarterState(id: DiyStarterId): DiyCircuitState {
  const starter = DIY_STARTERS.find((s) => s.id === id) ?? DIY_STARTERS[1];
  return starter.createState();
}

export const DIY_SANDBOX_PRESET: LabPreset = {
  id: DIY_PRESET_ID,
  code: 'DIY Sandbox',
  name: 'DIY Circuit Sandbox (Build Your Own)',
  shortName: 'DIY Sandbox (Build Your Own)',
  description:
    'Interactive dark-studio circuit builder. Place any of the 17 essential electronic & electrical components (including NPN BJT & N-MOSFET) onto the 20 px grid, route orthogonal wires, probe live DSO & DC I–V curves, inspect in 3D Bench, and share your custom circuit via URL.',
  objectives: [
    'Select components from the Parts drawer and click the canvas to place them snapped to the 20 px grid.',
    'Click any component terminal pin and click another pin (or wire) to route orthogonal wires; press R to rotate and Delete to remove.',
    'Click any placed component to live-tune resistance, capacitance, inductance, DC/AC source settings, potentiometer wiper %, or Zener Vz.',
    'Click any wire to inspect live voltage/current and attach CH1 or CH2 oscilloscope probes, or switch to 3D Bench to view your build in 3D.',
  ],
  formulas: [
    { label: 'Potentiometer Divider', expression: 'V_wiper = V_a · R2 / (R1 + R2)  where R1 = R·pos, R2 = R·(1 − pos)' },
    { label: 'Zener Series Resistor', expression: 'R_series = (V_in − V_z) / (I_load + I_z)' },
    { label: 'LED Current Limiter', expression: 'I_LED = (V_s − V_f) / R  (keep I_LED ≤ 20 mA)' },
  ],
  vivaQuestions: [
    {
      question: 'Why does every circuit need at least one Ground (GND) reference symbol?',
      answer:
        'Modified Nodal Analysis solves node voltages relative to a 0 V reference node. Without a Ground symbol, all node potentials are mathematically undefined (floating).',
    },
    {
      question: 'How should a Zener diode be oriented to regulate a positive DC voltage rail?',
      answer:
        'Connect the Zener diode in reverse bias: cathode (banded end) to the positive regulated rail and anode to Ground. Once rail voltage exceeds Vz, the Zener shunts excess current to hold Vout ≈ Vz.',
    },
  ],
  theoryBullets: [
    'All 17 Parts drawer components (including NPN BJT and N-MOSFET) compile live into the VoltBench MNA transient solver every timestep.',
    'Wires glow warm amber/red for positive potentials, neutral slate at 0 V, and cool cyan/blue for negative voltages.',
    'Use Share Lab Link anytime to compress your entire custom DIY circuit, component values, wires, and scope probes into a shareable #lab= URL.',
  ],
  faultHint:
    'In DIY Sandbox mode, live safety diagnostics automatically detect floating nodes, shorted sources, overheated resistors/pots, LED overcurrent, and op-amp rail clipping.',
  usesPsu: false,
  usesFuncGen: false,
  defaultPsu: { voltage: 5.0, currentLimit: 1.0, enabled: true },
  defaultFuncGen: { waveform: 'sine', frequency: 50, amplitudeVpp: 10, enabled: true },
  defaultVoltsPerDiv: 5,
  defaultTimePerDiv: 0.005,
  ch1Probe: { label: 'V1+', posNode: 'V1.pos' },
  ch2Probe: { label: 'LED1.A', posNode: 'LED1.anode' },
  buildCircuit: () => compileDiyCircuit(getDiyStarterState('led-5v')),
};
