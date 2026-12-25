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
  | 'potentiometer'
  | 'capacitor'
  | 'inductor'
  | 'diode'
  | 'zener'
  | 'led'
  | 'dip8'
  | 'npn_bjt'
  | 'nmos'
  | 'switch'
  | 'transformer'
  | 'relay'
  | 'dc_motor'
  | 'dc_source'
  | 'ac_source'
  | 'ground';

export interface BreadboardComponentPlacement {
  componentId: string;
  kind: BreadboardComponentKind;
  /** Start lead tie-point (a / anode / pin1 reference) */
  p1: Point2D;
  /** End lead tie-point (b / cathode / right-side anchor) */
  p2: Point2D;
  /** Optional third lead tie-point (e.g., BJT C/B/E or MOSFET D/G/S) */
  p3?: Point2D;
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
  kind:
    | 'ac_source'
    | 'dc_source'
    | 'resistor'
    | 'capacitor'
    | 'diode'
    | 'led'
    | 'opamp'
    | 'npn_bjt'
    | 'nmos'
    | 'switch'
    | 'transformer'
    | 'relay'
    | 'dc_motor';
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
// LAB 01: VOLTAGE DIVIDER & THERMAL OVERLOAD DEMO
// ============================================================================

function buildLab01BreadboardLayout(): BreadboardLayout {
  const r1Left = holePos('G', 16);
  const r1Right = holePos('G', 27);
  const r2Left = holePos('G', 34);
  const r2Right = holePos('G', 45);

  const wires: BreadboardWireDef[] = [
    {
      id: 'w1d-bench-vcc',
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
    {
      id: 'w1d-bench-gnd',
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
    {
      id: 'w1d-vcc-r1',
      nodeId: 'vcc',
      color: 'red',
      segment: buildCurvedWireSegment(railPos('top_pos', 16), holePos('I', 16), -16),
      currentSourceId: 'R1',
      currentSign: 1,
      dotCount: 3,
    },
    {
      id: 'w1d-r1-r2',
      nodeId: 'v_div',
      color: 'yellow',
      segment: buildCurvedWireSegment(holePos('I', 27), holePos('I', 34), -24),
      currentSourceId: 'R2',
      currentSign: 1,
      dotCount: 3,
    },
    {
      id: 'w1d-r2-gnd',
      nodeId: 'gnd',
      color: 'black',
      segment: buildCurvedWireSegment(holePos('F', 45), railPos('bot_neg', 45), 18),
      currentSourceId: 'R2',
      currentSign: 1,
      dotCount: 3,
    },
    {
      id: 'w1d-gnd-return',
      nodeId: 'gnd',
      color: 'black',
      segment: buildCurvedWireSegment(railPos('bot_neg', 45), railPos('bot_neg', 8), 10),
      currentSourceId: 'R2',
      currentSign: 1,
      dotCount: 5,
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
      componentId: 'R2',
      kind: 'resistor',
      p1: r2Left,
      p2: r2Right,
      center: midPoint(r2Left, r2Right),
      labelOffset: { x: 0, y: -30 },
    },
  ];

  const nodes: NodeAnchorDef[] = [
    { nodeId: 'v_div', label: 'TP2 (Vdiv)', shortTag: 'TP2', pos: holePos('J', 30) },
    { nodeId: 'vcc', label: 'VCC (PSU+)', shortTag: 'VCC', pos: railPos('top_pos', 24) },
    { nodeId: 'gnd', label: 'GND Reference', shortTag: 'GND', pos: railPos('bot_neg', 24) },
  ];

  return {
    presetId: 'lab01-voltage-divider',
    wires,
    components,
    nodes,
    hybridJunctions: [r1Left, r1Right, r2Left, r2Right],
  };
}

function buildLab01SchematicLayout(): SchematicLayout {
  const psuTop: Point2D = { x: 220, y: 120 };
  const psuBot: Point2D = { x: 220, y: 310 };
  const r1Top: Point2D = { x: 500, y: 120 };
  const r1Bot: Point2D = { x: 500, y: 225 };
  const r2Top: Point2D = { x: 500, y: 225 };
  const r2Bot: Point2D = { x: 500, y: 345 };
  const gndY = 360;

  const wires: SchematicWireDef[] = [
    {
      id: 's1d-vcc',
      nodeId: 'vcc',
      points: [psuTop, r1Top],
      currentSourceId: 'R1',
      currentSign: 1,
      dotCount: 4,
    },
    {
      id: 's1d-vdiv',
      nodeId: 'v_div',
      points: [r1Bot, { x: 740, y: 225 }],
      currentSourceId: 'R2',
      currentSign: 1,
      dotCount: 3,
    },
    {
      id: 's1d-gnd',
      nodeId: 'gnd',
      points: [r2Bot, { x: 500, y: gndY }, { x: 220, y: gndY }, psuBot],
      currentSourceId: 'R2',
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
      p1: r1Top,
      p2: r1Bot,
      center: midPoint(r1Top, r1Bot),
      orientation: 'vertical',
      labelOffset: { x: -46, y: 0 },
    },
    {
      componentId: 'R2',
      kind: 'resistor',
      p1: r2Top,
      p2: r2Bot,
      center: midPoint(r2Top, r2Bot),
      orientation: 'vertical',
      labelOffset: { x: -46, y: 0 },
    },
  ];

  const nodes: NodeAnchorDef[] = [
    { nodeId: 'v_div', label: 'TP2 (Vdiv)', shortTag: 'TP2', pos: { x: 740, y: 225 } },
    { nodeId: 'vcc', label: 'VCC (PSU+)', shortTag: 'VCC', pos: { x: 360, y: 120 } },
    { nodeId: 'gnd', label: 'GND Reference', shortTag: 'GND', pos: { x: 360, y: gndY } },
  ];

  return {
    presetId: 'lab01-voltage-divider',
    viewBox: { width: 1000, height: 440 },
    wires,
    components,
    nodes,
    junctions: [r1Bot, { x: 500, y: gndY }],
    grounds: [{ pos: { x: 500, y: gndY } }],
  };
}

// ============================================================================
// LAB 02: RC LOW-PASS FILTER
// ============================================================================

function buildLab02BreadboardLayout(): BreadboardLayout {
  const r1Left = holePos('G', 17);
  const r1Right = holePos('G', 29);
  const c1Pos = holePos('H', 39);
  const c1Neg = holePos('C', 39);

  const wires: BreadboardWireDef[] = [
    {
      id: 'w2-bench-ac',
      nodeId: 'v_in',
      color: 'yellow',
      isBenchLead: true,
      segment: {
        p0: { x: 0, y: 185 },
        p1: { x: 64, y: 170 },
        p2: { x: 96, y: 74 },
        p3: railPos('top_pos', 4),
      },
      currentSourceId: 'V_AC',
      currentSign: 1,
      dotCount: 4,
    },
    {
      id: 'w2-bench-gnd',
      nodeId: 'gnd',
      color: 'black',
      isBenchLead: true,
      segment: {
        p0: { x: 0, y: 235 },
        p1: { x: 66, y: 285 },
        p2: { x: 98, y: 394 },
        p3: railPos('bot_neg', 4),
      },
      currentSourceId: 'V_AC',
      currentSign: -1,
      dotCount: 4,
    },
    {
      id: 'w2-vin-r1',
      nodeId: 'v_in',
      color: 'yellow',
      segment: buildCurvedWireSegment(railPos('top_pos', 17), holePos('I', 17), -16),
      currentSourceId: 'R1',
      currentSign: 1,
      dotCount: 3,
    },
    {
      id: 'w2-r1-c1',
      nodeId: 'v_out',
      color: 'cyan',
      segment: buildCurvedWireSegment(holePos('I', 29), holePos('I', 39), -26),
      currentSourceId: 'R1',
      currentSign: 1,
      dotCount: 3,
    },
    {
      id: 'w2-c1-gnd',
      nodeId: 'gnd',
      color: 'black',
      segment: buildCurvedWireSegment(holePos('B', 39), railPos('bot_neg', 39), 16),
      currentSourceId: 'C1',
      currentSign: 1,
      dotCount: 2,
    },
    {
      id: 'w2-gnd-return',
      nodeId: 'gnd',
      color: 'black',
      segment: buildCurvedWireSegment(railPos('bot_neg', 39), railPos('bot_neg', 8), 10),
      currentSourceId: 'C1',
      currentSign: 1,
      dotCount: 5,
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
      componentId: 'C1',
      kind: 'capacitor',
      p1: c1Pos,
      p2: c1Neg,
      center: midPoint(c1Pos, c1Neg),
      labelOffset: { x: 0, y: -56 },
    },
  ];

  const nodes: NodeAnchorDef[] = [
    { nodeId: 'v_out', label: 'TP2 (Vout)', shortTag: 'TP2', pos: holePos('G', 39) },
    { nodeId: 'v_in', label: 'TP1 (Vin)', shortTag: 'TP1', pos: railPos('top_pos', 24) },
    { nodeId: 'gnd', label: 'GND Reference', shortTag: 'GND', pos: railPos('bot_neg', 24) },
  ];

  return {
    presetId: 'lab02-rc-lowpass',
    wires,
    components,
    nodes,
    hybridJunctions: [r1Left, r1Right, c1Pos],
  };
}

function buildLab02SchematicLayout(): SchematicLayout {
  const acTop: Point2D = { x: 180, y: 145 };
  const acBot: Point2D = { x: 180, y: 310 };
  const r1L: Point2D = { x: 330, y: 145 };
  const r1R: Point2D = { x: 500, y: 145 };
  const c1Top: Point2D = { x: 635, y: 145 };
  const c1Bot: Point2D = { x: 635, y: 330 };
  const gndY = 355;

  const wires: SchematicWireDef[] = [
    {
      id: 's2-vin',
      nodeId: 'v_in',
      points: [acTop, r1L],
      currentSourceId: 'R1',
      currentSign: 1,
      dotCount: 4,
    },
    {
      id: 's2-vout',
      nodeId: 'v_out',
      points: [r1R, c1Top, { x: 810, y: 145 }],
      currentSourceId: 'R1',
      currentSign: 1,
      dotCount: 4,
    },
    {
      id: 's2-gnd',
      nodeId: 'gnd',
      points: [c1Bot, { x: 635, y: gndY }, { x: 180, y: gndY }, acBot],
      currentSourceId: 'C1',
      currentSign: 1,
      dotCount: 5,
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
      componentId: 'C1',
      kind: 'capacitor',
      p1: c1Top,
      p2: c1Bot,
      center: midPoint(c1Top, c1Bot),
      orientation: 'vertical',
      labelOffset: { x: 42, y: 0 },
    },
  ];

  const nodes: NodeAnchorDef[] = [
    { nodeId: 'v_out', label: 'TP2 (Vout)', shortTag: 'TP2', pos: { x: 810, y: 145 } },
    { nodeId: 'v_in', label: 'TP1 (Vin)', shortTag: 'TP1', pos: { x: 255, y: 145 } },
    { nodeId: 'gnd', label: 'GND Reference', shortTag: 'GND', pos: { x: 420, y: gndY } },
  ];

  return {
    presetId: 'lab02-rc-lowpass',
    viewBox: { width: 1000, height: 440 },
    wires,
    components,
    nodes,
    junctions: [c1Top, { x: 635, y: gndY }],
    grounds: [{ pos: { x: 635, y: gndY } }],
  };
}

// ============================================================================
// LAB 03: LED CURRENT LIMITING SAFETY LAB
// ============================================================================

function buildLab03BreadboardLayout(): BreadboardLayout {
  const r1Left = holePos('G', 16);
  const r1Right = holePos('G', 26);

  const ledAnode = holePos('H', 33);
  const ledCathode = holePos('C', 33);

  const capPos = holePos('H', 42);
  const capNeg = holePos('C', 42);

  const wires: BreadboardWireDef[] = [
    {
      id: 'w3-bench-vcc',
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
    {
      id: 'w3-bench-gnd',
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
    {
      id: 'w3-rail-to-r1',
      nodeId: 'vcc',
      color: 'red',
      segment: buildCurvedWireSegment(railPos('top_pos', 16), holePos('I', 16), -16),
      currentSourceId: 'R1',
      currentSign: 1,
      dotCount: 3,
    },
    {
      id: 'w3-r1-to-led',
      nodeId: 'led_a',
      color: 'orange',
      segment: buildCurvedWireSegment(holePos('I', 26), holePos('I', 33), -24),
      currentSourceId: 'LED1',
      currentSign: 1,
      dotCount: 3,
    },
    {
      id: 'w3-led-to-cap',
      nodeId: 'led_a',
      color: 'blue',
      segment: buildCurvedWireSegment(holePos('I', 33), holePos('I', 42), -24),
      currentSourceId: 'C_DECOUP',
      currentSign: 1,
      dotCount: 3,
    },
    {
      id: 'w3-led-gnd',
      nodeId: 'gnd',
      color: 'black',
      segment: buildCurvedWireSegment(holePos('B', 33), railPos('bot_neg', 33), 16),
      currentSourceId: 'LED1',
      currentSign: 1,
      dotCount: 2,
    },
    {
      id: 'w3-cap-gnd',
      nodeId: 'gnd',
      color: 'black',
      segment: buildCurvedWireSegment(holePos('B', 42), railPos('bot_neg', 42), 16),
      currentSourceId: 'C_DECOUP',
      currentSign: 1,
      dotCount: 2,
    },
    {
      id: 'w3-gnd-return',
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
    presetId: 'lab03-led-safety',
    wires,
    components,
    nodes,
    hybridJunctions: [r1Left, r1Right, ledAnode, capPos],
  };
}

function buildLab03SchematicLayout(): SchematicLayout {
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
      id: 's3-vcc',
      nodeId: 'vcc',
      points: [psuTop, r1L],
      currentSourceId: 'R1',
      currentSign: 1,
      dotCount: 4,
    },
    {
      id: 's3-r1-led',
      nodeId: 'led_a',
      points: [r1R, ledTop],
      currentSourceId: 'R1',
      currentSign: 1,
      dotCount: 4,
    },
    {
      id: 's3-led-cap',
      nodeId: 'led_a',
      points: [ledTop, capTop, { x: 830, y: 150 }],
      currentSourceId: 'C_DECOUP',
      currentSign: 1,
      dotCount: 3,
    },
    {
      id: 's3-gnd-cap',
      nodeId: 'gnd',
      points: [capBot, { x: 755, y: gndY }, { x: 590, y: gndY }],
      currentSourceId: 'C_DECOUP',
      currentSign: 1,
      dotCount: 2,
    },
    {
      id: 's3-gnd-main',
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
    presetId: 'lab03-led-safety',
    viewBox: { width: 1000, height: 440 },
    wires,
    components,
    nodes,
    junctions: [ledTop, capTop, { x: 590, y: gndY }],
    grounds: [{ pos: { x: 590, y: gndY } }],
  };
}

// ============================================================================
// LAB 06: SINGLE-PHASE STEP-DOWN TRANSFORMER LAB
// ============================================================================

function buildLab06BreadboardLayout(): BreadboardLayout {
  const t1Left = holePos('G', 20);
  const t1Right = holePos('G', 31);
  const t1Center = midPoint(holePos('F', 20), holePos('E', 31));

  const rLoadLeft = holePos('G', 39);
  const rLoadRight = holePos('G', 50);

  const wires: BreadboardWireDef[] = [
    {
      id: 'w6-bench-pri',
      nodeId: 'v_pri',
      color: 'yellow',
      isBenchLead: true,
      segment: {
        p0: { x: 0, y: 180 },
        p1: { x: 64, y: 165 },
        p2: { x: 96, y: 74 },
        p3: railPos('top_pos', 4),
      },
      currentSourceId: 'V_AC',
      currentSign: 1,
      dotCount: 4,
    },
    {
      id: 'w6-bench-gnd',
      nodeId: 'gnd',
      color: 'black',
      isBenchLead: true,
      segment: {
        p0: { x: 0, y: 245 },
        p1: { x: 66, y: 295 },
        p2: { x: 98, y: 394 },
        p3: railPos('bot_neg', 4),
      },
      currentSourceId: 'V_AC',
      currentSign: -1,
      dotCount: 4,
    },
    {
      id: 'w6-pri-in',
      nodeId: 'v_pri',
      color: 'yellow',
      segment: buildCurvedWireSegment(railPos('top_pos', 20), holePos('I', 20), -18),
      currentSourceId: 'T1',
      currentSign: 1,
      dotCount: 3,
    },
    {
      id: 'w6-pri-gnd',
      nodeId: 'gnd',
      color: 'black',
      segment: buildCurvedWireSegment(holePos('C', 20), railPos('bot_neg', 20), 16),
      currentSourceId: 'T1',
      currentSign: 1,
      dotCount: 2,
    },
    {
      id: 'w6-sec-out',
      nodeId: 'v_sec',
      color: 'cyan',
      segment: buildCurvedWireSegment(holePos('I', 31), holePos('I', 39), -24),
      currentSourceId: 'R_LOAD',
      currentSign: 1,
      dotCount: 3,
    },
    {
      id: 'w6-sec-gnd',
      nodeId: 'gnd',
      color: 'black',
      segment: buildCurvedWireSegment(holePos('C', 31), railPos('bot_neg', 31), 16),
      currentSourceId: 'R_LOAD',
      currentSign: -1,
      dotCount: 2,
    },
    {
      id: 'w6-rload-gnd',
      nodeId: 'gnd',
      color: 'black',
      segment: buildCurvedWireSegment(holePos('F', 50), railPos('bot_neg', 50), 18),
      currentSourceId: 'R_LOAD',
      currentSign: 1,
      dotCount: 3,
    },
    {
      id: 'w6-gnd-return',
      nodeId: 'gnd',
      color: 'black',
      segment: buildCurvedWireSegment(railPos('bot_neg', 50), railPos('bot_neg', 8), 10),
      currentSourceId: 'R_LOAD',
      currentSign: 1,
      dotCount: 5,
    },
  ];

  const components: BreadboardComponentPlacement[] = [
    {
      componentId: 'T1',
      kind: 'transformer',
      p1: t1Left,
      p2: t1Right,
      center: t1Center,
      partCode: '2:1 E-I',
      labelOffset: { x: 0, y: -56 },
    },
    {
      componentId: 'R_LOAD',
      kind: 'resistor',
      p1: rLoadLeft,
      p2: rLoadRight,
      center: midPoint(rLoadLeft, rLoadRight),
      labelOffset: { x: 0, y: -30 },
    },
  ];

  const nodes: NodeAnchorDef[] = [
    { nodeId: 'v_sec', label: 'TP2 (Secondary Vs)', shortTag: 'TP2', pos: holePos('J', 39) },
    { nodeId: 'v_pri', label: 'TP1 (Primary Vp)', shortTag: 'TP1', pos: railPos('top_pos', 20) },
    { nodeId: 'gnd', label: 'GND Reference', shortTag: 'GND', pos: railPos('bot_neg', 35) },
  ];

  return {
    presetId: 'lab06-stepdown-transformer',
    wires,
    components,
    nodes,
    hybridJunctions: [t1Left, t1Right, rLoadLeft, rLoadRight],
  };
}

function buildLab06SchematicLayout(): SchematicLayout {
  const acTop: Point2D = { x: 155, y: 140 };
  const acBot: Point2D = { x: 155, y: 310 };
  const txP1: Point2D = { x: 390, y: 140 };
  const txS1: Point2D = { x: 560, y: 140 };
  const rTop: Point2D = { x: 750, y: 140 };
  const rBot: Point2D = { x: 750, y: 310 };
  const gndY = 350;

  const wires: SchematicWireDef[] = [
    {
      id: 's6-pri-top',
      nodeId: 'v_pri',
      points: [acTop, txP1],
      currentSourceId: 'T1',
      currentSign: 1,
      dotCount: 4,
    },
    {
      id: 's6-pri-bot',
      nodeId: 'gnd',
      points: [{ x: 390, y: 310 }, { x: 390, y: gndY }, { x: 155, y: gndY }, acBot],
      currentSourceId: 'T1',
      currentSign: 1,
      dotCount: 4,
    },
    {
      id: 's6-sec-top',
      nodeId: 'v_sec',
      points: [txS1, rTop, { x: 845, y: 140 }],
      currentSourceId: 'R_LOAD',
      currentSign: 1,
      dotCount: 4,
    },
    {
      id: 's6-sec-bot',
      nodeId: 'gnd',
      points: [rBot, { x: 750, y: gndY }, { x: 560, y: gndY }, { x: 560, y: 310 }],
      currentSourceId: 'R_LOAD',
      currentSign: 1,
      dotCount: 4,
    },
    {
      id: 's6-gnd-tie',
      nodeId: 'gnd',
      points: [{ x: 390, y: gndY }, { x: 560, y: gndY }],
      dotCount: 2,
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
    {
      componentId: 'T1',
      kind: 'transformer',
      p1: txP1,
      p2: { x: 560, y: 310 },
      center: { x: 475, y: 225 },
      labelOffset: { x: 0, y: -102 },
    },
    {
      componentId: 'R_LOAD',
      kind: 'resistor',
      p1: rTop,
      p2: rBot,
      center: midPoint(rTop, rBot),
      orientation: 'vertical',
      labelOffset: { x: 46, y: 0 },
    },
  ];

  const nodes: NodeAnchorDef[] = [
    { nodeId: 'v_sec', label: 'TP2 (Secondary Vs)', shortTag: 'TP2', pos: { x: 845, y: 140 } },
    { nodeId: 'v_pri', label: 'TP1 (Primary Vp)', shortTag: 'TP1', pos: { x: 270, y: 140 } },
    { nodeId: 'gnd', label: 'GND Reference', shortTag: 'GND', pos: { x: 475, y: gndY } },
  ];

  return {
    presetId: 'lab06-stepdown-transformer',
    viewBox: { width: 1000, height: 440 },
    wires,
    components,
    nodes,
    junctions: [rTop, { x: 390, y: gndY }, { x: 560, y: gndY }],
    grounds: [{ pos: { x: 475, y: gndY } }],
  };
}

// ============================================================================
// LAB 07: RELAY-CONTROLLED DC MOTOR DRIVER
// ============================================================================

function buildLab07BreadboardLayout(): BreadboardLayout {
  const swLeft = holePos('G', 10);
  const swRight = holePos('G', 16);

  const relayLeft = holePos('F', 22);
  const relayRight = holePos('E', 30);
  const relayCenter = midPoint(relayLeft, relayRight);

  const rNcLeft = holePos('B', 21);
  const rNcRight = holePos('B', 30);

  const dFlyAnode = holePos('C', 37);
  const dFlyCathode = holePos('H', 37);

  const motorPos = holePos('H', 47);
  const motorNeg = holePos('C', 47);

  const wires: BreadboardWireDef[] = [
    {
      id: 'w7-bench-vcc',
      nodeId: 'vcc',
      color: 'red',
      isBenchLead: true,
      segment: {
        p0: { x: 0, y: 140 },
        p1: { x: 64, y: 128 },
        p2: { x: 96, y: 74 },
        p3: railPos('top_pos', 4),
      },
      currentSourceId: 'V_PSU',
      currentSign: 1,
      dotCount: 4,
    },
    {
      id: 'w7-bench-gnd',
      nodeId: 'gnd',
      color: 'black',
      isBenchLead: true,
      segment: {
        p0: { x: 0, y: 260 },
        p1: { x: 64, y: 310 },
        p2: { x: 98, y: 394 },
        p3: railPos('bot_neg', 4),
      },
      currentSourceId: 'V_PSU',
      currentSign: -1,
      dotCount: 4,
    },
    // VCC to SW1
    {
      id: 'w7-vcc-sw',
      nodeId: 'vcc',
      color: 'red',
      segment: buildCurvedWireSegment(railPos('top_pos', 10), holePos('I', 10), -14),
      currentSourceId: 'SW1',
      currentSign: 1,
      dotCount: 2,
    },
    // SW1 to Relay Coil A
    {
      id: 'w7-sw-coil',
      nodeId: 'v_coil',
      color: 'yellow',
      segment: buildCurvedWireSegment(holePos('I', 16), holePos('I', 22), -20),
      currentSourceId: 'K1',
      currentSign: 1,
      dotCount: 3,
    },
    // VCC to Relay COM
    {
      id: 'w7-vcc-com',
      nodeId: 'vcc',
      color: 'red',
      segment: buildCurvedWireSegment(railPos('top_pos', 26), holePos('I', 26), -14),
      currentSourceId: 'M1',
      currentSign: 1,
      dotCount: 3,
    },
    // Relay Coil B to GND
    {
      id: 'w7-coil-gnd',
      nodeId: 'gnd',
      color: 'black',
      segment: buildCurvedWireSegment(holePos('D', 22), railPos('bot_neg', 18), 16),
      currentSourceId: 'K1',
      currentSign: 1,
      dotCount: 2,
    },
    // Relay NC to R_NC
    {
      id: 'w7-nc-rnc',
      nodeId: 'v_nc',
      color: 'orange',
      segment: buildCurvedWireSegment(holePos('D', 26), holePos('C', 21), 14),
      currentSourceId: 'R_NC',
      currentSign: 1,
      dotCount: 2,
    },
    // R_NC right to GND
    {
      id: 'w7-rnc-gnd',
      nodeId: 'gnd',
      color: 'black',
      segment: buildCurvedWireSegment(holePos('A', 30), railPos('bot_neg', 30), 12),
      currentSourceId: 'R_NC',
      currentSign: 1,
      dotCount: 2,
    },
    // Relay NO -> D_FLY cathode -> Motor+
    {
      id: 'w7-no-dfly',
      nodeId: 'v_motor',
      color: 'cyan',
      segment: buildCurvedWireSegment(holePos('I', 30), holePos('I', 37), -22),
      currentSourceId: 'M1',
      currentSign: 1,
      dotCount: 3,
    },
    {
      id: 'w7-dfly-motor',
      nodeId: 'v_motor',
      color: 'cyan',
      segment: buildCurvedWireSegment(holePos('I', 37), holePos('I', 47), -24),
      currentSourceId: 'M1',
      currentSign: 1,
      dotCount: 3,
    },
    // D_FLY anode & Motor- to GND
    {
      id: 'w7-dfly-gnd',
      nodeId: 'gnd',
      color: 'black',
      segment: buildCurvedWireSegment(holePos('B', 37), railPos('bot_neg', 37), 16),
      currentSourceId: 'D_FLY',
      currentSign: -1,
      dotCount: 2,
    },
    {
      id: 'w7-motor-gnd',
      nodeId: 'gnd',
      color: 'black',
      segment: buildCurvedWireSegment(holePos('B', 47), railPos('bot_neg', 47), 16),
      currentSourceId: 'M1',
      currentSign: 1,
      dotCount: 3,
    },
    {
      id: 'w7-gnd-return',
      nodeId: 'gnd',
      color: 'black',
      segment: buildCurvedWireSegment(railPos('bot_neg', 47), railPos('bot_neg', 8), 10),
      currentSourceId: 'M1',
      currentSign: 1,
      dotCount: 5,
    },
  ];

  const components: BreadboardComponentPlacement[] = [
    {
      componentId: 'SW1',
      kind: 'switch',
      p1: swLeft,
      p2: swRight,
      center: midPoint(swLeft, swRight),
      labelOffset: { x: 0, y: -32 },
    },
    {
      componentId: 'K1',
      kind: 'relay',
      p1: relayLeft,
      p2: relayRight,
      center: relayCenter,
      partCode: 'SPDT 100Ω',
      labelOffset: { x: 0, y: -48 },
    },
    {
      componentId: 'R_NC',
      kind: 'resistor',
      p1: rNcLeft,
      p2: rNcRight,
      center: midPoint(rNcLeft, rNcRight),
      labelOffset: { x: 0, y: 26 },
    },
    {
      componentId: 'D_FLY',
      kind: 'diode',
      p1: dFlyAnode,
      p2: dFlyCathode,
      center: midPoint(dFlyAnode, dFlyCathode),
      partCode: '1N4007',
      labelOffset: { x: 32, y: 0 },
    },
    {
      componentId: 'M1',
      kind: 'dc_motor',
      p1: motorPos,
      p2: motorNeg,
      center: midPoint(motorPos, motorNeg),
      partCode: 'DC MOTOR',
      labelOffset: { x: 0, y: -62 },
    },
  ];

  const nodes: NodeAnchorDef[] = [
    { nodeId: 'v_motor', label: 'TP2 (Motor+)', shortTag: 'TP2', pos: holePos('J', 42) },
    { nodeId: 'v_coil', label: 'TP1 (Relay Coil)', shortTag: 'TP1', pos: holePos('J', 19) },
    { nodeId: 'vcc', label: 'VCC (PSU+)', shortTag: 'VCC', pos: railPos('top_pos', 18) },
    { nodeId: 'v_nc', label: 'NC Standby', shortTag: 'NC', pos: holePos('C', 21) },
    { nodeId: 'gnd', label: 'GND Reference', shortTag: 'GND', pos: railPos('bot_neg', 26) },
  ];

  return {
    presetId: 'lab07-relay-motor',
    wires,
    components,
    nodes,
    hybridJunctions: [swLeft, swRight, relayCenter, dFlyCathode, motorPos],
  };
}

function buildLab07SchematicLayout(): SchematicLayout {
  const psuTop: Point2D = { x: 110, y: 120 };
  const psuBot: Point2D = { x: 110, y: 310 };
  const swL: Point2D = { x: 205, y: 195 };
  const swR: Point2D = { x: 300, y: 195 };
  const relayP1: Point2D = { x: 375, y: 195 };
  const relayP2: Point2D = { x: 545, y: 195 };
  const rNcTop: Point2D = { x: 590, y: 265 };
  const rNcBot: Point2D = { x: 590, y: 345 };
  const dFlyBot: Point2D = { x: 695, y: 345 };
  const dFlyTop: Point2D = { x: 695, y: 165 };
  const mTop: Point2D = { x: 835, y: 165 };
  const mBot: Point2D = { x: 835, y: 345 };
  const gndY = 365;

  const wires: SchematicWireDef[] = [
    // +VCC top rail feeding both SW1 and Relay COM
    {
      id: 's7-vcc-top',
      nodeId: 'vcc',
      points: [psuTop, { x: 465, y: 120 }, { x: 465, y: 155 }],
      currentSourceId: 'M1',
      currentSign: 1,
      dotCount: 4,
    },
    {
      id: 's7-vcc-sw',
      nodeId: 'vcc',
      points: [{ x: 165, y: 120 }, { x: 165, y: 195 }, swL],
      currentSourceId: 'SW1',
      currentSign: 1,
      dotCount: 3,
    },
    // SW1 to Relay Coil A
    {
      id: 's7-sw-coil',
      nodeId: 'v_coil',
      points: [swR, relayP1],
      currentSourceId: 'K1',
      currentSign: 1,
      dotCount: 3,
    },
    // Relay Coil B to GND
    {
      id: 's7-coil-gnd',
      nodeId: 'gnd',
      points: [{ x: 405, y: 295 }, { x: 405, y: gndY }],
      currentSourceId: 'K1',
      currentSign: 1,
      dotCount: 2,
    },
    // Relay NC to R_NC
    {
      id: 's7-nc',
      nodeId: 'v_nc',
      points: [{ x: 545, y: 235 }, { x: 590, y: 235 }, rNcTop],
      currentSourceId: 'R_NC',
      currentSign: 1,
      dotCount: 2,
    },
    // Relay NO to D_FLY & Motor
    {
      id: 's7-motor-bus',
      nodeId: 'v_motor',
      points: [{ x: 545, y: 165 }, dFlyTop, mTop, { x: 905, y: 165 }],
      currentSourceId: 'M1',
      currentSign: 1,
      dotCount: 5,
    },
    // Main GND bus
    {
      id: 's7-gnd-bus',
      nodeId: 'gnd',
      points: [mBot, { x: 835, y: gndY }, { x: 110, y: gndY }, psuBot],
      currentSourceId: 'M1',
      currentSign: 1,
      dotCount: 6,
    },
    {
      id: 's7-rnc-gnd',
      nodeId: 'gnd',
      points: [rNcBot, { x: 590, y: gndY }],
      currentSourceId: 'R_NC',
      currentSign: 1,
      dotCount: 2,
    },
    {
      id: 's7-dfly-gnd',
      nodeId: 'gnd',
      points: [dFlyBot, { x: 695, y: gndY }],
      currentSourceId: 'D_FLY',
      currentSign: -1,
      dotCount: 2,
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
      labelOffset: { x: -48, y: 0 },
    },
    {
      componentId: 'SW1',
      kind: 'switch',
      p1: swL,
      p2: swR,
      center: midPoint(swL, swR),
      orientation: 'horizontal',
      labelOffset: { x: 0, y: -26 },
    },
    {
      componentId: 'K1',
      kind: 'relay',
      p1: relayP1,
      p2: relayP2,
      center: { x: 460, y: 215 },
      labelOffset: { x: 0, y: -76 },
    },
    {
      componentId: 'R_NC',
      kind: 'resistor',
      p1: rNcTop,
      p2: rNcBot,
      center: midPoint(rNcTop, rNcBot),
      orientation: 'vertical',
      labelOffset: { x: -42, y: 0 },
    },
    {
      componentId: 'D_FLY',
      kind: 'diode',
      p1: dFlyBot,
      p2: dFlyTop,
      center: midPoint(dFlyBot, dFlyTop),
      orientation: 'vertical',
      labelOffset: { x: -34, y: 0 },
    },
    {
      componentId: 'M1',
      kind: 'dc_motor',
      p1: mTop,
      p2: mBot,
      center: midPoint(mTop, mBot),
      orientation: 'vertical',
      labelOffset: { x: 52, y: 0 },
    },
  ];

  const nodes: NodeAnchorDef[] = [
    { nodeId: 'v_motor', label: 'TP2 (Motor+)', shortTag: 'TP2', pos: { x: 905, y: 165 } },
    { nodeId: 'v_coil', label: 'TP1 (Relay Coil)', shortTag: 'TP1', pos: { x: 335, y: 195 } },
    { nodeId: 'vcc', label: 'VCC (PSU+)', shortTag: 'VCC', pos: { x: 280, y: 120 } },
    { nodeId: 'v_nc', label: 'NC Standby', shortTag: 'NC', pos: { x: 590, y: 235 } },
    { nodeId: 'gnd', label: 'GND Reference', shortTag: 'GND', pos: { x: 480, y: gndY } },
  ];

  return {
    presetId: 'lab07-relay-motor',
    viewBox: { width: 1000, height: 440 },
    wires,
    components,
    nodes,
    junctions: [
      { x: 165, y: 120 },
      dFlyTop,
      mTop,
      { x: 405, y: gndY },
      { x: 590, y: gndY },
      { x: 695, y: gndY },
    ],
    grounds: [{ pos: { x: 405, y: gndY } }],
  };
}

// ============================================================================
// LAB 08: SENSOR-TO-MCU SIGNAL CONDITIONING CHAIN
// ============================================================================

function buildLab08BreadboardLayout(): BreadboardLayout {
  // Stage 1: Wheatstone Bridge (cols 7..20)
  const rB1L = holePos('I', 7);
  const rB1R = holePos('I', 13);
  const rB2L = holePos('C', 7);
  const rB2R = holePos('C', 13);

  const rB3L = holePos('I', 15);
  const rB3R = holePos('I', 21);
  const rSensL = holePos('C', 15);
  const rSensR = holePos('C', 21);

  // Stage 2: Difference / Gain Op-Amp (cols 23..39)
  const rD1L = holePos('G', 22);
  const rD1R = holePos('G', 28);
  const rD2L = holePos('D', 22);
  const rD2R = holePos('D', 28);

  const dipStartCol = 30;
  const dipCenter = midPoint(holePos('F', dipStartCol), holePos('E', dipStartCol + 3));

  const rF1L = holePos('J', 29);
  const rF1R = holePos('J', 38);
  const rG2L = holePos('B', 29);
  const rG2R = holePos('B', 38);

  // Stage 3: Anti-Aliasing RC Filter & 3.3V Clamp Diode (cols 40..55)
  const rLpfL = holePos('G', 40);
  const rLpfR = holePos('G', 46);
  const cLpfPos = holePos('H', 49);
  const cLpfNeg = holePos('C', 49);
  const dClampAnode = holePos('H', 54);
  const dClampCathode = holePos('C', 54);

  const wires: BreadboardWireDef[] = [
    {
      id: 'w8-bench-vcc',
      nodeId: 'vcc',
      color: 'red',
      isBenchLead: true,
      segment: {
        p0: { x: 0, y: 125 },
        p1: { x: 62, y: 115 },
        p2: { x: 96, y: 74 },
        p3: railPos('top_pos', 4),
      },
      currentSourceId: 'V_PSU',
      currentSign: 1,
      dotCount: 4,
    },
    {
      id: 'w8-bench-gnd',
      nodeId: 'gnd',
      color: 'black',
      isBenchLead: true,
      segment: {
        p0: { x: 0, y: 290 },
        p1: { x: 64, y: 330 },
        p2: { x: 96, y: 394 },
        p3: railPos('bot_neg', 4),
      },
      currentSourceId: 'V_PSU',
      currentSign: -1,
      dotCount: 4,
    },
    // Bridge VCC taps
    {
      id: 'w8-vcc-rb1',
      nodeId: 'vcc',
      color: 'red',
      segment: buildCurvedWireSegment(railPos('top_pos', 7), holePos('J', 7), -12),
      currentSourceId: 'R_B1',
      currentSign: 1,
      dotCount: 2,
    },
    {
      id: 'w8-vcc-rb3',
      nodeId: 'vcc',
      color: 'red',
      segment: buildCurvedWireSegment(railPos('top_pos', 15), holePos('J', 15), -12),
      currentSourceId: 'R_B3',
      currentSign: 1,
      dotCount: 2,
    },
    // Bridge mid-nodes across trench (v_ref col 13, v_sens col 21)
    {
      id: 'w8-vref-trench',
      nodeId: 'v_ref',
      color: 'orange',
      segment: buildCurvedWireSegment(holePos('H', 13), holePos('D', 13), -8),
      currentSourceId: 'R_B2',
      currentSign: 1,
      dotCount: 2,
    },
    {
      id: 'w8-vsens-trench',
      nodeId: 'v_sens',
      color: 'yellow',
      segment: buildCurvedWireSegment(holePos('H', 21), holePos('D', 21), -8),
      currentSourceId: 'R_SENS',
      currentSign: 1,
      dotCount: 2,
    },
    // Bridge GND returns
    {
      id: 'w8-rb2-gnd',
      nodeId: 'gnd',
      color: 'black',
      segment: buildCurvedWireSegment(holePos('B', 7), railPos('bot_neg', 7), 12),
      currentSourceId: 'R_B2',
      currentSign: 1,
      dotCount: 2,
    },
    {
      id: 'w8-rsens-gnd',
      nodeId: 'gnd',
      color: 'black',
      segment: buildCurvedWireSegment(holePos('B', 15), railPos('bot_neg', 15), 12),
      currentSourceId: 'R_SENS',
      currentSign: 1,
      dotCount: 2,
    },
    // Bridge -> Diff Amp inputs
    {
      id: 'w8-vref-rd1',
      nodeId: 'v_ref',
      color: 'orange',
      segment: buildCurvedWireSegment(holePos('G', 13), holePos('H', 22), -18),
      currentSourceId: 'R_D1',
      currentSign: 1,
      dotCount: 2,
    },
    {
      id: 'w8-vsens-rd2',
      nodeId: 'v_sens',
      color: 'yellow',
      segment: buildCurvedWireSegment(holePos('E', 21), holePos('E', 22), 10),
      currentSourceId: 'R_D2',
      currentSign: 1,
      dotCount: 2,
    },
    // Diff amp input resistors -> U1 pins
    {
      id: 'w8-rd1-u1',
      nodeId: 'v_inv',
      color: 'orange',
      segment: buildCurvedWireSegment(holePos('H', 28), holePos('G', 31), -14),
      currentSourceId: 'R_F1',
      currentSign: 1,
      dotCount: 2,
    },
    {
      id: 'w8-rd2-u1',
      nodeId: 'v_noninv',
      color: 'yellow',
      segment: buildCurvedWireSegment(holePos('C', 28), holePos('D', 31), 14),
      currentSourceId: 'R_G2',
      currentSign: 1,
      dotCount: 2,
    },
    // R_G2 right -> GND
    {
      id: 'w8-rg2-gnd',
      nodeId: 'gnd',
      color: 'black',
      segment: buildCurvedWireSegment(holePos('A', 38), railPos('bot_neg', 38), 12),
      currentSourceId: 'R_G2',
      currentSign: 1,
      dotCount: 2,
    },
    // U1 Out -> R_F1 right & R_LPF left
    {
      id: 'w8-u1-out',
      nodeId: 'v_amp',
      color: 'green',
      segment: buildCurvedWireSegment(holePos('G', 33), holePos('H', 38), -18),
      currentSourceId: 'R_LPF',
      currentSign: 1,
      dotCount: 2,
    },
    {
      id: 'w8-vamp-lpf',
      nodeId: 'v_amp',
      color: 'green',
      segment: buildCurvedWireSegment(holePos('H', 38), holePos('H', 40), -12),
      currentSourceId: 'R_LPF',
      currentSign: 1,
      dotCount: 2,
    },
    // R_LPF right -> C_LPF+ -> D_CLAMP anode (v_adc)
    {
      id: 'w8-lpf-cap',
      nodeId: 'v_adc',
      color: 'cyan',
      segment: buildCurvedWireSegment(holePos('I', 46), holePos('I', 49), -16),
      currentSourceId: 'R_LPF',
      currentSign: 1,
      dotCount: 2,
    },
    {
      id: 'w8-cap-clamp',
      nodeId: 'v_adc',
      color: 'cyan',
      segment: buildCurvedWireSegment(holePos('I', 49), holePos('I', 54), -18),
      currentSourceId: 'D_CLAMP',
      currentSign: 1,
      dotCount: 2,
    },
    // C_LPF- to GND
    {
      id: 'w8-clpf-gnd',
      nodeId: 'gnd',
      color: 'black',
      segment: buildCurvedWireSegment(holePos('B', 49), railPos('bot_neg', 49), 16),
      currentSourceId: 'C_LPF',
      currentSign: 1,
      dotCount: 2,
    },
    // D_CLAMP cathode to top_neg (2.6V clamp reference bus)
    {
      id: 'w8-clamp-ref',
      nodeId: 'v_clamp_ref',
      color: 'blue',
      segment: buildCurvedWireSegment(holePos('B', 54), railPos('bot_pos', 54), 14),
      currentSourceId: 'D_CLAMP',
      currentSign: 1,
      dotCount: 2,
    },
  ];

  const components: BreadboardComponentPlacement[] = [
    {
      componentId: 'R_B1',
      kind: 'resistor',
      p1: rB1L,
      p2: rB1R,
      center: midPoint(rB1L, rB1R),
      labelOffset: { x: 0, y: -22 },
    },
    {
      componentId: 'R_B2',
      kind: 'resistor',
      p1: rB2L,
      p2: rB2R,
      center: midPoint(rB2L, rB2R),
      labelOffset: { x: 0, y: 24 },
    },
    {
      componentId: 'R_B3',
      kind: 'resistor',
      p1: rB3L,
      p2: rB3R,
      center: midPoint(rB3L, rB3R),
      labelOffset: { x: 0, y: -22 },
    },
    {
      componentId: 'R_SENS',
      kind: 'resistor',
      p1: rSensL,
      p2: rSensR,
      center: midPoint(rSensL, rSensR),
      labelOffset: { x: 0, y: 24 },
    },
    {
      componentId: 'R_D1',
      kind: 'resistor',
      p1: rD1L,
      p2: rD1R,
      center: midPoint(rD1L, rD1R),
      labelOffset: { x: 0, y: -22 },
    },
    {
      componentId: 'R_D2',
      kind: 'resistor',
      p1: rD2L,
      p2: rD2R,
      center: midPoint(rD2L, rD2R),
      labelOffset: { x: 0, y: 24 },
    },
    {
      componentId: 'U1',
      kind: 'dip8',
      p1: holePos('F', dipStartCol),
      p2: holePos('E', dipStartCol + 3),
      center: dipCenter,
      partCode: 'DIFF AMP',
      dipStartCol,
      labelOffset: { x: 0, y: 38 },
    },
    {
      componentId: 'R_F1',
      kind: 'resistor',
      p1: rF1L,
      p2: rF1R,
      center: midPoint(rF1L, rF1R),
      labelOffset: { x: 0, y: -22 },
    },
    {
      componentId: 'R_G2',
      kind: 'resistor',
      p1: rG2L,
      p2: rG2R,
      center: midPoint(rG2L, rG2R),
      labelOffset: { x: 0, y: 24 },
    },
    {
      componentId: 'R_LPF',
      kind: 'resistor',
      p1: rLpfL,
      p2: rLpfR,
      center: midPoint(rLpfL, rLpfR),
      labelOffset: { x: 0, y: -24 },
    },
    {
      componentId: 'C_LPF',
      kind: 'capacitor',
      p1: cLpfPos,
      p2: cLpfNeg,
      center: midPoint(cLpfPos, cLpfNeg),
      labelOffset: { x: 0, y: -54 },
    },
    {
      componentId: 'D_CLAMP',
      kind: 'diode',
      p1: dClampAnode,
      p2: dClampCathode,
      center: midPoint(dClampAnode, dClampCathode),
      partCode: '3.3V',
      labelOffset: { x: 28, y: 0 },
    },
  ];

  const nodes: NodeAnchorDef[] = [
    { nodeId: 'v_adc', label: 'TP2 (V_ADC)', shortTag: 'ADC', pos: holePos('J', 54) },
    { nodeId: 'v_sens', label: 'TP1 (V_sens)', shortTag: 'TP1', pos: holePos('F', 21) },
    { nodeId: 'v_ref', label: 'Bridge Ref', shortTag: 'Vref', pos: holePos('F', 13) },
    { nodeId: 'v_amp', label: 'Amp Out', shortTag: 'Vamp', pos: holePos('F', 40) },
    { nodeId: 'vcc', label: '+5V Rail', shortTag: '+5V', pos: railPos('top_pos', 24) },
    { nodeId: 'gnd', label: 'GND Reference', shortTag: 'GND', pos: railPos('bot_neg', 26) },
  ];

  return {
    presetId: 'lab08-sensor-mcu',
    wires,
    components,
    nodes,
    hybridJunctions: [rB1R, rB3R, dipCenter, rLpfR, cLpfPos, dClampAnode],
  };
}

function buildLab08SchematicLayout(): SchematicLayout {
  const gndY = 380;
  const vccY = 72;

  const psuTop: Point2D = { x: 82, y: 155 };
  const psuBot: Point2D = { x: 82, y: 295 };

  // Wheatstone Bridge columns
  const b1Top: Point2D = { x: 175, y: 95 };
  const b1Bot: Point2D = { x: 175, y: 195 };
  const b2Top: Point2D = { x: 175, y: 235 };
  const b2Bot: Point2D = { x: 175, y: 345 };

  const b3Top: Point2D = { x: 270, y: 95 };
  const b3Bot: Point2D = { x: 270, y: 195 };
  const rsTop: Point2D = { x: 270, y: 235 };
  const rsBot: Point2D = { x: 270, y: 345 };

  // Difference Amplifier
  const rd1L: Point2D = { x: 345, y: 175 };
  const rd1R: Point2D = { x: 430, y: 175 };
  const rd2L: Point2D = { x: 345, y: 255 };
  const rd2R: Point2D = { x: 430, y: 255 };

  const rfL: Point2D = { x: 468, y: 92 };
  const rfR: Point2D = { x: 580, y: 92 };

  const rgTop: Point2D = { x: 455, y: 275 };
  const rgBot: Point2D = { x: 455, y: 360 };

  const opInv: Point2D = { x: 475, y: 175 };
  const opNonInv: Point2D = { x: 475, y: 255 };
  const opOut: Point2D = { x: 585, y: 215 };

  // RC LPF + 3.3V Clamp Diode
  const lpfL: Point2D = { x: 645, y: 215 };
  const lpfR: Point2D = { x: 740, y: 215 };
  const cTop: Point2D = { x: 790, y: 215 };
  const cBot: Point2D = { x: 790, y: 355 };
  const clampBot: Point2D = { x: 870, y: 215 };
  const clampTop: Point2D = { x: 870, y: 112 };

  const wires: SchematicWireDef[] = [
    // +5V excitation rail to bridge top
    {
      id: 's8-vcc',
      nodeId: 'vcc',
      points: [psuTop, { x: 82, y: vccY }, { x: 270, y: vccY }, b3Top],
      currentSourceId: 'V_PSU',
      currentSign: 1,
      dotCount: 4,
    },
    {
      id: 's8-vcc-b1',
      nodeId: 'vcc',
      points: [{ x: 175, y: vccY }, b1Top],
      currentSourceId: 'R_B1',
      currentSign: 1,
      dotCount: 2,
    },
    // Bridge reference node v_ref
    {
      id: 's8-vref',
      nodeId: 'v_ref',
      points: [b1Bot, b2Top],
      currentSourceId: 'R_B2',
      currentSign: 1,
      dotCount: 2,
    },
    {
      id: 's8-vref-rd1',
      nodeId: 'v_ref',
      points: [{ x: 175, y: 210 }, { x: 218, y: 210 }, { x: 218, y: 175 }, rd1L],
      currentSourceId: 'R_D1',
      currentSign: 1,
      dotCount: 3,
    },
    // Bridge sensor node v_sens
    {
      id: 's8-vsens',
      nodeId: 'v_sens',
      points: [b3Bot, rsTop],
      currentSourceId: 'R_SENS',
      currentSign: 1,
      dotCount: 2,
    },
    {
      id: 's8-vsens-rd2',
      nodeId: 'v_sens',
      points: [{ x: 270, y: 215 }, { x: 312, y: 215 }, { x: 312, y: 255 }, rd2L],
      currentSourceId: 'R_D2',
      currentSign: 1,
      dotCount: 3,
    },
    // Diff amp internal wiring
    {
      id: 's8-inv',
      nodeId: 'v_inv',
      points: [rd1R, opInv],
      currentSourceId: 'R_D1',
      currentSign: 1,
      dotCount: 2,
    },
    {
      id: 's8-rf-l',
      nodeId: 'v_inv',
      points: [{ x: 452, y: 175 }, { x: 452, y: 92 }, rfL],
      currentSourceId: 'R_F1',
      currentSign: 1,
      dotCount: 2,
    },
    {
      id: 's8-rf-r',
      nodeId: 'v_amp',
      points: [rfR, { x: 615, y: 92 }, { x: 615, y: 215 }],
      currentSourceId: 'R_F1',
      currentSign: 1,
      dotCount: 2,
    },
    {
      id: 's8-noninv',
      nodeId: 'v_noninv',
      points: [rd2R, opNonInv],
      currentSourceId: 'R_D2',
      currentSign: 1,
      dotCount: 2,
    },
    {
      id: 's8-rg-top',
      nodeId: 'v_noninv',
      points: [{ x: 455, y: 255 }, rgTop],
      currentSourceId: 'R_G2',
      currentSign: 1,
      dotCount: 2,
    },
    // Op-Amp Out -> LPF
    {
      id: 's8-vamp',
      nodeId: 'v_amp',
      points: [opOut, { x: 615, y: 215 }, lpfL],
      currentSourceId: 'R_LPF',
      currentSign: 1,
      dotCount: 3,
    },
    // LPF -> C_LPF -> D_CLAMP -> ADC
    {
      id: 's8-vadc',
      nodeId: 'v_adc',
      points: [lpfR, cTop, clampBot, { x: 938, y: 215 }],
      currentSourceId: 'R_LPF',
      currentSign: 1,
      dotCount: 4,
    },
    // Clamp reference rail (2.6V -> clamps at 3.3V)
    {
      id: 's8-clamp-rail',
      nodeId: 'v_clamp_ref',
      points: [clampTop, { x: 870, y: 88 }, { x: 935, y: 88 }],
      currentSourceId: 'D_CLAMP',
      currentSign: 1,
      dotCount: 2,
    },
    // GND return bus
    {
      id: 's8-gnd-main',
      nodeId: 'gnd',
      points: [cBot, { x: 790, y: gndY }, { x: 82, y: gndY }, psuBot],
      currentSourceId: 'V_PSU',
      currentSign: -1,
      dotCount: 6,
    },
    {
      id: 's8-gnd-b2',
      nodeId: 'gnd',
      points: [b2Bot, { x: 175, y: gndY }],
      currentSourceId: 'R_B2',
      currentSign: 1,
      dotCount: 2,
    },
    {
      id: 's8-gnd-rs',
      nodeId: 'gnd',
      points: [rsBot, { x: 270, y: gndY }],
      currentSourceId: 'R_SENS',
      currentSign: 1,
      dotCount: 2,
    },
    {
      id: 's8-gnd-rg',
      nodeId: 'gnd',
      points: [rgBot, { x: 455, y: gndY }],
      currentSourceId: 'R_G2',
      currentSign: 1,
      dotCount: 2,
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
      labelOffset: { x: -42, y: 0 },
    },
    {
      componentId: 'R_B1',
      kind: 'resistor',
      p1: b1Top,
      p2: b1Bot,
      center: midPoint(b1Top, b1Bot),
      orientation: 'vertical',
      labelOffset: { x: -34, y: 0 },
    },
    {
      componentId: 'R_B2',
      kind: 'resistor',
      p1: b2Top,
      p2: b2Bot,
      center: midPoint(b2Top, b2Bot),
      orientation: 'vertical',
      labelOffset: { x: -34, y: 0 },
    },
    {
      componentId: 'R_B3',
      kind: 'resistor',
      p1: b3Top,
      p2: b3Bot,
      center: midPoint(b3Top, b3Bot),
      orientation: 'vertical',
      labelOffset: { x: 34, y: 0 },
    },
    {
      componentId: 'R_SENS',
      kind: 'resistor',
      p1: rsTop,
      p2: rsBot,
      center: midPoint(rsTop, rsBot),
      orientation: 'vertical',
      labelOffset: { x: 38, y: 0 },
    },
    {
      componentId: 'R_D1',
      kind: 'resistor',
      p1: rd1L,
      p2: rd1R,
      center: midPoint(rd1L, rd1R),
      orientation: 'horizontal',
      labelOffset: { x: 0, y: -22 },
    },
    {
      componentId: 'R_D2',
      kind: 'resistor',
      p1: rd2L,
      p2: rd2R,
      center: midPoint(rd2L, rd2R),
      orientation: 'horizontal',
      labelOffset: { x: 0, y: 24 },
    },
    {
      componentId: 'R_F1',
      kind: 'resistor',
      p1: rfL,
      p2: rfR,
      center: midPoint(rfL, rfR),
      orientation: 'horizontal',
      labelOffset: { x: 0, y: -22 },
    },
    {
      componentId: 'R_G2',
      kind: 'resistor',
      p1: rgTop,
      p2: rgBot,
      center: midPoint(rgTop, rgBot),
      orientation: 'vertical',
      labelOffset: { x: 34, y: 0 },
    },
    {
      componentId: 'U1',
      kind: 'opamp',
      p1: opInv,
      p2: opNonInv,
      p3: opOut,
      center: { x: 525, y: 215 },
      labelOffset: { x: 18, y: 74 },
    },
    {
      componentId: 'R_LPF',
      kind: 'resistor',
      p1: lpfL,
      p2: lpfR,
      center: midPoint(lpfL, lpfR),
      orientation: 'horizontal',
      labelOffset: { x: 0, y: -24 },
    },
    {
      componentId: 'C_LPF',
      kind: 'capacitor',
      p1: cTop,
      p2: cBot,
      center: midPoint(cTop, cBot),
      orientation: 'vertical',
      labelOffset: { x: -38, y: 0 },
    },
    {
      componentId: 'D_CLAMP',
      kind: 'diode',
      p1: clampBot,
      p2: clampTop,
      center: midPoint(clampBot, clampTop),
      orientation: 'vertical',
      labelOffset: { x: 40, y: 0 },
    },
  ];

  const nodes: NodeAnchorDef[] = [
    { nodeId: 'v_adc', label: 'TP2 (V_ADC)', shortTag: 'ADC', pos: { x: 938, y: 215 } },
    { nodeId: 'v_sens', label: 'TP1 (V_sens)', shortTag: 'TP1', pos: { x: 312, y: 215 } },
    { nodeId: 'v_ref', label: 'Bridge Ref', shortTag: 'Vref', pos: { x: 175, y: 215 } },
    { nodeId: 'v_amp', label: 'Amp Output', shortTag: 'Vamp', pos: { x: 615, y: 215 } },
    { nodeId: 'v_clamp_ref', label: 'Clamp Rail (2.6V)', shortTag: '2.6V', pos: { x: 935, y: 88 } },
    { nodeId: 'gnd', label: 'GND Reference', shortTag: 'GND', pos: { x: 580, y: gndY } },
  ];

  return {
    presetId: 'lab08-sensor-mcu',
    viewBox: { width: 1000, height: 440 },
    wires,
    components,
    nodes,
    junctions: [
      { x: 175, y: vccY },
      { x: 175, y: 210 },
      { x: 270, y: 215 },
      { x: 452, y: 175 },
      { x: 455, y: 255 },
      { x: 615, y: 215 },
      cTop,
      clampBot,
      { x: 175, y: gndY },
      { x: 270, y: gndY },
      { x: 455, y: gndY },
    ],
    grounds: [{ pos: { x: 455, y: gndY } }],
  };
}

// ============================================================================
// LAB 09: COMMON-EMITTER NPN BJT AMPLIFIER (2N2222)
// ============================================================================

function buildLab09BreadboardLayout(): BreadboardLayout {
  // Input coupling capacitor C_in across col 12 (H -> C)
  const cInA = holePos('H', 10);
  const cInB = holePos('C', 10);

  // Bias divider R1 (top rail -> base col 22) and R2 (base col 22 -> gnd)
  const r1A = holePos('I', 18);
  const r1B = holePos('I', 24);
  const r2A = holePos('B', 18);
  const r2B = holePos('B', 24);

  // Q1 (2N2222 TO-92) centered at cols 30, 32, 34 on row E (E=30, B=32, C=34)
  const q1E = holePos('E', 30);
  const q1B = holePos('E', 32);
  const q1C = holePos('E', 34);

  // Collector resistor R_C (cols 36..44 row H) & Emitter resistor R_E (cols 36..44 row C)
  const rcA = holePos('H', 36);
  const rcB = holePos('H', 44);
  const reA = holePos('C', 36);
  const reB = holePos('C', 44);

  const wires: BreadboardWireDef[] = [
    // Bench PSU +12V lead
    {
      id: 'w9-bench-vcc',
      nodeId: 'vcc',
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
    // Bench GND lead
    {
      id: 'w9-bench-gnd',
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
    // Function Gen Vin lead (yellow) -> C_in input col 10 row H
    {
      id: 'w9-bench-vin',
      nodeId: 'v_in',
      color: 'yellow',
      isBenchLead: true,
      segment: {
        p0: { x: 0, y: 215 },
        p1: { x: 90, y: 210 },
        p2: { x: 165, y: 160 },
        p3: holePos('J', 10),
      },
      currentSourceId: 'C_in',
      currentSign: 1,
      dotCount: 3,
    },
    // C_in output -> R1/R2 divider node (base)
    {
      id: 'w9-cin-vb',
      nodeId: 'v_b',
      color: 'orange',
      segment: buildCurvedWireSegment(holePos('A', 10), holePos('A', 24), 22),
      currentSourceId: 'C_in',
      currentSign: 1,
      dotCount: 3,
    },
    // R1 top rail -> R1.a
    {
      id: 'w9-vcc-r1',
      nodeId: 'vcc',
      color: 'red',
      segment: buildCurvedWireSegment(railPos('top_pos', 18), holePos('J', 18), -14),
      currentSourceId: 'R1',
      currentSign: 1,
      dotCount: 2,
    },
    // Tie R1.b (col 24 row F) across trench to R2.b (col 24 row E)
    {
      id: 'w9-vb-trench',
      nodeId: 'v_b',
      color: 'orange',
      segment: buildCurvedWireSegment(holePos('G', 24), holePos('D', 24), -12),
      currentSourceId: 'R2',
      currentSign: 1,
      dotCount: 2,
    },
    // R2.a -> GND rail
    {
      id: 'w9-r2-gnd',
      nodeId: 'gnd',
      color: 'black',
      segment: buildCurvedWireSegment(holePos('A', 18), railPos('bot_neg', 18), 14),
      currentSourceId: 'R2',
      currentSign: 1,
      dotCount: 2,
    },
    // Base bus col 24 -> Q1 base (col 32 row D)
    {
      id: 'w9-vb-q1b',
      nodeId: 'v_b',
      color: 'orange',
      segment: buildCurvedWireSegment(holePos('C', 24), holePos('C', 32), 16),
      currentSourceId: 'R1',
      currentSign: 1,
      dotCount: 2,
    },
    // Collector R_C left -> top_pos rail (+12V)
    {
      id: 'w9-vcc-rc',
      nodeId: 'vcc',
      color: 'red',
      segment: buildCurvedWireSegment(railPos('top_pos', 36), holePos('J', 36), -14),
      currentSourceId: 'R_C',
      currentSign: 1,
      dotCount: 2,
    },
    // Q1 collector (col 34 row F) -> R_C right (col 44 row G)
    {
      id: 'w9-q1c-rc',
      nodeId: 'v_c',
      color: 'cyan',
      segment: buildCurvedWireSegment(holePos('G', 34), holePos('G', 44), -18),
      currentSourceId: 'R_C',
      currentSign: -1,
      dotCount: 3,
    },
    // Q1 emitter (col 30 row C) -> R_E left (col 36 row B)
    {
      id: 'w9-q1e-re',
      nodeId: 'v_e',
      color: 'green',
      segment: buildCurvedWireSegment(holePos('B', 30), holePos('B', 36), 14),
      currentSourceId: 'R_E',
      currentSign: 1,
      dotCount: 2,
    },
    // R_E right (col 44 row A) -> GND rail
    {
      id: 'w9-re-gnd',
      nodeId: 'gnd',
      color: 'black',
      segment: buildCurvedWireSegment(holePos('A', 44), railPos('bot_neg', 44), 14),
      currentSourceId: 'R_E',
      currentSign: 1,
      dotCount: 2,
    },
  ];

  const components: BreadboardComponentPlacement[] = [
    {
      componentId: 'C_in',
      kind: 'capacitor',
      p1: cInA,
      p2: cInB,
      center: midPoint(cInA, cInB),
      labelOffset: { x: 0, y: -48 },
    },
    {
      componentId: 'R1',
      kind: 'resistor',
      p1: r1A,
      p2: r1B,
      center: midPoint(r1A, r1B),
      labelOffset: { x: 0, y: -24 },
    },
    {
      componentId: 'R2',
      kind: 'resistor',
      p1: r2A,
      p2: r2B,
      center: midPoint(r2A, r2B),
      labelOffset: { x: 0, y: 26 },
    },
    {
      componentId: 'Q1',
      kind: 'npn_bjt',
      p1: q1E,
      p2: q1B,
      p3: q1C,
      center: holePos('E', 32),
      partCode: '2N2222',
      labelOffset: { x: 0, y: -38 },
    },
    {
      componentId: 'R_C',
      kind: 'resistor',
      p1: rcA,
      p2: rcB,
      center: midPoint(rcA, rcB),
      labelOffset: { x: 0, y: -24 },
    },
    {
      componentId: 'R_E',
      kind: 'resistor',
      p1: reA,
      p2: reB,
      center: midPoint(reA, reB),
      labelOffset: { x: 0, y: 26 },
    },
  ];

  const nodes: NodeAnchorDef[] = [
    { nodeId: 'v_c', label: 'TP2 (Vc Output)', shortTag: 'TP2', pos: holePos('H', 48) },
    { nodeId: 'v_in', label: 'TP1 (Vin AC)', shortTag: 'TP1', pos: holePos('J', 10) },
    { nodeId: 'v_b', label: 'Base (Vb)', shortTag: 'VB', pos: holePos('D', 24) },
    { nodeId: 'v_e', label: 'Emitter (Ve)', shortTag: 'VE', pos: holePos('D', 36) },
    { nodeId: 'vcc', label: '+12V Rail', shortTag: 'VCC', pos: railPos('top_pos', 28) },
    { nodeId: 'gnd', label: 'GND Reference', shortTag: 'GND', pos: railPos('bot_neg', 28) },
  ];

  return {
    presetId: 'lab09-bjt-ce-amp',
    wires,
    components,
    nodes,
    hybridJunctions: [holePos('I', 24), q1B, q1C, q1E, rcB],
  };
}

function buildLab09SchematicLayout(): SchematicLayout {
  const vccY = 72;
  const gndY = 368;

  const acTop: Point2D = { x: 110, y: 185 };
  const acBot: Point2D = { x: 110, y: 315 };
  const cInL: Point2D = { x: 170, y: 225 };
  const cInR: Point2D = { x: 270, y: 225 };

  const r1Top: Point2D = { x: 360, y: 100 };
  const r1Bot: Point2D = { x: 360, y: 205 };
  const r2Top: Point2D = { x: 360, y: 245 };
  const r2Bot: Point2D = { x: 360, y: 345 };

  const qCenter: Point2D = { x: 540, y: 225 };
  const qBase: Point2D = { x: 485, y: 225 };
  const qCol: Point2D = { x: 560, y: 185 };
  const qEm: Point2D = { x: 560, y: 265 };

  const rcTop: Point2D = { x: 560, y: 92 };
  const rcBot: Point2D = { x: 560, y: 172 };
  const reTop: Point2D = { x: 560, y: 276 };
  const reBot: Point2D = { x: 560, y: 354 };

  const psuTop: Point2D = { x: 820, y: 155 };
  const psuBot: Point2D = { x: 820, y: 285 };

  const wires: SchematicWireDef[] = [
    // +12V top rail
    { id: 's9-vcc', nodeId: 'vcc', points: [{ x: 360, y: vccY }, { x: 560, y: vccY }, { x: 820, y: vccY }, psuTop], currentSourceId: 'V_PSU', currentSign: -1, dotCount: 5 },
    { id: 's9-r1-top', nodeId: 'vcc', points: [{ x: 360, y: vccY }, r1Top], currentSourceId: 'R1', currentSign: 1, dotCount: 2 },
    { id: 's9-rc-top', nodeId: 'vcc', points: [{ x: 560, y: vccY }, rcTop], currentSourceId: 'R_C', currentSign: 1, dotCount: 2 },
    // AC input to C_in
    { id: 's9-vin', nodeId: 'v_in', points: [acTop, { x: 110, y: 225 }, cInL], currentSourceId: 'C_in', currentSign: 1, dotCount: 2 },
    { id: 's9-ac-gnd', nodeId: 'gnd', points: [acBot, { x: 110, y: gndY }, { x: 360, y: gndY }], currentSourceId: 'C_in', currentSign: -1, dotCount: 3 },
    // Base bias bus
    { id: 's9-vb-bus', nodeId: 'v_b', points: [cInR, { x: 360, y: 225 }, qBase], currentSourceId: 'R1', currentSign: 1, dotCount: 4 },
    { id: 's9-r1-vb', nodeId: 'v_b', points: [r1Bot, { x: 360, y: 225 }], currentSourceId: 'R1', currentSign: 1, dotCount: 1 },
    { id: 's9-vb-r2', nodeId: 'v_b', points: [{ x: 360, y: 225 }, r2Top], currentSourceId: 'R2', currentSign: 1, dotCount: 1 },
    // Collector output & TP2 stub
    { id: 's9-vc-out', nodeId: 'v_c', points: [rcBot, qCol, { x: 560, y: 178 }, { x: 705, y: 178 }], currentSourceId: 'R_C', currentSign: 1, dotCount: 4 },
    // Emitter -> R_E
    { id: 's9-ve', nodeId: 'v_e', points: [qEm, reTop], currentSourceId: 'R_E', currentSign: 1, dotCount: 1 },
    // GND return bus
    { id: 's9-gnd-r2', nodeId: 'gnd', points: [r2Bot, { x: 360, y: gndY }, { x: 560, y: gndY }], currentSourceId: 'R2', currentSign: 1, dotCount: 2 },
    { id: 's9-gnd-re', nodeId: 'gnd', points: [reBot, { x: 560, y: gndY }, { x: 820, y: gndY }, psuBot], currentSourceId: 'R_E', currentSign: 1, dotCount: 4 },
  ];

  const components: SchematicComponentPlacement[] = [
    { componentId: 'V_AC', kind: 'ac_source', p1: acTop, p2: acBot, center: midPoint(acTop, acBot), orientation: 'vertical', labelOffset: { x: -54, y: 0 } },
    { componentId: 'C_in', kind: 'capacitor', p1: cInL, p2: cInR, center: midPoint(cInL, cInR), orientation: 'horizontal', labelOffset: { x: 0, y: -28 } },
    { componentId: 'R1', kind: 'resistor', p1: r1Top, p2: r1Bot, center: midPoint(r1Top, r1Bot), orientation: 'vertical', labelOffset: { x: -38, y: 0 } },
    { componentId: 'R2', kind: 'resistor', p1: r2Top, p2: r2Bot, center: midPoint(r2Top, r2Bot), orientation: 'vertical', labelOffset: { x: -38, y: 0 } },
    { componentId: 'R_C', kind: 'resistor', p1: rcTop, p2: rcBot, center: midPoint(rcTop, rcBot), orientation: 'vertical', labelOffset: { x: -40, y: 0 } },
    { componentId: 'Q1', kind: 'npn_bjt', p1: qCol, p2: qBase, p3: qEm, center: qCenter, labelOffset: { x: 56, y: 0 } },
    { componentId: 'R_E', kind: 'resistor', p1: reTop, p2: reBot, center: midPoint(reTop, reBot), orientation: 'vertical', labelOffset: { x: -40, y: 0 } },
    { componentId: 'V_PSU', kind: 'dc_source', p1: psuTop, p2: psuBot, center: midPoint(psuTop, psuBot), orientation: 'vertical', labelOffset: { x: 50, y: 0 } },
  ];

  const nodes: NodeAnchorDef[] = [
    { nodeId: 'v_c', label: 'TP2 (Vc Output)', shortTag: 'TP2', pos: { x: 705, y: 178 } },
    { nodeId: 'v_in', label: 'TP1 (Vin AC)', shortTag: 'TP1', pos: { x: 140, y: 225 } },
    { nodeId: 'v_b', label: 'Base (Vb)', shortTag: 'VB', pos: { x: 360, y: 225 } },
    { nodeId: 'v_e', label: 'Emitter (Ve)', shortTag: 'VE', pos: { x: 615, y: 270 } },
    { nodeId: 'vcc', label: '+12V Rail', shortTag: 'VCC', pos: { x: 560, y: vccY } },
    { nodeId: 'gnd', label: 'GND Reference', shortTag: 'GND', pos: { x: 560, y: gndY } },
  ];

  return {
    presetId: 'lab09-bjt-ce-amp',
    viewBox: { width: 1000, height: 440 },
    wires,
    components,
    nodes,
    junctions: [
      { x: 360, y: vccY },
      { x: 560, y: vccY },
      { x: 360, y: 225 },
      { x: 560, y: 178 },
      { x: 360, y: gndY },
      { x: 560, y: gndY },
    ],
    grounds: [{ pos: { x: 560, y: gndY } }],
  };
}

// ============================================================================
// LAB 10: N-MOSFET SWITCH & I–V CHARACTERISTICS (2N7000)
// ============================================================================

function buildLab10BreadboardLayout(): BreadboardLayout {
  // R_G gate series resistor across cols 14..22 row E
  const rgA = holePos('E', 14);
  const rgB = holePos('E', 22);

  // M1 (2N7000 N-MOSFET) centered at cols 28, 30, 32 row E (G=28, D=30, S=32)
  const m1G = holePos('E', 28);
  const m1D = holePos('E', 30);
  const m1S = holePos('E', 32);

  // R_D load resistor across cols 36..44 row H
  const rdA = holePos('H', 36);
  const rdB = holePos('H', 44);

  // Cyan indicator LED1 vertically across col 47 (H -> C)
  const ledA = holePos('H', 47);
  const ledK = holePos('C', 47);

  const wires: BreadboardWireDef[] = [
    // Bench PSU +12V VDD lead
    {
      id: 'w10-bench-vdd',
      nodeId: 'vdd',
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
    // Bench GND lead
    {
      id: 'w10-bench-gnd',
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
    // Gate Drive V_GS lead (yellow)
    {
      id: 'w10-gate-in',
      nodeId: 'v_gate',
      color: 'yellow',
      isBenchLead: true,
      segment: {
        p0: { x: 0, y: 215 },
        p1: { x: 100, y: 225 },
        p2: { x: 185, y: 245 },
        p3: holePos('D', 14),
      },
      currentSourceId: 'R_G',
      currentSign: 1,
      dotCount: 3,
    },
    // R_G output -> M1 gate
    {
      id: 'w10-rg-g',
      nodeId: 'v_g',
      color: 'yellow',
      segment: buildCurvedWireSegment(holePos('C', 22), holePos('C', 28), 14),
      dotCount: 2,
    },
    // VDD rail -> R_D left
    {
      id: 'w10-vdd-rd',
      nodeId: 'vdd',
      color: 'red',
      segment: buildCurvedWireSegment(railPos('top_pos', 36), holePos('J', 36), -14),
      currentSourceId: 'R_D',
      currentSign: 1,
      dotCount: 2,
    },
    // R_D right -> LED1 anode
    {
      id: 'w10-rd-led',
      nodeId: 'v_led_a',
      color: 'cyan',
      segment: buildCurvedWireSegment(holePos('I', 44), holePos('I', 47), -16),
      currentSourceId: 'LED1',
      currentSign: 1,
      dotCount: 2,
    },
    // LED1 cathode -> M1 drain
    {
      id: 'w10-led-d',
      nodeId: 'v_d',
      color: 'cyan',
      segment: buildCurvedWireSegment(holePos('B', 47), holePos('B', 30), 22),
      currentSourceId: 'LED1',
      currentSign: 1,
      dotCount: 4,
    },
    // M1 source -> GND rail
    {
      id: 'w10-s-gnd',
      nodeId: 'gnd',
      color: 'black',
      segment: buildCurvedWireSegment(holePos('A', 32), railPos('bot_neg', 32), 14),
      currentSourceId: 'M1',
      currentSign: 1,
      dotCount: 2,
    },
  ];

  const components: BreadboardComponentPlacement[] = [
    { componentId: 'R_G', kind: 'resistor', p1: rgA, p2: rgB, center: midPoint(rgA, rgB), labelOffset: { x: 0, y: -24 } },
    { componentId: 'M1', kind: 'nmos', p1: m1G, p2: m1D, p3: m1S, center: holePos('E', 30), partCode: '2N7000', labelOffset: { x: 0, y: -42 } },
    { componentId: 'R_D', kind: 'resistor', p1: rdA, p2: rdB, center: midPoint(rdA, rdB), labelOffset: { x: 0, y: -24 } },
    { componentId: 'LED1', kind: 'led', p1: ledA, p2: ledK, center: midPoint(ledA, ledK), labelOffset: { x: 46, y: 0 } },
  ];

  const nodes: NodeAnchorDef[] = [
    { nodeId: 'v_d', label: 'TP2 (Drain V_DS)', shortTag: 'TP2', pos: holePos('B', 39) },
    { nodeId: 'v_gate', label: 'TP1 (V_GS Drive)', shortTag: 'TP1', pos: holePos('C', 14) },
    { nodeId: 'v_g', label: 'Gate (Vg)', shortTag: 'VG', pos: holePos('D', 26) },
    { nodeId: 'vdd', label: '+VDD Rail', shortTag: 'VDD', pos: railPos('top_pos', 22) },
    { nodeId: 'gnd', label: 'GND Reference', shortTag: 'GND', pos: railPos('bot_neg', 22) },
  ];

  return {
    presetId: 'lab10-nmos-switch',
    wires,
    components,
    nodes,
    hybridJunctions: [m1G, m1D, m1S, ledA, ledK],
  };
}

function buildLab10SchematicLayout(): SchematicLayout {
  const vddY = 72;
  const gndY = 368;

  const vGateTop: Point2D = { x: 165, y: 205 };
  const vGateBot: Point2D = { x: 165, y: 335 };
  const rgL: Point2D = { x: 255, y: 225 };
  const rgR: Point2D = { x: 375, y: 225 };

  const mCenter: Point2D = { x: 520, y: 225 };
  const mGate: Point2D = { x: 465, y: 225 };
  const mDrain: Point2D = { x: 540, y: 185 };
  const mSource: Point2D = { x: 540, y: 265 };

  const rdTop: Point2D = { x: 540, y: 84 };
  const rdBot: Point2D = { x: 540, y: 132 };
  const ledTop: Point2D = { x: 540, y: 138 };
  const ledBot: Point2D = { x: 540, y: 178 };

  const psuTop: Point2D = { x: 800, y: 155 };
  const psuBot: Point2D = { x: 800, y: 285 };

  const wires: SchematicWireDef[] = [
    { id: 's10-vdd', nodeId: 'vdd', points: [{ x: 540, y: vddY }, { x: 800, y: vddY }, psuTop], currentSourceId: 'V_PSU', currentSign: -1, dotCount: 4 },
    { id: 's10-rd-top', nodeId: 'vdd', points: [{ x: 540, y: vddY }, rdTop], currentSourceId: 'R_D', currentSign: 1, dotCount: 1 },
    { id: 's10-vgate', nodeId: 'v_gate', points: [vGateTop, { x: 165, y: 225 }, rgL], currentSourceId: 'R_G', currentSign: 1, dotCount: 2 },
    { id: 's10-vg', nodeId: 'v_g', points: [rgR, mGate], dotCount: 2 },
    { id: 's10-led-a', nodeId: 'v_led_a', points: [rdBot, ledTop], currentSourceId: 'LED1', currentSign: 1, dotCount: 1 },
    { id: 's10-vd', nodeId: 'v_d', points: [ledBot, mDrain, { x: 690, y: 182 }], currentSourceId: 'LED1', currentSign: 1, dotCount: 3 },
    { id: 's10-gnd-s', nodeId: 'gnd', points: [mSource, { x: 540, y: gndY }, { x: 800, y: gndY }, psuBot], currentSourceId: 'M1', currentSign: 1, dotCount: 4 },
    { id: 's10-gnd-vg', nodeId: 'gnd', points: [vGateBot, { x: 165, y: gndY }, { x: 540, y: gndY }], dotCount: 3 },
  ];

  const components: SchematicComponentPlacement[] = [
    { componentId: 'V_GATE', kind: 'dc_source', p1: vGateTop, p2: vGateBot, center: midPoint(vGateTop, vGateBot), orientation: 'vertical', labelOffset: { x: -58, y: 0 } },
    { componentId: 'R_G', kind: 'resistor', p1: rgL, p2: rgR, center: midPoint(rgL, rgR), orientation: 'horizontal', labelOffset: { x: 0, y: -24 } },
    { componentId: 'R_D', kind: 'resistor', p1: rdTop, p2: rdBot, center: midPoint(rdTop, rdBot), orientation: 'vertical', labelOffset: { x: -42, y: 0 } },
    { componentId: 'LED1', kind: 'led', p1: ledTop, p2: ledBot, center: midPoint(ledTop, ledBot), orientation: 'vertical', labelOffset: { x: -46, y: 0 } },
    { componentId: 'M1', kind: 'nmos', p1: mDrain, p2: mGate, p3: mSource, center: mCenter, labelOffset: { x: 62, y: 4 } },
    { componentId: 'V_PSU', kind: 'dc_source', p1: psuTop, p2: psuBot, center: midPoint(psuTop, psuBot), orientation: 'vertical', labelOffset: { x: 52, y: 0 } },
  ];

  const nodes: NodeAnchorDef[] = [
    { nodeId: 'v_d', label: 'TP2 (Drain V_DS)', shortTag: 'TP2', pos: { x: 690, y: 182 } },
    { nodeId: 'v_gate', label: 'TP1 (V_GS)', shortTag: 'TP1', pos: { x: 215, y: 225 } },
    { nodeId: 'v_g', label: 'Gate (Vg)', shortTag: 'VG', pos: { x: 420, y: 225 } },
    { nodeId: 'vdd', label: '+VDD Rail', shortTag: 'VDD', pos: { x: 640, y: vddY } },
    { nodeId: 'gnd', label: 'GND Reference', shortTag: 'GND', pos: { x: 540, y: gndY } },
  ];

  return {
    presetId: 'lab10-nmos-switch',
    viewBox: { width: 1000, height: 440 },
    wires,
    components,
    nodes,
    junctions: [
      { x: 540, y: vddY },
      { x: 540, y: 182 },
      { x: 540, y: gndY },
    ],
    grounds: [{ pos: { x: 540, y: gndY } }],
  };
}

const BREADBOARD_LAYOUTS: Record<string, BreadboardLayout> = {
  'lab01-voltage-divider': buildLab01BreadboardLayout(),
  'lab02-rc-lowpass': buildLab02BreadboardLayout(),
  'lab03-led-safety': buildLab03BreadboardLayout(),
  'lab04-bridge-rectifier': buildLab04BreadboardLayout(),
  'lab05-opamp-clipper': buildLab05BreadboardLayout(),
  'lab06-stepdown-transformer': buildLab06BreadboardLayout(),
  'lab07-relay-motor': buildLab07BreadboardLayout(),
  'lab08-sensor-mcu': buildLab08BreadboardLayout(),
  'lab09-bjt-ce-amp': buildLab09BreadboardLayout(),
  'lab10-nmos-switch': buildLab10BreadboardLayout(),
  // Legacy alias
  'lab01-psu-led': buildLab03BreadboardLayout(),
};

const SCHEMATIC_LAYOUTS: Record<string, SchematicLayout> = {
  'lab01-voltage-divider': buildLab01SchematicLayout(),
  'lab02-rc-lowpass': buildLab02SchematicLayout(),
  'lab03-led-safety': buildLab03SchematicLayout(),
  'lab04-bridge-rectifier': buildLab04SchematicLayout(),
  'lab05-opamp-clipper': buildLab05SchematicLayout(),
  'lab06-stepdown-transformer': buildLab06SchematicLayout(),
  'lab07-relay-motor': buildLab07SchematicLayout(),
  'lab08-sensor-mcu': buildLab08SchematicLayout(),
  'lab09-bjt-ce-amp': buildLab09SchematicLayout(),
  'lab10-nmos-switch': buildLab10SchematicLayout(),
  // Legacy alias
  'lab01-psu-led': buildLab03SchematicLayout(),
};

export function getBreadboardLayout(presetId: string): BreadboardLayout {
  return BREADBOARD_LAYOUTS[presetId] ?? BREADBOARD_LAYOUTS['lab01-voltage-divider'];
}

export function getSchematicLayout(presetId: string): SchematicLayout {
  return SCHEMATIC_LAYOUTS[presetId] ?? SCHEMATIC_LAYOUTS['lab01-voltage-divider'];
}
