import {
  Cable,
  Copy,
  Eraser,
  RotateCw,
  Sparkles,
  Trash2,
  Undo2,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react';
import {
  DIY_GRID_SIZE,
  DIY_STARTERS,
  DIY_VIEWBOX,
  clampDiyCoords,
  getDiyComponentPins,
  getDiyEndpointNodeId,
  resolveDiyEndpointPoint,
  routeOrthogonalWire,
  snapToDiyGrid,
} from '../../data/diyCircuits';
import type {
  DiyCircuitState,
  DiyComponentParams,
  DiyPlacedComponent,
  DiyStarterId,
  DiyWire,
  DiyWireEndpoint,
} from '../../data/diyCircuits';
import type { ScopeProbeDef } from '../../data/starterCircuits';
import type { Circuit, ComponentReadout, ComponentType, SimulationResult } from '../../engine';
import type { ComponentOverride, ScopeMetrics } from '../../hooks/useSimulation';
import type { DrawerComponentItem } from '../ComponentDrawer';
import { polylineToSvgPath } from './breadboardGeometry';
import type { Point2D } from './breadboardGeometry';
import { ComponentQuickEdit } from './ComponentQuickEdit';
import { SvgOscilloscopeProbe } from './ProbeGraphics';
import { ProbeOverlay } from './ProbeOverlay';
import { useCurrentFlowAnimation } from './useCurrentFlowAnimation';
import type { CurrentFlowMode, FlowTrack } from './useCurrentFlowAnimation';
import {
  formatCapacitance,
  formatInductance,
  formatPower,
  formatResistance,
  getNodeTelemetry,
  voltageToColor,
} from './utils';

export interface DiyEditorStageProps {
  diyState: DiyCircuitState;
  displayCircuit: Circuit;
  result: SimulationResult;
  latestResultRef: RefObject<SimulationResult | null>;
  metrics: ScopeMetrics;
  isRunning: boolean;
  ch1Probe: ScopeProbeDef;
  ch2Probe: ScopeProbeDef;
  onAssignProbe: (channel: 'ch1' | 'ch2', probe: ScopeProbeDef) => void;
  onResetProbes: () => void;
  selectedDrawerItem: DrawerComponentItem | null;
  onClearDrawerItem: () => void;
  canUndo: boolean;
  onLoadStarter: (starterId: DiyStarterId) => void;
  onPlaceComponent: (type: ComponentType, x: number, y: number) => string;
  onStartMoveComponent: () => void;
  onMoveComponent: (id: string, x: number, y: number) => void;
  onRotateComponent: (id: string) => void;
  onDuplicateComponent: (id: string) => string | null;
  onDeleteComponent: (id: string) => void;
  onUpdateComponentParams: (id: string, patch: Partial<DiyComponentParams>) => void;
  onAddWire: (from: DiyWireEndpoint, to: DiyWireEndpoint) => void;
  onSplitWireAndConnect: (wireId: string, x: number, y: number, from: DiyWireEndpoint) => void;
  onDeleteWire: (wireId: string) => void;
  onUndo: () => void;
  onClear: () => void;
}

const SVG_MONO_FONT = "'JetBrains Mono', ui-monospace, Consolas, monospace";
const SVG_TABULAR_STYLE = { fontVariantNumeric: 'tabular-nums' } as const;

const LED_FILL_COLOR: Record<string, { stroke: string; glow: string }> = {
  red: { stroke: '#f87171', glow: 'rgba(239, 68, 68, 0.36)' },
  green: { stroke: '#4ade80', glow: 'rgba(34, 197, 94, 0.34)' },
  amber: { stroke: '#fbbf24', glow: 'rgba(245, 158, 11, 0.34)' },
  cyan: { stroke: '#38bdf8', glow: 'rgba(56, 189, 248, 0.34)' },
};

function endpointsEqual(a: DiyWireEndpoint, b: DiyWireEndpoint): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'pin' && b.kind === 'pin') {
    return a.componentId === b.componentId && a.pinId === b.pinId;
  }
  if (a.kind === 'junction' && b.kind === 'junction') {
    return a.junctionId === b.junctionId;
  }
  return false;
}

function inferWireCurrentSource(
  wire: DiyWire,
  components: readonly DiyPlacedComponent[],
): { currentSourceId?: string; currentSign?: 1 | -1 } {
  const tryEndpoint = (
    ep: DiyWireEndpoint,
    isFrom: boolean,
  ): { currentSourceId?: string; currentSign?: 1 | -1 } | null => {
    if (ep.kind !== 'pin') return null;
    const comp = components.find((c) => c.id === ep.componentId);
    if (!comp || comp.type === 'ground') return null;

    let outSign: 1 | -1 = 1;
    if (comp.type === 'dc_source' || comp.type === 'ac_source') {
      // Positive source current leaves `pos` and enters `neg`
      outSign = ep.pinId === 'pos' ? 1 : -1;
    } else if (comp.type === 'opamp') {
      if (ep.pinId !== 'out') return null;
      outSign = 1;
    } else if (comp.type === 'relay') {
      if (ep.pinId === 'coilA') outSign = -1;
      else if (ep.pinId === 'coilB') outSign = 1;
      else return null;
    } else if (comp.type === 'transformer') {
      if (ep.pinId === 'p1') outSign = -1;
      else if (ep.pinId === 'p2') outSign = 1;
      else return null;
    } else if (comp.type === 'potentiometer') {
      if (ep.pinId === 'a') outSign = -1;
      else if (ep.pinId === 'b') outSign = 1;
      else return null;
    } else {
      // Passive / diode / zener / led / switch / motor: positive current enters first terminal and leaves second
      const enters = ep.pinId === 'a' || ep.pinId === 'anode' || ep.pinId === 'pos';
      outSign = enters ? -1 : 1;
    }

    const finalSign: 1 | -1 = isFrom ? outSign : ((outSign * -1) as 1 | -1);
    return { currentSourceId: comp.id, currentSign: finalSign };
  };

  return tryEndpoint(wire.from, true) ?? tryEndpoint(wire.to, false) ?? {};
}

function getPolylineMidpoint(pts: readonly Point2D[]): Point2D {
  if (pts.length === 0) return { x: 500, y: 280 };
  if (pts.length === 1) return pts[0];
  let total = 0;
  const segLens: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const len = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    segLens.push(len);
    total += len;
  }
  const half = total / 2;
  let acc = 0;
  for (let i = 0; i < segLens.length; i++) {
    if (acc + segLens[i] >= half && segLens[i] > 1e-6) {
      const u = (half - acc) / segLens[i];
      return {
        x: pts[i].x + (pts[i + 1].x - pts[i].x) * u,
        y: pts[i].y + (pts[i + 1].y - pts[i].y) * u,
      };
    }
    acc += segLens[i];
  }
  return pts[Math.floor(pts.length / 2)];
}

