import { memo, useMemo, useRef } from 'react';
import type { RefObject } from 'react';
import type { ScopeProbeDef } from '../../data/starterCircuits';
import type { Circuit, CircuitComponent, ComponentReadout, SimulationResult } from '../../engine';
import type { ComponentOverride } from '../../hooks/useSimulation';
import {
  BB_BODY,
  BB_COLS,
  BB_COL_PITCH,
  BB_COL_START_X,
  BB_PLATE,
  BB_VIEWBOX,
  BOT_ROWS,
  RAIL_Y,
  ROW_Y,
  TOP_ROWS,
  cubicToSvgPath,
  getRailHoleXPositions,
} from './breadboardGeometry';
import type { BreadboardComponentPlacement, BreadboardWireDef, WireColor } from './circuitLayouts';
import { getBreadboardLayout } from './circuitLayouts';
import { SvgOscilloscopeProbe } from './ProbeGraphics';
import { useCurrentFlowAnimation } from './useCurrentFlowAnimation';
import type { CurrentFlowMode, FlowTrack } from './useCurrentFlowAnimation';
import {
  computeResistorBands,
  formatCapacitance,
  formatPower,
  formatResistance,
} from './utils';

export interface BreadboardStageProps {
  presetId: string;
  mode: 'breadboard' | 'hybrid';
  displayCircuit: Circuit;
  componentOverrides: Record<string, ComponentOverride>;
  result: SimulationResult;
  latestResultRef: RefObject<SimulationResult | null>;
  isRunning: boolean;
  flowMode: CurrentFlowMode;
  probedNodeId: string | null;
  selectedComponentId: string | null;
  dmmRedNodeId?: string | null;
  dmmBlackNodeId?: string | null;
  dmmCurrentComponentId?: string | null;
  ch1Probe: ScopeProbeDef;
  ch2Probe: ScopeProbeDef;
  onSelectNode: (nodeId: string) => void;
  onSelectComponent: (componentId: string) => void;
  onClearSelection: () => void;
}

const WIRE_PALETTE: Record<WireColor, { base: string; highlight: string; dark: string }> = {
  red: { base: '#dc2626', highlight: '#f87171', dark: '#7f1d1d' },
  black: { base: '#272e38', highlight: '#64748b', dark: '#0f141a' },
  blue: { base: '#2563eb', highlight: '#60a5fa', dark: '#1e3a8a' },
  yellow: { base: '#eab308', highlight: '#fef08a', dark: '#854d0e' },
  green: { base: '#16a34a', highlight: '#4ade80', dark: '#14532d' },
  orange: { base: '#ea580c', highlight: '#fdba74', dark: '#7c2d12' },
  cyan: { base: '#0891b2', highlight: '#67e8f9', dark: '#164e63' },
};

const LED_PALETTE: Record<string, { body: string; glow: string; core: string }> = {
  red: { body: '#ef4444', glow: '#ff2d2d', core: '#ffe4e6' },
  green: { body: '#22c55e', glow: '#4ade80', core: '#dcfce7' },
  amber: { body: '#f59e0b', glow: '#fbbf24', core: '#fef3c7' },
  cyan: { body: '#06b6d4', glow: '#22d3ee', core: '#cffafe' },
};

const LABEL_COLS = [1, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60] as const;
const SVG_MONO_FONT = "'JetBrains Mono', ui-monospace, Consolas, monospace";
const SVG_TABULAR_STYLE = { fontVariantNumeric: 'tabular-nums' } as const;

/** Static high-craft aluminum mounting plate + 60-col solderless breadboard chassis (memoized once). */
const StaticBreadboardChassis = memo(function StaticBreadboardChassis() {
  const railHoleXs = useMemo(() => getRailHoleXPositions(), []);
  const allMainRows = useMemo(() => [...TOP_ROWS, ...BOT_ROWS], []);
  const colXs = useMemo(
    () => Array.from({ length: BB_COLS }, (_, i) => BB_COL_START_X + i * BB_COL_PITCH),
    [],
  );

  const screwOffsets = [
    { x: BB_PLATE.x + 18, y: BB_PLATE.y + 18 },
    { x: BB_PLATE.x + BB_PLATE.width - 18, y: BB_PLATE.y + 18 },
    { x: BB_PLATE.x + 18, y: BB_PLATE.y + BB_PLATE.height - 18 },
    { x: BB_PLATE.x + BB_PLATE.width - 18, y: BB_PLATE.y + BB_PLATE.height - 18 },
  ];

  return (
    <g pointerEvents="none">
      {/* Brushed Aluminum Mounting Plate */}
      <rect
        x={BB_PLATE.x}
        y={BB_PLATE.y}
        width={BB_PLATE.width}
        height={BB_PLATE.height}
        rx={BB_PLATE.rx}
        fill="url(#bb-plate-grad)"
        stroke="#475569"
        strokeWidth="1.4"
        filter="url(#bb-plate-shadow)"
      />
      {/* Brushed metal sheen texture */}
      <rect
        x={BB_PLATE.x + 1}
        y={BB_PLATE.y + 1}
        width={BB_PLATE.width - 2}
        height={BB_PLATE.height - 2}
        rx={BB_PLATE.rx - 1}
        fill="url(#bb-brushed-lines)"
        opacity="0.35"
      />
      {/* Top specular bevel */}
      <line
        x1={BB_PLATE.x + 14}
        y1={BB_PLATE.y + 1.5}
        x2={BB_PLATE.x + BB_PLATE.width - 14}
        y2={BB_PLATE.y + 1.5}
        stroke="#f1f5f9"
        strokeWidth="1.2"
        opacity="0.55"
      />

      {/* 4 Phillips Corner Mounting Screws */}
      {screwOffsets.map((sc, idx) => (
        <g key={idx} transform={`translate(${sc.x}, ${sc.y})`}>
          <circle r="8.5" fill="#475569" opacity="0.45" cy="1.2" />
          <circle r="7.5" fill="url(#bb-screw-grad)" stroke="#334155" strokeWidth="0.9" />
          <path
            d="M -3.8 -0.8 L -0.8 -0.8 L -0.8 -3.8 L 0.8 -3.8 L 0.8 -0.8 L 3.8 -0.8 L 3.8 0.8 L 0.8 0.8 L 0.8 3.8 L -0.8 3.8 L -0.8 0.8 L -3.8 0.8 Z"
            fill="#334155"
            opacity="0.85"
            transform={`rotate(${idx * 17 + 12})`}
          />
        </g>
      ))}

      {/* Main White ABS Breadboard Body */}
      <rect
        x={BB_BODY.x}
        y={BB_BODY.y}
        width={BB_BODY.width}
        height={BB_BODY.height}
        rx={BB_BODY.rx}
        fill="url(#bb-abs-grad)"
        stroke="#94a3b8"
        strokeWidth="1.2"
        filter="url(#bb-body-shadow)"
      />

      {/* Recessed top & bottom power rail strips */}
      <rect
        x={BB_BODY.x + 12}
        y={BB_BODY.y + 8}
        width={BB_BODY.width - 24}
        height={50}
        rx="3"
        fill="#e5e8ec"
        stroke="#cbd5e1"
        strokeWidth="0.8"
      />
      <rect
        x={BB_BODY.x + 12}
        y={BB_BODY.y + BB_BODY.height - 58}
        width={BB_BODY.width - 24}
        height={50}
        rx="3"
        fill="#e5e8ec"
        stroke="#cbd5e1"
        strokeWidth="0.8"
      />

      {/* Red (+) and Blue (-) Power Rail Stripes */}
      <line
        x1={BB_BODY.x + 34}
        y1={RAIL_Y.top_pos - 9.5}
        x2={BB_BODY.x + BB_BODY.width - 34}
        y2={RAIL_Y.top_pos - 9.5}
        stroke="#dc2626"
        strokeWidth="1.8"
        opacity="0.82"
      />
      <line
        x1={BB_BODY.x + 34}
        y1={RAIL_Y.top_neg + 9.5}
        x2={BB_BODY.x + BB_BODY.width - 34}
        y2={RAIL_Y.top_neg + 9.5}
        stroke="#2563eb"
        strokeWidth="1.8"
        opacity="0.82"
      />
      <line
        x1={BB_BODY.x + 34}
        y1={RAIL_Y.bot_pos - 9.5}
        x2={BB_BODY.x + BB_BODY.width - 34}
        y2={RAIL_Y.bot_pos - 9.5}
        stroke="#dc2626"
        strokeWidth="1.8"
        opacity="0.82"
      />
      <line
        x1={BB_BODY.x + 34}
        y1={RAIL_Y.bot_neg + 9.5}
        x2={BB_BODY.x + BB_BODY.width - 34}
        y2={RAIL_Y.bot_neg + 9.5}
        stroke="#2563eb"
        strokeWidth="1.8"
        opacity="0.82"
      />

      {/* Rail +/- Polarity Symbols (left & right ends) */}
      {[BB_BODY.x + 22, BB_BODY.x + BB_BODY.width - 22].map((sx, i) => (
        <g
          key={i}
          fontFamily={SVG_MONO_FONT}
          fontSize="11"
          fontWeight="700"
          textAnchor="middle"
          dominantBaseline="central"
        >
          <text x={sx} y={RAIL_Y.top_pos} fill="#dc2626">
            +
          </text>
          <text x={sx} y={RAIL_Y.top_neg} fill="#2563eb">
            −
          </text>
          <text x={sx} y={RAIL_Y.bot_pos} fill="#dc2626">
            +
          </text>
          <text x={sx} y={RAIL_Y.bot_neg} fill="#2563eb">
            −
          </text>
        </g>
      ))}

      {/* Center DIP Trench Channel */}
      <rect
        x={BB_BODY.x + 12}
        y={222}
        width={BB_BODY.width - 24}
        height={24}
        rx="2"
        fill="url(#bb-trench-grad)"
        stroke="#cbd5e1"
        strokeWidth="0.7"
      />

      {/* Power Rail Tie-Point Holes (4 rails x 50 holes) */}
      {(
        [RAIL_Y.top_pos, RAIL_Y.top_neg, RAIL_Y.bot_pos, RAIL_Y.bot_neg] as const
      ).map((ry, rIdx) => (
        <g key={rIdx}>
          {railHoleXs.map((hx, cIdx) => (
            <rect
              key={cIdx}
              x={hx - 2.3}
              y={ry - 2.3}
              width="4.6"
              height="4.6"
              rx="0.7"
              fill="#1e242c"
              stroke="#9ca3af"
              strokeWidth="0.55"
            />
          ))}
        </g>
      ))}

      {/* Main Matrix Tie-Point Holes (10 rows A-J x 60 columns) */}
      {allMainRows.map((row) => {
        const y = ROW_Y[row];
        return (
          <g key={row}>
            {colXs.map((hx, cIdx) => (
              <rect
                key={cIdx}
                x={hx - 2.3}
                y={y - 2.3}
                width="4.6"
                height="4.6"
                rx="0.7"
                fill="#1d232b"
                stroke="#a1aab5"
                strokeWidth="0.55"
              />
            ))}
          </g>
        );
      })}

      {/* Column Numbers (1, 5, 10, ..., 60) top & bottom */}
      <g
        fontFamily={SVG_MONO_FONT}
        fontSize="8.5"
        fontWeight="600"
        fill="#525d6b"
        textAnchor="middle"
        style={SVG_TABULAR_STYLE}
      >
        {LABEL_COLS.map((c) => {
          const x = BB_COL_START_X + (c - 1) * BB_COL_PITCH;
          return (
            <g key={c}>
              <text x={x} y={126}>
                {c}
              </text>
              <text x={x} y={348}>
                {c}
              </text>
            </g>
          );
        })}
      </g>

      {/* Row Letters (J..F and E..A) left & right */}
      <g
        fontFamily={SVG_MONO_FONT}
        fontSize="8.5"
        fontWeight="700"
        fill="#525d6b"
        textAnchor="middle"
        dominantBaseline="central"
      >
        {allMainRows.map((row) => (
          <g key={row}>
            <text x={BB_BODY.x + 25} y={ROW_Y[row]}>
              {row}
            </text>
            <text x={BB_BODY.x + BB_BODY.width - 25} y={ROW_Y[row]}>
              {row}
            </text>
          </g>
        ))}
      </g>
    </g>
  );
});

