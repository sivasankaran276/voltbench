import {
  buildCurvedWireSegment,
  holePos,
  railPos,
} from './breadboardGeometry';
import type { CubicBezierSegment, Point2D } from './breadboardGeometry';

export type WireColor = 'red' | 'black' | 'blue' | 'yellow' | 'green' | 'orange' | 'cyan';

export interface BreadboardWireDef {
  id: string;
  nodeId: string;
  color: WireColor;
  segment: CubicBezierSegment;
  /** Thick bench instrument cable entering from left equipment rack */
  isBenchLead?: boolean;
  /** Component whose branch current drives animated dots on this wire */
  currentSourceId?: string;
  /** +1 if positive branch current runs p0 -> p3, -1 if p3 -> p0 */
  currentSign?: 1 | -1;
  /** Optional dot count override along this wire */
  dotCount?: number;
}

export type BreadboardComponentKind =
  | 'resistor'
  | 'capacitor'
  | 'diode'
  | 'led'
  | 'dip8';

export interface BreadboardComponentPlacement {
  componentId: string;
  kind: BreadboardComponentKind;
  /** Start lead tie-point (a / anode / pin1 reference) */
  p1: Point2D;
  /** End lead tie-point (b / cathode / right-side anchor) */
  p2: Point2D;
  /** Center point for labels, selection rings, and quick-edit popover */
  center: Point2D;
  /** Optional silkscreen or part code (e.g. '1N4007', 'LM741') */
  partCode?: string;
  /** Optional label offset override relative to center */
  labelOffset?: Point2D;
  /** For DIP-8 ICs: starting breadboard column (4 cols wide across rows E & F) */
  dipStartCol?: number;
}

export interface NodeAnchorDef {
  nodeId: string;
  label: string;
  shortTag: string;
  pos: Point2D;
}

export interface BreadboardLayout {
  presetId: string;
  wires: BreadboardWireDef[];
  components: BreadboardComponentPlacement[];
  nodes: NodeAnchorDef[];
  /** Optional hybrid-mode extra glowing junction dots */
  hybridJunctions: Point2D[];
}

export interface SchematicWireDef {
  id: string;
  nodeId: string;
  points: Point2D[];
  currentSourceId?: string;
  currentSign?: 1 | -1;
  dotCount?: number;
}

export interface SchematicComponentPlacement {
  componentId: string;
  kind: 'ac_source' | 'dc_source' | 'resistor' | 'capacitor' | 'diode' | 'led' | 'opamp';
  p1: Point2D;
  p2: Point2D;
  /** Third terminal (e.g., op-amp output) */
  p3?: Point2D;
  center: Point2D;
  labelOffset?: Point2D;
  /** Orientation hint for symbol text placement */
  orientation?: 'horizontal' | 'vertical' | 'diagonal';
}

export interface SchematicGroundSymbol {
  pos: Point2D;
}

export interface SchematicLayout {
  presetId: string;
  viewBox: { width: number; height: number };
  wires: SchematicWireDef[];
  components: SchematicComponentPlacement[];
  nodes: NodeAnchorDef[];
  junctions: Point2D[];
  grounds: SchematicGroundSymbol[];
}

