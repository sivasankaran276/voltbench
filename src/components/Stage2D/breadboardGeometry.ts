export interface Point2D {
  x: number;
  y: number;
}

export type MainRow = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I' | 'J';
export type PowerRail = 'top_pos' | 'top_neg' | 'bot_pos' | 'bot_neg';

export const BB_VIEWBOX = {
  width: 1120,
  height: 468,
} as const;

export const BB_PLATE = {
  x: 112,
  y: 34,
  width: 896,
  height: 400,
  rx: 12,
} as const;

export const BB_BODY = {
  x: 146,
  y: 52,
  width: 828,
  height: 364,
  rx: 6,
} as const;

export const BB_COLS = 60;
export const BB_COL_START_X = 192;
export const BB_COL_PITCH = 12.6; // 59 * 12.6 = 743.4 -> col 60 at x = 935.4

export const TOP_ROWS: readonly MainRow[] = ['J', 'I', 'H', 'G', 'F'];
export const BOT_ROWS: readonly MainRow[] = ['E', 'D', 'C', 'B', 'A'];

export const ROW_Y: Record<MainRow, number> = {
  J: 138,
  I: 156,
  H: 174,
  G: 192,
  F: 210,
  // Center DIP IC trench spans y = 219 .. 249 (gap = 48 px between F and E)
  E: 258,
  D: 276,
  C: 294,
  B: 312,
  A: 330,
};

export const RAIL_Y: Record<PowerRail, number> = {
  top_pos: 74,
  top_neg: 92,
  bot_pos: 376,
  bot_neg: 394,
};

/** Exact center coordinate of a main terminal tie-point hole (col 1..60, row A..J). */
export function holePos(row: MainRow, col: number): Point2D {
  const clampedCol = Math.min(Math.max(col, 1), BB_COLS);
  return {
    x: BB_COL_START_X + (clampedCol - 1) * BB_COL_PITCH,
    y: ROW_Y[row],
  };
}

/**
 * Computes all 50 hole column positions on a power rail (10 groups of 5 holes,
 * matching standard 60-column breadboard rail spacing).
 */
export function getRailHoleXPositions(): number[] {
  const xs: number[] = [];
  // 10 groups of 5 holes starting at col 2, with 1-column gaps between groups
  for (let group = 0; group < 10; group++) {
    const startCol = 2 + group * 6; // 2..6, 8..12, ..., 56..60 (skipping last col if >59)
    for (let k = 0; k < 5; k++) {
      const c = Math.min(startCol + k, BB_COLS);
      xs.push(BB_COL_START_X + (c - 1) * BB_COL_PITCH);
    }
  }
  return xs;
}

/** Exact coordinate of a power rail hole aligned near the given column (1..60). */
export function railPos(rail: PowerRail, col: number): Point2D {
  const clampedCol = Math.min(Math.max(col, 2), BB_COLS);
  return {
    x: BB_COL_START_X + (clampedCol - 1) * BB_COL_PITCH,
    y: RAIL_Y[rail],
  };
}

export interface CubicBezierSegment {
  p0: Point2D;
  p1: Point2D;
  p2: Point2D;
  p3: Point2D;
}

/**
 * Generates a natural arched cubic Bezier jumper wire between two points.
 * `bend` controls perpendicular arch curvature (in px).
 */
export function buildCurvedWireSegment(
  from: Point2D,
  to: Point2D,
  bend = -28,
): CubicBezierSegment {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = -dy / dist;
  const ny = dx / dist;

  return {
    p0: from,
    p1: {
      x: from.x + dx * 0.28 + nx * bend,
      y: from.y + dy * 0.28 + ny * bend,
    },
    p2: {
      x: from.x + dx * 0.72 + nx * bend,
      y: from.y + dy * 0.72 + ny * bend,
    },
    p3: to,
  };
}

export function cubicToSvgPath(seg: CubicBezierSegment): string {
  const f = (n: number) => n.toFixed(1);
  return `M ${f(seg.p0.x)} ${f(seg.p0.y)} C ${f(seg.p1.x)} ${f(seg.p1.y)}, ${f(seg.p2.x)} ${f(seg.p2.y)}, ${f(seg.p3.x)} ${f(seg.p3.y)}`;
}

/** Evaluates a cubic Bezier segment at parameter t in [0, 1]. */
export function evalCubicBezier(seg: CubicBezierSegment, t: number): Point2D {
  const u = 1 - t;
  const uu = u * u;
  const tt = t * t;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * seg.p0.x + 3 * uu * t * seg.p1.x + 3 * u * tt * seg.p2.x + ttt * seg.p3.x,
    y: uuu * seg.p0.y + 3 * uu * t * seg.p1.y + 3 * u * tt * seg.p2.y + ttt * seg.p3.y,
  };
}

/** Evaluates a polyline at normalized distance fraction t in [0, 1]. */
export function evalPolyline(points: readonly Point2D[], t: number): Point2D {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return points[0];

  let totalLen = 0;
  const segLens: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const l = Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
    segLens.push(l);
    totalLen += l;
  }
  if (totalLen <= 0) return points[0];

  const target = Math.min(Math.max(t, 0), 1) * totalLen;
  let accum = 0;
  for (let i = 0; i < segLens.length; i++) {
    const l = segLens[i];
    if (accum + l >= target || i === segLens.length - 1) {
      const localT = l > 0 ? (target - accum) / l : 0;
      return {
        x: points[i].x + (points[i + 1].x - points[i].x) * localT,
        y: points[i].y + (points[i + 1].y - points[i].y) * localT,
      };
    }
    accum += l;
  }
  return points[points.length - 1];
}

export function polylineToSvgPath(points: readonly Point2D[]): string {
  if (points.length === 0) return '';
  return points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
}