/**
 * Anchors bench power/signal leads onto physical left-rail binding posts mounted
 * inside the brushed aluminum breadboard plate margin so leads never float or arc
 * outside the breadboard silhouette or viewport.
 */
function anchorBenchLeadWire(wire: BreadboardWireDef): BreadboardWireDef {
  if (!wire.isBenchLead) return wire;

  const postX = BB_PLATE.x + 17; // centered in the 34px left aluminum rail margin (112..146)
  const target = wire.segment.p3;

  // Top power rail lead (red or yellow -> top_pos)
  if (target.y <= 115) {
    const postPos = { x: postX, y: 86 };
    return {
      ...wire,
      segment: {
        p0: postPos,
        p1: { x: postX + 20, y: 55 },
        p2: { x: Math.max(postX + 46, target.x - 20), y: 55 },
        p3: target,
      },
    };
  }

  // Bottom ground / negative rail lead (black -> bot_neg)
  if (target.y >= 355) {
    const postPos = { x: postX, y: 382 };
    return {
      ...wire,
      segment: {
        p0: postPos,
        p1: { x: postX + 20, y: 413 },
        p2: { x: Math.max(postX + 46, target.x - 20), y: 413 },
        p3: target,
      },
    };
  }

  // Middle bench signal lead (e.g. Lab 05 Vin yellow lead)
  const postY = Math.min(Math.max(target.y, 142), 326);
  const postPos = { x: postX, y: postY };
  return {
    ...wire,
    segment: {
      p0: postPos,
      p1: { x: postX + 46, y: postY - 24 },
      p2: { x: Math.max(postX + 90, target.x - 40), y: target.y - 24 },
      p3: target,
    },
  };
}

/** Hardware banana binding post mounted on the left aluminum rail of the breadboard plate. */
function BenchBindingPost({ wire }: { wire: BreadboardWireDef }) {
  const { x, y } = wire.segment.p0;
  const isRed = wire.color === 'red';
  const isYellow = wire.color === 'yellow';
  const ringFill = isRed ? '#dc2626' : isYellow ? '#eab308' : '#1e293b';
  const ringStroke = isRed ? '#fca5a5' : isYellow ? '#fef08a' : '#64748b';
  const symbol = isRed ? '+' : isYellow ? 'IN' : '−';
  const symbolColor = isRed ? '#b91c1c' : isYellow ? '#a16207' : '#334155';
  const labelY = y < 120 ? y + 17 : y > 340 ? y - 16 : y + 17;

  return (
    <g pointerEvents="none">
      {/* Cast shadow on aluminum plate */}
      <circle cx={x + 1.2} cy={y + 2} r="9.5" fill="rgba(15, 23, 42, 0.45)" />
      {/* Outer machined hex/washer bezel */}
      <circle cx={x} cy={y} r="9" fill="#cbd5e1" stroke="#475569" strokeWidth="1" />
      {/* Color-coded insulated knurled binding post ring */}
      <circle cx={x} cy={y} r="6.8" fill={ringFill} stroke={ringStroke} strokeWidth="0.9" />
      {/* Inner brass socket recess */}
      <circle cx={x} cy={y} r="3.2" fill="#0f172a" stroke="#d4af37" strokeWidth="1" />
      {/* Polarity silkscreen */}
      <text
        x={x}
        y={labelY}
        textAnchor="middle"
        dominantBaseline="central"
        fontFamily={SVG_MONO_FONT}
        fontSize={symbol.length > 1 ? '7.5' : '10'}
        fontWeight="800"
        fill={symbolColor}
      >
        {symbol}
      </text>
    </g>
  );
}

/** Renders a realistic curved insulated breadboard jumper wire or bench lead. */
function BreadboardWire({
  wire,
  onSelectNode,
}: {
  wire: BreadboardWireDef;
  onSelectNode?: (nodeId: string) => void;
}) {
  const palette = WIRE_PALETTE[wire.color];
  const d = cubicToSvgPath(wire.segment);
  const strokeW = wire.isBenchLead ? 4.8 : 3.6;
  const shadowW = wire.isBenchLead ? 6.4 : 5.2;

  return (
    <g>
      <g pointerEvents="none">
        {/* Cast shadow on breadboard */}
        <path
          d={d}
          fill="none"
          stroke="rgba(15, 23, 42, 0.34)"
          strokeWidth={shadowW}
          strokeLinecap="round"
          transform="translate(1.8, 3.2)"
        />
        {/* Outer darker outline */}
        <path
          d={d}
          fill="none"
          stroke={palette.dark}
          strokeWidth={strokeW + 1.1}
          strokeLinecap="round"
        />
        {/* Main insulated wire jacket */}
        <path d={d} fill="none" stroke={palette.base} strokeWidth={strokeW} strokeLinecap="round" />
        {/* Cylindrical specular highlight */}
        <path
          d={d}
          fill="none"
          stroke={palette.highlight}
          strokeWidth={wire.isBenchLead ? 1.3 : 1.0}
          strokeLinecap="round"
          opacity="0.65"
          transform="translate(-0.5, -0.7)"
        />
        {/* Exposed tinned metal pins entering tie-points */}
        {!wire.isBenchLead && (
          <circle
            cx={wire.segment.p0.x}
            cy={wire.segment.p0.y}
            r="2.4"
            fill="#cbd5e1"
            stroke="#475569"
            strokeWidth="0.7"
          />
        )}
        <circle
          cx={wire.segment.p3.x}
          cy={wire.segment.p3.y}
          r="2.4"
          fill="#cbd5e1"
          stroke="#475569"
          strokeWidth="0.7"
        />
      </g>

      {/* Subtle clickable hit area so clicking a wire probes its electrical node */}
      {onSelectNode && (
        <path
          d={d}
          fill="none"
          stroke="transparent"
          strokeWidth={11}
          strokeLinecap="round"
          pointerEvents="stroke"
          className="cursor-pointer"
          onClick={(e) => {
            e.stopPropagation();
            onSelectNode(wire.nodeId);
          }}
        />
      )}
    </g>
  );
}