function DiyComponentGlyph({
  comp,
  readout,
  selected,
  ghost = false,
}: {
  comp: DiyPlacedComponent;
  readout?: ComponentReadout;
  selected: boolean;
  ghost?: boolean;
}) {
  const p = comp.params;
  const isOverheated = !ghost && readout?.overheated === true;
  const isBurned = !ghost && readout?.burnedOut === true;
  const isConducting = !ghost && readout?.conducting === true;
  const isClipping = !ghost && readout?.clipping === true;
  const zState = !ghost ? readout?.zenerState : undefined;

  const baseStroke = ghost
    ? '#22d3ee'
    : isOverheated || isBurned
      ? '#f87171'
      : selected
        ? '#22d3ee'
        : '#e2e8f0';

  const subtitle = (() => {
    switch (comp.type) {
      case 'resistor':
        return formatResistance(p.resistance ?? 1000);
      case 'potentiometer':
        return `${formatResistance(p.resistance ?? 10000)} · ${Math.round((p.position ?? 0.5) * 100)}%`;
      case 'capacitor':
        return p.enabled === false ? 'BYPASSED' : formatCapacitance(p.capacitance ?? 100e-6);
      case 'inductor':
        return formatInductance(p.inductance ?? 10e-3);
      case 'dc_source':
        return p.enabled === false ? 'OFF' : `${(p.voltage ?? 5).toFixed(1)} V`;
      case 'ac_source':
        return p.enabled === false
          ? 'OFF'
          : `${((p.amplitude ?? 5) * 2).toFixed(0)}Vpp · ${Math.round(p.frequency ?? 50)}Hz`;
      case 'zener':
        return zState === 'breakdown'
          ? `${(p.vz ?? 5.1).toFixed(1)}V REG`
          : `Vz ${(p.vz ?? 5.1).toFixed(1)}V`;
      case 'led':
        if (isBurned) return 'BURNED!';
        return isConducting ? `${((readout?.current ?? 0) * 1000).toFixed(1)} mA` : 'LED';
      case 'switch':
        return p.closed !== false ? 'CLOSED' : 'OPEN';
      case 'transformer':
        return `n=${(p.turnsRatio ?? 0.5).toFixed(2)}`;
      case 'relay':
        return readout?.energized ? 'ENERGIZED' : 'IDLE (NC)';
      case 'dc_motor':
        return `${Math.round(readout?.rpm ?? 0)} RPM`;
      case 'opamp':
        return isClipping ? 'CLIPPING' : 'LM741';
      case 'diode':
        return '1N4007';
      case 'ground':
        return '';
    }
  })();

  const labelY = comp.type === 'ground' ? 28 : comp.rotation % 180 === 0 ? -30 : -46;

  return (
    <g opacity={ghost ? 0.58 : 1}>
      {/* Thermal overheat pulsing halo */}
      {isOverheated && (
        <circle cx={0} cy={0} r="36" fill="url(#diy-thermal-red)" pointerEvents="none">
          <animate attributeName="opacity" values="0.9;0.38;0.9" dur="1.05s" repeatCount="indefinite" />
        </circle>
      )}

      {/* Selection ring */}
      {selected && !ghost && (
        <rect
          x="-46"
          y="-34"
          width="92"
          height="68"
          rx="10"
          fill="rgba(34, 211, 238, 0.08)"
          stroke="#22d3ee"
          strokeWidth="1.4"
          strokeDasharray="4 3"
          pointerEvents="none"
        />
      )}

      {/* Rotated Symbol Body */}
      <g transform={`rotate(${comp.rotation})`}>
        {/* Generous transparent hit target for effortless click & drag */}
        <rect x="-34" y="-32" width="68" height="64" rx="6" fill="transparent" />

        {comp.type === 'ground' && (
          <>
            <line x1="0" y1="-20" x2="0" y2="0" stroke={baseStroke} strokeWidth="2.4" />
            <line x1="-18" y1="0" x2="18" y2="0" stroke={ghost ? '#22d3ee' : '#39ff9c'} strokeWidth="2.6" strokeLinecap="round" />
            <line x1="-12" y1="7" x2="12" y2="7" stroke={ghost ? '#22d3ee' : '#39ff9c'} strokeWidth="2.3" strokeLinecap="round" />
            <line x1="-6" y1="14" x2="6" y2="14" stroke={ghost ? '#22d3ee' : '#39ff9c'} strokeWidth="2.1" strokeLinecap="round" />
          </>
        )}

        {comp.type === 'dc_source' && (
          <>
            <line x1="0" y1="-40" x2="0" y2="-22" stroke={p.enabled === false ? '#64748b' : '#f59e0b'} strokeWidth="2.3" />
            <line x1="0" y1="22" x2="0" y2="40" stroke="#94a3b8" strokeWidth="2.3" />
            <circle
              cx="0"
              cy="0"
              r="22"
              fill="#0f172a"
              stroke={ghost ? '#22d3ee' : p.enabled === false ? '#64748b' : '#39ff9c'}
              strokeWidth="2.2"
            />
            <text x="0" y="-5" textAnchor="middle" fontFamily={SVG_MONO_FONT} fontSize="13" fontWeight="700" fill="#39ff9c">
              +
            </text>
            <text x="0" y="13" textAnchor="middle" fontFamily={SVG_MONO_FONT} fontSize="13" fontWeight="700" fill="#94a3b8">
              −
            </text>
          </>
        )}

        {comp.type === 'ac_source' && (
          <>
            <line x1="0" y1="-40" x2="0" y2="-22" stroke="#facc15" strokeWidth="2.3" />
            <line x1="0" y1="22" x2="0" y2="40" stroke="#94a3b8" strokeWidth="2.3" />
            <circle
              cx="0"
              cy="0"
              r="22"
              fill="#0f172a"
              stroke={ghost ? '#22d3ee' : p.enabled === false ? '#64748b' : '#facc15'}
              strokeWidth="2.2"
            />
            {p.waveform === 'square' ? (
              <polyline
                points="-12,6 -12,-6 0,-6 0,6 12,6 12,-6"
                fill="none"
                stroke="#fde047"
                strokeWidth="2"
                strokeLinejoin="round"
              />
            ) : p.waveform === 'triangle' ? (
              <polyline
                points="-12,4 -6,-7 6,7 12,-4"
                fill="none"
                stroke="#fde047"
                strokeWidth="2"
                strokeLinejoin="round"
              />
            ) : (
              <path
                d="M -12 0 Q -6 -12 0 0 T 12 0"
                fill="none"
                stroke="#fde047"
                strokeWidth="2.1"
                strokeLinecap="round"
              />
            )}
          </>
        )}

        {comp.type === 'resistor' && (
          <path
            d="M -40 0 L -24 0 L -20 -9 L -12 9 L -4 -9 L 4 9 L 12 -9 L 20 9 L 24 0 L 40 0"
            fill="none"
            stroke={baseStroke}
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}

        {comp.type === 'potentiometer' && (() => {
          const pos = Math.min(Math.max(p.position ?? 0.5, 0), 1);
          const wiperX = -18 + pos * 36;
          return (
            <>
              <path
                d="M -40 0 L -24 0 L -20 -9 L -12 9 L -4 -9 L 4 9 L 12 -9 L 20 9 L 24 0 L 40 0"
                fill="none"
                stroke={baseStroke}
                strokeWidth="2.4"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {/* Wiper tap line from (0, -40) routing smoothly to live wiper position */}
              <polyline
                points={`0,-40 0,-22 ${wiperX.toFixed(1)},-22 ${wiperX.toFixed(1)},-11`}
                fill="none"
                stroke="#22d3ee"
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
              <polygon
                points={`${(wiperX - 4.5).toFixed(1)},-15 ${(wiperX + 4.5).toFixed(1)},-15 ${wiperX.toFixed(1)},-8`}
                fill="#22d3ee"
              />
            </>
          );
        })()}

        {comp.type === 'capacitor' && (
          <g opacity={p.enabled === false ? 0.45 : 1}>
            <line x1="-40" y1="0" x2="-6" y2="0" stroke={ghost ? '#22d3ee' : '#38bdf8'} strokeWidth="2.3" />
            <line x1="-6" y1="-15" x2="-6" y2="15" stroke={ghost ? '#22d3ee' : '#38bdf8'} strokeWidth="2.8" />
            <path d="M 8 -15 Q 2 0 8 15" fill="none" stroke={ghost ? '#22d3ee' : '#38bdf8'} strokeWidth="2.6" strokeLinecap="round" />
            <line x1="5" y1="0" x2="40" y2="0" stroke={ghost ? '#22d3ee' : '#38bdf8'} strokeWidth="2.3" />
            <text x="-15" y="-11" fontFamily={SVG_MONO_FONT} fontSize="11" fontWeight="700" fill="#67e8f9">
              +
            </text>
          </g>
        )}

        {comp.type === 'inductor' && (
          <>
            <line x1="-40" y1="0" x2="-24" y2="0" stroke={baseStroke} strokeWidth="2.2" />
            <path
              d="M -24 0 A 6 9 0 0 1 -12 0 A 6 9 0 0 1 0 0 A 6 9 0 0 1 12 0 A 6 9 0 0 1 24 0"
              fill="none"
              stroke={ghost ? '#22d3ee' : '#f59e0b'}
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <line x1="24" y1="0" x2="40" y2="0" stroke={baseStroke} strokeWidth="2.2" />
          </>
        )}

        {comp.type === 'switch' && (() => {
          const closed = p.closed !== false;
          const swColor = ghost ? '#22d3ee' : closed ? '#39ff9c' : '#f59e0b';
          return (
            <>
              <line x1="-40" y1="0" x2="-16" y2="0" stroke={swColor} strokeWidth="2.3" />
              <line x1="16" y1="0" x2="40" y2="0" stroke={swColor} strokeWidth="2.3" />
              <circle cx="-16" cy="0" r="3.5" fill="#0f172a" stroke={swColor} strokeWidth="2" />
              <circle cx="16" cy="0" r="3.5" fill="#0f172a" stroke={swColor} strokeWidth="2" />
              <line
                x1="-13"
                y1="0"
                x2="14"
                y2={closed ? 0 : -15}
                stroke={swColor}
                strokeWidth="2.8"
                strokeLinecap="round"
              />
            </>
          );
        })()}

        {comp.type === 'diode' && (() => {
          const dColor = ghost ? '#22d3ee' : isConducting ? '#fde047' : '#cbd5e1';
          return (
            <>
              {isConducting && <circle cx="0" cy="0" r="20" fill="rgba(250, 204, 21, 0.16)" pointerEvents="none" />}
              <line x1="-40" y1="0" x2="-11" y2="0" stroke={dColor} strokeWidth="2.2" />
              <polygon
                points="-11,-11 11,0 -11,11"
                fill={isConducting ? 'rgba(250, 204, 21, 0.25)' : '#0f172a'}
                stroke={dColor}
                strokeWidth="2.3"
                strokeLinejoin="round"
              />
              <line x1="11" y1="-11" x2="11" y2="11" stroke={dColor} strokeWidth="2.6" />
              <line x1="11" y1="0" x2="40" y2="0" stroke={dColor} strokeWidth="2.2" />
            </>
          );
        })()}

        {comp.type === 'zener' && (() => {
          const zColor = ghost
            ? '#22d3ee'
            : zState === 'breakdown'
              ? '#22d3ee'
              : zState === 'forward'
                ? '#4ade80'
                : '#cbd5e1';
          return (
            <>
              {zState === 'breakdown' && (
                <circle cx="0" cy="0" r="22" fill="rgba(34, 211, 238, 0.2)" pointerEvents="none" />
              )}
              <line x1="-40" y1="0" x2="-11" y2="0" stroke={zColor} strokeWidth="2.2" />
              <polygon
                points="-11,-11 10,0 -11,11"
                fill={zState === 'breakdown' ? 'rgba(34, 211, 238, 0.22)' : '#0f172a'}
                stroke={zColor}
                strokeWidth="2.3"
                strokeLinejoin="round"
              />
              <polyline
                points="6,-13 11,-10 11,10 16,13"
                fill="none"
                stroke={zColor}
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <line x1="11" y1="0" x2="40" y2="0" stroke={zColor} strokeWidth="2.2" />
            </>
          );
        })()}

        {comp.type === 'led' && (() => {
          const palette = LED_FILL_COLOR[p.color ?? 'red'] ?? LED_FILL_COLOR.red;
          const lColor = ghost ? '#22d3ee' : isBurned ? '#ef4444' : isConducting ? palette.stroke : '#94a3b8';
          return (
            <>
              {isConducting && !isBurned && (
                <circle cx="0" cy="0" r="28" fill={palette.glow} filter="url(#diy-glow)" pointerEvents="none" />
              )}
              <line x1="-40" y1="0" x2="-11" y2="0" stroke={lColor} strokeWidth="2.2" />
              <polygon
                points="-11,-11 11,0 -11,11"
                fill={isBurned ? '#450a0a' : isConducting ? palette.glow : '#0f172a'}
                stroke={lColor}
                strokeWidth="2.3"
                strokeLinejoin="round"
              />
              <line x1="11" y1="-11" x2="11" y2="11" stroke={lColor} strokeWidth="2.6" />
              <line x1="11" y1="0" x2="40" y2="0" stroke={lColor} strokeWidth="2.2" />
              <path
                d="M -2 -15 L 7 -24 M 4 -24 L 7 -24 L 7 -21 M 6 -11 L 15 -20 M 12 -20 L 15 -20 L 15 -17"
                fill="none"
                stroke={lColor}
                strokeWidth="1.6"
                strokeLinecap="round"
                opacity={isConducting || isBurned ? 1 : 0.48}
              />
            </>
          );
        })()}

        {comp.type === 'opamp' && (
          <>
            <line x1="-40" y1="-20" x2="-24" y2="-20" stroke="#94a3b8" strokeWidth="2.2" />
            <line x1="-40" y1="20" x2="-24" y2="20" stroke="#94a3b8" strokeWidth="2.2" />
            <line x1="26" y1="0" x2="40" y2="0" stroke={isClipping ? '#f59e0b' : '#38bdf8'} strokeWidth="2.2" />
            <polygon
              points="-24,-30 -24,30 26,0"
              fill="rgba(15, 23, 42, 0.88)"
              stroke={ghost ? '#22d3ee' : isClipping ? '#f59e0b' : '#38bdf8'}
              strokeWidth="2.3"
              strokeLinejoin="round"
            />
            <text x="-17" y="-12" fontFamily={SVG_MONO_FONT} fontSize="11" fontWeight="700" fill="#f1f5f9">
              −
            </text>
            <text x="-17" y="20" fontFamily={SVG_MONO_FONT} fontSize="11" fontWeight="700" fill="#f1f5f9">
              +
            </text>
          </>
        )}

        {comp.type === 'transformer' && (
          <>
            <path
              d="M -40 -20 L -18 -20 A 8 8 0 0 1 -18 -7 A 8 8 0 0 1 -18 7 A 8 8 0 0 1 -18 20 L -40 20"
              fill="none"
              stroke={ghost ? '#22d3ee' : '#f59e0b'}
              strokeWidth="2.3"
            />
            <line x1="-4" y1="-24" x2="-4" y2="24" stroke="#94a3b8" strokeWidth="2.3" />
            <line x1="4" y1="-24" x2="4" y2="24" stroke="#94a3b8" strokeWidth="2.3" />
            <path
              d="M 40 -20 L 18 -20 A 8 8 0 0 0 18 -7 A 8 8 0 0 0 18 7 A 8 8 0 0 0 18 20 L 40 20"
              fill="none"
              stroke={ghost ? '#22d3ee' : '#38bdf8'}
              strokeWidth="2.3"
            />
          </>
        )}

        {comp.type === 'relay' && (() => {
          const energized = !ghost && readout?.energized === true;
          return (
            <>
              <rect
                x="-34"
                y="-28"
                width="68"
                height="56"
                rx="6"
                fill="rgba(15, 23, 42, 0.8)"
                stroke={ghost ? '#22d3ee' : energized ? '#39ff9c' : '#64748b'}
                strokeWidth="1.6"
                strokeDasharray="4 2"
              />
              {/* Coil */}
              <rect
                x="-28"
                y="-15"
                width="16"
                height="30"
                rx="2"
                fill={energized ? 'rgba(234, 88, 12, 0.35)' : '#0f172a'}
                stroke={energized ? '#fb923c' : '#94a3b8'}
                strokeWidth="1.8"
              />
              <line x1="-40" y1="-20" x2="-20" y2="-20" stroke="#94a3b8" strokeWidth="2" />
              <line x1="-20" y1="-20" x2="-20" y2="-15" stroke="#94a3b8" strokeWidth="2" />
              <line x1="-40" y1="20" x2="-20" y2="20" stroke="#94a3b8" strokeWidth="2" />
              <line x1="-20" y1="15" x2="-20" y2="20" stroke="#94a3b8" strokeWidth="2" />
              {/* SPDT contact */}
              <line x1="40" y1="0" x2="26" y2="0" stroke="#f59e0b" strokeWidth="2" />
              <line x1="26" y1="0" x2="4" y2="0" stroke="#f59e0b" strokeWidth="1.8" />
              <circle cx="4" cy="0" r="2.6" fill="#f59e0b" />
              <line
                x1="4"
                y1="0"
                x2="26"
                y2={energized ? -18 : 18}
                stroke={energized ? '#39ff9c' : '#f59e0b'}
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              <line x1="26" y1="-20" x2="40" y2="-20" stroke={energized ? '#39ff9c' : '#64748b'} strokeWidth="2" />
              <line x1="26" y1="20" x2="40" y2="20" stroke={!energized ? '#f59e0b' : '#64748b'} strokeWidth="2" />
            </>
          );
        })()}

        {comp.type === 'dc_motor' && (() => {
          const spinning = !ghost && Math.abs(readout?.rpm ?? 0) > 15;
          const mColor = ghost ? '#22d3ee' : spinning ? '#38bdf8' : '#cbd5e1';
          return (
            <>
              <line x1="-40" y1="0" x2="-22" y2="0" stroke={mColor} strokeWidth="2.3" />
              <line x1="22" y1="0" x2="40" y2="0" stroke="#94a3b8" strokeWidth="2.3" />
              <circle cx="0" cy="0" r="22" fill="#0f172a" stroke={mColor} strokeWidth="2.4" />
              <text x="0" y="6" textAnchor="middle" fontFamily={SVG_MONO_FONT} fontSize="16" fontWeight="700" fill={mColor}>
                M
              </text>
            </>
          );
        })()}
      </g>

      {/* Upright Component Reference & Live Value Labels */}
      {!ghost && (
        <g pointerEvents="none">
          <text
            x={0}
            y={labelY}
            textAnchor="middle"
            fontFamily={SVG_MONO_FONT}
            fontSize="10.5"
            fontWeight="700"
            fill={isOverheated || isBurned ? '#fca5a5' : selected ? '#67e8f9' : '#f1f5f9'}
          >
            {comp.id}
          </text>
          {subtitle && (
            <text
              x={0}
              y={labelY + 12}
              textAnchor="middle"
              fontFamily={SVG_MONO_FONT}
              fontSize="9.2"
              style={SVG_TABULAR_STYLE}
              fill={
                isOverheated || isBurned
                  ? '#f87171'
                  : zState === 'breakdown'
                    ? '#22d3ee'
                    : isClipping
                      ? '#fcd34d'
                      : '#94a3b8'
              }
            >
              {subtitle}
            </text>
          )}
          {isOverheated && (
            <g transform={`translate(0, ${labelY - 14})`}>
              <rect x="-46" y="-8" width="92" height="15" rx="3.5" fill="rgba(69,10,10,0.95)" stroke="#ef4444" strokeWidth="1" />
              <text
                x="0"
                y="2.5"
                textAnchor="middle"
                fontFamily={SVG_MONO_FONT}
                fontSize="8"
                fontWeight="700"
                fill="#fecaca"
              >
                OVERHEAT {formatPower(readout?.power ?? 0)}
              </text>
            </g>
          )}
        </g>
      )}
    </g>
  );
}

export function DiyEditorStage({
  diyState,
  displayCircuit,
  result,
  latestResultRef,
  metrics,
  isRunning,
  ch1Probe,
  ch2Probe,
  onAssignProbe,
  onResetProbes,
  selectedDrawerItem,
  onClearDrawerItem,
  canUndo,
  onLoadStarter,
  onPlaceComponent,
  onStartMoveComponent,
  onMoveComponent,
  onRotateComponent,
  onDuplicateComponent,
  onDeleteComponent,
  onUpdateComponentParams,
  onAddWire,
  onSplitWireAndConnect,
  onDeleteWire,
  onUndo,
  onClear,
}: DiyEditorStageProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const flowLayerRef = useRef<SVGGElement>(null);

  const [wireToolActive, setWireToolActive] = useState(false);
  const [wireStart, setWireStart] = useState<DiyWireEndpoint | null>(null);
  const [cursorSvg, setCursorSvg] = useState<Point2D>({ x: 500, y: 280 });
  const [pointerInCanvas, setPointerInCanvas] = useState(false);
  const [hoveredPinKey, setHoveredPinKey] = useState<string | null>(null);
  const [hoveredWireId, setHoveredWireId] = useState<string | null>(null);

  const [selectedComponentId, setSelectedComponentId] = useState<string | null>(null);
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null);
  const [flowMode, setFlowMode] = useState<CurrentFlowMode>('conventional');

  const dragRef = useRef<{
    componentId: string;
    startClientX: number;
    startClientY: number;
    offsetX: number;
    offsetY: number;
    hasMoved: boolean;
  } | null>(null);

  // Guard stale selection IDs if component/wire was deleted or starter changed
  const activeSelectedCompId = useMemo(
    () => (diyState.components.some((c) => c.id === selectedComponentId) ? selectedComponentId : null),
    [diyState.components, selectedComponentId],
  );
  const activeSelectedWireId = useMemo(
    () => (diyState.wires.some((w) => w.id === selectedWireId) ? selectedWireId : null),
    [diyState.wires, selectedWireId],
  );

  // Convert client mouse/pointer coordinates cleanly into SVG viewBox coordinates
  const clientToSvgPoint = useCallback((clientX: number, clientY: number): Point2D => {
    const svg = svgRef.current;
    if (!svg) return { x: 500, y: 280 };
    const ctm = svg.getScreenCTM();
    if (ctm) {
      const pt = svg.createSVGPoint();
      pt.x = clientX;
      pt.y = clientY;
      const transformed = pt.matrixTransform(ctm.inverse());
      return { x: transformed.x, y: transformed.y };
    }
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: 500, y: 280 };
    return {
      x: ((clientX - rect.left) / rect.width) * DIY_VIEWBOX.width,
      y: ((clientY - rect.top) / rect.height) * DIY_VIEWBOX.height,
    };
  }, []);

  // Precompute all component world pins
  const allPins = useMemo(
    () => diyState.components.flatMap((comp) => getDiyComponentPins(comp)),
    [diyState.components],
  );

  // Precompute routed wire geometry & net metadata
  const routedWires = useMemo(() => {
    return diyState.wires
      .map((wire) => {
        const fromRes = resolveDiyEndpointPoint(wire.from, diyState.components, diyState.junctions);
        const toRes = resolveDiyEndpointPoint(wire.to, diyState.components, diyState.junctions);
        if (!fromRes || !toRes) return null;
        const points = routeOrthogonalWire(
          fromRes.pos,
          toRes.pos,
          { x: fromRes.dirX, y: fromRes.dirY },
          { x: toRes.dirX, y: toRes.dirY },
        );
        const nodeId = getDiyEndpointNodeId(wire.from);
        const flowSource = inferWireCurrentSource(wire, diyState.components);
        const midpoint = getPolylineMidpoint(points);
        return {
          wire,
          points,
          pathD: polylineToSvgPath(points),
          nodeId,
          midpoint,
          ...flowSource,
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  }, [diyState.components, diyState.junctions, diyState.wires]);

  // 60fps current-flow tracks for all routed DIY wires
  const flowTracks = useMemo<FlowTrack[]>(() => {
    return routedWires
      .filter((entry) => Boolean(entry.currentSourceId))
      .map((entry) => ({
        id: entry.wire.id,
        currentSourceId: entry.currentSourceId,
        currentSign: entry.currentSign,
        dotCount: 4,
        polyline: entry.points,
      }));
  }, [routedWires]);

  useCurrentFlowAnimation(
    flowLayerRef,
    flowTracks,
    latestResultRef,
    true,
    isRunning,
    flowMode,
  );

  // Keyboard shortcuts: Esc, R, D, W, Delete/Backspace, Ctrl+Z
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key === 'Escape') {
        if (wireStart) {
          setWireStart(null);
          return;
        }
        if (wireToolActive) {
          setWireToolActive(false);
          return;
        }
        if (selectedDrawerItem) {
          onClearDrawerItem();
          return;
        }
        setSelectedComponentId(null);
        setSelectedWireId(null);
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (canUndo) onUndo();
        return;
      }

      if (event.key.toLowerCase() === 'r' && activeSelectedCompId) {
        event.preventDefault();
        onRotateComponent(activeSelectedCompId);
        return;
      }

      if (event.key.toLowerCase() === 'd' && activeSelectedCompId) {
        event.preventDefault();
        const dupId = onDuplicateComponent(activeSelectedCompId);
        if (dupId) setSelectedComponentId(dupId);
        return;
      }

      if (event.key.toLowerCase() === 'w' && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        setWireToolActive((prev) => {
          const next = !prev;
          if (next) {
            onClearDrawerItem();
            setSelectedComponentId(null);
            setSelectedWireId(null);
          } else {
            setWireStart(null);
          }
          return next;
        });
        return;
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (activeSelectedCompId) {
          event.preventDefault();
          onDeleteComponent(activeSelectedCompId);
          setSelectedComponentId(null);
        } else if (activeSelectedWireId) {
          event.preventDefault();
          onDeleteWire(activeSelectedWireId);
          setSelectedWireId(null);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeSelectedCompId,
    activeSelectedWireId,
    canUndo,
    onClearDrawerItem,
    onDeleteComponent,
    onDeleteWire,
    onDuplicateComponent,
    onRotateComponent,
    onUndo,
    selectedDrawerItem,
    wireStart,
    wireToolActive,
  ]);

  // Wire preview polyline while user is routing from a pin/junction
  const wirePreviewPath = useMemo(() => {
    if (!wireStart) return null;
    const startRes = resolveDiyEndpointPoint(wireStart, diyState.components, diyState.junctions);
    if (!startRes) return null;
    const targetPt = {
      x: snapToDiyGrid(cursorSvg.x),
      y: snapToDiyGrid(cursorSvg.y),
    };
    const pts = routeOrthogonalWire(startRes.pos, targetPt, {
      x: startRes.dirX,
      y: startRes.dirY,
    });
    return polylineToSvgPath(pts);
  }, [cursorSvg.x, cursorSvg.y, diyState.components, diyState.junctions, wireStart]);

  // Ghost preview component when placing from Parts drawer
  const ghostComponent = useMemo<DiyPlacedComponent | null>(() => {
    if (!selectedDrawerItem || !pointerInCanvas || wireStart) return null;
    const snapped = clampDiyCoords(cursorSvg.x, cursorSvg.y);
    return {
      id: 'GHOST',
      type: selectedDrawerItem.componentType,
      x: snapped.x,
      y: snapped.y,
      rotation: 0,
      params: {},
    };
  }, [cursorSvg.x, cursorSvg.y, pointerInCanvas, selectedDrawerItem, wireStart]);

  const handleSvgPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const pt = clientToSvgPoint(e.clientX, e.clientY);
    setCursorSvg(pt);
    setPointerInCanvas(true);

    if (dragRef.current) {
      const drag = dragRef.current;
      const distPx = Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY);
      if (!drag.hasMoved && distPx >= 4) {
        drag.hasMoved = true;
        onStartMoveComponent();
      }
      if (drag.hasMoved) {
        const clamped = clampDiyCoords(pt.x - drag.offsetX, pt.y - drag.offsetY);
        onMoveComponent(drag.componentId, clamped.x, clamped.y);
      }
    }
  };

  const handleSvgPointerUp = () => {
    if (dragRef.current) {
      const drag = dragRef.current;
      dragRef.current = null;
      if (!drag.hasMoved) {
        setSelectedComponentId(drag.componentId);
        setSelectedWireId(null);
      }
    }
  };

  const handleCanvasClick = (e: ReactMouseEvent<SVGSVGElement>) => {
    if (wireStart) {
      setWireStart(null);
      return;
    }
    if (selectedDrawerItem) {
      const pt = clientToSvgPoint(e.clientX, e.clientY);
      const snapped = clampDiyCoords(pt.x, pt.y);
      const placedId = onPlaceComponent(selectedDrawerItem.componentType, snapped.x, snapped.y);
      setSelectedComponentId(placedId);
      setSelectedWireId(null);
      return;
    }
    setSelectedComponentId(null);
    setSelectedWireId(null);
  };

  const handlePinClick = (e: ReactMouseEvent, endpoint: DiyWireEndpoint) => {
    e.stopPropagation();
    if (selectedDrawerItem) {
      onClearDrawerItem();
    }
    setSelectedComponentId(null);
    setSelectedWireId(null);

    if (!wireStart) {
      setWireStart(endpoint);
      return;
    }

    if (endpointsEqual(wireStart, endpoint)) {
      setWireStart(null);
      return;
    }

    onAddWire(wireStart, endpoint);
    setWireStart(null);
  };

  const handleWireClick = (e: ReactMouseEvent, wireId: string) => {
    e.stopPropagation();
    if (wireStart) {
      const pt = clientToSvgPoint(e.clientX, e.clientY);
      const snapped = clampDiyCoords(pt.x, pt.y);
      onSplitWireAndConnect(wireId, snapped.x, snapped.y, wireStart);
      setWireStart(null);
      return;
    }
    if (selectedDrawerItem) {
      onClearDrawerItem();
    }
    setSelectedWireId(wireId);
    setSelectedComponentId(null);
  };

  const handleComponentPointerDown = (e: ReactPointerEvent, comp: DiyPlacedComponent) => {
    e.stopPropagation();
    if (wireStart || wireToolActive) return;
    if (selectedDrawerItem) return;
    const pt = clientToSvgPoint(e.clientX, e.clientY);
    dragRef.current = {
      componentId: comp.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      offsetX: pt.x - comp.x,
      offsetY: pt.y - comp.y,
      hasMoved: false,
    };
  };

  // Selected placed component + engine component for QuickEdit
  const selectedPlacedComp = useMemo(
    () => diyState.components.find((c) => c.id === activeSelectedCompId) ?? null,
    [activeSelectedCompId, diyState.components],
  );
  const selectedEngineComp = useMemo(
    () => displayCircuit.components.find((c) => c.id === activeSelectedCompId) ?? null,
    [activeSelectedCompId, displayCircuit.components],
  );

  // Selected wire telemetry for ProbeOverlay
  const selectedWireEntry = useMemo(
    () => routedWires.find((entry) => entry.wire.id === activeSelectedWireId) ?? null,
    [activeSelectedWireId, routedWires],
  );
  const probedTelemetry = useMemo(() => {
    if (!selectedWireEntry) return null;
    return getNodeTelemetry(
      selectedWireEntry.nodeId,
      result,
      displayCircuit,
      metrics,
      ch1Probe,
      ch2Probe,
    );
  }, [ch1Probe, ch2Probe, displayCircuit, metrics, result, selectedWireEntry]);

  const handleQuickEditUpdate = (compId: string, patch: ComponentOverride) => {
    onUpdateComponentParams(compId, patch);
  };

  const cursorClass = wireStart || wireToolActive
    ? 'cursor-crosshair'
    : selectedDrawerItem
      ? 'cursor-copy'
      : 'cursor-default';

  return (
    <main className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#11161C] overflow-hidden select-none">
      {/* Compact Top-Stage Starter Bar */}
      <div className="shrink-0 px-3 py-1.5 bg-[#131a23]/95 border-b border-slate-800/90 flex flex-wrap items-center justify-between gap-2 z-20">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="panel-silkscreen text-cyan-300 flex items-center gap-1 mr-1">
            <Sparkles size={11} className="text-cyan-400" />
            <span>Starters</span>
          </span>
          {DIY_STARTERS.map((starter) => {
            const active = diyState.starterId === starter.id;
            return (
              <button
                key={starter.id}
                type="button"
                title={starter.description}
                onClick={() => {
                  setWireStart(null);
                  setSelectedComponentId(null);
                  setSelectedWireId(null);
                  onLoadStarter(starter.id);
                }}
                className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold border transition-all cursor-pointer ${
                  active
                    ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/65 shadow-[0_0_10px_rgba(34,211,238,0.18)]'
                    : 'bg-[#1a222c] text-[#CBD5E1] border-slate-700/80 hover:border-slate-500 hover:text-white'
                }`}
              >
                {starter.label}
              </button>
            );
          })}
        </div>

        {/* Live Sandbox Stats & Status Hint */}
        <div className="flex items-center gap-2 text-[10px] font-mono-tabular text-[#94A3B8]">
          {wireStart ? (
            <span className="px-2 py-0.5 rounded bg-cyan-950/85 border border-cyan-400/55 text-cyan-200 font-semibold">
              Click destination pin or wire · Esc to cancel
            </span>
          ) : selectedDrawerItem ? (
            <span className="px-2 py-0.5 rounded bg-cyan-950/85 border border-cyan-400/55 text-cyan-200 font-semibold">
              Placing {selectedDrawerItem.name} · Esc to exit
            </span>
          ) : (
            <span className="hidden md:inline text-[#64748B]">
              Drag parts · Click pins to wire · R rotate · Del remove
            </span>
          )}
          <span className="px-2 py-0.5 rounded bg-[#0d131a] border border-slate-800 text-[#CBD5E1]">
            {diyState.components.length} parts · {diyState.wires.length} wires
          </span>
        </div>
      </div>

      {/* Main Interactive Dot-Grid Canvas Container */}
      <div className="flex-1 min-h-0 relative overflow-hidden flex items-center justify-center p-1.5 sm:p-2">
        {/* Compact Floating Editor Toolbar (Top-Left) */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute top-2.5 left-3 z-20 flex items-center gap-1 p-1 rounded-lg bg-[#141c25]/92 backdrop-blur-md border border-slate-700/80 shadow-[0_10px_28px_rgba(0,0,0,0.55)]"
        >
          <button
            type="button"
            onClick={() => {
              const next = !wireToolActive;
              setWireToolActive(next);
              if (next) {
                onClearDrawerItem();
                setSelectedComponentId(null);
                setSelectedWireId(null);
              } else {
                setWireStart(null);
              }
            }}
            aria-pressed={wireToolActive || Boolean(wireStart)}
            title="Wire Tool (W) — or click any component pin directly"
            className={`px-2 py-1 rounded text-[10.5px] font-semibold flex items-center gap-1 border transition-all cursor-pointer ${
              wireToolActive || wireStart
                ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/70 shadow-[0_0_10px_rgba(34,211,238,0.2)]'
                : 'bg-[#1a222c] text-[#CBD5E1] border-slate-700/70 hover:text-white hover:border-slate-500'
            }`}
          >
            <Cable size={12} />
            <span>Wire Tool</span>
          </button>

          <button
            type="button"
            disabled={!activeSelectedCompId}
            onClick={() => activeSelectedCompId && onRotateComponent(activeSelectedCompId)}
            title="Rotate selected component 90° (R)"
            className="px-2 py-1 rounded text-[10.5px] font-semibold flex items-center gap-1 border bg-[#1a222c] border-slate-700/70 text-[#CBD5E1] hover:text-white hover:border-slate-500 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
          >
            <RotateCw size={12} />
            <span className="hidden sm:inline">Rotate</span>
          </button>

          <button
            type="button"
            disabled={!activeSelectedCompId}
            onClick={() => {
              if (!activeSelectedCompId) return;
              const dupId = onDuplicateComponent(activeSelectedCompId);
              if (dupId) setSelectedComponentId(dupId);
            }}
            title="Duplicate selected component (D)"
            className="px-2 py-1 rounded text-[10.5px] font-semibold flex items-center gap-1 border bg-[#1a222c] border-slate-700/70 text-[#CBD5E1] hover:text-white hover:border-slate-500 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
          >
            <Copy size={12} />
            <span className="hidden sm:inline">Duplicate</span>
          </button>

          <button
            type="button"
            disabled={!activeSelectedCompId && !activeSelectedWireId}
            onClick={() => {
              if (activeSelectedCompId) {
                onDeleteComponent(activeSelectedCompId);
                setSelectedComponentId(null);
              } else if (activeSelectedWireId) {
                onDeleteWire(activeSelectedWireId);
                setSelectedWireId(null);
              }
            }}
            title="Delete selected item (Delete / Backspace)"
            className="px-2 py-1 rounded text-[10.5px] font-semibold flex items-center gap-1 border bg-[#1a222c] border-slate-700/70 text-red-300 hover:text-red-200 hover:border-red-500/60 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
          >
            <Trash2 size={12} />
          </button>

          <div className="h-4 w-px bg-slate-700/80 mx-0.5" />

          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            title="Undo (Ctrl+Z)"
            className="px-2 py-1 rounded text-[10.5px] font-semibold flex items-center gap-1 border bg-[#1a222c] border-slate-700/70 text-[#CBD5E1] hover:text-white hover:border-slate-500 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
          >
            <Undo2 size={12} />
            <span className="hidden sm:inline">Undo</span>
          </button>

          <button
            type="button"
            disabled={diyState.components.length === 0 && diyState.wires.length === 0}
            onClick={() => {
              setWireStart(null);
              setSelectedComponentId(null);
              setSelectedWireId(null);
              onClear();
            }}
            title="Clear canvas"
            className="px-2 py-1 rounded text-[10.5px] font-semibold flex items-center gap-1 border bg-[#1a222c] border-slate-700/70 text-amber-300 hover:text-amber-200 hover:border-amber-500/55 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
          >
            <Eraser size={12} />
            <span className="hidden sm:inline">Clear</span>
          </button>
        </div>

        {/* Top-Right Current Flow Direction Pill */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute top-2.5 right-3 z-20"
        >
          <div
            className="flex items-center rounded-full bg-[#11171f]/88 backdrop-blur-sm border border-slate-700/75 p-0.5 shadow-sm"
            role="group"
            aria-label="Current flow direction mode"
          >
            <Zap
              size={10}
              className={`ml-1.5 mr-1 shrink-0 ${
                flowMode === 'conventional' ? 'text-yellow-400' : 'text-cyan-400'
              }`}
            />
            <button
              type="button"
              onClick={() => setFlowMode('conventional')}
              className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold font-mono-tabular transition-all cursor-pointer ${
                flowMode === 'conventional'
                  ? 'bg-yellow-500/20 text-yellow-200 border border-yellow-400/45'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9] border border-transparent'
              }`}
            >
              Conv
            </button>
            <button
              type="button"
              onClick={() => setFlowMode('electron')}
              className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold font-mono-tabular transition-all cursor-pointer ${
                flowMode === 'electron'
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/45'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9] border border-transparent'
              }`}
            >
              e⁻
            </button>
          </div>
        </div>

        {/* Main Interactive Dark-Studio SVG Canvas */}
        <svg
          ref={svgRef}
          data-voltbench-stage-svg="true"
          viewBox={`0 0 ${DIY_VIEWBOX.width} ${DIY_VIEWBOX.height}`}
          className={`w-full h-full max-w-[1160px] rounded-xl border border-slate-800/90 bg-[#0d1218] shadow-[inset_0_0_40px_rgba(0,0,0,0.65)] ${cursorClass}`}
          onPointerMove={handleSvgPointerMove}
          onPointerUp={handleSvgPointerUp}
          onPointerLeave={() => {
            setPointerInCanvas(false);
            dragRef.current = null;
          }}
          onClick={handleCanvasClick}
          onContextMenu={(e) => {
            if (wireStart || selectedDrawerItem) {
              e.preventDefault();
              setWireStart(null);
              onClearDrawerItem();
            }
          }}
        >
          <defs>
            {/* 20px Studio Dot Grid Pattern */}
            <pattern
              id="diy-dot-grid"
              width={DIY_GRID_SIZE}
              height={DIY_GRID_SIZE}
              patternUnits="userSpaceOnUse"
            >
              <circle cx="0" cy="0" r="1.1" fill="#273546" />
              <circle cx={DIY_GRID_SIZE} cy="0" r="1.1" fill="#273546" />
              <circle cx="0" cy={DIY_GRID_SIZE} r="1.1" fill="#273546" />
            </pattern>
            <pattern
              id="diy-major-grid"
              width={DIY_GRID_SIZE * 5}
              height={DIY_GRID_SIZE * 5}
              patternUnits="userSpaceOnUse"
            >
              <rect width={DIY_GRID_SIZE * 5} height={DIY_GRID_SIZE * 5} fill="url(#diy-dot-grid)" />
              <circle cx="0" cy="0" r="1.8" fill="#3a4c63" />
            </pattern>
            <radialGradient id="diy-thermal-red" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="rgba(239, 68, 68, 0.55)" />
              <stop offset="65%" stopColor="rgba(239, 68, 68, 0.18)" />
              <stop offset="100%" stopColor="rgba(239, 68, 68, 0)" />
            </radialGradient>
            <filter id="diy-glow" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Dot-Grid Background */}
          <rect width={DIY_VIEWBOX.width} height={DIY_VIEWBOX.height} fill="url(#diy-major-grid)" />

          {/* Empty Canvas Callout */}
          {diyState.components.length === 0 && !ghostComponent && (
            <g pointerEvents="none" opacity="0.72">
              <text
                x={DIY_VIEWBOX.width / 2}
                y={DIY_VIEWBOX.height / 2 - 12}
                textAnchor="middle"
                fontFamily={SVG_MONO_FONT}
                fontSize="15"
                fontWeight="700"
                fill="#94a3b8"
              >
                DIY CIRCUIT SANDBOX — EMPTY CANVAS
              </text>
              <text
                x={DIY_VIEWBOX.width / 2}
                y={DIY_VIEWBOX.height / 2 + 12}
                textAnchor="middle"
                fontFamily={SVG_MONO_FONT}
                fontSize="11"
                fill="#64748b"
              >
                Select any component from the Parts drawer on the left and click here to place, or load a starter above.
              </text>
            </g>
          )}

          {/* Routed Live Voltage-Colored Orthogonal Wires */}
          <g className="diy-wires-layer">
            {routedWires.map((entry) => {
              const nodeInfo = result.nodes[entry.nodeId];
              const voltage = nodeInfo?.voltage ?? result.nodeVoltages[entry.nodeId] ?? 0;
              const isGround = nodeInfo?.isGround === true;
              const strokeColor = voltageToColor(voltage, isGround);
              const isSelected = activeSelectedWireId === entry.wire.id;
              const isHovered = hoveredWireId === entry.wire.id;
              const isCh1 = ch1Probe.posNode === entry.nodeId;
              const isCh2 = ch2Probe.posNode === entry.nodeId;

              return (
                <g
                  key={entry.wire.id}
                  onMouseEnter={() => setHoveredWireId(entry.wire.id)}
                  onMouseLeave={() => setHoveredWireId((prev) => (prev === entry.wire.id ? null : prev))}
                  onClick={(e) => handleWireClick(e, entry.wire.id)}
                  className="cursor-pointer"
                >
                  {/* Generous invisible hit area */}
                  <path d={entry.pathD} fill="none" stroke="transparent" strokeWidth="14" />
                  {/* Selection / hover glow */}
                  {(isSelected || isHovered) && (
                    <path
                      d={entry.pathD}
                      fill="none"
                      stroke={isSelected ? '#22d3ee' : '#67e8f9'}
                      strokeWidth={isSelected ? 7 : 5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity={isSelected ? 0.36 : 0.22}
                    />
                  )}
                  {/* Main live voltage-colored conductor */}
                  <path
                    d={entry.pathD}
                    fill="none"
                    stroke={isSelected ? '#22d3ee' : strokeColor}
                    strokeWidth={isSelected ? 3.2 : 2.6}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {/* CH1 / CH2 Scope Badge on probed wires */}
                  {(isCh1 || isCh2) && (
                    <g transform={`translate(${entry.midpoint.x.toFixed(1)}, ${(entry.midpoint.y - 12).toFixed(1)})`} pointerEvents="none">
                      <rect
                        x="-16"
                        y="-8"
                        width="32"
                        height="14"
                        rx="4"
                        fill={isCh1 ? 'rgba(250, 204, 21, 0.22)' : 'rgba(34, 211, 238, 0.22)'}
                        stroke={isCh1 ? '#facc15' : '#22d3ee'}
                        strokeWidth="1"
                      />
                      <text
                        x="0"
                        y="2"
                        textAnchor="middle"
                        fontFamily={SVG_MONO_FONT}
                        fontSize="8.5"
                        fontWeight="700"
                        fill={isCh1 ? '#fde047' : '#67e8f9'}
                      >
                        {isCh1 && isCh2 ? '1·2' : isCh1 ? 'CH1' : 'CH2'}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>

          {/* 60fps Animated Current Dots Layer (Zero React Re-Renders) */}
          <g ref={flowLayerRef} pointerEvents="none" />

          {/* In-Progress Orthogonal Wire Preview */}
          {wirePreviewPath && (
            <path
              d={wirePreviewPath}
              fill="none"
              stroke="#22d3ee"
              strokeWidth="2.4"
              strokeDasharray="6 4"
              strokeLinecap="round"
              strokeLinejoin="round"
              pointerEvents="none"
            />
          )}

          {/* Solder Junction Dots */}
          <g className="diy-junctions-layer">
            {diyState.junctions.map((j) => {
              const ep: DiyWireEndpoint = { kind: 'junction', junctionId: j.id };
              const pinKey = `J:${j.id}`;
              const isHover = hoveredPinKey === pinKey;
              const isStart = wireStart !== null && endpointsEqual(wireStart, ep);
              const nodeId = getDiyEndpointNodeId(ep);
              const v = result.nodeVoltages[nodeId] ?? 0;
              const isGnd = result.nodes[nodeId]?.isGround === true;
              const color = voltageToColor(v, isGnd);

              return (
                <g
                  key={j.id}
                  transform={`translate(${j.x}, ${j.y})`}
                  onMouseEnter={() => setHoveredPinKey(pinKey)}
                  onMouseLeave={() => setHoveredPinKey((prev) => (prev === pinKey ? null : prev))}
                  onClick={(e) => handlePinClick(e, ep)}
                  className="cursor-crosshair"
                >
                  <circle cx="0" cy="0" r="11" fill="transparent" />
                  {(isHover || isStart) && (
                    <circle
                      cx="0"
                      cy="0"
                      r="9.5"
                      fill="rgba(34, 211, 238, 0.2)"
                      stroke="#22d3ee"
                      strokeWidth="1.5"
                    />
                  )}
                  <circle cx="0" cy="0" r="4.5" fill={color} stroke="#0f172a" strokeWidth="1.2" />
                </g>
              );
            })}
          </g>

          {/* Ghost Placement Preview */}
          {ghostComponent && (
            <g transform={`translate(${ghostComponent.x}, ${ghostComponent.y})`} pointerEvents="none">
              <DiyComponentGlyph comp={ghostComponent} selected={false} ghost />
            </g>
          )}

          {/* Placed DIY Components */}
          <g className="diy-components-layer">
            {diyState.components.map((comp) => {
              const isSelected = activeSelectedCompId === comp.id;
              return (
                <g
                  key={comp.id}
                  transform={`translate(${comp.x}, ${comp.y})`}
                  onPointerDown={(e) => handleComponentPointerDown(e, comp)}
                  onClick={(e) => e.stopPropagation()}
                  className={wireStart || wireToolActive ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'}
                >
                  <DiyComponentGlyph
                    comp={comp}
                    readout={result.components[comp.id]}
                    selected={isSelected}
                  />
                </g>
              );
            })}
          </g>

          {/* Interactive Component Terminal Pins with Magnetic Hover Snap Ring */}
          <g className="diy-pins-layer">
            {allPins.map((pin) => {
              const ep: DiyWireEndpoint = {
                kind: 'pin',
                componentId: pin.componentId,
                pinId: pin.pinId,
              };
              const pinKey = `${pin.componentId}.${pin.pinId}`;
              const isHover = hoveredPinKey === pinKey;
              const isStart = wireStart !== null && endpointsEqual(wireStart, ep);
              const showHint = isHover || isStart || wireToolActive || Boolean(wireStart);

              return (
                <g
                  key={pinKey}
                  transform={`translate(${pin.x}, ${pin.y})`}
                  onMouseEnter={() => setHoveredPinKey(pinKey)}
                  onMouseLeave={() => setHoveredPinKey((prev) => (prev === pinKey ? null : prev))}
                  onClick={(e) => handlePinClick(e, ep)}
                  className="cursor-crosshair"
                >
                  {/* Generous magnetic hit radius */}
                  <circle cx="0" cy="0" r="12" fill="transparent" />
                  {(isHover || isStart) && (
                    <circle
                      cx="0"
                      cy="0"
                      r="10"
                      fill="rgba(34, 211, 238, 0.22)"
                      stroke="#22d3ee"
                      strokeWidth="1.6"
                    />
                  )}
                  <circle
                    cx="0"
                    cy="0"
                    r={isHover || isStart ? 4.5 : showHint ? 3.8 : 3.0}
                    fill={isStart ? '#39ff9c' : isHover ? '#22d3ee' : '#0f172a'}
                    stroke={isStart ? '#39ff9c' : isHover ? '#67e8f9' : '#64748b'}
                    strokeWidth="1.6"
                  />
                  {isHover && (
                    <g transform="translate(0, -16)" pointerEvents="none">
                      <rect
                        x="-26"
                        y="-9"
                        width="52"
                        height="15"
                        rx="3.5"
                        fill="rgba(12, 17, 23, 0.94)"
                        stroke="#22d3ee"
                        strokeWidth="0.9"
                      />
                      <text
                        x="0"
                        y="1.5"
                        textAnchor="middle"
                        fontFamily={SVG_MONO_FONT}
                        fontSize="8.5"
                        fontWeight="700"
                        fill="#e2e8f0"
                      >
                        {pin.componentId}.{pin.label}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>

          {/* Illustrated Oscilloscope Probe on Selected Wire */}
          {selectedWireEntry && (
            <SvgOscilloscopeProbe
              tip={selectedWireEntry.midpoint}
              viewBoxWidth={DIY_VIEWBOX.width}
              glowColor="#22d3ee"
            />
          )}
        </svg>

        {/* Floating Component Quick-Edit Pill */}
        {selectedPlacedComp && selectedEngineComp && (
          <ComponentQuickEdit
            component={selectedEngineComp}
            readout={result.components[selectedEngineComp.id]}
            anchorNorm={{
              x: selectedPlacedComp.x / DIY_VIEWBOX.width,
              y: selectedPlacedComp.y / DIY_VIEWBOX.height,
            }}
            isDiyMode
            onUpdate={(patch) => handleQuickEditUpdate(selectedPlacedComp.id, patch)}
            onReset={() => {}}
            onRotate={() => onRotateComponent(selectedPlacedComp.id)}
            onDelete={() => {
              onDeleteComponent(selectedPlacedComp.id);
              setSelectedComponentId(null);
            }}
            onClose={() => setSelectedComponentId(null)}
          />
        )}

        {/* Floating Probe Node Overlay + Delete Wire action */}
        {selectedWireEntry && probedTelemetry && (
          <ProbeOverlay
            telemetry={probedTelemetry}
            anchorNorm={{
              x: selectedWireEntry.midpoint.x / DIY_VIEWBOX.width,
              y: selectedWireEntry.midpoint.y / DIY_VIEWBOX.height,
            }}
            ch1Probe={ch1Probe}
            ch2Probe={ch2Probe}
            onAssignCh1={() =>
              onAssignProbe('ch1', {
                label: probedTelemetry.label,
                posNode: probedTelemetry.nodeId,
              })
            }
            onAssignCh2={() =>
              onAssignProbe('ch2', {
                label: probedTelemetry.label,
                posNode: probedTelemetry.nodeId,
              })
            }
            onResetProbes={onResetProbes}
            onDeleteWire={() => {
              onDeleteWire(selectedWireEntry.wire.id);
              setSelectedWireId(null);
            }}
            onClose={() => setSelectedWireId(null)}
          />
        )}

        {/* Voltage Color Legend (Bottom-Left) */}
        <div className="absolute bottom-2.5 left-3 z-10 pointer-events-none flex items-center gap-2 px-2 py-0.5 rounded-full bg-[#0f151d]/85 border border-slate-800/80 text-[9.5px] text-[#94A3B8] font-mono-tabular">
          <span className="flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" /> +V
          </span>
          <span className="flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-400" /> 0V
          </span>
          <span className="flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-400" /> −V
          </span>
        </div>
      </div>
    </main>
  );
}
