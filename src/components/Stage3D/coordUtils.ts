import * as THREE from 'three';
import {
  BB_BODY,
  BB_COLS,
  BB_COL_PITCH,
  BB_COL_START_X,
  BB_PLATE,
  BOT_ROWS,
  RAIL_Y,
  ROW_Y,
  TOP_ROWS,
  getRailHoleXPositions,
} from '../Stage2D/breadboardGeometry';
import type { Point2D } from '../Stage2D/breadboardGeometry';
import type { WireColor } from '../Stage2D/circuitLayouts';

/** Center of the 2D breadboard plate in SVG coordinates (px). */
export const BB_CENTER_2D_X = BB_PLATE.x + BB_PLATE.width / 2; // 560
export const BB_CENTER_2D_Y = BB_PLATE.y + BB_PLATE.height / 2; // 234

/** Scale factor mapping 2D breadboard SVG pixels into Three.js world units. */
export const BB_SCALE = 0.012;

/** Y height of the brushed aluminum base plate top surface. */
export const BB_PLATE_HEIGHT = 0.11;

/** Y thickness of the ABS breadboard body sitting atop the aluminum plate. */
export const BB_BODY_HEIGHT = 0.30;

/** Y height of the top surface of the breadboard where holes sit. */
export const BB_TOP_Y = BB_PLATE_HEIGHT + BB_BODY_HEIGHT; // 0.41

/** Dimensions of the aluminum base plate and ABS body in 3D world units. */
export const BB_PLATE_3D = {
  width: BB_PLATE.width * BB_SCALE,
  depth: BB_PLATE.height * BB_SCALE,
  height: BB_PLATE_HEIGHT,
} as const;

export const BB_BODY_3D = {
  width: BB_BODY.width * BB_SCALE,
  depth: BB_BODY.height * BB_SCALE,
  height: BB_BODY_HEIGHT,
} as const;

/** Maps a 2D breadboard SVG point into 3D world space on top of the breadboard. */
export function point2DTo3D(pt: Point2D, y = BB_TOP_Y): [number, number, number] {
  return [
    (pt.x - BB_CENTER_2D_X) * BB_SCALE,
    y,
    (pt.y - BB_CENTER_2D_Y) * BB_SCALE,
  ];
}

/** Returns a THREE.Vector3 for a 2D breadboard SVG point. */
export function point2DToVec3(pt: Point2D, y = BB_TOP_Y): THREE.Vector3 {
  return new THREE.Vector3(
    (pt.x - BB_CENTER_2D_X) * BB_SCALE,
    y,
    (pt.y - BB_CENTER_2D_Y) * BB_SCALE,
  );
}

/** Computes all 800 breadboard tie-point hole positions (600 main + 200 rail) in 3D coordinates. */
export function computeBreadboardHolePositions3D(): Array<[number, number, number]> {
  const positions: Array<[number, number, number]> = [];
  const allRows = [...TOP_ROWS, ...BOT_ROWS];

  for (const row of allRows) {
    const y2d = ROW_Y[row];
    for (let col = 1; col <= BB_COLS; col++) {
      const x2d = BB_COL_START_X + (col - 1) * BB_COL_PITCH;
      positions.push(point2DTo3D({ x: x2d, y: y2d }, BB_TOP_Y + 0.002));
    }
  }

  const railXs = getRailHoleXPositions();
  const railYs = [RAIL_Y.top_pos, RAIL_Y.top_neg, RAIL_Y.bot_pos, RAIL_Y.bot_neg];
  for (const y2d of railYs) {
    for (const x2d of railXs) {
      positions.push(point2DTo3D({ x: x2d, y: y2d }, BB_TOP_Y + 0.002));
    }
  }

  return positions;
}

/** Palette mapping logical breadboard wire colors to rich physical PVC insulation hex values. */
export const WIRE_COLOR_HEX: Record<WireColor, string> = {
  red: '#dc2626',
  black: '#1f2937',
  blue: '#2563eb',
  yellow: '#eab308',
  green: '#16a34a',
  orange: '#ea580c',
  cyan: '#06b6d4',
};

/**
 * Builds a smooth 3D arched jumper wire curve that emerges vertically from start hole,
 * arches gracefully across the breadboard, and plunges vertically into end hole.
 */
export function buildJumperCurve3D(
  p0: Point2D,
  p1: Point2D,
  p2: Point2D,
  p3: Point2D,
  isBenchLead: boolean,
  indexOffset: number,
): THREE.CatmullRomCurve3 {
  const start = point2DToVec3(p0, isBenchLead ? BB_PLATE_HEIGHT + 0.18 : BB_TOP_Y - 0.04);
  const end = point2DToVec3(p3, BB_TOP_Y - 0.04);
  const span = start.distanceTo(end);

  // Arch clearance scales with wire length and slight deterministic stagger to prevent overlap
  const stagger = (indexOffset % 5) * 0.045;
  const archHeight = isBenchLead
    ? 0.58 + stagger
    : Math.min(Math.max(0.26 + span * 0.14, 0.28), 0.92) + stagger;

  const ctrl1 = point2DToVec3(p1, BB_TOP_Y + archHeight);
  const ctrl2 = point2DToVec3(p2, BB_TOP_Y + archHeight);

  if (isBenchLead) {
    // Bench leads enter smoothly from the left edge of the aluminum base into the rail hole
    const entryRise = new THREE.Vector3(start.x + 0.25, BB_TOP_Y + archHeight * 0.72, start.z);
    const endLeadUp = new THREE.Vector3(end.x, BB_TOP_Y + 0.16, end.z);
    return new THREE.CatmullRomCurve3([start, entryRise, ctrl1, ctrl2, endLeadUp, end], false, 'centripetal', 0.45);
  }

  const startLeadUp = new THREE.Vector3(start.x, BB_TOP_Y + 0.14, start.z);
  const endLeadUp = new THREE.Vector3(end.x, BB_TOP_Y + 0.14, end.z);

  return new THREE.CatmullRomCurve3(
    [start, startLeadUp, ctrl1, ctrl2, endLeadUp, end],
    false,
    'centripetal',
    0.45,
  );
}