/** Tactile Axial Resistor with live dynamic 4-band color code & thermal overload halo. */
function TactileResistor({
  placement,
  comp,
  readout,
  selected,
  hybrid,
  onSelect,
}: {
  placement: BreadboardComponentPlacement;
  comp: Extract<CircuitComponent, { type: 'resistor' }>;
  readout?: ComponentReadout;
  selected: boolean;
  hybrid: boolean;
  onSelect: () => void;
}) {
  const { p1, p2, center } = placement;
  const angleDeg = (Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180) / Math.PI;
  const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  const bodyW = Math.min(Math.max(dist * 0.56, 48), 64);
  const bodyH = 18;

  const bands = computeResistorBands(comp.resistance);
  const power = readout?.power ?? 0;
  const rated = comp.ratedPower ?? 0.25;
  const loadRatio = rated > 0 ? power / rated : 0;
  const isOverheated = readout?.overheated === true || loadRatio > 1.0;
  const isWarm = !isOverheated && loadRatio >= 0.7;

  const bandOffsets = [-bodyW * 0.3, -bodyW * 0.13, bodyW * 0.04, bodyW * 0.27];

  return (
    <g
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      className="cursor-pointer group"
    >
      {/* Thermal Overload / High-Load Pulsing Halo */}
      {(isOverheated || isWarm) && (
        <g pointerEvents="none">
          <ellipse
            cx={center.x}
            cy={center.y}
            rx={bodyW * 0.78}
            ry={24}
            fill={isOverheated ? 'url(#bb-thermal-red)' : 'url(#bb-thermal-amber)'}
          >
            <animate
              attributeName="opacity"
              values={isOverheated ? '0.95;0.48;0.95' : '0.68;0.34;0.68'}
              dur={isOverheated ? '1.1s' : '1.9s'}
              repeatCount="indefinite"
            />
          </ellipse>
        </g>
      )}

      {/* Selection ring */}
      {selected && (
        <rect
          x={center.x - bodyW * 0.65}
          y={center.y - 18}
          width={bodyW * 1.3}
          height="36"
          rx="8"
          fill="rgba(34, 211, 238, 0.12)"
          stroke="#22d3ee"
          strokeWidth="1.6"
          strokeDasharray="4 3"
        />
      )}

      <g transform={`translate(${center.x.toFixed(1)}, ${center.y.toFixed(1)}) rotate(${angleDeg.toFixed(1)})`}>
        {/* Axial tinned steel leads */}
        <line
          x1={-dist / 2}
          y1="0"
          x2={dist / 2}
          y2="0"
          stroke="rgba(15,23,42,0.32)"
          strokeWidth="4.2"
          transform="translate(1, 2.5)"
        />
        <line x1={-dist / 2} y1="0" x2={dist / 2} y2="0" stroke="#94a3b8" strokeWidth="3.2" />
        <line x1={-dist / 2} y1="-0.8" x2={dist / 2} y2="-0.8" stroke="#f1f5f9" strokeWidth="1" />

        {/* Insertion sockets */}
        <circle cx={-dist / 2} cy="0" r="2.6" fill="#e2e8f0" stroke="#475569" strokeWidth="0.8" />
        <circle cx={dist / 2} cy="0" r="2.6" fill="#e2e8f0" stroke="#475569" strokeWidth="0.8" />

        {/* Ceramic dog-bone resistor body with drop shadow */}
        <rect
          x={-bodyW / 2 + 1.5}
          y={-bodyH / 2 + 3}
          width={bodyW}
          height={bodyH}
          rx="6.5"
          fill="rgba(15, 23, 42, 0.38)"
        />
        <rect
          x={-bodyW / 2}
          y={-bodyH / 2}
          width={bodyW}
          height={bodyH}
          rx="6.5"
          fill="url(#bb-resistor-body)"
          stroke={isOverheated ? '#ef4444' : '#7c5c36'}
          strokeWidth={isOverheated ? 1.5 : 0.9}
        />

        {/* Dynamic 4-Band EIA Color Code */}
        {bands.map((band, idx) => (
          <g key={idx}>
            <rect
              x={bandOffsets[idx] - 2.6}
              y={-bodyH / 2 + 0.6}
              width="5.2"
              height={bodyH - 1.2}
              fill={band.hex}
            />
            <rect
              x={bandOffsets[idx] - 2.6}
              y={-bodyH / 2 + 1.8}
              width="5.2"
              height="3.2"
              fill={band.highlight}
              opacity="0.55"
            />
          </g>
        ))}

        {/* Ceramic specular highlight */}
        <rect
          x={-bodyW / 2 + 4}
          y={-bodyH / 2 + 2}
          width={bodyW - 8}
          height="3.2"
          rx="1.6"
          fill="#ffffff"
          opacity="0.32"
        />

        {/* Hybrid X-Ray glowing schematic zig-zag overlay */}
        {hybrid && (
          <path
            d={`M ${-dist / 2 + 4} 0 L -20 0 L -15 -9 L -7 9 L 1 -9 L 9 9 L 17 -9 L 21 0 L ${dist / 2 - 4} 0`}
            fill="none"
            stroke={isOverheated ? '#f87171' : '#facc15'}
            strokeWidth="2.1"
            strokeLinejoin="round"
            filter="url(#bb-xray-glow)"
            opacity="0.92"
          />
        )}
      </g>

      {/* Component value label */}
      <g pointerEvents="none">
        <text
          x={center.x + (placement.labelOffset?.x ?? 0)}
          y={center.y + (placement.labelOffset?.y ?? -24)}
          textAnchor="middle"
          fontFamily={SVG_MONO_FONT}
          fontSize="11"
          fontWeight="700"
          style={SVG_TABULAR_STYLE}
          fill={isOverheated ? '#fca5a5' : '#1e293b'}
          stroke={isOverheated ? '#450a0a' : '#f8fafc'}
          strokeWidth="3"
          paintOrder="stroke"
        >
          {comp.id} · {formatResistance(comp.resistance)}
        </text>
      </g>

      {/* Compact Thermal Warning Callout (matches docs/reference-ui.png) */}
      {(isOverheated || isWarm) && (
        <g pointerEvents="none">
          {/* Warning triangle above resistor */}
          <g transform={`translate(${center.x}, ${center.y - 42})`}>
            <polygon
              points="0,-10 10,7 -10,7"
              fill={isOverheated ? '#ef4444' : '#f59e0b'}
              stroke="#1e293b"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            <text
              x="0"
              y="4.2"
              textAnchor="middle"
              fontFamily={SVG_MONO_FONT}
              fontSize="10.5"
              fontWeight="800"
              fill="#0f172a"
            >
              !
            </text>
          </g>
          {/* Power callout pill below resistor */}
          <g transform={`translate(${center.x}, ${center.y + 34})`}>
            <rect
              x="-66"
              y="-15"
              width="132"
              height="30"
              rx="5"
              fill={isOverheated ? 'rgba(69, 10, 10, 0.94)' : 'rgba(24, 24, 27, 0.92)'}
              stroke={isOverheated ? '#ef4444' : '#f59e0b'}
              strokeWidth="1.3"
              filter="url(#bb-body-shadow)"
            />
            <text
              x="0"
              y="-2.5"
              textAnchor="middle"
              fontFamily={SVG_MONO_FONT}
              fontSize="9.5"
              fontWeight="700"
              style={SVG_TABULAR_STYLE}
              fill={isOverheated ? '#fecaca' : '#fde68a'}
            >
              Power: {formatPower(power)}
            </text>
            <text
              x="0"
              y="9.5"
              textAnchor="middle"
              fontFamily={SVG_MONO_FONT}
              fontSize="8.5"
              fontWeight="600"
              style={SVG_TABULAR_STYLE}
              fill={isOverheated ? '#f87171' : '#fbbf24'}
            >
              {rated.toFixed(2)} W max {isOverheated ? '· OVERHEAT' : ''}
            </text>
          </g>
        </g>
      )}
    </g>
  );
}

/** Tactile Electrolytic Capacitor with cylindrical aluminum top, polarity stripe, and bypass toggle visual. */
function TactileCapacitor({
  placement,
  comp,
  enabled,
  selected,
  hybrid,
  onSelect,
}: {
  placement: BreadboardComponentPlacement;
  comp: Extract<CircuitComponent, { type: 'capacitor' }>;
  enabled: boolean;
  selected: boolean;
  hybrid: boolean;
  onSelect: () => void;
}) {
  const { p1, p2, center } = placement;
  const capW = 36;
  const capH = 66;

  return (
    <g
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      className="cursor-pointer"
      opacity={enabled ? 1 : 0.44}
    >
      {/* Selection ring */}
      {selected && (
        <rect
          x={center.x - capW / 2 - 7}
          y={center.y - capH / 2 - 12}
          width={capW + 14}
          height={capH + 24}
          rx="10"
          fill="rgba(34, 211, 238, 0.12)"
          stroke="#22d3ee"
          strokeWidth="1.6"
          strokeDasharray="4 3"
        />
      )}

      {/* Wire leads into top (+) and bottom (-) holes */}
      <line x1={p1.x} y1={p1.y} x2={center.x} y2={center.y - capH / 2 + 8} stroke="#94a3b8" strokeWidth="3" />
      <line x1={p2.x} y1={p2.y} x2={center.x} y2={center.y + capH / 2 - 2} stroke="#94a3b8" strokeWidth="3" />
      <circle cx={p1.x} cy={p1.y} r="2.6" fill="#e2e8f0" stroke="#475569" strokeWidth="0.8" />
      <circle cx={p2.x} cy={p2.y} r="2.6" fill="#e2e8f0" stroke="#475569" strokeWidth="0.8" />

      {/* Ground cast shadow */}
      <ellipse cx={center.x + 5} cy={center.y + capH / 2 - 2} rx={capW * 0.56} ry={9} fill="rgba(15,23,42,0.4)" />

      {/* Cylindrical dark metallic sleeve */}
      <rect
        x={center.x - capW / 2}
        y={center.y - capH / 2 + 6}
        width={capW}
        height={capH - 10}
        rx="6"
        fill="url(#bb-cap-sleeve)"
        stroke="#0f172a"
        strokeWidth="1.1"
      />

      {/* Silver polarity stripe (negative side on right) */}
      <rect
        x={center.x + capW / 2 - 9}
        y={center.y - capH / 2 + 12}
        width="7.5"
        height={capH - 22}
        rx="2"
        fill="url(#bb-cap-stripe)"
        opacity="0.92"
      />
      {[-10, 4, 18].map((dy) => (
        <line
          key={dy}
          x1={center.x + capW / 2 - 7}
          y1={center.y + dy}
          x2={center.x + capW / 2 - 3.5}
          y2={center.y + dy}
          stroke="#1e293b"
          strokeWidth="1.5"
        />
      ))}

      {/* Vertical silkscreen value printed on capacitor jacket */}
      <text
        x={center.x - 4}
        y={center.y + 4}
        textAnchor="middle"
        dominantBaseline="central"
        transform={`rotate(-90, ${center.x - 4}, ${center.y + 4})`}
        fontFamily={SVG_MONO_FONT}
        fontSize="10"
        fontWeight="700"
        style={SVG_TABULAR_STYLE}
        fill="#e2e8f0"
        letterSpacing="0.3"
      >
        {formatCapacitance(comp.capacitance).replace(' ', '')}
      </text>

      {/* Brushed Aluminum Stamped Top Cap */}
      <ellipse
        cx={center.x}
        cy={center.y - capH / 2 + 10}
        rx={capW / 2}
        ry={8.5}
        fill="url(#bb-cap-top)"
        stroke="#475569"
        strokeWidth="1"
      />
      {/* Pressure relief K-vent cross */}
      <line
        x1={center.x - 9}
        y1={center.y - capH / 2 + 10}
        x2={center.x + 9}
        y2={center.y - capH / 2 + 10}
        stroke="#64748b"
        strokeWidth="1"
        opacity="0.7"
      />
      <line
        x1={center.x}
        y1={center.y - capH / 2 + 5}
        x2={center.x}
        y2={center.y - capH / 2 + 15}
        stroke="#64748b"
        strokeWidth="1"
        opacity="0.7"
      />

      {/* Hybrid X-Ray Glowing Cyan Capacitor Schematic Overlay */}
      {hybrid && enabled && (
        <g pointerEvents="none" filter="url(#bb-xray-glow)">
          <line
            x1={center.x}
            y1={p1.y}
            x2={center.x}
            y2={center.y - 6}
            stroke="#38bdf8"
            strokeWidth="2.2"
          />
          <line
            x1={center.x - 16}
            y1={center.y - 6}
            x2={center.x + 16}
            y2={center.y - 6}
            stroke="#67e8f9"
            strokeWidth="2.8"
          />
          <path
            d={`M ${center.x - 16} ${center.y + 8} Q ${center.x} ${center.y + 1} ${center.x + 16} ${center.y + 8}`}
            fill="none"
            stroke="#67e8f9"
            strokeWidth="2.6"
          />
          <line
            x1={center.x}
            y1={center.y + 5}
            x2={center.x}
            y2={p2.y}
            stroke="#38bdf8"
            strokeWidth="2.2"
          />
          <text
            x={center.x - 19}
            y={center.y - 10}
            fontFamily={SVG_MONO_FONT}
            fontSize="12"
            fontWeight="700"
            fill="#67e8f9"
          >
            +
          </text>
        </g>
      )}

      {/* Label above capacitor */}
      <text
        x={center.x + (placement.labelOffset?.x ?? 0)}
        y={center.y + (placement.labelOffset?.y ?? -50)}
        textAnchor="middle"
        fontFamily={SVG_MONO_FONT}
        fontSize="11"
        fontWeight="700"
        style={SVG_TABULAR_STYLE}
        fill="#1e293b"
        stroke="#f8fafc"
        strokeWidth="3"
        paintOrder="stroke"
        pointerEvents="none"
      >
        {comp.id} · {formatCapacitance(comp.capacitance)}
      </text>

      {/* Disconnected / Bypassed badge */}
      {!enabled && (
        <g transform={`translate(${center.x}, ${center.y})`} pointerEvents="none">
          <rect
            x="-36"
            y="-10"
            width="72"
            height="20"
            rx="4"
            fill="rgba(15, 23, 42, 0.92)"
            stroke="#f59e0b"
            strokeWidth="1.2"
          />
          <text
            x="0"
            y="3.5"
            textAnchor="middle"
            fontFamily={SVG_MONO_FONT}
            fontSize="8.8"
            fontWeight="700"
            fill="#fcd34d"
          >
            OFF · OPEN
          </text>
        </g>
      )}
    </g>
  );
}