function midPoint(a: Point2D, b: Point2D): Point2D {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

// ============================================================================
// LAB 04: FULL-WAVE BRIDGE RECTIFIER WITH RC FILTER
// ============================================================================

function buildLab04BreadboardLayout(): BreadboardLayout {
  // Bridge diamond vertices centered cleanly in cols 13..25 across center trench
  const leftVtxTop = holePos('F', 13);
  const leftVtxBot = holePos('E', 13);
  const topVtx = holePos('J', 19);
  const botVtx = holePos('A', 19);
  const rightVtxTop = holePos('F', 25);
  const rightVtxBot = holePos('E', 25);

  // C1 electrolytic capacitor standing across col 33 (row H -> row C)
  const c1Pos = holePos('H', 33);
  const c1Neg = holePos('C', 33);

  // R1 axial load resistor across cols 38..46 on row G
  const r1Left = holePos('G', 38);
  const r1Right = holePos('G', 46);

  // Probed test points
  const tpAcA = holePos('J', 19);
  const tpAcB = holePos('A', 19);
  const tpGnd = holePos('E', 13);
  const tpOut = holePos('G', 47);

  // Bench instrument leads coming smoothly from left rack edge into power rails / input bus
  const benchAcPosStart: Point2D = { x: 0, y: 185 };
  const benchAcNegStart: Point2D = { x: 0, y: 215 };

  const wires: BreadboardWireDef[] = [
    // Left bench leads (AC+ Red -> top_pos col 4, AC- Black -> bot_neg col 4)
    {
      id: 'w-bench-ac-pos',
      nodeId: 'ac_a',
      color: 'red',
      isBenchLead: true,
      segment: {
        p0: benchAcPosStart,
        p1: { x: 58, y: 175 },
        p2: { x: 96, y: 74 },
        p3: railPos('top_pos', 4),
      },
      currentSourceId: 'V_AC',
      currentSign: 1,
      dotCount: 4,
    },
    {
      id: 'w-bench-ac-neg',
      nodeId: 'ac_b',
      color: 'black',
      isBenchLead: true,
      segment: {
        p0: benchAcNegStart,
        p1: { x: 64, y: 245 },
        p2: { x: 98, y: 394 },
        p3: railPos('bot_neg', 4),
      },
      currentSourceId: 'V_AC',
      currentSign: -1,
      dotCount: 4,
    },
    // AC+ jumper from top_pos rail (col 6) -> top diamond vertex (col 19 row J)
    {
      id: 'w-ac-pos-bridge',
      nodeId: 'ac_a',
      color: 'red',
      segment: buildCurvedWireSegment(railPos('top_pos', 6), holePos('I', 19), -26),
      currentSourceId: 'V_AC',
      currentSign: 1,
      dotCount: 3,
    },
    // AC- jumper from bot_neg rail (col 6) -> bottom diamond vertex (col 19 row A)
    {
      id: 'w-ac-neg-bridge',
      nodeId: 'ac_b',
      color: 'black',
      segment: buildCurvedWireSegment(railPos('bot_neg', 6), holePos('B', 19), 26),
      currentSourceId: 'V_AC',
      currentSign: -1,
      dotCount: 3,
    },
    // Left diamond vertex (GND) bridge across center trench + bus wire to bottom_pos rail
    {
      id: 'w-gnd-trench',
      nodeId: 'gnd',
      color: 'yellow',
      segment: buildCurvedWireSegment(leftVtxTop, leftVtxBot, -10),
      currentSourceId: 'D3',
      currentSign: -1,
      dotCount: 2,
    },
    {
      id: 'w-gnd-to-rail',
      nodeId: 'gnd',
      color: 'yellow',
      segment: buildCurvedWireSegment(holePos('D', 13), railPos('bot_pos', 14), 18),
      currentSourceId: 'R1',
      currentSign: -1,
      dotCount: 3,
    },
    // GND bottom rail jumper from col 14 -> col 33 (C1-) -> col 46 (R1-)
    {
      id: 'w-gnd-rail-c1',
      nodeId: 'gnd',
      color: 'yellow',
      segment: buildCurvedWireSegment(railPos('bot_pos', 33), holePos('B', 33), -16),
      currentSourceId: 'C1',
      currentSign: -1,
      dotCount: 2,
    },
    {
      id: 'w-gnd-rail-r1',
      nodeId: 'gnd',
      color: 'blue',
      segment: buildCurvedWireSegment(holePos('F', 46), railPos('bot_pos', 46), 18),
      currentSourceId: 'R1',
      currentSign: 1,
      dotCount: 3,
    },
    {
      id: 'w-gnd-rail-run',
      nodeId: 'gnd',
      color: 'yellow',
      segment: buildCurvedWireSegment(railPos('bot_pos', 46), railPos('bot_pos', 14), 12),
      currentSourceId: 'R1',
      currentSign: 1,
      dotCount: 5,
    },
    // Right diamond vertex (Vout) bridge across trench + blue wire to C1+ (col 33)
    {
      id: 'w-vout-trench',
      nodeId: 'v_out',
      color: 'blue',
      segment: buildCurvedWireSegment(rightVtxBot, rightVtxTop, 10),
      currentSourceId: 'D2',
      currentSign: 1,
      dotCount: 2,
    },
    {
      id: 'w-vout-to-c1',
      nodeId: 'v_out',
      color: 'blue',
      segment: buildCurvedWireSegment(holePos('G', 25), holePos('I', 33), -28),
      currentSourceId: 'R1',
      currentSign: 1,
      dotCount: 3,
    },
    // Vout jumper from C1+ (col 33) -> R1 left (col 38)
    {
      id: 'w-c1-to-r1',
      nodeId: 'v_out',
      color: 'blue',
      segment: buildCurvedWireSegment(holePos('I', 33), holePos('I', 38), -20),
      currentSourceId: 'R1',
      currentSign: 1,
      dotCount: 2,
    },
    // Vout tie from R1 input col 38 to top_neg rail -> TP2 tap at col 47
    {
      id: 'w-r1-to-tp2',
      nodeId: 'v_out',
      color: 'red',
      segment: buildCurvedWireSegment(holePos('J', 38), holePos('J', 47), -26),
      currentSourceId: 'R1',
      currentSign: 1,
      dotCount: 3,
    },
  ];

  const components: BreadboardComponentPlacement[] = [
    // D1: anode ac_a (topVtx) -> cathode v_out (rightVtxTop)
    {
      componentId: 'D1',
      kind: 'diode',
      p1: topVtx,
      p2: rightVtxTop,
      center: midPoint(topVtx, rightVtxTop),
      partCode: '1N4007',
      labelOffset: { x: 24, y: -22 },
    },
    // D2: anode ac_b (botVtx) -> cathode v_out (rightVtxBot)
    {
      componentId: 'D2',
      kind: 'diode',
      p1: botVtx,
      p2: rightVtxBot,
      center: midPoint(botVtx, rightVtxBot),
      partCode: '1N4007',
      labelOffset: { x: 24, y: 24 },
    },
    // D3: anode gnd (leftVtxTop) -> cathode ac_a (topVtx)
    {
      componentId: 'D3',
      kind: 'diode',
      p1: leftVtxTop,
      p2: topVtx,
      center: midPoint(leftVtxTop, topVtx),
      partCode: '1N4007',
      labelOffset: { x: -26, y: -22 },
    },
    // D4: anode gnd (leftVtxBot) -> cathode ac_b (botVtx)
    {
      componentId: 'D4',
      kind: 'diode',
      p1: leftVtxBot,
      p2: botVtx,
      center: midPoint(leftVtxBot, botVtx),
      partCode: '1N4007',
      labelOffset: { x: -26, y: 24 },
    },
    // C1: 100µF Electrolytic Capacitor
    {
      componentId: 'C1',
      kind: 'capacitor',
      p1: c1Pos,
      p2: c1Neg,
      center: midPoint(c1Pos, c1Neg),
      labelOffset: { x: 0, y: -56 },
    },
    // R1: Load Resistor
    {
      componentId: 'R1',
      kind: 'resistor',
      p1: r1Left,
      p2: r1Right,
      center: midPoint(r1Left, r1Right),
      labelOffset: { x: 0, y: -30 },
    },
  ];

  const nodes: NodeAnchorDef[] = [
    { nodeId: 'v_out', label: 'TP2 (Vout)', shortTag: 'TP2', pos: tpOut },
    { nodeId: 'ac_a', label: 'AC+ Input', shortTag: 'AC+', pos: tpAcA },
    { nodeId: 'ac_b', label: 'AC− Input', shortTag: 'AC−', pos: tpAcB },
    { nodeId: 'gnd', label: 'GND Reference', shortTag: 'GND', pos: tpGnd },
  ];

  return {
    presetId: 'lab04-bridge-rectifier',
    wires,
    components,
    nodes,
    hybridJunctions: [topVtx, botVtx, leftVtxTop, rightVtxTop, c1Pos, r1Left],
  };
}

function buildLab04SchematicLayout(): SchematicLayout {
  // Textbook Full-Wave Bridge Rectifier with RC Filter (viewBox 1000 x 440)
  const acTop: Point2D = { x: 130, y: 155 };
  const acBot: Point2D = { x: 130, y: 285 };

  const bTop: Point2D = { x: 390, y: 115 };
  const bBot: Point2D = { x: 390, y: 325 };
  const bLeft: Point2D = { x: 285, y: 220 };
  const bRight: Point2D = { x: 495, y: 220 };

  const cTop: Point2D = { x: 640, y: 145 };
  const cBot: Point2D = { x: 640, y: 315 };

  const rTop: Point2D = { x: 800, y: 145 };
  const rBot: Point2D = { x: 800, y: 315 };

  const gndY = 368;

  const wires: SchematicWireDef[] = [
    // AC+ to Top bridge vertex
    {
      id: 's-ac-top',
      nodeId: 'ac_a',
      points: [acTop, { x: 130, y: 115 }, bTop],
      currentSourceId: 'V_AC',
      currentSign: 1,
      dotCount: 4,
    },
    // AC- to Bottom bridge vertex
    {
      id: 's-ac-bot',
      nodeId: 'ac_b',
      points: [acBot, { x: 130, y: 325 }, bBot],
      currentSourceId: 'V_AC',
      currentSign: -1,
      dotCount: 4,
    },
    // Right bridge vertex (Vout) to C1 top
    {
      id: 's-vout-c1',
      nodeId: 'v_out',
      points: [bRight, { x: 545, y: 220 }, { x: 545, y: 145 }, cTop],
      currentSourceId: 'R1',
      currentSign: 1,
      dotCount: 4,
    },
    // Vout from C1 top to R1 top & TP2 stub
    {
      id: 's-vout-r1',
      nodeId: 'v_out',
      points: [cTop, rTop, { x: 880, y: 145 }],
      currentSourceId: 'R1',
      currentSign: 1,
      dotCount: 4,
    },
    // GND return from R1 bottom & C1 bottom to Left bridge vertex
    {
      id: 's-gnd-r1-c1',
      nodeId: 'gnd',
      points: [rBot, { x: 800, y: gndY }, { x: 640, y: gndY }],
      currentSourceId: 'R1',
      currentSign: 1,
      dotCount: 3,
    },
    {
      id: 's-gnd-c1-drop',
      nodeId: 'gnd',
      points: [cBot, { x: 640, y: gndY }],
      currentSourceId: 'C1',
      currentSign: 1,
      dotCount: 2,
    },
    {
      id: 's-gnd-return',
      nodeId: 'gnd',
      points: [{ x: 640, y: gndY }, { x: 240, y: gndY }, { x: 240, y: 220 }, bLeft],
      currentSourceId: 'R1',
      currentSign: 1,
      dotCount: 6,
    },
  ];

  const components: SchematicComponentPlacement[] = [
    {
      componentId: 'V_AC',
      kind: 'ac_source',
      p1: acTop,
      p2: acBot,
      center: midPoint(acTop, acBot),
      orientation: 'vertical',
      labelOffset: { x: -58, y: 0 },
    },
    // D1: ac_a (bTop) -> v_out (bRight)
    {
      componentId: 'D1',
      kind: 'diode',
      p1: bTop,
      p2: bRight,
      center: midPoint(bTop, bRight),
      orientation: 'diagonal',
      labelOffset: { x: 24, y: -18 },
    },
    // D2: ac_b (bBot) -> v_out (bRight)
    {
      componentId: 'D2',
      kind: 'diode',
      p1: bBot,
      p2: bRight,
      center: midPoint(bBot, bRight),
      orientation: 'diagonal',
      labelOffset: { x: 24, y: 20 },
    },
    // D3: gnd (bLeft) -> ac_a (bTop)
    {
      componentId: 'D3',
      kind: 'diode',
      p1: bLeft,
      p2: bTop,
      center: midPoint(bLeft, bTop),
      orientation: 'diagonal',
      labelOffset: { x: -24, y: -18 },
    },
    // D4: gnd (bLeft) -> ac_b (bBot)
    {
      componentId: 'D4',
      kind: 'diode',
      p1: bLeft,
      p2: bBot,
      center: midPoint(bLeft, bBot),
      orientation: 'diagonal',
      labelOffset: { x: -24, y: 20 },
    },
    // C1
    {
      componentId: 'C1',
      kind: 'capacitor',
      p1: cTop,
      p2: cBot,
      center: midPoint(cTop, cBot),
      orientation: 'vertical',
      labelOffset: { x: 36, y: 0 },
    },
    // R1
    {
      componentId: 'R1',
      kind: 'resistor',
      p1: rTop,
      p2: rBot,
      center: midPoint(rTop, rBot),
      orientation: 'vertical',
      labelOffset: { x: 34, y: 0 },
    },
  ];

  const nodes: NodeAnchorDef[] = [
    { nodeId: 'v_out', label: 'TP2 (Vout)', shortTag: 'TP2', pos: { x: 880, y: 145 } },
    { nodeId: 'ac_a', label: 'AC+ Input', shortTag: 'AC+', pos: { x: 220, y: 115 } },
    { nodeId: 'ac_b', label: 'AC− Input', shortTag: 'AC−', pos: { x: 220, y: 325 } },
    { nodeId: 'gnd', label: 'GND Reference', shortTag: 'GND', pos: { x: 520, y: gndY } },
  ];

  return {
    presetId: 'lab04-bridge-rectifier',
    viewBox: { width: 1000, height: 440 },
    wires,
    components,
    nodes,
    junctions: [bTop, bBot, bLeft, bRight, cTop, rTop, { x: 640, y: gndY }],
    grounds: [{ pos: { x: 640, y: gndY } }],
  };
}

// ============================================================================
// LAB 05: INVERTING OP-AMP AMPLIFIER & RAIL CLIPPING (LM741)
// ============================================================================

function buildLab05BreadboardLayout(): BreadboardLayout {
  const rinLeft = holePos('G', 10);
  const rinRight = holePos('G', 19);

  // DIP-8 LM741 straddling cols 25..28 across F (pins 8,7,6,5) and E (pins 1,2,3,4)
  // Pin 2 (inverting): col 26 row E -> tied to v_inv
  // Pin 3 (non-inverting): col 27 row E -> tied to GND
  // Pin 6 (output): col 27 row F -> tied to v_out
  // Pin 7 (+VCC): col 26 row F -> tied to v_rail
  const dipCenter = midPoint(holePos('F', 25), holePos('E', 28));

  const rfLeft = holePos('I', 24);
  const rfRight = holePos('I', 35);

  const rlLeft = holePos('G', 39);
  const rlRight = holePos('G', 48);

  const rBiasLeft = holePos('C', 45);
  const rBiasRight = holePos('C', 53);

  const wires: BreadboardWireDef[] = [
    // Bench PSU +VCC lead (Red) -> top_pos rail
    {
      id: 'w5-bench-vcc',
      nodeId: 'v_rail',
      color: 'red',
      isBenchLead: true,
      segment: {
        p0: { x: 0, y: 120 },
        p1: { x: 64, y: 112 },
        p2: { x: 95, y: 74 },
        p3: railPos('top_pos', 4),
      },
      currentSourceId: 'V_PSU',
      currentSign: 1,
      dotCount: 4,
    },
    // Bench GND lead (Black) -> bot_neg rail
    {
      id: 'w5-bench-gnd',
      nodeId: 'gnd',
      color: 'black',
      isBenchLead: true,
      segment: {
        p0: { x: 0, y: 315 },
        p1: { x: 64, y: 340 },
        p2: { x: 96, y: 394 },
        p3: railPos('bot_neg', 4),
      },
      currentSourceId: 'V_PSU',
      currentSign: -1,
      dotCount: 4,
    },
    // Function Gen Vin lead (Yellow) -> col 10 row H
    {
      id: 'w5-bench-vin',
      nodeId: 'v_in',
      color: 'yellow',
      isBenchLead: true,
      segment: {
        p0: { x: 0, y: 215 },
        p1: { x: 110, y: 225 },
        p2: { x: 190, y: 174 },
        p3: holePos('H', 10),
      },
      currentSourceId: 'Rin',
      currentSign: 1,
      dotCount: 4,
    },
    // Rin output (col 19 row F) -> LM741 Pin 2 inverting input (col 26 row D)
    {
      id: 'w5-rin-to-inv',
      nodeId: 'v_inv',
      color: 'orange',
      segment: buildCurvedWireSegment(holePos('F', 19), holePos('D', 26), 22),
      currentSourceId: 'Rin',
      currentSign: 1,
      dotCount: 3,
    },
    // v_inv up to Rf left (col 24 row I)
    {
      id: 'w5-inv-to-rf',
      nodeId: 'v_inv',
      color: 'orange',
      segment: buildCurvedWireSegment(holePos('H', 19), holePos('H', 24), -18),
      currentSourceId: 'Rf',
      currentSign: 1,
      dotCount: 2,
    },
    // LM741 Pin 3 non-inverting (col 27 row C) -> GND rail
    {
      id: 'w5-noninv-gnd',
      nodeId: 'gnd',
      color: 'black',
      segment: buildCurvedWireSegment(holePos('C', 27), railPos('bot_neg', 27), 12),
      dotCount: 2,
    },
    // LM741 Pin 7 +VCC (col 26 row H) -> top_pos rail
    {
      id: 'w5-ic-vcc',
      nodeId: 'v_rail',
      color: 'red',
      segment: buildCurvedWireSegment(railPos('top_pos', 26), holePos('H', 26), -14),
      currentSourceId: 'R_BIAS',
      currentSign: 1,
      dotCount: 2,
    },
    // LM741 Pin 6 Output (col 27 row G) -> Rf right (col 35 row H)
    {
      id: 'w5-out-to-rf',
      nodeId: 'v_out',
      color: 'cyan',
      segment: buildCurvedWireSegment(holePos('G', 27), holePos('H', 35), -20),
      currentSourceId: 'Rf',
      currentSign: -1,
      dotCount: 3,
    },
    // Output bus col 35 -> RL left col 39
    {
      id: 'w5-out-to-rl',
      nodeId: 'v_out',
      color: 'cyan',
      segment: buildCurvedWireSegment(holePos('H', 35), holePos('H', 39), -16),
      currentSourceId: 'RL',
      currentSign: 1,
      dotCount: 2,
    },
    // RL right (col 48 row F) -> GND rail
    {
      id: 'w5-rl-gnd',
      nodeId: 'gnd',
      color: 'black',
      segment: buildCurvedWireSegment(holePos('F', 48), railPos('bot_neg', 48), 18),
      currentSourceId: 'RL',
      currentSign: 1,
      dotCount: 3,
    },
    // R_BIAS: +VCC top rail (col 45) -> col 45 row B, col 53 row B -> GND rail
    {
      id: 'w5-bias-vcc',
      nodeId: 'v_rail',
      color: 'red',
      segment: buildCurvedWireSegment(railPos('top_pos', 45), holePos('D', 45), -18),
      currentSourceId: 'R_BIAS',
      currentSign: 1,
      dotCount: 3,
    },
    {
      id: 'w5-bias-gnd',
      nodeId: 'gnd',
      color: 'black',
      segment: buildCurvedWireSegment(holePos('B', 53), railPos('bot_neg', 53), 12),
      currentSourceId: 'R_BIAS',
      currentSign: 1,
      dotCount: 2,
    },
  ];

  const components: BreadboardComponentPlacement[] = [
    {
      componentId: 'Rin',
      kind: 'resistor',
      p1: rinLeft,
      p2: rinRight,
      center: midPoint(rinLeft, rinRight),
      labelOffset: { x: 0, y: -26 },
    },
    {
      componentId: 'Rf',
      kind: 'resistor',
      p1: rfLeft,
      p2: rfRight,
      center: midPoint(rfLeft, rfRight),
      labelOffset: { x: 0, y: -26 },
    },
    {
      componentId: 'U1',
      kind: 'dip8',
      p1: holePos('F', 25),
      p2: holePos('E', 28),
      center: dipCenter,
      partCode: 'LM741',
      dipStartCol: 25,
      labelOffset: { x: 0, y: 42 },
    },
    {
      componentId: 'RL',
      kind: 'resistor',
      p1: rlLeft,
      p2: rlRight,
      center: midPoint(rlLeft, rlRight),
      labelOffset: { x: 0, y: -26 },
    },
    {
      componentId: 'R_BIAS',
      kind: 'resistor',
      p1: rBiasLeft,
      p2: rBiasRight,
      center: midPoint(rBiasLeft, rBiasRight),
      labelOffset: { x: 0, y: 26 },
    },
  ];

  const nodes: NodeAnchorDef[] = [
    { nodeId: 'v_out', label: 'TP2 (Vout)', shortTag: 'TP2', pos: holePos('G', 39) },
    { nodeId: 'v_in', label: 'TP1 (Vin)', shortTag: 'TP1', pos: holePos('J', 10) },
    { nodeId: 'v_inv', label: 'Virtual GND', shortTag: 'V−', pos: holePos('J', 24) },
    { nodeId: 'v_rail', label: '+VCC Rail', shortTag: '+VCC', pos: railPos('top_pos', 36) },
    { nodeId: 'gnd', label: 'GND Reference', shortTag: 'GND', pos: railPos('bot_neg', 36) },
  ];

  return {
    presetId: 'lab05-opamp-clipper',
    wires,
    components,
    nodes,
    hybridJunctions: [holePos('G', 10), holePos('G', 19), holePos('G', 39), dipCenter],
  };
}

function buildLab05SchematicLayout(): SchematicLayout {
  const acTop: Point2D = { x: 110, y: 190 };
  const acBot: Point2D = { x: 110, y: 320 };

  const rinL: Point2D = { x: 205, y: 190 };
  const rinR: Point2D = { x: 325, y: 190 };

  const rfL: Point2D = { x: 430, y: 95 };
  const rfR: Point2D = { x: 615, y: 95 };

  const opInv: Point2D = { x: 455, y: 190 };
  const opNonInv: Point2D = { x: 455, y: 250 };
  const opOut: Point2D = { x: 605, y: 220 };

  const rlTop: Point2D = { x: 755, y: 220 };
  const rlBot: Point2D = { x: 755, y: 350 };

  const psuTop: Point2D = { x: 895, y: 130 };
  const psuBot: Point2D = { x: 895, y: 230 };
  const biasTop: Point2D = { x: 895, y: 260 };
  const biasBot: Point2D = { x: 895, y: 350 };

  const gndY = 365;

  const wires: SchematicWireDef[] = [
    {
      id: 's5-vin',
      nodeId: 'v_in',
      points: [acTop, rinL],
      currentSourceId: 'Rin',
      currentSign: 1,
      dotCount: 3,
    },
    {
      id: 's5-vinv',
      nodeId: 'v_inv',
      points: [rinR, opInv],
      currentSourceId: 'Rin',
      currentSign: 1,
      dotCount: 3,
    },
    {
      id: 's5-rf-l',
      nodeId: 'v_inv',
      points: [{ x: 385, y: 190 }, { x: 385, y: 95 }, rfL],
      currentSourceId: 'Rf',
      currentSign: 1,
      dotCount: 3,
    },
    {
      id: 's5-rf-r',
      nodeId: 'v_out',
      points: [rfR, { x: 670, y: 95 }, { x: 670, y: 220 }],
      currentSourceId: 'Rf',
      currentSign: 1,
      dotCount: 3,
    },
    {
      id: 's5-out-rl',
      nodeId: 'v_out',
      points: [opOut, { x: 670, y: 220 }, rlTop, { x: 815, y: 220 }],
      currentSourceId: 'RL',
      currentSign: 1,
      dotCount: 4,
    },
    {
      id: 's5-noninv-gnd',
      nodeId: 'gnd',
      points: [opNonInv, { x: 405, y: 250 }, { x: 405, y: gndY }],
      dotCount: 2,
    },
    {
      id: 's5-ac-gnd',
      nodeId: 'gnd',
      points: [acBot, { x: 110, y: gndY }, { x: 755, y: gndY }, rlBot],
      currentSourceId: 'RL',
      currentSign: -1,
      dotCount: 5,
    },
    {
      id: 's5-psu-rail',
      nodeId: 'v_rail',
      points: [psuTop, { x: 520, y: 130 }, { x: 520, y: 175 }],
      currentSourceId: 'R_BIAS',
      currentSign: 1,
      dotCount: 3,
    },
    {
      id: 's5-bias-tie',
      nodeId: 'v_rail',
      points: [psuTop, { x: 945, y: 130 }, { x: 945, y: 260 }, biasTop],
      currentSourceId: 'R_BIAS',
      currentSign: 1,
      dotCount: 3,
    },
    {
      id: 's5-psu-gnd',
      nodeId: 'gnd',
      points: [psuBot, { x: 840, y: 230 }, { x: 840, y: gndY }, { x: 895, y: gndY }, biasBot],
      currentSourceId: 'R_BIAS',
      currentSign: 1,
      dotCount: 3,
    },
  ];

  const components: SchematicComponentPlacement[] = [
    {
      componentId: 'V_AC',
      kind: 'ac_source',
      p1: acTop,
      p2: acBot,
      center: midPoint(acTop, acBot),
      orientation: 'vertical',
      labelOffset: { x: -54, y: 0 },
    },
    {
      componentId: 'Rin',
      kind: 'resistor',
      p1: rinL,
      p2: rinR,
      center: midPoint(rinL, rinR),
      orientation: 'horizontal',
      labelOffset: { x: 0, y: -24 },
    },
    {
      componentId: 'Rf',
      kind: 'resistor',
      p1: rfL,
      p2: rfR,
      center: midPoint(rfL, rfR),
      orientation: 'horizontal',
      labelOffset: { x: 0, y: -24 },
    },
    {
      componentId: 'U1',
      kind: 'opamp',
      p1: opInv,
      p2: opNonInv,
      p3: opOut,
      center: { x: 525, y: 220 },
      labelOffset: { x: 0, y: 66 },
    },
    {
      componentId: 'RL',
      kind: 'resistor',
      p1: rlTop,
      p2: rlBot,
      center: midPoint(rlTop, rlBot),
      orientation: 'vertical',
      labelOffset: { x: 34, y: 0 },
    },
    {
      componentId: 'V_PSU',
      kind: 'dc_source',
      p1: psuTop,
      p2: psuBot,
      center: midPoint(psuTop, psuBot),
      orientation: 'vertical',
      labelOffset: { x: -46, y: 0 },
    },
    {
      componentId: 'R_BIAS',
      kind: 'resistor',
      p1: biasTop,
      p2: biasBot,
      center: midPoint(biasTop, biasBot),
      orientation: 'vertical',
      labelOffset: { x: 36, y: 0 },
    },
  ];

  const nodes: NodeAnchorDef[] = [
    { nodeId: 'v_out', label: 'TP2 (Vout)', shortTag: 'TP2', pos: { x: 815, y: 220 } },
    { nodeId: 'v_in', label: 'TP1 (Vin)', shortTag: 'TP1', pos: { x: 160, y: 190 } },
    { nodeId: 'v_inv', label: 'Virtual GND', shortTag: 'V−', pos: { x: 385, y: 190 } },
    { nodeId: 'v_rail', label: '+VCC Rail', shortTag: '+VCC', pos: { x: 690, y: 130 } },
    { nodeId: 'gnd', label: 'GND Reference', shortTag: 'GND', pos: { x: 405, y: gndY } },
  ];

  return {
    presetId: 'lab05-opamp-clipper',
    viewBox: { width: 1000, height: 440 },
    wires,
    components,
    nodes,
    junctions: [
      { x: 385, y: 190 },
      { x: 670, y: 220 },
      { x: 755, y: 220 },
      { x: 405, y: gndY },
      { x: 755, y: gndY },
    ],
    grounds: [{ pos: { x: 405, y: gndY } }],
  };
}

// ============================================================================
// LAB 01: BENCH PSU & LED CURRENT LIMITER
// ============================================================================

function buildLab01BreadboardLayout(): BreadboardLayout {
  const r1Left = holePos('G', 16);
  const r1Right = holePos('G', 26);

  const ledAnode = holePos('H', 33);
  const ledCathode = holePos('C', 33);

  const capPos = holePos('H', 42);
  const capNeg = holePos('C', 42);

  const wires: BreadboardWireDef[] = [
    // Bench PSU +VCC lead (Red) -> top_pos rail
    {
      id: 'w1-bench-vcc',
      nodeId: 'vcc',
      color: 'red',
      isBenchLead: true,
      segment: {
        p0: { x: 0, y: 145 },
        p1: { x: 62, y: 135 },
        p2: { x: 95, y: 74 },
        p3: railPos('top_pos', 4),
      },
      currentSourceId: 'V_PSU',
      currentSign: 1,
      dotCount: 4,
    },
    // Bench PSU GND lead (Black) -> bot_neg rail
    {
      id: 'w1-bench-gnd',
      nodeId: 'gnd',
      color: 'black',
      isBenchLead: true,
      segment: {
        p0: { x: 0, y: 245 },
        p1: { x: 64, y: 295 },
        p2: { x: 96, y: 394 },
        p3: railPos('bot_neg', 4),
      },
      currentSourceId: 'V_PSU',
      currentSign: -1,
      dotCount: 4,
    },
    // Top rail VCC -> R1 left (col 16)
    {
      id: 'w1-rail-to-r1',
      nodeId: 'vcc',
      color: 'red',
      segment: buildCurvedWireSegment(railPos('top_pos', 16), holePos('I', 16), -16),
      currentSourceId: 'R1',
      currentSign: 1,
      dotCount: 3,
    },
    // R1 right (col 26) -> LED1 anode (col 33)
    {
      id: 'w1-r1-to-led',
      nodeId: 'led_a',
      color: 'orange',
      segment: buildCurvedWireSegment(holePos('I', 26), holePos('I', 33), -24),
      currentSourceId: 'LED1',
      currentSign: 1,
      dotCount: 3,
    },
    // LED1 anode (col 33) -> C_DECOUP+ (col 42)
    {
      id: 'w1-led-to-cap',
      nodeId: 'led_a',
      color: 'blue',
      segment: buildCurvedWireSegment(holePos('I', 33), holePos('I', 42), -24),
      currentSourceId: 'C_DECOUP',
      currentSign: 1,
      dotCount: 3,
    },
    // LED1 cathode (col 33 row B) -> bot_neg GND rail
    {
      id: 'w1-led-gnd',
      nodeId: 'gnd',
      color: 'black',
      segment: buildCurvedWireSegment(holePos('B', 33), railPos('bot_neg', 33), 16),
      currentSourceId: 'LED1',
      currentSign: 1,
      dotCount: 2,
    },
    // C_DECOUP- (col 42 row B) -> bot_neg GND rail
    {
      id: 'w1-cap-gnd',
      nodeId: 'gnd',
      color: 'black',
      segment: buildCurvedWireSegment(holePos('B', 42), railPos('bot_neg', 42), 16),
      currentSourceId: 'C_DECOUP',
      currentSign: 1,
      dotCount: 2,
    },
    // GND bottom return bus along bot_neg rail
    {
      id: 'w1-gnd-return',
      nodeId: 'gnd',
      color: 'black',
      segment: buildCurvedWireSegment(railPos('bot_neg', 33), railPos('bot_neg', 8), 10),
      currentSourceId: 'V_PSU',
      currentSign: 1,
      dotCount: 4,
    },
  ];

  const components: BreadboardComponentPlacement[] = [
    {
      componentId: 'R1',
      kind: 'resistor',
      p1: r1Left,
      p2: r1Right,
      center: midPoint(r1Left, r1Right),
      labelOffset: { x: 0, y: -30 },
    },
    {
      componentId: 'LED1',
      kind: 'led',
      p1: ledAnode,
      p2: ledCathode,
      center: midPoint(ledAnode, ledCathode),
      labelOffset: { x: 0, y: -50 },
    },
    {
      componentId: 'C_DECOUP',
      kind: 'capacitor',
      p1: capPos,
      p2: capNeg,
      center: midPoint(capPos, capNeg),
      labelOffset: { x: 0, y: -56 },
    },
  ];

  const nodes: NodeAnchorDef[] = [
    { nodeId: 'led_a', label: 'TP2 (LED Anode)', shortTag: 'TP2', pos: holePos('G', 33) },
    { nodeId: 'vcc', label: 'VCC (PSU+)', shortTag: 'VCC', pos: railPos('top_pos', 24) },
    { nodeId: 'gnd', label: 'GND Reference', shortTag: 'GND', pos: railPos('bot_neg', 24) },
  ];

  return {
    presetId: 'lab01-psu-led',
    wires,
    components,
    nodes,
    hybridJunctions: [r1Left, r1Right, ledAnode, capPos],
  };
}

function buildLab01SchematicLayout(): SchematicLayout {
  const psuTop: Point2D = { x: 185, y: 150 };
  const psuBot: Point2D = { x: 185, y: 300 };

  const r1L: Point2D = { x: 315, y: 150 };
  const r1R: Point2D = { x: 465, y: 150 };

  const ledTop: Point2D = { x: 590, y: 150 };
  const ledBot: Point2D = { x: 590, y: 315 };

  const capTop: Point2D = { x: 755, y: 150 };
  const capBot: Point2D = { x: 755, y: 315 };

  const gndY = 345;

  const wires: SchematicWireDef[] = [
    {
      id: 's1-vcc',
      nodeId: 'vcc',
      points: [psuTop, r1L],
      currentSourceId: 'R1',
      currentSign: 1,
      dotCount: 4,
    },
    {
      id: 's1-r1-led',
      nodeId: 'led_a',
      points: [r1R, ledTop],
      currentSourceId: 'R1',
      currentSign: 1,
      dotCount: 4,
    },
    {
      id: 's1-led-cap',
      nodeId: 'led_a',
      points: [ledTop, capTop, { x: 830, y: 150 }],
      currentSourceId: 'C_DECOUP',
      currentSign: 1,
      dotCount: 3,
    },
    {
      id: 's1-gnd-cap',
      nodeId: 'gnd',
      points: [capBot, { x: 755, y: gndY }, { x: 590, y: gndY }],
      currentSourceId: 'C_DECOUP',
      currentSign: 1,
      dotCount: 2,
    },
    {
      id: 's1-gnd-main',
      nodeId: 'gnd',
      points: [ledBot, { x: 590, y: gndY }, { x: 185, y: gndY }, psuBot],
      currentSourceId: 'LED1',
      currentSign: 1,
      dotCount: 5,
    },
  ];

  const components: SchematicComponentPlacement[] = [
    {
      componentId: 'V_PSU',
      kind: 'dc_source',
      p1: psuTop,
      p2: psuBot,
      center: midPoint(psuTop, psuBot),
      orientation: 'vertical',
      labelOffset: { x: -58, y: 0 },
    },
    {
      componentId: 'R1',
      kind: 'resistor',
      p1: r1L,
      p2: r1R,
      center: midPoint(r1L, r1R),
      orientation: 'horizontal',
      labelOffset: { x: 0, y: -26 },
    },
    {
      componentId: 'LED1',
      kind: 'led',
      p1: ledTop,
      p2: ledBot,
      center: midPoint(ledTop, ledBot),
      orientation: 'vertical',
      labelOffset: { x: 38, y: 0 },
    },
    {
      componentId: 'C_DECOUP',
      kind: 'capacitor',
      p1: capTop,
      p2: capBot,
      center: midPoint(capTop, capBot),
      orientation: 'vertical',
      labelOffset: { x: 38, y: 0 },
    },
  ];

  const nodes: NodeAnchorDef[] = [
    { nodeId: 'led_a', label: 'TP2 (LED Anode)', shortTag: 'TP2', pos: { x: 830, y: 150 } },
    { nodeId: 'vcc', label: 'VCC (PSU+)', shortTag: 'VCC', pos: { x: 250, y: 150 } },
    { nodeId: 'gnd', label: 'GND Reference', shortTag: 'GND', pos: { x: 400, y: gndY } },
  ];

  return {
    presetId: 'lab01-psu-led',
    viewBox: { width: 1000, height: 440 },
    wires,
    components,
    nodes,
    junctions: [ledTop, capTop, { x: 590, y: gndY }],
    grounds: [{ pos: { x: 590, y: gndY } }],
  };
}

const BREADBOARD_LAYOUTS: Record<string, BreadboardLayout> = {
  'lab04-bridge-rectifier': buildLab04BreadboardLayout(),
  'lab05-opamp-clipper': buildLab05BreadboardLayout(),
  'lab01-psu-led': buildLab01BreadboardLayout(),
};

const SCHEMATIC_LAYOUTS: Record<string, SchematicLayout> = {
  'lab04-bridge-rectifier': buildLab04SchematicLayout(),
  'lab05-opamp-clipper': buildLab05SchematicLayout(),
  'lab01-psu-led': buildLab01SchematicLayout(),
};

export function getBreadboardLayout(presetId: string): BreadboardLayout {
  return BREADBOARD_LAYOUTS[presetId] ?? BREADBOARD_LAYOUTS['lab04-bridge-rectifier'];
}

export function getSchematicLayout(presetId: string): SchematicLayout {
  return SCHEMATIC_LAYOUTS[presetId] ?? SCHEMATIC_LAYOUTS['lab04-bridge-rectifier'];
}
