import { useMemo, useRef } from 'react';
import type { RefObject } from 'react';
import type { ScopeProbeDef } from '../../data/starterCircuits';
import type { Circuit, CircuitComponent, ComponentReadout, SimulationResult } from '../../engine';
import type { ComponentOverride } from '../../hooks/useSimulation';
import { polylineToSvgPath } from './breadboardGeometry';
import type { SchematicComponentPlacement } from './circuitLayouts';
import { getSchematicLayout } from './circuitLayouts';
import { SvgOscilloscopeProbe } from './ProbeGraphics';
import { useCurrentFlowAnimation } from './useCurrentFlowAnimation';
import type { CurrentFlowMode, FlowTrack } from './useCurrentFlowAnimation';
import {
  formatCapacitance,
  formatPower,
  formatResistance,
  formatVoltage,
  voltageToColor,
} from './utils';

export interface SchematicStageProps {
  presetId: string;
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

const SVG_MONO_FONT = "'JetBrains Mono', ui-monospace, Consolas, monospace";
const SVG_TABULAR_STYLE = { fontVariantNumeric: 'tabular-nums' } as const;

function formatSvgVoltage(v: number): string {
  return formatVoltage(v).replace(/^-/, '−');
}

function SchematicSymbol({
  placement,
  comp,
  readout,
  enabled,
  selected,
  onSelect,
}: {
  placement: SchematicComponentPlacement;
  comp: CircuitComponent;
  readout?: ComponentReadout;
  enabled: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  const { p1, p2, p3, center } = placement;
  const angleDeg = (Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180) / Math.PI;
  const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  const labelX = center.x + (placement.labelOffset?.x ?? 0);
  const labelY = center.y + (placement.labelOffset?.y ?? -26);

  const isOverheated = readout?.overheated === true;
  const isBurned = readout?.burnedOut === true;
  const isClipping = readout?.clipping === true;
  const isConducting = readout?.conducting === true;

  if (placement.kind === 'resistor' && comp.type === 'resistor') {
    const rated = comp.ratedPower ?? 0.25;
    const strokeColor = isOverheated ? '#f87171' : selected ? '#22d3ee' : '#e2e8f0';
    return (
      <g
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        className="cursor-pointer"
      >
        {isOverheated && (
          <circle cx={center.x} cy={center.y} r="32" fill="url(#sch-thermal-red)" pointerEvents="none">
            <animate attributeName="opacity" values="0.9;0.4;0.9" dur="1.1s" repeatCount="indefinite" />
          </circle>
        )}
        {selected && (
          <circle
            cx={center.x}
            cy={center.y}
            r="28"
            fill="rgba(34, 211, 238, 0.1)"
            stroke="#22d3ee"
            strokeWidth="1.4"
            strokeDasharray="4 3"
          />
        )}
        <g transform={`translate(${center.x.toFixed(1)}, ${center.y.toFixed(1)}) rotate(${angleDeg.toFixed(1)})`}>
          <rect x={-dist / 2} y="-18" width={dist} height="36" fill="transparent" />
          <path
            d={`M ${-dist / 2} 0 L -24 0 L -20 -9 L -12 9 L -4 -9 L 4 9 L 12 -9 L 20 9 L 24 0 L ${dist / 2} 0`}
            fill="none"
            stroke={strokeColor}
            strokeWidth="2.4"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </g>
        <text
          x={labelX}
          y={labelY}
          textAnchor="middle"
          fontFamily={SVG_MONO_FONT}
          fontSize="11"
          fontWeight="700"
          fill={isOverheated ? '#fca5a5' : '#f1f5f9'}
          pointerEvents="none"
        >
          {comp.id}
        </text>
        <text
          x={labelX}
          y={labelY + 13}
          textAnchor="middle"
          fontFamily={SVG_MONO_FONT}
          fontSize="10"
          style={SVG_TABULAR_STYLE}
          fill={isOverheated ? '#f87171' : '#94a3b8'}
          pointerEvents="none"
        >
          {formatResistance(comp.resistance)}
        </text>
        {isOverheated && (
          <g transform={`translate(${labelX}, ${labelY + 30})`} pointerEvents="none">
            <rect
              x="-58"
              y="-9"
              width="116"
              height="18"
              rx="4"
              fill="rgba(69, 10, 10, 0.94)"
              stroke="#ef4444"
              strokeWidth="1.1"
            />
            <text
              x="0"
              y="3"
              textAnchor="middle"
              fontFamily={SVG_MONO_FONT}
              fontSize="8.6"
              fontWeight="700"
              style={SVG_TABULAR_STYLE}
              fill="#fecaca"
            >
              {formatPower(readout?.power ?? 0)} / {rated.toFixed(2)} W
            </text>
          </g>
        )}
      </g>
    );
  }

  if (placement.kind === 'capacitor' && comp.type === 'capacitor') {
    const strokeColor = !enabled ? '#64748b' : selected ? '#22d3ee' : '#38bdf8';
    return (
      <g
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        className="cursor-pointer"
        opacity={enabled ? 1 : 0.48}
      >
        {selected && (
          <circle
            cx={center.x}
            cy={center.y}
            r="28"
            fill="rgba(34, 211, 238, 0.1)"
            stroke="#22d3ee"
            strokeWidth="1.4"
            strokeDasharray="4 3"
          />
        )}
        <g transform={`translate(${center.x.toFixed(1)}, ${center.y.toFixed(1)}) rotate(${angleDeg.toFixed(1)})`}>
          <rect x={-dist / 2} y="-22" width={dist} height="44" fill="transparent" />
          {/* Lead to positive plate */}
          <line x1={-dist / 2} y1="0" x2="-6" y2="0" stroke={strokeColor} strokeWidth="2.3" />
          {/* Flat + plate */}
          <line x1="-6" y1="-16" x2="-6" y2="16" stroke={strokeColor} strokeWidth="2.8" />
          {/* Curved polarized - plate */}
          <path
            d="M 8 -16 Q 2 0 8 16"
            fill="none"
            stroke={strokeColor}
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          {/* Lead from negative plate */}
          <line x1="5" y1="0" x2={dist / 2} y2="0" stroke={strokeColor} strokeWidth="2.3" />
          {/* Polarity + sign */}
          <text
            x="-14"
            y="-12"
            fontFamily={SVG_MONO_FONT}
            fontSize="12"
            fontWeight="700"
            fill="#67e8f9"
          >
            +
          </text>
        </g>
        <text
          x={labelX}
          y={labelY}
          textAnchor="middle"
          fontFamily={SVG_MONO_FONT}
          fontSize="11"
          fontWeight="700"
          fill="#f1f5f9"
          pointerEvents="none"
        >
          {comp.id}
        </text>
        <text
          x={labelX}
          y={labelY + 13}
          textAnchor="middle"
          fontFamily={SVG_MONO_FONT}
          fontSize="10"
          style={SVG_TABULAR_STYLE}
          fill={enabled ? '#67e8f9' : '#f59e0b'}
          pointerEvents="none"
        >
          {enabled ? formatCapacitance(comp.capacitance) : 'OFF (OPEN)'}
        </text>
      </g>
    );
  }

  if (placement.kind === 'diode' && comp.type === 'diode') {
    const strokeColor = selected ? '#22d3ee' : isConducting ? '#fde047' : '#94a3b8';
    return (
      <g
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        className="cursor-pointer"
      >
        {isConducting && (
          <circle cx={center.x} cy={center.y} r="22" fill="url(#sch-diode-glow)" pointerEvents="none" />
        )}
        <g transform={`translate(${center.x.toFixed(1)}, ${center.y.toFixed(1)}) rotate(${angleDeg.toFixed(1)})`}>
          <rect x={-dist / 2} y="-16" width={dist} height="32" fill="transparent" />
          <line x1={-dist / 2} y1="0" x2="-10" y2="0" stroke={strokeColor} strokeWidth="2.2" />
          <polygon
            points="-10,-11 10,0 -10,11"
            fill={isConducting ? 'rgba(250, 204, 21, 0.25)' : 'rgba(15, 23, 42, 0.7)'}
            stroke={strokeColor}
            strokeWidth="2.3"
            strokeLinejoin="round"
          />
          <line x1="10" y1="-11" x2="10" y2="11" stroke={strokeColor} strokeWidth="2.6" />
          <line x1="10" y1="0" x2={dist / 2} y2="0" stroke={strokeColor} strokeWidth="2.2" />
        </g>
        <text
          x={labelX}
          y={labelY}
          textAnchor="middle"
          fontFamily={SVG_MONO_FONT}
          fontSize="10.5"
          fontWeight="700"
          fill={isConducting ? '#fde047' : '#cbd5e1'}
          pointerEvents="none"
        >
          {comp.id}
        </text>
      </g>
    );
  }

  if (placement.kind === 'led' && comp.type === 'led') {
    const current = Math.max(readout?.current ?? 0, 0);
    const maxI = comp.maxCurrent ?? 0.02;
    const strokeColor = isBurned ? '#ef4444' : isConducting ? '#f87171' : '#94a3b8';
    return (
      <g
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        className="cursor-pointer"
      >
        {isConducting && !isBurned && (
          <circle
            cx={center.x}
            cy={center.y}
            r="28"
            fill="rgba(239, 68, 68, 0.28)"
            filter="url(#sch-glow)"
            pointerEvents="none"
          />
        )}
        <g transform={`translate(${center.x.toFixed(1)}, ${center.y.toFixed(1)}) rotate(${angleDeg.toFixed(1)})`}>
          <rect x={-dist / 2} y="-22" width={dist} height="44" fill="transparent" />
          <line x1={-dist / 2} y1="0" x2="-11" y2="0" stroke={strokeColor} strokeWidth="2.2" />
          <polygon
            points="-11,-12 11,0 -11,12"
            fill={isBurned ? '#450a0a' : isConducting ? 'rgba(239, 68, 68, 0.35)' : '#0f172a'}
            stroke={strokeColor}
            strokeWidth="2.3"
            strokeLinejoin="round"
          />
          <line x1="11" y1="-12" x2="11" y2="12" stroke={strokeColor} strokeWidth="2.6" />
          <line x1="11" y1="0" x2={dist / 2} y2="0" stroke={strokeColor} strokeWidth="2.2" />
          {/* Emitted photon arrows */}
          <path
            d="M -2 -16 L 8 -26 M 5 -26 L 8 -26 L 8 -23 M 6 -12 L 16 -22 M 13 -22 L 16 -22 L 16 -19"
            fill="none"
            stroke={isBurned ? '#ef4444' : '#fca5a5'}
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity={isConducting || isBurned ? 1 : 0.45}
          />
        </g>
        <text
          x={labelX}
          y={labelY}
          textAnchor="middle"
          fontFamily={SVG_MONO_FONT}
          fontSize="11"
          fontWeight="700"
          fill={isBurned ? '#fca5a5' : '#f1f5f9'}
          pointerEvents="none"
        >
          {comp.id}
        </text>
        <text
          x={labelX}
          y={labelY + 13}
          textAnchor="middle"
          fontFamily={SVG_MONO_FONT}
          fontSize="9.8"
          style={SVG_TABULAR_STYLE}
          fill={isBurned ? '#f87171' : '#fca5a5'}
          pointerEvents="none"
        >
          {isBurned ? `BURNED >${(maxI * 1000).toFixed(0)} mA` : `${(current * 1000).toFixed(1)} mA`}
        </text>
      </g>
    );
  }

  if (placement.kind === 'opamp' && comp.type === 'opamp') {
    const out = p3 ?? { x: center.x + 75, y: center.y };
    const leftX = p1.x;
    const strokeColor = isClipping ? '#f59e0b' : selected ? '#22d3ee' : '#38bdf8';
    return (
      <g
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        className="cursor-pointer"
      >
        <polygon
          points={`${leftX},${center.y - 54} ${leftX},${center.y + 54} ${out.x},${out.y}`}
          fill="rgba(15, 23, 42, 0.82)"
          stroke={strokeColor}
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        {/* Inverting (-) and Non-Inverting (+) markers */}
        <text
          x={leftX + 12}
          y={p1.y + 4}
          fontFamily={SVG_MONO_FONT}
          fontSize="14"
          fontWeight="700"
          fill="#f1f5f9"
        >
          −
        </text>
        <text
          x={leftX + 12}
          y={p2.y + 5}
          fontFamily={SVG_MONO_FONT}
          fontSize="14"
          fontWeight="700"
          fill="#f1f5f9"
        >
          +
        </text>
        <text
          x={center.x - 10}
          y={center.y + 3}
          textAnchor="middle"
          fontFamily={SVG_MONO_FONT}
          fontSize="11"
          fontWeight="700"
          fill="#cbd5e1"
        >
          LM741
        </text>
        <text
          x={labelX}
          y={labelY}
          textAnchor="middle"
          fontFamily={SVG_MONO_FONT}
          fontSize="10"
          style={SVG_TABULAR_STYLE}
          fill={isClipping ? '#fcd34d' : '#94a3b8'}
        >
          {comp.id} · ±{(comp.vSatPos ?? 12).toFixed(1)} V
          {isClipping ? ' · CLIPPING' : ''}
        </text>
      </g>
    );
  }

  if (placement.kind === 'ac_source' && comp.type === 'ac_source') {
    const r = 24;
    return (
      <g
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        className="cursor-pointer"
      >
        <line x1={p1.x} y1={p1.y} x2={center.x} y2={center.y - r} stroke="#facc15" strokeWidth="2.2" />
        <line x1={center.x} y1={center.y + r} x2={p2.x} y2={p2.y} stroke="#94a3b8" strokeWidth="2.2" />
        <circle
          cx={center.x}
          cy={center.y}
          r={r}
          fill="#0f172a"
          stroke={comp.enabled === false ? '#64748b' : '#facc15'}
          strokeWidth="2.3"
        />
        {/* Sine glyph inside circle */}
        <path
          d={`M ${center.x - 13} ${center.y} Q ${center.x - 6.5} ${center.y - 12} ${center.x} ${center.y} T ${center.x + 13} ${center.y}`}
          fill="none"
          stroke={comp.enabled === false ? '#64748b' : '#fde047'}
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <text
          x={labelX}
          y={labelY - 4}
          textAnchor="middle"
          fontFamily={SVG_MONO_FONT}
          fontSize="10.8"
          fontWeight="700"
          fill="#fde047"
        >
          {comp.id}
        </text>
        <text
          x={labelX}
          y={labelY + 10}
          textAnchor="middle"
          fontFamily={SVG_MONO_FONT}
          fontSize="9.5"
          style={SVG_TABULAR_STYLE}
          fill="#94a3b8"
        >
          {(comp.amplitude * 2).toFixed(1)} Vpp · {comp.frequency} Hz
        </text>
      </g>
    );
  }

  if (placement.kind === 'dc_source' && comp.type === 'dc_source') {
    const r = 22;
    return (
      <g
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        className="cursor-pointer"
      >
        <line x1={p1.x} y1={p1.y} x2={center.x} y2={center.y - r} stroke="#f59e0b" strokeWidth="2.2" />
        <line x1={center.x} y1={center.y + r} x2={p2.x} y2={p2.y} stroke="#94a3b8" strokeWidth="2.2" />
        <circle
          cx={center.x}
          cy={center.y}
          r={r}
          fill="#0f172a"
          stroke={comp.enabled === false ? '#64748b' : '#39ff9c'}
          strokeWidth="2.2"
        />
        <text
          x={center.x}
          y={center.y - 4}
          textAnchor="middle"
          fontFamily={SVG_MONO_FONT}
          fontSize="13"
          fontWeight="700"
          fill="#39ff9c"
        >
          +
        </text>
        <text
          x={center.x}
          y={center.y + 13}
          textAnchor="middle"
          fontFamily={SVG_MONO_FONT}
          fontSize="13"
          fontWeight="700"
          fill="#94a3b8"
        >
          −
        </text>
        <text
          x={labelX}
          y={labelY - 4}
          textAnchor="middle"
          fontFamily={SVG_MONO_FONT}
          fontSize="10.8"
          fontWeight="700"
          fill="#39ff9c"
        >
          PSU
        </text>
        <text
          x={labelX}
          y={labelY + 10}
          textAnchor="middle"
          fontFamily={SVG_MONO_FONT}
          fontSize="9.8"
          style={SVG_TABULAR_STYLE}
          fill="#cbd5e1"
        >
          {comp.enabled === false ? 'OFF' : `${comp.voltage.toFixed(2)} V`}
        </text>
      </g>
    );
  }

  if (placement.kind === 'switch' && comp.type === 'switch') {
    const closed = comp.closed;
    const strokeColor = selected ? '#22d3ee' : closed ? '#39ff9c' : '#f59e0b';
    return (
      <g
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        className="cursor-pointer"
      >
        <rect x={center.x - dist / 2} y={center.y - 22} width={dist} height="44" fill="transparent" />
        <line x1={p1.x} y1={p1.y} x2={center.x - 18} y2={center.y} stroke={strokeColor} strokeWidth="2.3" />
        <line x1={center.x + 18} y1={center.y} x2={p2.x} y2={p2.y} stroke={strokeColor} strokeWidth="2.3" />
        <circle cx={center.x - 18} cy={center.y} r="3.5" fill="#0d131a" stroke={strokeColor} strokeWidth="2" />
        <circle cx={center.x + 18} cy={center.y} r="3.5" fill="#0d131a" stroke={strokeColor} strokeWidth="2" />
        <line
          x1={center.x - 15}
          y1={center.y}
          x2={center.x + 16}
          y2={closed ? center.y : center.y - 16}
          stroke={strokeColor}
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <text
          x={labelX}
          y={labelY}
          textAnchor="middle"
          fontFamily={SVG_MONO_FONT}
          fontSize="10.5"
          fontWeight="700"
          fill={closed ? '#39ff9c' : '#fcd34d'}
          pointerEvents="none"
        >
          {comp.id} ({closed ? 'CLOSED' : 'OPEN'})
        </text>
      </g>
    );
  }

  if (placement.kind === 'transformer' && comp.type === 'transformer') {
    const strokeColor = selected ? '#22d3ee' : '#f59e0b';
    const secColor = selected ? '#22d3ee' : '#38bdf8';
    const cx = center.x;
    const cy = center.y;
    const leftX = p1.x;
    const rightX = p2.x;
    const topY = p1.y;
    const botY = p2.y;
    const vp = readout?.primaryVoltage ?? 0;
    const vs = readout?.secondaryVoltage ?? 0;

    return (
      <g
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        className="cursor-pointer"
      >
        <rect x={leftX - 16} y={topY - 12} width={rightX - leftX + 32} height={botY - topY + 24} fill="transparent" />
        {/* Primary winding (4 half-loops on left) */}
        <path
          d={`M ${leftX} ${topY} L ${cx - 24} ${topY} L ${cx - 24} ${cy - 48}
             A 12 12 0 0 1 ${cx - 24} ${cy - 24}
             A 12 12 0 0 1 ${cx - 24} ${cy}
             A 12 12 0 0 1 ${cx - 24} ${cy + 24}
             A 12 12 0 0 1 ${cx - 24} ${cy + 48}
             L ${cx - 24} ${botY} L ${leftX} ${botY}`}
          fill="none"
          stroke={strokeColor}
          strokeWidth="2.5"
        />
        {/* Iron Core Bars */}
        <line x1={cx - 5} y1={cy - 56} x2={cx - 5} y2={cy + 56} stroke="#94a3b8" strokeWidth="2.6" />
        <line x1={cx + 5} y1={cy - 56} x2={cx + 5} y2={cy + 56} stroke="#94a3b8" strokeWidth="2.6" />
        {/* Secondary winding (loops on right) */}
        <path
          d={`M ${rightX} ${topY} L ${cx + 24} ${topY} L ${cx + 24} ${cy - 48}
             A 12 12 0 0 0 ${cx + 24} ${cy - 24}
             A 12 12 0 0 0 ${cx + 24} ${cy}
             A 12 12 0 0 0 ${cx + 24} ${cy + 24}
             A 12 12 0 0 0 ${cx + 24} ${cy + 48}
             L ${cx + 24} ${botY} L ${rightX} ${botY}`}
          fill="none"
          stroke={secColor}
          strokeWidth="2.5"
        />
        {/* Phase dots */}
        <circle cx={cx - 34} cy={cy - 44} r="3" fill="#facc15" />
        <circle cx={cx + 34} cy={cy - 44} r="3" fill="#38bdf8" />
        <text
          x={labelX}
          y={labelY}
          textAnchor="middle"
          fontFamily={SVG_MONO_FONT}
          fontSize="11"
          fontWeight="700"
          style={SVG_TABULAR_STYLE}
          fill="#f1f5f9"
          pointerEvents="none"
        >
          {comp.id} · n = {comp.turnsRatio.toFixed(2)}
        </text>
        <text
          x={labelX}
          y={labelY + 14}
          textAnchor="middle"
          fontFamily={SVG_MONO_FONT}
          fontSize="9.8"
          style={SVG_TABULAR_STYLE}
          fill="#67e8f9"
          pointerEvents="none"
        >
          Vp {vp < 0 ? `−${Math.abs(vp).toFixed(1)}` : vp.toFixed(1)} V → Vs{' '}
          {vs < 0 ? `−${Math.abs(vs).toFixed(1)}` : vs.toFixed(1)} V
        </text>
      </g>
    );
  }

  if (placement.kind === 'relay' && comp.type === 'relay') {
    const energized = readout?.energized === true;
    const cx = center.x;
    const cy = center.y;
    const boxStroke = selected ? '#22d3ee' : energized ? '#39ff9c' : '#64748b';
    return (
      <g
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        className="cursor-pointer"
      >
        {/* Dashed relay package boundary */}
        <rect
          x={cx - 85}
          y={cy - 62}
          width="170"
          height="145"
          rx="8"
          fill="rgba(15, 23, 42, 0.72)"
          stroke={boxStroke}
          strokeWidth="1.6"
          strokeDasharray="5 3"
        />
        {/* Left: Coil box */}
        <rect
          x={cx - 70}
          y={cy - 18}
          width="30"
          height="60"
          rx="3"
          fill={energized ? 'rgba(234, 88, 12, 0.35)' : '#0f172a'}
          stroke={energized ? '#fb923c' : '#94a3b8'}
          strokeWidth="2"
        />
        <line x1={cx - 85} y1={cy - 20} x2={cx - 55} y2={cy - 20} stroke="#f59e0b" strokeWidth="2" />
        <line x1={cx - 55} y1={cy - 20} x2={cx - 55} y2={cy - 18} stroke="#f59e0b" strokeWidth="2" />
        <line x1={cx - 55} y1={cy + 42} x2={cx - 55} y2={cy + 80} stroke="#94a3b8" strokeWidth="2" />
        {/* Magnetic coupling dashed link */}
        <line
          x1={cx - 34}
          y1={cy + 10}
          x2={cx + 8}
          y2={cy + 10}
          stroke={energized ? '#fb923c' : '#64748b'}
          strokeWidth="1.5"
          strokeDasharray="3 3"
        />
        {/* Right: SPDT COM -> NO (top) / NC (bottom) */}
        <line x1={cx + 5} y1={cy - 60} x2={cx + 5} y2={cy - 15} stroke="#f59e0b" strokeWidth="2.2" />
        <circle cx={cx + 5} cy={cy - 15} r="3.5" fill="#f59e0b" />
        <line
          x1={cx + 5}
          y1={cy - 15}
          x2={cx + 68}
          y2={energized ? cy - 50 : cy + 20}
          stroke={energized ? '#39ff9c' : '#f59e0b'}
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        {/* NO terminal */}
        <circle cx={cx + 70} cy={cy - 50} r="3.5" fill={energized ? '#39ff9c' : '#475569'} />
        <line x1={cx + 70} y1={cy - 50} x2={cx + 85} y2={cy - 50} stroke={energized ? '#39ff9c' : '#64748b'} strokeWidth="2.2" />
        <text x={cx + 52} y={cy - 54} fontFamily={SVG_MONO_FONT} fontSize="8.8" fontWeight="700" fill="#6ee7b7">NO</text>
        {/* NC terminal */}
        <circle cx={cx + 70} cy={cy + 20} r="3.5" fill={!energized ? '#f59e0b' : '#475569'} />
        <line x1={cx + 70} y1={cy + 20} x2={cx + 85} y2={cy + 20} stroke={!energized ? '#f59e0b' : '#64748b'} strokeWidth="2.2" />
        <text x={cx + 52} y={cy + 34} fontFamily={SVG_MONO_FONT} fontSize="8.8" fontWeight="700" fill="#fde68a">NC</text>

        <text
          x={labelX}
          y={labelY}
          textAnchor="middle"
          fontFamily={SVG_MONO_FONT}
          fontSize="10.5"
          fontWeight="700"
          fill={energized ? '#39ff9c' : '#cbd5e1'}
          pointerEvents="none"
        >
          {comp.id} · {energized ? 'ENERGIZED (NO)' : 'RELEASED (NC)'}
        </text>
      </g>
    );
  }

  if (placement.kind === 'npn_bjt' && comp.type === 'npn_bjt') {
    const region = readout?.bjtRegion ?? 'cutoff';
    const tColor = isOverheated
      ? '#f87171'
      : selected
        ? '#22d3ee'
        : region === 'active'
          ? '#34d399'
          : region === 'saturation'
            ? '#38bdf8'
            : '#cbd5e1';
    const cx = center.x;
    const cy = center.y;
    const colPt = p1;
    const basePt = p2;
    const emPt = p3 ?? { x: cx + 20, y: cy + 40 };
    return (
      <g
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        className="cursor-pointer"
      >
        {isOverheated && (
          <circle cx={cx} cy={cy} r="42" fill="url(#sch-thermal-red)" pointerEvents="none">
            <animate attributeName="opacity" values="0.9;0.4;0.9" dur="1.0s" repeatCount="indefinite" />
          </circle>
        )}
        <circle cx={cx} cy={cy} r="32" fill="rgba(15, 23, 42, 0.85)" stroke={tColor} strokeWidth="2.2" />
        {/* Base bar */}
        <line x1={basePt.x} y1={basePt.y} x2={cx - 10} y2={cy} stroke={tColor} strokeWidth="2.3" />
        <line x1={cx - 10} y1={cy - 18} x2={cx - 10} y2={cy + 18} stroke="#e2e8f0" strokeWidth="3.2" strokeLinecap="round" />
        {/* Collector */}
        <polyline points={`${cx - 10},${cy - 8} ${colPt.x},${cy - 24} ${colPt.x},${colPt.y}`} fill="none" stroke={tColor} strokeWidth="2.2" />
        {/* Emitter + arrow */}
        <polyline points={`${cx - 10},${cy + 8} ${emPt.x},${cy + 24} ${emPt.x},${emPt.y}`} fill="none" stroke={tColor} strokeWidth="2.2" />
        <polygon points={`${cx + 8},${cy + 12} ${cx + 18},${cy + 23} ${cx + 3},${cy + 21}`} fill={tColor} />
        {/* Pin labels */}
        <text x={basePt.x + 8} y={basePt.y - 7} fontFamily={SVG_MONO_FONT} fontSize="9.5" fontWeight="700" fill="#94a3b8">B</text>
        <text x={colPt.x + 8} y={colPt.y + 10} fontFamily={SVG_MONO_FONT} fontSize="9.5" fontWeight="700" fill="#38bdf8">C</text>
        <text x={emPt.x + 8} y={emPt.y - 4} fontFamily={SVG_MONO_FONT} fontSize="9.5" fontWeight="700" fill="#34d399">E</text>
        {/* Label & Region Badge */}
        <text x={labelX} y={labelY - 6} textAnchor="middle" fontFamily={SVG_MONO_FONT} fontSize="11" fontWeight="700" fill={isOverheated ? '#fca5a5' : '#f1f5f9'} pointerEvents="none">
          {comp.id} (2N2222)
        </text>
        <text x={labelX} y={labelY + 9} textAnchor="middle" fontFamily={SVG_MONO_FONT} fontSize="9.2" fontWeight="700" fill={tColor} pointerEvents="none">
          {isOverheated ? 'OVERHEAT' : region.replace('_', ' ').toUpperCase()}
        </text>
      </g>
    );
  }

  if (placement.kind === 'nmos' && comp.type === 'nmos') {
    const region = readout?.mosfetRegion ?? 'cutoff';
    const mColor = isOverheated
      ? '#f87171'
      : selected
        ? '#22d3ee'
        : region === 'saturation'
          ? '#34d399'
          : region === 'triode'
            ? '#38bdf8'
            : '#a78bfa';
    const cx = center.x;
    const cy = center.y;
    const drainPt = p1;
    const gatePt = p2;
    const srcPt = p3 ?? { x: cx + 20, y: cy + 40 };
    return (
      <g
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        className="cursor-pointer"
      >
        {isOverheated && (
          <circle cx={cx} cy={cy} r="42" fill="url(#sch-thermal-red)" pointerEvents="none">
            <animate attributeName="opacity" values="0.9;0.4;0.9" dur="1.0s" repeatCount="indefinite" />
          </circle>
        )}
        <circle cx={cx} cy={cy} r="32" fill="rgba(15, 23, 42, 0.85)" stroke={mColor} strokeWidth="2.2" />
        {/* Insulated Gate */}
        <line x1={gatePt.x} y1={gatePt.y} x2={cx - 14} y2={cy} stroke={mColor} strokeWidth="2.3" />
        <line x1={cx - 14} y1={cy - 16} x2={cx - 14} y2={cy + 16} stroke="#e2e8f0" strokeWidth="2.5" strokeLinecap="round" />
        {/* Broken channel bars */}
        <line x1={cx - 6} y1={cy - 18} x2={cx - 6} y2={cy - 8} stroke={mColor} strokeWidth="2.6" strokeLinecap="round" />
        <line x1={cx - 6} y1={cy - 4} x2={cx - 6} y2={cy + 4} stroke={mColor} strokeWidth="2.6" strokeLinecap="round" />
        <line x1={cx - 6} y1={cy + 8} x2={cx - 6} y2={cy + 18} stroke={mColor} strokeWidth="2.6" strokeLinecap="round" />
        {/* Drain & Source */}
        <polyline points={`${cx - 6},${cy - 13} ${drainPt.x},${cy - 13} ${drainPt.x},${drainPt.y}`} fill="none" stroke={mColor} strokeWidth="2.2" />
        <polyline points={`${cx - 6},${cy + 13} ${srcPt.x},${cy + 13} ${srcPt.x},${srcPt.y}`} fill="none" stroke={mColor} strokeWidth="2.2" />
        {/* Substrate inward arrow */}
        <line x1={cx - 6} y1={cy} x2={srcPt.x} y2={cy} stroke={mColor} strokeWidth="1.8" />
        <line x1={srcPt.x} y1={cy} x2={srcPt.x} y2={cy + 13} stroke={mColor} strokeWidth="1.8" />
        <polygon points={`${cx - 5},${cy} ${cx + 4},${cy - 4.5} ${cx + 4},${cy + 4.5}`} fill={mColor} />
        {/* Pin labels */}
        <text x={gatePt.x + 6} y={gatePt.y - 7} fontFamily={SVG_MONO_FONT} fontSize="9.5" fontWeight="700" fill="#a78bfa">G</text>
        <text x={drainPt.x + 8} y={drainPt.y + 10} fontFamily={SVG_MONO_FONT} fontSize="9.5" fontWeight="700" fill="#38bdf8">D</text>
        <text x={srcPt.x + 8} y={srcPt.y - 4} fontFamily={SVG_MONO_FONT} fontSize="9.5" fontWeight="700" fill="#34d399">S</text>
        {/* Label & Region Badge */}
        <text x={labelX} y={labelY - 6} textAnchor="middle" fontFamily={SVG_MONO_FONT} fontSize="11" fontWeight="700" fill={isOverheated ? '#fca5a5' : '#f1f5f9'} pointerEvents="none">
          {comp.id} (2N7000)
        </text>
        <text x={labelX} y={labelY + 9} textAnchor="middle" fontFamily={SVG_MONO_FONT} fontSize="9.2" fontWeight="700" fill={mColor} pointerEvents="none">
          {isOverheated ? 'OVERHEAT' : region.toUpperCase()}
        </text>
      </g>
    );
  }

  if (placement.kind === 'dc_motor' && comp.type === 'dc_motor') {
    const r = 26;
    const rpm = Math.round(readout?.rpm ?? 0);
    const eb = readout?.backEmf ?? 0;
    const spinning = Math.abs(rpm) > 15;
    const strokeColor = selected ? '#22d3ee' : spinning ? '#38bdf8' : '#94a3b8';

    return (
      <g
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        className="cursor-pointer"
      >
        <line x1={p1.x} y1={p1.y} x2={center.x} y2={center.y - r} stroke={strokeColor} strokeWidth="2.3" />
        <line x1={center.x} y1={center.y + r} x2={p2.x} y2={p2.y} stroke="#94a3b8" strokeWidth="2.3" />
        <circle cx={center.x} cy={center.y} r={r} fill="#0f172a" stroke={strokeColor} strokeWidth="2.5" />
        <text
          x={center.x}
          y={center.y + 5}
          textAnchor="middle"
          fontFamily={SVG_MONO_FONT}
          fontSize="17"
          fontWeight="700"
          fill={spinning ? '#38bdf8' : '#cbd5e1'}
        >
          M
        </text>
        <text
          x={labelX}
          y={labelY - 6}
          textAnchor="middle"
          fontFamily={SVG_MONO_FONT}
          fontSize="11"
          fontWeight="700"
          fill="#f1f5f9"
          pointerEvents="none"
        >
          {comp.id}
        </text>
        <text
          x={labelX}
          y={labelY + 8}
          textAnchor="middle"
          fontFamily={SVG_MONO_FONT}
          fontSize="9.8"
          style={SVG_TABULAR_STYLE}
          fill={spinning ? '#38bdf8' : '#94a3b8'}
          pointerEvents="none"
        >
          {rpm} RPM
        </text>
        <text
          x={labelX}
          y={labelY + 21}
          textAnchor="middle"
          fontFamily={SVG_MONO_FONT}
          fontSize="9.4"
          style={SVG_TABULAR_STYLE}
          fill="#fcd34d"
          pointerEvents="none"
        >
          Eb {eb.toFixed(2)} V
        </text>
      </g>
    );
  }

  return null;
}

export function SchematicStage({
  presetId,
  displayCircuit,
  componentOverrides,
  result,
  latestResultRef,
  isRunning,
  flowMode,
  probedNodeId,
  selectedComponentId,
  dmmRedNodeId = null,
  dmmBlackNodeId = null,
  dmmCurrentComponentId = null,
  ch1Probe,
  ch2Probe,
  onSelectNode,
  onSelectComponent,
  onClearSelection,
}: SchematicStageProps) {
  const layout = useMemo(() => getSchematicLayout(presetId), [presetId]);
  const flowGroupRef = useRef<SVGGElement>(null);

  const flowTracks = useMemo<FlowTrack[]>(() => {
    return layout.wires
      .filter((w) => w.currentSourceId)
      .map((w) => ({
        id: w.id,
        currentSourceId: w.currentSourceId,
        currentSign: w.currentSign ?? 1,
        dotCount: w.dotCount ?? 3,
        polyline: w.points,
      }));
  }, [layout]);

  useCurrentFlowAnimation(
    flowGroupRef,
    flowTracks,
    latestResultRef,
    true,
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

  const probeableNodeIds = useMemo(
    () => new Set(layout.nodes.map((n) => n.nodeId)),
    [layout.nodes],
  );

  return (
    <svg
      data-voltbench-stage-svg="true"
      viewBox={`0 0 ${layout.viewBox.width} ${layout.viewBox.height}`}
      className="w-full h-full select-none"
      preserveAspectRatio="xMidYMid meet"
      onClick={onClearSelection}
    >
      <defs>
        <pattern id="sch-grid" width="24" height="24" patternUnits="userSpaceOnUse">
          <path
            d="M 24 0 L 0 0 0 24"
            fill="none"
            stroke="rgba(148, 163, 184, 0.08)"
            strokeWidth="0.8"
          />
        </pattern>
        <radialGradient id="sch-thermal-red" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ef4444" stopOpacity="0.65" />
          <stop offset="100%" stopColor="#ef4444" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="sch-diode-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fde047" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#fde047" stopOpacity="0" />
        </radialGradient>
        <filter id="sch-glow" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="3.5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Dark Engineering Blueprint Sheet Backdrop */}
      <rect
        x="24"
        y="20"
        width={layout.viewBox.width - 48}
        height={layout.viewBox.height - 40}
        rx="10"
        fill="#0d131a"
        stroke="rgba(148, 163, 184, 0.2)"
        strokeWidth="1.2"
      />
      <rect
        x="24"
        y="20"
        width={layout.viewBox.width - 48}
        height={layout.viewBox.height - 40}
        rx="10"
        fill="url(#sch-grid)"
        pointerEvents="none"
      />

      {/* Live Node Voltage Color-Coded Schematic Wires */}
      <g>
        {layout.wires.map((wire) => {
          const nodeVoltage = result.nodeVoltages[wire.nodeId] ?? 0;
          const isGround = result.nodes[wire.nodeId]?.isGround ?? wire.nodeId === 'gnd';
          const color = voltageToColor(nodeVoltage, isGround);
          const d = polylineToSvgPath(wire.points);
          const canProbe = probeableNodeIds.has(wire.nodeId);

          return (
            <g key={wire.id}>
              <g pointerEvents="none">
                {/* Subtle outer halo for energized nets */}
                {!isGround && Math.abs(nodeVoltage) > 0.25 && (
                  <path
                    d={d}
                    fill="none"
                    stroke={color}
                    strokeWidth="6.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity="0.14"
                  />
                )}
                <path
                  d={d}
                  fill="none"
                  stroke={color}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
              {canProbe && (
                <path
                  d={d}
                  fill="none"
                  stroke="transparent"
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeLinejoin="round"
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
        })}
      </g>

      {/* Junction Dots */}
      <g pointerEvents="none">
        {layout.junctions.map((pt, idx) => (
          <circle
            key={idx}
            cx={pt.x}
            cy={pt.y}
            r="3.8"
            fill="#e2e8f0"
            stroke="#0d131a"
            strokeWidth="1"
          />
        ))}
      </g>

      {/* Ground Reference Symbols */}
      <g pointerEvents="none">
        {layout.grounds.map((g, idx) => (
          <g key={idx} transform={`translate(${g.pos.x}, ${g.pos.y})`}>
            <line x1="0" y1="0" x2="0" y2="14" stroke="#94a3b8" strokeWidth="2.2" />
            <line x1="-13" y1="14" x2="13" y2="14" stroke="#94a3b8" strokeWidth="2.3" />
            <line x1="-8.5" y1="19.5" x2="8.5" y2="19.5" stroke="#94a3b8" strokeWidth="2.1" />
            <line x1="-4" y1="25" x2="4" y2="25" stroke="#94a3b8" strokeWidth="1.9" />
          </g>
        ))}
      </g>

      {/* IEEE Component Symbols */}
      <g>
        {layout.components.map((placement) => {
          const comp = compById.get(placement.componentId);
          if (!comp) return null;
          return (
            <SchematicSymbol
              key={comp.id}
              placement={placement}
              comp={comp}
              readout={result.components[comp.id]}
              enabled={componentOverrides[comp.id]?.enabled !== false}
              selected={selectedComponentId === comp.id || dmmCurrentComponentId === comp.id}
              onSelect={() => onSelectComponent(comp.id)}
            />
          );
        })}
      </g>

      {/* 60fps Animated Current-Flow Dots (zero React re-renders!) */}
      <g ref={flowGroupRef} pointerEvents="none" />

      {/* Real-Time Node Voltage Pills (Clickable to snap oscilloscope probe) */}
      <g>
        {layout.nodes.map((anchor) => {
          const voltage = result.nodeVoltages[anchor.nodeId] ?? 0;
          const isGround = result.nodes[anchor.nodeId]?.isGround ?? anchor.nodeId === 'gnd';
          const isProbed = probedNodeId === anchor.nodeId;
          const isDmmRed = dmmRedNodeId === anchor.nodeId;
          const isDmmBlack = dmmBlackNodeId === anchor.nodeId;
          const isCh1 =
            ch1Probe.posNode === anchor.nodeId || ch1Probe.negNode === anchor.nodeId;
          const isCh2 = ch2Probe.posNode === anchor.nodeId;
          const vColor = voltageToColor(voltage, isGround);

          const borderColor = isDmmRed
            ? '#ef4444'
            : isDmmBlack
              ? '#e2e8f0'
              : isProbed
                ? '#facc15'
                : isCh2
                  ? '#22d3ee'
                  : isCh1
                    ? '#eab308'
                    : vColor;

          return (
            <g
              key={anchor.nodeId}
              transform={`translate(${anchor.pos.x.toFixed(1)}, ${anchor.pos.y.toFixed(1)})`}
              onClick={(e) => {
                e.stopPropagation();
                onSelectNode(anchor.nodeId);
              }}
              className="cursor-pointer"
            >
              <circle r="14" fill="transparent" />
              <circle
                r="5.2"
                fill="#0d131a"
                stroke={borderColor}
                strokeWidth={isProbed ? 2.4 : 1.8}
              />
              <circle r="2.2" fill={vColor} />

              {/* Real-Time Node Voltage Pill (auto-sized to avoid label/value overlap) */}
              {(() => {
                const formattedV = formatSvgVoltage(voltage);
                const pillW = Math.max(92, Math.round((anchor.shortTag.length + formattedV.length) * 5.8 + 18));
                const halfW = pillW / 2;
                return (
                  <g transform="translate(0, -24)">
                    <rect
                      x={-halfW}
                      y="-11"
                      width={pillW}
                      height="21"
                      rx="5"
                      fill="rgba(11, 17, 24, 0.94)"
                      stroke={borderColor}
                      strokeWidth={isProbed ? 1.5 : 1}
                    />
                    <text
                      x={-halfW + 7}
                      y="3"
                      fontFamily={SVG_MONO_FONT}
                      fontSize="8.2"
                      fontWeight="700"
                      fill={isCh2 ? '#22d3ee' : isCh1 ? '#facc15' : '#94a3b8'}
                    >
                      {anchor.shortTag}
                    </text>
                    <text
                      x={halfW - 7}
                      y="3"
                      textAnchor="end"
                      fontFamily={SVG_MONO_FONT}
                      fontSize="9"
                      fontWeight="700"
                      style={SVG_TABULAR_STYLE}
                      fill={vColor}
                    >
                      {formattedV}
                    </text>
                  </g>
                );
              })()}

              {/* DMM Red (+) / Black (-) Lead Badges */}
              {isDmmRed && (
                <g transform="translate(14, 12)" pointerEvents="none">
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
                <g transform={`translate(${isDmmRed ? -14 : 14}, 12)`} pointerEvents="none">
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

      {/* Illustrated Angled Red Oscilloscope Probe */}
      {probedAnchor && (
        <SvgOscilloscopeProbe
          tip={probedAnchor.pos}
          viewBoxWidth={layout.viewBox.width}
          glowColor="#facc15"
        />
      )}
    </svg>
  );
}