/** Tactile 1N4007 Axial Signal Diode with cathode band & subtle forward-conduction illumination. */
function TactileDiode({
  placement,
  comp,
  readout,
  selected,
  hybrid,
  onSelect,
}: {
  placement: BreadboardComponentPlacement;
  comp: Extract<CircuitComponent, { type: 'diode' }>;
  readout?: ComponentReadout;
  selected: boolean;
  hybrid: boolean;
  onSelect: () => void;
}) {
  const { p1, p2, center } = placement;
  const angleDeg = (Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180) / Math.PI;
  const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  const bodyW = Math.min(Math.max(dist * 0.42, 34), 46);
  const bodyH = 15;
  const conducting = readout?.conducting === true;

  return (
    <g
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      className="cursor-pointer"
    >
      {/* Subtle golden conduction halo when forward-biased */}
      {conducting && (
        <ellipse
          cx={center.x}
          cy={center.y}
          rx={bodyW * 0.72}
          ry={19}
          fill="url(#bb-diode-glow)"
          transform={`rotate(${angleDeg.toFixed(1)}, ${center.x.toFixed(1)}, ${center.y.toFixed(1)})`}
          pointerEvents="none"
        />
      )}

      {selected && (
        <circle
          cx={center.x}
          cy={center.y}
          r="24"
          fill="rgba(34, 211, 238, 0.12)"
          stroke="#22d3ee"
          strokeWidth="1.5"
          strokeDasharray="4 3"
        />
      )}

      <g transform={`translate(${center.x.toFixed(1)}, ${center.y.toFixed(1)}) rotate(${angleDeg.toFixed(1)})`}>
        {/* Axial leads */}
        <line
          x1={-dist / 2}
          y1="0"
          x2={dist / 2}
          y2="0"
          stroke="rgba(15, 23, 42, 0.34)"
          strokeWidth="4"
          transform="translate(1, 2.5)"
        />
        <line x1={-dist / 2} y1="0" x2={dist / 2} y2="0" stroke="#94a3b8" strokeWidth="3" />
        <line x1={-dist / 2} y1="-0.7" x2={dist / 2} y2="-0.7" stroke="#f1f5f9" strokeWidth="0.9" />
        <circle cx={-dist / 2} cy="0" r="2.5" fill="#e2e8f0" stroke="#475569" strokeWidth="0.8" />
        <circle cx={dist / 2} cy="0" r="2.5" fill="#e2e8f0" stroke="#475569" strokeWidth="0.8" />

        {/* Epoxy cylindrical body */}
        <rect
          x={-bodyW / 2 + 1.5}
          y={-bodyH / 2 + 2.8}
          width={bodyW}
          height={bodyH}
          rx="3"
          fill="rgba(15, 23, 42, 0.4)"
        />
        <rect
          x={-bodyW / 2}
          y={-bodyH / 2}
          width={bodyW}
          height={bodyH}
          rx="3"
          fill="url(#bb-diode-body)"
          stroke={conducting ? '#facc15' : '#0f172a'}
          strokeWidth={conducting ? 1.2 : 0.9}
        />

        {/* Metallic Silver Cathode Band (toward p2 = cathode) */}
        <rect
          x={bodyW / 2 - 9}
          y={-bodyH / 2 + 0.5}
          width="5"
          height={bodyH - 1}
          fill="#cbd5e1"
        />
        <rect
          x={bodyW / 2 - 9}
          y={-bodyH / 2 + 1.5}
          width="5"
          height="3.2"
          fill="#ffffff"
          opacity="0.7"
        />

        {/* Specular highlight */}
        <rect
          x={-bodyW / 2 + 2}
          y={-bodyH / 2 + 1.8}
          width={bodyW - 4}
          height="2.5"
          rx="1"
          fill="#ffffff"
          opacity="0.22"
        />

        {/* Hybrid X-Ray Glowing Diode Symbol Overlay */}
        {hybrid && (
          <g filter="url(#bb-xray-glow)" opacity={conducting ? 1 : 0.62}>
            <line
              x1={-dist / 2 + 3}
              y1="0"
              x2={-9}
              y2="0"
              stroke="#facc15"
              strokeWidth="2.1"
            />
            <polygon
              points="-9,-10 9,0 -9,10"
              fill={conducting ? 'rgba(250, 204, 21, 0.32)' : 'rgba(250, 204, 21, 0.08)'}
              stroke="#fde047"
              strokeWidth="2.1"
              strokeLinejoin="round"
            />
            <line x1="9" y1="-10" x2="9" y2="10" stroke="#fde047" strokeWidth="2.4" />
            <line
              x1="9"
              y1="0"
              x2={dist / 2 - 3}
              y2="0"
              stroke="#facc15"
              strokeWidth="2.1"
            />
          </g>
        )}
      </g>

      {/* Silkscreen label */}
      <text
        x={center.x + (placement.labelOffset?.x ?? 0)}
        y={center.y + (placement.labelOffset?.y ?? -20)}
        textAnchor="middle"
        fontFamily={SVG_MONO_FONT}
        fontSize="10.2"
        fontWeight="700"
        fill={conducting ? '#b45309' : '#334155'}
        stroke="#f8fafc"
        strokeWidth="2.8"
        paintOrder="stroke"
        pointerEvents="none"
      >
        {comp.id} {placement.partCode ?? '1N4007'}
      </text>
    </g>
  );
}

/** Tactile 5mm Translucent LED with proportional brightness glow and burned/cracked overcurrent badge. */
function TactileLed({
  placement,
  comp,
  readout,
  selected,
  hybrid,
  onSelect,
}: {
  placement: BreadboardComponentPlacement;
  comp: Extract<CircuitComponent, { type: 'led' }>;
  readout?: ComponentReadout;
  selected: boolean;
  hybrid: boolean;
  onSelect: () => void;
}) {
  const { p1, p2, center } = placement;
  const palette = LED_PALETTE[comp.color ?? 'red'] ?? LED_PALETTE.red;
  const current = Math.max(readout?.current ?? 0, 0);
  const maxI = comp.maxCurrent ?? 0.02;
  const burned = readout?.burnedOut === true || current > maxI * 1.02;
  const brightness = burned ? 0 : Math.min(current / (maxI * 0.85), 1.25);

  return (
    <g
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      className="cursor-pointer"
    >
      {/* Leads into tie-points */}
      <line x1={p1.x} y1={p1.y} x2={center.x} y2={center.y - 12} stroke="#94a3b8" strokeWidth="3" />
      <line x1={p2.x} y1={p2.y} x2={center.x} y2={center.y + 12} stroke="#94a3b8" strokeWidth="3" />
      <circle cx={p1.x} cy={p1.y} r="2.6" fill="#e2e8f0" stroke="#475569" strokeWidth="0.8" />
      <circle cx={p2.x} cy={p2.y} r="2.6" fill="#e2e8f0" stroke="#475569" strokeWidth="0.8" />

      {/* Proportional LED Radial Illumination Bloom */}
      {brightness > 0.02 && !burned && (
        <g pointerEvents="none">
          <circle
            cx={center.x}
            cy={center.y}
            r={24 + brightness * 24}
            fill={palette.glow}
            opacity={Math.min(brightness * 0.36, 0.5)}
            filter="url(#bb-led-bloom)"
          />
          <circle
            cx={center.x}
            cy={center.y}
            r={16 + brightness * 8}
            fill={palette.glow}
            opacity={Math.min(brightness * 0.48, 0.65)}
          />
        </g>
      )}

      {/* Burned-out smoke/red warning aura */}
      {burned && (
        <circle
          cx={center.x}
          cy={center.y}
          r="28"
          fill="url(#bb-thermal-red)"
          pointerEvents="none"
        >
          <animate attributeName="opacity" values="0.9;0.45;0.9" dur="1s" repeatCount="indefinite" />
        </circle>
      )}

      {selected && (
        <circle
          cx={center.x}
          cy={center.y}
          r="26"
          fill="rgba(34, 211, 238, 0.12)"
          stroke="#22d3ee"
          strokeWidth="1.6"
          strokeDasharray="4 3"
        />
      )}

      {/* Drop shadow */}
      <circle cx={center.x + 2.5} cy={center.y + 4} r="17.5" fill="rgba(15, 23, 42, 0.42)" />

      {/* Outer translucent flanged LED rim */}
      <circle
        cx={center.x}
        cy={center.y}
        r="17"
        fill={burned ? '#272024' : palette.body}
        fillOpacity={burned ? 0.92 : 0.42 + Math.min(brightness, 1) * 0.45}
        stroke={burned ? '#ef4444' : palette.body}
        strokeWidth="1.8"
      />
      {/* Inner dome */}
      <circle
        cx={center.x}
        cy={center.y}
        r="12.5"
        fill={burned ? '#181316' : palette.body}
        fillOpacity={burned ? 0.95 : 0.6 + Math.min(brightness, 1) * 0.38}
      />

      {/* Internal metallic lead frame posts */}
      <rect x={center.x - 5.5} y={center.y - 4} width="4" height="8" rx="0.8" fill="#475569" opacity="0.65" />
      <rect x={center.x + 1.5} y={center.y - 5.5} width="4.5" height="11" rx="0.8" fill="#475569" opacity="0.65" />

      {/* Bright glowing LED die core */}
      {brightness > 0.03 && !burned && (
        <circle
          cx={center.x}
          cy={center.y}
          r={4.5 + brightness * 3}
          fill={palette.core}
          opacity={Math.min(0.45 + brightness * 0.55, 1)}
        />
      )}

      {/* Cracked dome lines on LED_OVERCURRENT */}
      {burned && (
        <path
          d={`M ${center.x - 10} ${center.y - 8} L ${center.x - 2} ${center.y - 1} L ${center.x + 8} ${center.y - 6} M ${center.x - 2} ${center.y - 1} L ${center.x + 5} ${center.y + 10} M ${center.x - 2} ${center.y - 1} L ${center.x - 9} ${center.y + 7}`}
          fill="none"
          stroke="#fca5a5"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      )}

      {/* Glass lens specular crescent */}
      <ellipse
        cx={center.x - 4.5}
        cy={center.y - 5}
        rx="4.2"
        ry="2.5"
        transform={`rotate(-35, ${center.x - 4.5}, ${center.y - 5})`}
        fill="#ffffff"
        opacity={burned ? 0.2 : 0.65}
      />

      {/* Hybrid X-Ray LED schematic overlay */}
      {hybrid && (
        <g pointerEvents="none" filter="url(#bb-xray-glow)">
          <polygon
            points={`${center.x - 9},${center.y - 8} ${center.x + 9},${center.y - 8} ${center.x},${center.y + 8}`}
            fill="rgba(250, 204, 21, 0.22)"
            stroke="#fde047"
            strokeWidth="2"
          />
          <line
            x1={center.x - 9}
            y1={center.y + 8}
            x2={center.x + 9}
            y2={center.y + 8}
            stroke="#fde047"
            strokeWidth="2.2"
          />
          {/* Emitted photon arrows */}
          <path
            d={`M ${center.x + 12} ${center.y - 3} L ${center.x + 22} ${center.y - 10} M ${center.x + 13} ${center.y + 4} L ${center.x + 23} ${center.y - 3}`}
            stroke="#fde047"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </g>
      )}

      {/* Label */}
      <text
        x={center.x + (placement.labelOffset?.x ?? 0)}
        y={center.y + (placement.labelOffset?.y ?? -32)}
        textAnchor="middle"
        fontFamily={SVG_MONO_FONT}
        fontSize="11"
        fontWeight="700"
        style={SVG_TABULAR_STYLE}
        fill={burned ? '#fca5a5' : '#1e293b'}
        stroke={burned ? '#450a0a' : '#f8fafc'}
        strokeWidth="3"
        paintOrder="stroke"
        pointerEvents="none"
      >
        {comp.id} ({(current * 1000).toFixed(1)} mA)
      </text>

      {/* Burned / Overcurrent Warning Badge */}
      {burned && (
        <g transform={`translate(${center.x}, ${center.y + 34})`} pointerEvents="none">
          <rect
            x="-70"
            y="-12"
            width="140"
            height="24"
            rx="5"
            fill="rgba(69, 10, 10, 0.95)"
            stroke="#ef4444"
            strokeWidth="1.3"
          />
          <text
            x="0"
            y="3.5"
            textAnchor="middle"
            fontFamily={SVG_MONO_FONT}
            fontSize="9"
            fontWeight="700"
            style={SVG_TABULAR_STYLE}
            fill="#fecaca"
          >
            BURNED · &gt;{(maxI * 1000).toFixed(0)} mA MAX
          </text>
        </g>
      )}
    </g>
  );
}

