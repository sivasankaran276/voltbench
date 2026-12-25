import {
  DIY_LOCAL_PINS,
  DIY_PRESET_ID,
  DIY_VIEWBOX,
  getDiyEndpointNodeId,
  getPinWorldPosition,
  resolveDiyEndpointPoint,
} from '../../data/diyCircuits';
import type { DiyCircuitState, DiyPlacedComponent, DiyWire } from '../../data/diyCircuits';
import type { ComponentType } from '../../engine';
import { BB_BODY, buildCurvedWireSegment } from '../Stage2D/breadboardGeometry';
import type { Point2D } from '../Stage2D/breadboardGeometry';
import type {
  BreadboardComponentKind,
  BreadboardComponentPlacement,
  BreadboardLayout,
  BreadboardWireDef,
  WireColor,
} from '../Stage2D/circuitLayouts';

const MAP_MARGIN_X = 76;
const MAP_MARGIN_Y = 48;

const TARGET_MIN_X = BB_BODY.x + MAP_MARGIN_X;
const TARGET_WIDTH = BB_BODY.width - MAP_MARGIN_X * 2;
const TARGET_MIN_Y = BB_BODY.y + MAP_MARGIN_Y;
const TARGET_HEIGHT = BB_BODY.height - MAP_MARGIN_Y * 2;

/**
 * Maps a 2D DIY canvas point (0..1000, 0..560) smoothly into the active 3D breadboard area
 * so custom user circuits sit centered and well-proportioned on the dark-studio 3D bench.
 */
export function mapDiyPointToBreadboard(pt: Point2D): Point2D {
  const nx = Math.min(Math.max(pt.x / DIY_VIEWBOX.width, 0.04), 0.96);
  const ny = Math.min(Math.max(pt.y / DIY_VIEWBOX.height, 0.06), 0.94);
  return {
    x: TARGET_MIN_X + nx * TARGET_WIDTH,
    y: TARGET_MIN_Y + ny * TARGET_HEIGHT,
  };
}

function mapComponentTypeToKind(type: ComponentType): BreadboardComponentKind {
  if (type === 'opamp') return 'dip8';
  return type;
}

const SIGNAL_WIRE_PALETTE: readonly WireColor[] = ['cyan', 'orange', 'green', 'blue', 'yellow'];

function pickDiyWireColor(
  wire: DiyWire,
  components: readonly DiyPlacedComponent[],
  index: number,
): WireColor {
  const checkEndpoint = (ep: DiyWire['from']): WireColor | null => {
    if (ep.kind !== 'pin') return null;
    const comp = components.find((c) => c.id === ep.componentId);
    if (!comp) return null;
    if (comp.type === 'ground') return 'black';
    if (comp.type === 'dc_source') return ep.pinId === 'pos' ? 'red' : 'black';
    if (comp.type === 'ac_source') return ep.pinId === 'pos' ? 'yellow' : 'black';
    return null;
  };
  return (
    checkEndpoint(wire.from) ??
    checkEndpoint(wire.to) ??
    SIGNAL_WIRE_PALETTE[index % SIGNAL_WIRE_PALETTE.length]
  );
}

/**
 * Dynamically converts a custom DIY Sandbox circuit into a 3D-ready `BreadboardLayout`
 * (component placements + arched 3D jumper wires) using normalized grid positions.
 */
export function buildDiyBreadboardLayout(diy: DiyCircuitState): BreadboardLayout {
  const components: BreadboardComponentPlacement[] = diy.components.map((comp) => {
    const center = mapDiyPointToBreadboard({ x: comp.x, y: comp.y });
    const pinDefs = DIY_LOCAL_PINS[comp.type];
    const pin0 = pinDefs[0] ? getPinWorldPosition(comp, pinDefs[0].pinId) : null;
    const pin1 = pinDefs[1] ? getPinWorldPosition(comp, pinDefs[1].pinId) : null;
    const pin2 = pinDefs[2] ? getPinWorldPosition(comp, pinDefs[2].pinId) : null;
    const p1 = pin0
      ? mapDiyPointToBreadboard({ x: pin0.x, y: pin0.y })
      : { x: center.x - 24, y: center.y };
    const p2 = pin1
      ? mapDiyPointToBreadboard({ x: pin1.x, y: pin1.y })
      : { x: center.x + 24, y: center.y };
    const p3 = pin2
      ? mapDiyPointToBreadboard({ x: pin2.x, y: pin2.y })
      : undefined;

    return {
      componentId: comp.id,
      kind: mapComponentTypeToKind(comp.type),
      p1,
      p2,
      ...(p3 ? { p3 } : {}),
      center,
      partCode: comp.id,
    };
  });

  const wires: BreadboardWireDef[] = [];
  diy.wires.forEach((wire, idx) => {
    const fromRes = resolveDiyEndpointPoint(wire.from, diy.components, diy.junctions);
    const toRes = resolveDiyEndpointPoint(wire.to, diy.components, diy.junctions);
    if (!fromRes || !toRes) return;
    const p0 = mapDiyPointToBreadboard(fromRes.pos);
    const p3 = mapDiyPointToBreadboard(toRes.pos);
    const arch = 14 + (idx % 4) * 5;
    wires.push({
      id: wire.id,
      nodeId: getDiyEndpointNodeId(wire.from),
      color: pickDiyWireColor(wire, diy.components, idx),
      segment: buildCurvedWireSegment(p0, p3, arch),
    });
  });

  return {
    presetId: DIY_PRESET_ID,
    wires,
    components,
    nodes: [],
    hybridJunctions: [],
  };
}
