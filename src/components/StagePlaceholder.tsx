import {
  Activity,
  AlertTriangle,
  Box,
  Cpu,
  Flame,
  Layers,
  Network,
  Sparkles,
} from 'lucide-react';
import { useState } from 'react';
import type { LabPreset } from '../data/starterCircuits';
import type { ComponentReadout, NodeReadout, SimulationResult } from '../engine';
import type { ScopeMetrics, ViewMode } from '../hooks/useSimulation';
import type { DrawerComponentItem } from './ComponentDrawer';

export interface StagePlaceholderProps {
  viewMode: ViewMode;
  preset: LabPreset;
  result: SimulationResult;
  metrics: ScopeMetrics;
  faultInjection: boolean;
  selectedDrawerItem: DrawerComponentItem | null;
}

const VIEW_META: Record<
  ViewMode,
  { title: string; badge: string; subtitle: string; icon: typeof Box }
> = {
  '3d': {
    title: '3D Bench View',
    badge: 'PHASE 4 · THREE.JS PROCEDURAL BENCH',
    subtitle: 'Interactive procedural 3D breadboard, instruments, and electromechanical models render here.',
    icon: Box,
  },
  breadboard: {
    title: 'Breadboard View',
    badge: 'PHASE 3 · 2D TACTILE BREADBOARD',
    subtitle: 'Interactive solderless breadboard with animated current flow and draggable component leads.',
    icon: Cpu,
  },
  hybrid: {
    title: 'Hybrid Overlay View',
    badge: 'PHASE 3 · BREADBOARD + SCHEMATIC OVERLAY',
    subtitle: 'Live breadboard topology paired with glowing schematic symbols and nodal probe overlays.',
    icon: Layers,
  },
  schematic: {
    title: 'Schematic View',
    badge: 'PHASE 3 · IEEE CIRCUIT SCHEMATIC',
    subtitle: 'Vector engineering schematic with live voltage heatmaps and directional branch currents.',
    icon: Network,
  },
};

function formatVoltage(v: number): string {
  if (Math.abs(v) >= 0.01 || v === 0) return `${v.toFixed(2)} V`;
  return `${(v * 1e3).toFixed(1)} mV`;
}

function formatCurrent(a: number): string {
  const abs = Math.abs(a);
  if (abs >= 1) return `${a.toFixed(3)} A`;
  if (abs >= 1e-3) return `${(a * 1e3).toFixed(2)} mA`;
  if (abs >= 1e-6) return `${(a * 1e6).toFixed(1)} µA`;
  return '0.00 mA';
}

function formatPower(w: number): string {
  const abs = Math.abs(w);
  if (abs >= 1) return `${w.toFixed(2)} W`;
  if (abs >= 1e-3) return `${(w * 1e3).toFixed(1)} mW`;
  return `${(w * 1e6).toFixed(0)} µW`;
}

function getComponentStatusBadge(comp: ComponentReadout): {
  label: string;
  className: string;
} {
  if (comp.burnedOut) {
    return {
      label: 'BURNED OUT',
      className: 'bg-red-950/80 text-red-300 border-red-500/60',
    };
  }
  if (comp.overheated) {
    return {
      label: 'OVERHEAT',
      className: 'bg-red-950/80 text-red-300 border-red-500/60',
    };
  }
  if (comp.clipping) {
    return {
      label: comp.opAmpRegion === 'sat_pos' ? 'CLIP +RAIL' : 'CLIP −RAIL',
      className: 'bg-amber-950/80 text-amber-300 border-amber-500/60',
    };
  }
  if (comp.type === 'diode' || comp.type === 'led') {
    return comp.conducting
      ? {
          label: comp.type === 'led' ? 'ILLUMINATED' : 'CONDUCTING',
          className: 'bg-emerald-950/75 text-emerald-300 border-emerald-500/45',
        }
      : {
          label: 'BLOCKING',
          className: 'bg-slate-800/80 text-slate-400 border-slate-600/50',
        };
  }
  if (comp.type === 'capacitor') {
    if (Math.abs(comp.current) < 1e-5) {
      return { label: 'HOLDING', className: 'bg-cyan-950/70 text-cyan-300 border-cyan-500/40' };
    }
    return comp.current > 0
      ? { label: 'CHARGING', className: 'bg-emerald-950/75 text-emerald-300 border-emerald-500/40' }
      : { label: 'FILTERING', className: 'bg-sky-950/75 text-sky-300 border-sky-500/40' };
  }
  if (comp.type === 'opamp') {
    return {
      label: 'LINEAR',
      className: 'bg-emerald-950/75 text-emerald-300 border-emerald-500/40',
    };
  }
  if (comp.type === 'ac_source' || comp.type === 'dc_source') {
    return {
      label: 'DRIVING',
      className: 'bg-amber-950/60 text-amber-200 border-amber-500/40',
    };
  }
  if (comp.type === 'resistor' && comp.ratedPower) {
    const pct = Math.round((comp.power / comp.ratedPower) * 100);
    if (pct >= 75) {
      return {
        label: `${pct}% LOAD`,
        className: 'bg-amber-950/75 text-amber-300 border-amber-500/50',
      };
    }
    return {
      label: `${pct}% SAFE`,
      className: 'bg-slate-800/80 text-slate-300 border-slate-600/50',
    };
  }
  return {
    label: 'ACTIVE',
    className: 'bg-slate-800/70 text-slate-300 border-slate-700',
  };
}