/** Tactile DIP-8 Integrated Circuit (LM741 / 555) spanning the center trench with Pin-1 notch. */
function TactileDip8Ic({
  placement,
  comp,
  readout,
  selected,
  hybrid,
  onSelect,
}: {
  placement: BreadboardComponentPlacement;
  comp: CircuitComponent;
  readout?: ComponentReadout;
  selected: boolean;
  hybrid: boolean;
  onSelect: () => void;
}) {
  const startCol = placement.dipStartCol ?? 25;
  const x0 = BB_COL_START_X + (startCol - 1) * BB_COL_PITCH;
  const x3 = BB_COL_START_X + (startCol + 2) * BB_COL_PITCH;
  const cx = (x0 + x3) / 2;
  const topPinY = ROW_Y.F;
  const botPinY = ROW_Y.E;
  const cy = (topPinY + botPinY) / 2;
  const bodyW = x3 - x0 + 18;
  const bodyH = 40;

  const isClipping = readout?.clipping === true;
  const pinXs = [0, 1, 2, 3].map((i) => BB_COL_START_X + (startCol - 1 + i) * BB_COL_PITCH);

  return (
    <g
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      className="cursor-pointer"
    >
      {selected && (
        <rect
          x={cx - bodyW / 2 - 6}
          y={cy - bodyH / 2 - 12}
          width={bodyW + 12}
          height={bodyH + 24}
          rx="8"
          fill="rgba(34, 211, 238, 0.12)"
          stroke="#22d3ee"
          strokeWidth="1.6"
          strokeDasharray="4 3"
        />
      )}

      {/* 8 Silver Gull-Wing IC Legs (4 top row F, 4 bottom row E) */}
      {pinXs.map((px, i) => (
        <g key={i}>
          <rect
            x={px - 2.3}
            y={topPinY - 2}
            width="4.6"
            height={cy - bodyH / 2 - topPinY + 5}
            rx="1"
            fill="url(#bb-pin-silver)"
            stroke="#475569"
            strokeWidth="0.6"
          />
          <rect
            x={px - 2.3}
            y={cy + bodyH / 2 - 3}
            width="4.6"
            height={botPinY - (cy + bodyH / 2) + 5}
            rx="1"
            fill="url(#bb-pin-silver)"
            stroke="#475569"
            strokeWidth="0.6"
          />
        </g>
      ))}

      {/* IC Cast Shadow */}
      <rect
        x={cx - bodyW / 2 + 2.5}
        y={cy - bodyH / 2 + 4}
        width={bodyW}
        height={bodyH}
        rx="3.5"
        fill="rgba(15, 23, 42, 0.48)"
      />

      {/* Matte Black Epoxy DIP-8 Body */}
      <rect
        x={cx - bodyW / 2}
        y={cy - bodyH / 2}
        width={bodyW}
        height={bodyH}
        rx="3.5"
        fill="url(#bb-ic-body)"
        stroke={isClipping ? '#f59e0b' : '#334155'}
        strokeWidth={isClipping ? 1.6 : 1}
      />

      {/* Inner molded bevel */}
      <rect
        x={cx - bodyW / 2 + 2.5}
        y={cy - bodyH / 2 + 2.5}
        width={bodyW - 5}
        height={bodyH - 5}
        rx="2"
        fill="none"
        stroke="rgba(255,255,255,0.08)"
        strokeWidth="0.8"
      />

      {/* Pin-1 Semicircular Orientation Notch (left edge) + Pin-1 Dot */}
      <path
        d={`M ${cx - bodyW / 2} ${cy - 6} A 6 6 0 0 1 ${cx - bodyW / 2} ${cy + 6}`}
        fill="#0b0f14"
        stroke="#475569"
        strokeWidth="0.8"
      />
      <circle cx={cx - bodyW / 2 + 8} cy={cy + bodyH / 2 - 8} r="2.2" fill="#64748b" />

      {/* Laser-etched IC Silkscreen */}
      <text
        x={cx + 3}
        y={cy - 3}
        textAnchor="middle"
        fontFamily={SVG_MONO_FONT}
        fontSize="10"
        fontWeight="700"
        fill="#cbd5e1"
        letterSpacing="0.6"
      >
        {placement.partCode ?? 'LM741'}
      </text>
      <text
        x={cx + 3}
        y={cy + 9}
        textAnchor="middle"
        fontFamily={SVG_MONO_FONT}
        fontSize="7.2"
        fill="#94a3b8"
      >
        {comp.id} · DIP-8
      </text>

      {/* Hybrid X-Ray Glowing Op-Amp Triangle Overlay */}
      {hybrid && (
        <g pointerEvents="none" filter="url(#bb-xray-glow)">
          <polygon
            points={`${cx - 16},${cy - 14} ${cx - 16},${cy + 14} ${cx + 18},${cy}`}
            fill="rgba(34, 211, 238, 0.18)"
            stroke="#38bdf8"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <text
            x={cx - 11}
            y={cy - 4}
            fontFamily={SVG_MONO_FONT}
            fontSize="9"
            fontWeight="700"
            fill="#67e8f9"
          >
            −
          </text>
          <text
            x={cx - 11}
            y={cy + 9}
            fontFamily={SVG_MONO_FONT}
            fontSize="9"
            fontWeight="700"
            fill="#67e8f9"
          >
            +
          </text>
        </g>
      )}

      {/* Rail Clipping Badge */}
      {isClipping && (
        <g transform={`translate(${cx}, ${cy + 36})`} pointerEvents="none">
          <rect
            x="-56"
            y="-11"
            width="112"
            height="22"
            rx="4"
            fill="rgba(69, 26, 3, 0.94)"
            stroke="#f59e0b"
            strokeWidth="1.2"
          />
          <text
            x="0"
            y="3.5"
            textAnchor="middle"
            fontFamily={SVG_MONO_FONT}
            fontSize="8.8"
            fontWeight="700"
            fill="#fde68a"
          >
            {readout?.opAmpRegion === 'sat_pos' ? 'CLIP +RAIL' : 'CLIP −RAIL'}
          </text>
        </g>
      )}
    </g>
  );
}

/** Tactile Breadboard SPST Toggle Switch (Lab 07 Coil Switch). */
function TactileSwitch({
  placement,
  comp,
  selected,
  hybrid,
  onSelect,
}: {
  placement: BreadboardComponentPlacement;
  comp: Extract<CircuitComponent, { type: 'switch' }>;
  selected: boolean;
  hybrid: boolean;
  onSelect: () => void;
}) {
  const { p1, p2, center } = placement;
  const closed = comp.closed;
  const w = Math.max(Math.abs(p2.x - p1.x) + 12, 54);
  const h = 32;

  return (
    <g
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      className="cursor-pointer"
    >
      {selected && (
        <rect
          x={center.x - w / 2 - 6}
          y={center.y - h / 2 - 6}
          width={w + 12}
          height={h + 12}
          rx="8"
          fill="rgba(34, 211, 238, 0.12)"
          stroke="#22d3ee"
          strokeWidth="1.6"
          strokeDasharray="4 3"
        />
      )}
      <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="#94a3b8" strokeWidth="3" />
      <rect
        x={center.x - w / 2}
        y={center.y - h / 2}
        width={w}
        height={h}
        rx="6"
        fill="#1e293b"
        stroke={closed ? '#10b981' : '#64748b'}
        strokeWidth="1.5"
        filter="url(#bb-body-shadow)"
      />
      {/* Slide toggle track */}
      <rect
        x={center.x - 18}
        y={center.y - 7}
        width="36"
        height="14"
        rx="7"
        fill="#0f172a"
        stroke="#475569"
        strokeWidth="1"
      />
      {/* Illuminated slide knob */}
      <circle
        cx={closed ? center.x + 10 : center.x - 10}
        cy={center.y}
        r="5.5"
        fill={closed ? '#39ff9c' : '#94a3b8'}
      />
      {hybrid && (
        <g pointerEvents="none" filter="url(#bb-xray-glow)">
          <line
            x1={p1.x}
            y1={center.y}
            x2={center.x - 10}
            y2={center.y}
            stroke="#facc15"
            strokeWidth="2"
          />
          <line
            x1={center.x - 10}
            y1={center.y}
            x2={center.x + 10}
            y2={closed ? center.y : center.y - 10}
            stroke={closed ? '#39ff9c' : '#f59e0b'}
            strokeWidth="2.4"
          />
          <line
            x1={center.x + 10}
            y1={center.y}
            x2={p2.x}
            y2={center.y}
            stroke="#facc15"
            strokeWidth="2"
          />
        </g>
      )}
      <text
        x={center.x + (placement.labelOffset?.x ?? 0)}
        y={center.y + (placement.labelOffset?.y ?? -26)}
        textAnchor="middle"
        fontFamily={SVG_MONO_FONT}
        fontSize="10.2"
        fontWeight="700"
        fill={closed ? '#065f46' : '#334155'}
        stroke="#f8fafc"
        strokeWidth="3"
        paintOrder="stroke"
        pointerEvents="none"
      >
        {comp.id} · {closed ? 'CLOSED' : 'OPEN'}
      </text>
    </g>
  );
}

/** Tactile Breadboard E-I Core Transformer Module (Lab 06). */
function TactileTransformer({
  placement,
  comp,
  readout,
  selected,
  hybrid,
  onSelect,
}: {
  placement: BreadboardComponentPlacement;
  comp: Extract<CircuitComponent, { type: 'transformer' }>;
  readout?: ComponentReadout;
  selected: boolean;
  hybrid: boolean;
  onSelect: () => void;
}) {
  const { center } = placement;
  const w = 128;
  const h = 84;
  const vp = readout?.primaryVoltage ?? 0;
  const vs = readout?.secondaryVoltage ?? 0;
  const fluxGlow = Math.min(Math.abs(vp) / 8, 1);

  return (
    <g
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      className="cursor-pointer"
    >
      {selected && (
        <rect
          x={center.x - w / 2 - 7}
          y={center.y - h / 2 - 7}
          width={w + 14}
          height={h + 14}
          rx="10"
          fill="rgba(34, 211, 238, 0.12)"
          stroke="#22d3ee"
          strokeWidth="1.6"
          strokeDasharray="4 3"
        />
      )}
      {/* Laminated Steel E-I Core Frame */}
      <rect
        x={center.x - w / 2}
        y={center.y - h / 2}
        width={w}
        height={h}
        rx="6"
        fill="#334155"
        stroke="#94a3b8"
        strokeWidth="1.5"
        filter="url(#bb-body-shadow)"
      />
      {/* Core laminations texture */}
      {[-30, -18, -6, 6, 18, 30].map((dy) => (
        <line
          key={dy}
          x1={center.x - w / 2 + 4}
          y1={center.y + dy}
          x2={center.x + w / 2 - 4}
          y2={center.y + dy}
          stroke="#475569"
          strokeWidth="1"
          opacity="0.7"
        />
      ))}
      {/* Primary Copper Bobbin (Left) */}
      <rect
        x={center.x - 46}
        y={center.y - 30}
        width="32"
        height="60"
        rx="4"
        fill="#b45309"
        stroke="#f59e0b"
        strokeWidth={1 + fluxGlow * 0.8}
      />
      {/* Secondary Copper Bobbin (Right) */}
      <rect
        x={center.x + 14}
        y={center.y - 30}
        width="32"
        height="60"
        rx="4"
        fill="#9a3412"
        stroke="#38bdf8"
        strokeWidth={1 + fluxGlow * 0.8}
      />
      {/* Central magnetic iron core bar */}
      <rect
        x={center.x - 6}
        y={center.y - 34}
        width="12"
        height="68"
        rx="2"
        fill="#64748b"
        stroke={vp >= 0 ? '#38bdf8' : '#f59e0b'}
        strokeWidth="1.2"
        opacity={0.7 + fluxGlow * 0.3}
      />
      {hybrid && (
        <g pointerEvents="none" filter="url(#bb-xray-glow)">
          <line x1={center.x - 4} y1={center.y - 26} x2={center.x - 4} y2={center.y + 26} stroke="#38bdf8" strokeWidth="2.2" />
          <line x1={center.x + 4} y1={center.y - 26} x2={center.x + 4} y2={center.y + 26} stroke="#38bdf8" strokeWidth="2.2" />
        </g>
      )}
      <text
        x={center.x}
        y={center.y + (placement.labelOffset?.y ?? -54)}
        textAnchor="middle"
        fontFamily={SVG_MONO_FONT}
        fontSize="10.5"
        fontWeight="700"
        style={SVG_TABULAR_STYLE}
        fill="#1e293b"
        stroke="#f8fafc"
        strokeWidth="3"
        paintOrder="stroke"
        pointerEvents="none"
      >
        {comp.id} · n={comp.turnsRatio.toFixed(2)} ({vp < 0 ? `−${Math.abs(vp).toFixed(1)}` : vp.toFixed(1)} V → {vs < 0 ? `−${Math.abs(vs).toFixed(1)}` : vs.toFixed(1)} V)
      </text>
    </g>
  );
}

/** Tactile Breadboard SPDT Relay Cube with live armature indicator (Lab 07). */
function TactileRelay({
  placement,
  comp,
  readout,
  selected,
  hybrid,
  onSelect,
}: {
  placement: BreadboardComponentPlacement;
  comp: Extract<CircuitComponent, { type: 'relay' }>;
  readout?: ComponentReadout;
  selected: boolean;
  hybrid: boolean;
  onSelect: () => void;
}) {
  const { center } = placement;
  const w = 108;
  const h = 64;
  const energized = readout?.energized === true;
  const contact = readout?.activeContact ?? (energized ? 'NO' : 'NC');

  return (
    <g
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      className="cursor-pointer"
    >
      {selected && (
        <rect
          x={center.x - w / 2 - 7}
          y={center.y - h / 2 - 7}
          width={w + 14}
          height={h + 14}
          rx="10"
          fill="rgba(34, 211, 238, 0.12)"
          stroke="#22d3ee"
          strokeWidth="1.6"
          strokeDasharray="4 3"
        />
      )}
      {/* Translucent blue relay housing */}
      <rect
        x={center.x - w / 2}
        y={center.y - h / 2}
        width={w}
        height={h}
        rx="7"
        fill="#0c4a6e"
        fillOpacity={hybrid ? 0.58 : 0.9}
        stroke={energized ? '#39ff9c' : '#38bdf8'}
        strokeWidth={energized ? 1.8 : 1.2}
        filter="url(#bb-body-shadow)"
      />
      {/* Copper coil visible inside */}
      <rect
        x={center.x - 42}
        y={center.y - 18}
        width="30"
        height="36"
        rx="4"
        fill={energized ? '#ea580c' : '#9a3412'}
        stroke="#fb923c"
        strokeWidth="1"
      />
      {/* Armature contact blade snapping NC (down) / NO (up) */}
      <circle cx={center.x + 2} cy={center.y} r="3.5" fill="#e2e8f0" />
      <line
        x1={center.x + 2}
        y1={center.y}
        x2={center.x + 36}
        y2={energized ? center.y - 14 : center.y + 14}
        stroke={energized ? '#39ff9c' : '#f59e0b'}
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle cx={center.x + 38} cy={center.y - 14} r="3.5" fill={energized ? '#39ff9c' : '#475569'} />
      <circle cx={center.x + 38} cy={center.y + 14} r="3.5" fill={!energized ? '#f59e0b' : '#475569'} />
      <text
        x={center.x + 24}
        y={center.y - 20}
        fontFamily={SVG_MONO_FONT}
        fontSize="7.5"
        fontWeight="700"
        fill="#a7f3d0"
        pointerEvents="none"
      >
        NO
      </text>
      <text
        x={center.x + 24}
        y={center.y + 26}
        fontFamily={SVG_MONO_FONT}
        fontSize="7.5"
        fontWeight="700"
        fill="#fde68a"
        pointerEvents="none"
      >
        NC
      </text>
      <text
        x={center.x + (placement.labelOffset?.x ?? 0)}
        y={center.y + (placement.labelOffset?.y ?? -42)}
        textAnchor="middle"
        fontFamily={SVG_MONO_FONT}
        fontSize="10.2"
        fontWeight="700"
        fill={energized ? '#065f46' : '#1e293b'}
        stroke="#f8fafc"
        strokeWidth="3"
        paintOrder="stroke"
        pointerEvents="none"
      >
        {comp.id} · {energized ? 'ENERGIZED' : 'IDLE'} ({contact})
      </text>
    </g>
  );
}

/** Tactile Breadboard Brushed DC Motor with spinning rotor vanes & live RPM/Back-EMF pill (Lab 07). */
function TactileDcMotor({
  placement,
  comp,
  readout,
  selected,
  onSelect,
}: {
  placement: BreadboardComponentPlacement;
  comp: Extract<CircuitComponent, { type: 'dc_motor' }>;
  readout?: ComponentReadout;
  selected: boolean;
  onSelect: () => void;
}) {
  const { p1, p2, center } = placement;
  const r = 34;
  const angleDeg = (((readout?.angle ?? 0) * 180) / Math.PI) % 360;
  const rpm = Math.round(readout?.rpm ?? 0);
  const backEmf = readout?.backEmf ?? 0;
  const spinning = Math.abs(rpm) > 15;

  return (
    <g
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      className="cursor-pointer"
    >
      {selected && (
        <circle
          cx={center.x}
          cy={center.y}
          r={r + 8}
          fill="rgba(34, 211, 238, 0.12)"
          stroke="#22d3ee"
          strokeWidth="1.6"
          strokeDasharray="4 3"
        />
      )}
      <line x1={p1.x} y1={p1.y} x2={center.x} y2={center.y - r + 4} stroke="#ef4444" strokeWidth="3.2" />
      <line x1={p2.x} y1={p2.y} x2={center.x} y2={center.y + r - 4} stroke="#334155" strokeWidth="3.2" />
      {/* Brushed steel motor housing */}
      <circle
        cx={center.x}
        cy={center.y}
        r={r}
        fill="#334155"
        stroke={spinning ? '#38bdf8' : '#94a3b8'}
        strokeWidth="2.2"
        filter="url(#bb-body-shadow)"
      />
      <circle cx={center.x} cy={center.y} r={r - 7} fill="#1e293b" stroke="#64748b" strokeWidth="1" />
      {/* Spinning rotor fan vanes driven by MNA angle */}
      <g transform={`translate(${center.x}, ${center.y}) rotate(${angleDeg.toFixed(1)})`}>
        <line x1="-22" y1="0" x2="22" y2="0" stroke={spinning ? '#38bdf8' : '#94a3b8'} strokeWidth="4" strokeLinecap="round" />
        <line x1="0" y1="-22" x2="0" y2="22" stroke={spinning ? '#7dd3fc' : '#94a3b8'} strokeWidth="4" strokeLinecap="round" />
        <circle r="7" fill="#cbd5e1" stroke="#334155" strokeWidth="1.2" />
      </g>
      <text
        x={center.x + (placement.labelOffset?.x ?? 0)}
        y={center.y + (placement.labelOffset?.y ?? -48)}
        textAnchor="middle"
        fontFamily={SVG_MONO_FONT}
        fontSize="10.5"
        fontWeight="700"
        style={SVG_TABULAR_STYLE}
        fill="#1e293b"
        stroke="#f8fafc"
        strokeWidth="3"
        paintOrder="stroke"
        pointerEvents="none"
      >
        {comp.id} · {rpm} RPM
      </text>
      <g transform={`translate(${center.x}, ${center.y + r + 16})`} pointerEvents="none">
        <rect
          x="-49"
          y="-9"
          width="98"
          height="18"
          rx="4"
          fill="rgba(11, 20, 22, 0.92)"
          stroke={spinning ? '#38bdf8' : '#475569'}
          strokeWidth="1"
        />
        <text
          x="0"
          y="3"
          textAnchor="middle"
          fontFamily={SVG_MONO_FONT}
          fontSize="8.6"
          fontWeight="700"
          style={SVG_TABULAR_STYLE}
          fill={spinning ? '#38bdf8' : '#94a3b8'}
        >
          Eb: {backEmf.toFixed(2)} V
        </text>
      </g>
    </g>
  );
}