export function StagePlaceholder({
  viewMode,
  preset,
  result,
  metrics,
  faultInjection,
  selectedDrawerItem,
}: StagePlaceholderProps) {
  const [probedNodeId, setProbedNodeId] = useState<string>(preset.ch2Probe.posNode);

  const meta = VIEW_META[viewMode];
  const ViewIcon = meta.icon;

  const nodeList: NodeReadout[] = Object.values(result.nodes);
  const componentList: ComponentReadout[] = Object.values(result.components).filter(
    (c) => c.type !== 'ground',
  );

  const activeNode: NodeReadout | undefined =
    result.nodes[probedNodeId] ??
    result.nodes[preset.ch2Probe.posNode] ??
    nodeList.find((n) => !n.isGround);

  // Estimate load current/power connected to the probed node (using primary resistive load if present)
  const loadResistor = componentList.find((c) => c.type === 'resistor');

  return (
    <main className="flex-1 min-w-0 min-h-0 relative vb-stage-grid overflow-hidden flex flex-col">
      {/* Top Stage Telemetry Header */}
      <div className="px-4 py-2.5 flex items-center justify-between gap-3 border-b border-slate-800/80 bg-[#121820]/70 backdrop-blur-sm shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-md bg-cyan-950/70 border border-cyan-400/35 flex items-center justify-center text-cyan-300 shrink-0 shadow-[0_0_12px_rgba(34,211,238,0.18)]">
            <ViewIcon size={15} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-xs font-semibold text-slate-100 tracking-wide truncate">
                {meta.title}
              </h1>
              <span className="text-[9px] font-bold tracking-wider vb-mono px-1.5 py-0.5 rounded bg-slate-800/90 text-cyan-300 border border-cyan-500/30">
                {meta.badge}
              </span>
              {faultInjection && (
                <span className="text-[9px] font-bold tracking-wider vb-mono px-1.5 py-0.5 rounded bg-red-950/90 text-red-300 border border-red-500/50 flex items-center gap-1 animate-pulse">
                  <AlertTriangle size={10} />
                  FAULT INJECTED
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 truncate mt-0.5">{meta.subtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {selectedDrawerItem && (
            <div className="px-2.5 py-1 rounded-md bg-cyan-950/70 border border-cyan-400/40 text-[10.5px] text-cyan-200 flex items-center gap-1.5">
              <Sparkles size={12} className="text-cyan-300" />
              <span>
                Tool: <strong>{selectedDrawerItem.name}</strong> ({selectedDrawerItem.spec})
              </span>
            </div>
          )}
          <div className="px-2.5 py-1 rounded bg-[#0c1218] border border-slate-700/70 text-[10px] vb-mono text-slate-300">
            MNA: <span className={result.converged ? 'text-emerald-300' : 'text-red-400'}>
              {result.converged ? 'CONVERGED' : 'FAULT HALT'}
            </span>{' '}
            · {result.iterations} iter
          </div>
        </div>
      </div>

      {/* Main Live Physics Verification Workspace */}
      <div className="flex-1 min-h-0 overflow-y-auto vb-scroll p-4 flex flex-col gap-3.5">
        {/* Top Row: Live Node Voltages + Floating Tactile Probe Card */}
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_240px] gap-3.5 items-stretch">
          {/* Interactive Node Voltage Pills */}
          <div className="vb-bezel-panel rounded-lg p-3 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5">
                <Activity size={13} className="text-cyan-300" />
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-200">
                  Live Circuit Nodes (Click to Probe)
                </span>
              </div>
              <span className="text-[10px] vb-mono text-slate-400">{preset.name}</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {nodeList.map((node) => {
                const isSelected = activeNode?.nodeId === node.nodeId;
                const isCh2 = node.nodeId === preset.ch2Probe.posNode;
                const isCh1 =
                  node.nodeId === preset.ch1Probe.posNode ||
                  node.nodeId === preset.ch1Probe.negNode;
                return (
                  <button
                    key={node.nodeId}
                    type="button"
                    onClick={() => setProbedNodeId(node.nodeId)}
                    className={`vb-card vb-card-interactive rounded-md px-2.5 py-2 text-left cursor-pointer ${
                      isSelected
                        ? 'border-cyan-400/80 ring-1 ring-cyan-400/35 bg-[#1e2935]'
                        : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <span className="text-[10px] font-semibold text-slate-300 truncate">
                        {node.label ?? node.nodeId}
                      </span>
                      {isCh2 ? (
                        <span className="text-[8px] font-bold px-1 py-0.2 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-400/40 vb-mono">
                          CH2
                        </span>
                      ) : isCh1 ? (
                        <span className="text-[8px] font-bold px-1 py-0.2 rounded bg-yellow-500/20 text-yellow-300 border border-yellow-400/40 vb-mono">
                          CH1
                        </span>
                      ) : node.isGround ? (
                        <span className="text-[8px] font-bold px-1 py-0.2 rounded bg-slate-700/70 text-slate-400 vb-mono">
                          REF
                        </span>
                      ) : null}
                    </div>
                    <div
                      className={`text-sm font-bold vb-mono ${
                        node.isGround
                          ? 'text-slate-400'
                          : isCh2
                            ? 'text-cyan-300'
                            : 'text-emerald-300'
                      }`}
                    >
                      {formatVoltage(node.voltage)}
                    </div>
                    <div className="text-[9px] vb-mono text-slate-500 mt-0.5">
                      net: {node.netId}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Floating-Style Probe Node Readout Card (matches reference TP2 tooltip) */}
          <div className="rounded-lg bg-[#151c24]/95 border border-cyan-400/40 shadow-[0_10px_28px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.12)] p-3 flex flex-col justify-between">
            <div className="flex items-center justify-between border-b border-slate-700/70 pb-1.5">
              <div>
                <div className="text-[9px] font-bold tracking-widest uppercase text-slate-400">
                  PROBE NODE
                </div>
                <div className="text-sm font-bold text-slate-100 vb-mono">
                  {activeNode?.label ?? activeNode?.nodeId ?? 'TP2'}
                </div>
              </div>
              <div className="w-2.5 h-2.5 rounded-full bg-yellow-400 shadow-[0_0_10px_#facc15]" />
            </div>

            <dl className="mt-2 space-y-1 text-[11px] vb-mono">
              <div className="flex items-center justify-between">
                <dt className="text-slate-400">V (inst)</dt>
                <dd className="text-cyan-300 font-semibold">
                  {formatVoltage(activeNode?.voltage ?? 0)}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-400">I (load)</dt>
                <dd className="text-emerald-300 font-semibold">
                  {formatCurrent(loadResistor?.current ?? 0)}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-400">P (load)</dt>
                <dd className="text-amber-300 font-semibold">
                  {formatPower(loadResistor?.power ?? 0)}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-400">Ripple</dt>
                <dd className="text-slate-200 font-semibold">
                  {metrics.ch2Ripple.toFixed(2)} Vpp
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Live Component Telemetry Table */}
        <div className="vb-bezel-panel rounded-lg overflow-hidden flex-1 min-h-[160px] flex flex-col">
          <div className="px-3 py-2 bg-[#1c232b] border-b border-black/50 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-200">
              Live Solver Branch Telemetry
            </span>
            <span className="text-[10px] vb-mono text-slate-400">
              {componentList.length} active devices · Backward Euler MNA
            </span>
          </div>

          <div className="overflow-x-auto vb-scroll flex-1">
            <table className="w-full text-left border-collapse text-[11.5px]">
              <thead>
                <tr className="bg-[#151b22] text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                  <th className="py-1.5 px-3 font-semibold">Component</th>
                  <th className="py-1.5 px-3 font-semibold">Type</th>
                  <th className="py-1.5 px-3 font-semibold text-right">Voltage Drop</th>
                  <th className="py-1.5 px-3 font-semibold text-right">Branch Current</th>
                  <th className="py-1.5 px-3 font-semibold text-right">Power</th>
                  <th className="py-1.5 px-3 font-semibold text-right">State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 vb-mono">
                {componentList.map((comp) => {
                  const status = getComponentStatusBadge(comp);
                  const isThermalDanger = comp.overheated || comp.burnedOut;
                  return (
                    <tr
                      key={comp.componentId}
                      className={`transition-colors ${
                        isThermalDanger
                          ? 'bg-red-950/30 hover:bg-red-950/45'
                          : 'hover:bg-slate-800/35'
                      }`}
                    >
                      <td className="py-1.5 px-3 font-semibold text-slate-100 flex items-center gap-1.5">
                        {isThermalDanger && (
                          <Flame size={12} className="text-red-400 shrink-0 animate-pulse" />
                        )}
                        <span>{comp.label}</span>
                      </td>
                      <td className="py-1.5 px-3 text-slate-400 text-[10.5px] uppercase">
                        {comp.type.replace('_', ' ')}
                      </td>
                      <td className="py-1.5 px-3 text-right text-cyan-200">
                        {formatVoltage(comp.voltageDrop)}
                      </td>
                      <td className="py-1.5 px-3 text-right text-emerald-300">
                        {formatCurrent(comp.current)}
                      </td>
                      <td
                        className={`py-1.5 px-3 text-right ${
                          isThermalDanger ? 'text-red-300 font-bold' : 'text-slate-300'
                        }`}
                      >
                        {formatPower(comp.power)}
                        {comp.ratedPower !== undefined && (
                          <span className="text-[9.5px] text-slate-500 ml-1">
                            / {comp.ratedPower.toFixed(2)}W
                          </span>
                        )}
                      </td>
                      <td className="py-1.5 px-3 text-right">
                        <span
                          className={`inline-block text-[9px] font-bold px-1.5 py-0.5 rounded border tracking-wider ${status.className}`}
                        >
                          {status.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </main>
  );
}