export function BreadboardStage({
  presetId,
  mode,
  displayCircuit,
  componentOverrides,
  result,
  latestResultRef,
  isRunning,
  flowMode,
  probedNodeId,
  selectedComponentId,
  ch1Probe,
  ch2Probe,
  dmmRedNodeId = null,
  dmmBlackNodeId = null,
  dmmCurrentComponentId = null,
  onSelectNode,
  onSelectComponent,
  onClearSelection,
}: BreadboardStageProps) {
  const layout = useMemo(() => getBreadboardLayout(presetId), [presetId]);
  const isHybrid = mode === 'hybrid';

  const anchoredWires = useMemo(
    () => layout.wires.map(anchorBenchLeadWire),
    [layout.wires],
  );
  const benchLeadWires = useMemo(
    () => anchoredWires.filter((w) => w.isBenchLead),
    [anchoredWires],
  );
  const probeableNodeIds = useMemo(
    () => new Set(layout.nodes.map((n) => n.nodeId)),
    [layout.nodes],
  );

  const flowGroupRef = useRef<SVGGElement>(null);

  // Build 60fps current-flow tracks from anchored breadboard wires + active components
  const flowTracks = useMemo<FlowTrack[]>(() => {
    const wireTracks: FlowTrack[] = anchoredWires
      .filter((w) => w.currentSourceId)
      .map((w) => ({
        id: w.id,
        currentSourceId: w.currentSourceId,
        currentSign: w.currentSign ?? 1,
        dotCount: w.dotCount ?? 3,
        bezier: w.segment,
      }));

    const compTracks: FlowTrack[] = layout.components
      .filter((c) => c.kind === 'diode' || c.kind === 'resistor' || c.kind === 'led')
      .map((c) => ({
        id: `comp-${c.componentId}`,
        currentSourceId: c.componentId,
        currentSign: 1,
        dotCount: 2,
        polyline: [c.p1, c.p2],
      }));

    return [...wireTracks, ...compTracks];
  }, [anchoredWires, layout.components]);

  useCurrentFlowAnimation(
    flowGroupRef,
    flowTracks,
    latestResultRef,
    isHybrid,
    isRunning,
    flowMode,
  );

  const compById = useMemo(() => {
    const map = new Map<string, CircuitComponent>();
    for (const c of displayCircuit.components) {
      map.set(c.id, c);
    }
    return map;
  }, [displayCircuit]);

  const probedAnchor = useMemo(
    () => layout.nodes.find((n) => n.nodeId === probedNodeId) ?? null,
    [layout.nodes, probedNodeId],
  );

  return (
    <svg
      data-voltbench-stage-svg="true"
      viewBox={`0 0 ${BB_VIEWBOX.width} ${BB_VIEWBOX.height}`}
      className="w-full h-full select-none"
      preserveAspectRatio="xMidYMid meet"
      onClick={onClearSelection}
    >
      <defs>
        {/* Brushed aluminum plate gradient */}
        <linearGradient id="bb-plate-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#aeb8c4" />
          <stop offset="48%" stopColor="#94a0ae" />
          <stop offset="100%" stopColor="#778392" />
        </linearGradient>

        {/* Fine horizontal brushed grain */}
        <pattern id="bb-brushed-lines" width="8" height="4" patternUnits="userSpaceOnUse">
          <line x1="0" y1="1" x2="8" y2="1" stroke="#ffffff" strokeWidth="0.6" opacity="0.25" />
          <line x1="0" y1="3" x2="8" y2="3" stroke="#0f172a" strokeWidth="0.6" opacity="0.18" />
        </pattern>

        {/* Screw metallic radial gradient */}
        <radialGradient id="bb-screw-grad" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#f8fafc" />
          <stop offset="55%" stopColor="#94a3b8" />
          <stop offset="100%" stopColor="#475569" />
        </radialGradient>

        {/* White ABS plastic breadboard body */}
        <linearGradient id="bb-abs-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f6f7f9" />
          <stop offset="50%" stopColor="#eceff2" />
          <stop offset="100%" stopColor="#dde1e6" />
        </linearGradient>

        {/* Center DIP trench recessed trough */}
        <linearGradient id="bb-trench-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#cfd5dc" />
          <stop offset="50%" stopColor="#e1e5ea" />
          <stop offset="100%" stopColor="#eef1f4" />
        </linearGradient>

        {/* Axial resistor ceramic body */}
        <linearGradient id="bb-resistor-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f3dab4" />
          <stop offset="35%" stopColor="#e2be8a" />
          <stop offset="78%" stopColor="#c49a62" />
          <stop offset="100%" stopColor="#946e3c" />
        </linearGradient>

        {/* Electrolytic capacitor sleeve */}
        <linearGradient id="bb-cap-sleeve" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#1e293b" />
          <stop offset="28%" stopColor="#3b495c" />
          <stop offset="68%" stopColor="#1b2430" />
          <stop offset="100%" stopColor="#0f172a" />
        </linearGradient>
        <linearGradient id="bb-cap-stripe" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#94a3b8" />
          <stop offset="45%" stopColor="#e2e8f0" />
          <stop offset="100%" stopColor="#94a3b8" />
        </linearGradient>
        <radialGradient id="bb-cap-top" cx="38%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#f8fafc" />
          <stop offset="55%" stopColor="#cbd5e1" />
          <stop offset="100%" stopColor="#64748b" />
        </radialGradient>

        {/* Signal diode epoxy body */}
        <linearGradient id="bb-diode-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#475569" />
          <stop offset="28%" stopColor="#262f3b" />
          <stop offset="78%" stopColor="#141a22" />
          <stop offset="100%" stopColor="#0b0f14" />
        </linearGradient>

        {/* DIP-8 IC body & pins */}
        <linearGradient id="bb-ic-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2c3540" />
          <stop offset="22%" stopColor="#1a2028" />
          <stop offset="100%" stopColor="#0d1117" />
        </linearGradient>
        <linearGradient id="bb-pin-silver" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#94a3b8" />
          <stop offset="45%" stopColor="#f1f5f9" />
          <stop offset="100%" stopColor="#64748b" />
        </linearGradient>

        {/* Thermal overload halos */}
        <radialGradient id="bb-thermal-red" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ef4444" stopOpacity="0.88" />
          <stop offset="48%" stopColor="#f97316" stopOpacity="0.48" />
          <stop offset="100%" stopColor="#ef4444" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="bb-thermal-amber" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.72" />
          <stop offset="55%" stopColor="#fbbf24" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="bb-diode-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fde047" stopOpacity="0.65" />
          <stop offset="55%" stopColor="#f59e0b" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
        </radialGradient>

        {/* Drop shadows & glow filters */}
        <filter id="bb-plate-shadow" x="-5%" y="-8%" width="110%" height="122%">
          <feDropShadow dx="0" dy="14" stdDeviation="14" floodColor="#000000" floodOpacity="0.65" />
        </filter>
        <filter id="bb-body-shadow" x="-5%" y="-8%" width="110%" height="120%">
          <feDropShadow dx="0" dy="4" stdDeviation="4" floodColor="#000000" floodOpacity="0.32" />
        </filter>
        <filter id="bb-xray-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2.4" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id="bb-led-bloom" x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
      </defs>

      {/* Layer 1: Brushed Mounting Plate & White 60-Col Breadboard */}
      <StaticBreadboardChassis />

      {/* Layer 1.5: Left Breadboard Rail Binding Posts for Bench Leads */}
      <g>
        {benchLeadWires.map((wire) => (
          <BenchBindingPost key={`post-${wire.id}`} wire={wire} />
        ))}
      </g>

      {/* Layer 2: Smooth Curved Insulated Jumper Wires & Anchored Bench Leads */}
      <g>
        {anchoredWires.map((wire) => (
          <BreadboardWire
            key={wire.id}
            wire={wire}
            onSelectNode={probeableNodeIds.has(wire.nodeId) ? onSelectNode : undefined}
          />
        ))}
      </g>

      {/* Layer 3: Tactile Electronic Components */}
      <g>
        {layout.components.map((placement) => {
          const comp = compById.get(placement.componentId);
          if (!comp) return null;
          const readout = result.components[comp.id];
          const selected =
            selectedComponentId === comp.id || dmmCurrentComponentId === comp.id;
          const isEnabled = componentOverrides[comp.id]?.enabled !== false;

          if ((placement.kind === 'npn_bjt' || placement.kind === 'nmos') && (comp.type === 'npn_bjt' || comp.type === 'nmos')) {
            const isMos = comp.type === 'nmos';
            const region = isMos ? (readout?.mosfetRegion ?? 'cutoff') : (readout?.bjtRegion ?? 'cutoff');
            const overheated = readout?.overheated === true;
            const cx = placement.center.x;
            const cy = placement.center.y;
            const pinLabels = isMos ? ['G', 'D', 'S'] : ['E', 'B', 'C'];
            const leadXs = [cx - 24, cx, cx + 24];
            const accent = overheated
              ? '#ef4444'
              : region === 'active' || region === 'saturation'
                ? '#34d399'
                : region === 'triode'
                  ? '#38bdf8'
                  : '#94a3b8';
            return (
              <g
                key={comp.id}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectComponent(comp.id);
                }}
                className="cursor-pointer"
              >
                {overheated && (
                  <circle cx={cx} cy={cy - 10} r="36" fill="url(#bb-thermal-red)" pointerEvents="none">
                    <animate attributeName="opacity" values="0.9;0.42;0.9" dur="1.0s" repeatCount="indefinite" />
                  </circle>
                )}
                {selected && (
                  <rect
                    x={cx - 34}
                    y={cy - 34}
                    width="68"
                    height="56"
                    rx="10"
                    fill="rgba(34, 211, 238, 0.12)"
                    stroke="#22d3ee"
                    strokeWidth="1.6"
                    strokeDasharray="4 3"
                  />
                )}
                {/* 3 metallic leads */}
                {leadXs.map((lx, idx) => (
                  <g key={idx}>
                    <line x1={lx} y1={cy - 8} x2={lx} y2={cy + 8} stroke="#cbd5e1" strokeWidth="3" />
                    <circle cx={lx} cy={cy + 8} r="2.6" fill="#e2e8f0" stroke="#475569" strokeWidth="0.8" />
                    <text
                      x={lx}
                      y={cy + 18}
                      textAnchor="middle"
                      fontFamily={SVG_MONO_FONT}
                      fontSize="7.5"
                      fontWeight="700"
                      fill="#1e293b"
                      stroke="#f8fafc"
                      strokeWidth="2.5"
                      paintOrder="stroke"
                      pointerEvents="none"
                    >
                      {pinLabels[idx]}
                    </text>
                  </g>
                ))}
                {/* TO-92 Dark-Epoxy D-Profile Package */}
                <path
                  d={`M ${cx - 28} ${cy - 4} L ${cx - 28} ${cy - 18} A 28 14 0 0 1 ${cx + 28} ${cy - 18} L ${cx + 28} ${cy - 4} Z`}
                  fill="url(#bb-ic-body)"
                  stroke={overheated ? '#ef4444' : isMos ? '#a78bfa' : '#475569'}
                  strokeWidth={overheated ? 1.8 : 1.2}
                  filter="url(#bb-body-shadow)"
                />
                <rect x={cx - 26} y={cy - 8} width="52" height="5" rx="1" fill="#252e3a" />
                <text
                  x={cx}
                  y={cy - 15}
                  textAnchor="middle"
                  fontFamily={SVG_MONO_FONT}
                  fontSize="8.5"
                  fontWeight="700"
                  fill="#e2e8f0"
                  pointerEvents="none"
                >
                  {placement.partCode ?? (isMos ? '2N7000' : '2N2222')}
                </text>
                {isHybrid && (
                  <g pointerEvents="none" filter="url(#bb-xray-glow)">
                    <circle cx={cx} cy={cy - 12} r="18" fill="none" stroke="#fde047" strokeWidth="1.5" strokeDasharray="3 2" />
                  </g>
                )}
                {/* Label + live region pill */}
                <g transform={`translate(${cx + (placement.labelOffset?.x ?? 0)}, ${cy + (placement.labelOffset?.y ?? -40)})`} pointerEvents="none">
                  <rect
                    x="-46"
                    y="-10"
                    width="92"
                    height="18"
                    rx="4"
                    fill="rgba(11, 17, 24, 0.92)"
                    stroke={accent}
                    strokeWidth="1.1"
                  />
                  <text
                    x="0"
                    y="2.5"
                    textAnchor="middle"
                    fontFamily={SVG_MONO_FONT}
                    fontSize="8.2"
                    fontWeight="700"
                    fill={overheated ? '#fca5a5' : accent}
                  >
                    {comp.id} · {overheated ? 'OVERHEAT' : region.replace('_', ' ').toUpperCase()}
                  </text>
                </g>
              </g>
            );
          }

          if (placement.kind === 'resistor' && comp.type === 'resistor') {
            return (
              <TactileResistor
                key={comp.id}
                placement={placement}
                comp={comp}
                readout={readout}
                selected={selected}
                hybrid={isHybrid}
                onSelect={() => onSelectComponent(comp.id)}
              />
            );
          }

          if (placement.kind === 'capacitor' && comp.type === 'capacitor') {
            return (
              <TactileCapacitor
                key={comp.id}
                placement={placement}
                comp={comp}
                enabled={isEnabled}
                selected={selected}
                hybrid={isHybrid}
                onSelect={() => onSelectComponent(comp.id)}
              />
            );
          }

          if (placement.kind === 'diode' && comp.type === 'diode') {
            return (
              <TactileDiode
                key={comp.id}
                placement={placement}
                comp={comp}
                readout={readout}
                selected={selected}
                hybrid={isHybrid}
                onSelect={() => onSelectComponent(comp.id)}
              />
            );
          }

          if (placement.kind === 'led' && comp.type === 'led') {
            return (
              <TactileLed
                key={comp.id}
                placement={placement}
                comp={comp}
                readout={readout}
                selected={selected}
                hybrid={isHybrid}
                onSelect={() => onSelectComponent(comp.id)}
              />
            );
          }

          if (placement.kind === 'dip8') {
            return (
              <TactileDip8Ic
                key={comp.id}
                placement={placement}
                comp={comp}
                readout={readout}
                selected={selected}
                hybrid={isHybrid}
                onSelect={() => onSelectComponent(comp.id)}
              />
            );
          }

          if (placement.kind === 'switch' && comp.type === 'switch') {
            return (
              <TactileSwitch
                key={comp.id}
                placement={placement}
                comp={comp}
                selected={selected}
                hybrid={isHybrid}
                onSelect={() => onSelectComponent(comp.id)}
              />
            );
          }

          if (placement.kind === 'transformer' && comp.type === 'transformer') {
            return (
              <TactileTransformer
                key={comp.id}
                placement={placement}
                comp={comp}
                readout={readout}
                selected={selected}
                hybrid={isHybrid}
                onSelect={() => onSelectComponent(comp.id)}
              />
            );
          }

          if (placement.kind === 'relay' && comp.type === 'relay') {
            return (
              <TactileRelay
                key={comp.id}
                placement={placement}
                comp={comp}
                readout={readout}
                selected={selected}
                hybrid={isHybrid}
                onSelect={() => onSelectComponent(comp.id)}
              />
            );
          }

          if (placement.kind === 'dc_motor' && comp.type === 'dc_motor') {
            return (
              <TactileDcMotor
                key={comp.id}
                placement={placement}
                comp={comp}
                readout={readout}
                selected={selected}
                onSelect={() => onSelectComponent(comp.id)}
              />
            );
          }

          return null;
        })}
      </g>

      {/* Layer 4: Hybrid X-Ray Glowing Junction Nodes */}
      {isHybrid && (
        <g pointerEvents="none" filter="url(#bb-xray-glow)">
          {layout.hybridJunctions.map((pt, idx) => (
            <g key={idx}>
              <circle cx={pt.x} cy={pt.y} r="6.5" fill="#facc15" opacity="0.28" />
              <circle cx={pt.x} cy={pt.y} r="3" fill="#fef08a" />
            </g>
          ))}
        </g>
      )}

      {/* Layer 5: 60fps Animated Current-Flow Charge Dots (zero React re-renders!) */}
      <g ref={flowGroupRef} pointerEvents="none" />

      {/* Layer 6: Interactive Clickable Node Test Points */}
      <g>
        {layout.nodes.map((anchor) => {
          const isProbed = probedNodeId === anchor.nodeId;
          const isDmmRed = dmmRedNodeId === anchor.nodeId;
          const isDmmBlack = dmmBlackNodeId === anchor.nodeId;
          const isCh1 =
            ch1Probe.posNode === anchor.nodeId || ch1Probe.negNode === anchor.nodeId;
          const isCh2 = ch2Probe.posNode === anchor.nodeId;
          const ringColor = isDmmRed
            ? '#ef4444'
            : isDmmBlack
              ? '#e2e8f0'
              : isProbed
                ? '#facc15'
                : isCh2
                  ? '#22d3ee'
                  : isCh1
                    ? '#eab308'
                    : '#64748b';

          return (
            <g
              key={anchor.nodeId}
              transform={`translate(${anchor.pos.x.toFixed(1)}, ${anchor.pos.y.toFixed(1)})`}
              onClick={(e) => {
                e.stopPropagation();
                onSelectNode(anchor.nodeId);
              }}
              className="cursor-pointer group"
            >
              {/* Generous invisible hit area */}
              <circle r="15" fill="transparent" />
              {/* Brass test-point eyelet */}
              <circle
                r="7.2"
                fill="rgba(15, 23, 42, 0.72)"
                stroke={ringColor}
                strokeWidth={isProbed ? 2 : 1.4}
              />
              <circle r="2.8" fill={isProbed ? '#fef08a' : '#e2e8f0'} />

              {/* Compact node tag badge (auto-sized to prevent clipping) */}
              {(() => {
                const tagW = Math.max(38, Math.round(anchor.shortTag.length * 6.2 + 12));
                return (
                  <g transform="translate(0, -16)">
                    <rect
                      x={-tagW / 2}
                      y="-7.5"
                      width={tagW}
                      height="14"
                      rx="3.5"
                      fill="rgba(15, 23, 42, 0.9)"
                      stroke={ringColor}
                      strokeWidth="0.9"
                    />
                    <text
                      x="0"
                      y="2.5"
                      textAnchor="middle"
                      fontFamily={SVG_MONO_FONT}
                      fontSize="8"
                      fontWeight="700"
                      fill={isCh2 ? '#67e8f9' : isCh1 ? '#fde047' : '#f1f5f9'}
                    >
                      {anchor.shortTag}
                    </text>
                  </g>
                );
              })()}

              {/* DMM Red (+) / Black (-) Lead Badges */}
              {isDmmRed && (
                <g transform="translate(15, 11)" pointerEvents="none">
                  <circle r="7.5" fill="#dc2626" stroke="#fecaca" strokeWidth="1.2" />
                  <text
                    x="0"
                    y="3"
                    textAnchor="middle"
                    fontFamily={SVG_MONO_FONT}
                    fontSize="9"
                    fontWeight="800"
                    fill="#ffffff"
                  >
                    +
                  </text>
                </g>
              )}
              {isDmmBlack && (
                <g transform={`translate(${isDmmRed ? -15 : 15}, 11)`} pointerEvents="none">
                  <circle r="7.5" fill="#1e293b" stroke="#cbd5e1" strokeWidth="1.2" />
                  <text
                    x="0"
                    y="3"
                    textAnchor="middle"
                    fontFamily={SVG_MONO_FONT}
                    fontSize="9"
                    fontWeight="800"
                    fill="#f8fafc"
                  >
                    −
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </g>

      {/* Layer 7: Illustrated Angled Red Oscilloscope Probe */}
      {probedAnchor && (
        <SvgOscilloscopeProbe
          tip={probedAnchor.pos}
          viewBoxWidth={BB_VIEWBOX.width}
          glowColor="#facc15"
        />
      )}
    </svg>
  );
}
