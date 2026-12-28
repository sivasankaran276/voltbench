import { AlertTriangle, Gauge, Sparkles, X, Zap } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { RefObject } from 'react';
import type { LabPreset, ScopeProbeDef } from '../../data/starterCircuits';
import type { Circuit, SimulationResult } from '../../engine';
import type { ComponentOverride, FaultQuizState, ScopeMetrics } from '../../hooks/useSimulation';
import type { DrawerComponentItem } from '../ComponentDrawer';
import { MultimeterWidget } from '../MultimeterWidget';
import type { DmmState } from '../../utils/dmmMeasurement';
import { BB_VIEWBOX } from './breadboardGeometry';
import { BreadboardStage } from './BreadboardStage';
import { getBreadboardLayout, getSchematicLayout } from './circuitLayouts';
import { ComponentQuickEdit } from './ComponentQuickEdit';
import { ProbeOverlay } from './ProbeOverlay';
import { SchematicStage } from './SchematicStage';
import type { CurrentFlowMode } from './useCurrentFlowAnimation';
import { getNodeTelemetry } from './utils';

export interface Stage2DProps {
  mode: 'breadboard' | 'hybrid' | 'schematic';
  preset: LabPreset;
  activeCircuit: Circuit;
  displayCircuit: Circuit;
  componentOverrides: Record<string, ComponentOverride>;
  onUpdateComponentOverride: (componentId: string, patch: ComponentOverride) => void;
  onResetComponentOverride: (componentId: string) => void;
  result: SimulationResult;
  latestResultRef: RefObject<SimulationResult | null>;
  metrics: ScopeMetrics;
  isRunning: boolean;
  faultInjection: boolean;
  faultQuiz?: FaultQuizState;
  onDiagnoseComponent?: (componentId: string) => void;
  ch1Probe: ScopeProbeDef;
  ch2Probe: ScopeProbeDef;
  onAssignProbe: (channel: 'ch1' | 'ch2', probe: ScopeProbeDef) => void;
  onResetProbes: () => void;
  selectedDrawerItem: DrawerComponentItem | null;
  onClearDrawerItem?: () => void;
  dmm: DmmState;
  onChangeDmm: (patch: Partial<DmmState>) => void;
  highlightedComponentId?: string | null;
  onClearHighlight?: () => void;
}

export function Stage2D({
  mode,
  preset,
  activeCircuit,
  displayCircuit,
  componentOverrides,
  onUpdateComponentOverride,
  onResetComponentOverride,
  result,
  latestResultRef,
  metrics,
  isRunning,
  faultInjection,
  faultQuiz,
  onDiagnoseComponent,
  ch1Probe,
  ch2Probe,
  onAssignProbe,
  onResetProbes,
  selectedDrawerItem,
  onClearDrawerItem,
  dmm,
  onChangeDmm,
  highlightedComponentId = null,
  onClearHighlight,
}: Stage2DProps) {
  // Probe starts closed on load; opens only when user clicks a node or wire
  const [probedState, setProbedState] = useState<{ presetId: string; nodeId: string | null }>({
    presetId: preset.id,
    nodeId: null,
  });
  const [selectedCompState, setSelectedCompState] = useState<{
    presetId: string;
    componentId: string | null;
  }>({
    presetId: preset.id,
    componentId: null,
  });
  const [flowMode, setFlowMode] = useState<CurrentFlowMode>('conventional');

  const probedNodeId =
    probedState.presetId === preset.id ? probedState.nodeId : null;
  const selectedComponentId =
    selectedCompState.presetId === preset.id ? selectedCompState.componentId : null;

  // Escape key dismisses active probe card or component quick-edit
  useEffect(() => {
    if (!probedNodeId && !selectedComponentId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setProbedState({ presetId: preset.id, nodeId: null });
        setSelectedCompState({ presetId: preset.id, componentId: null });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [preset.id, probedNodeId, selectedComponentId]);

  const bbLayout = useMemo(() => getBreadboardLayout(preset.id), [preset.id]);
  const schLayout = useMemo(() => getSchematicLayout(preset.id), [preset.id]);

  const activeNodeAnchorNorm = useMemo(() => {
    if (!probedNodeId) return null;
    if (mode === 'schematic') {
      const anchor = schLayout.nodes.find((n) => n.nodeId === probedNodeId);
      if (!anchor) return null;
      return {
        x: anchor.pos.x / schLayout.viewBox.width,
        y: anchor.pos.y / schLayout.viewBox.height,
      };
    }
    const anchor = bbLayout.nodes.find((n) => n.nodeId === probedNodeId);
    if (!anchor) return null;
    return {
      x: anchor.pos.x / BB_VIEWBOX.width,
      y: anchor.pos.y / BB_VIEWBOX.height,
    };
  }, [bbLayout, mode, probedNodeId, schLayout]);

  const activeCompAnchorNorm = useMemo(() => {
    if (!selectedComponentId) return null;
    if (mode === 'schematic') {
      const placement = schLayout.components.find((c) => c.componentId === selectedComponentId);
      if (!placement) return null;
      return {
        x: placement.center.x / schLayout.viewBox.width,
        y: placement.center.y / schLayout.viewBox.height,
      };
    }
    const placement = bbLayout.components.find((c) => c.componentId === selectedComponentId);
    if (!placement) return null;
    return {
      x: placement.center.x / BB_VIEWBOX.width,
      y: placement.center.y / BB_VIEWBOX.height,
    };
  }, [bbLayout, mode, schLayout, selectedComponentId]);

  const probedTelemetry = useMemo(() => {
    if (!probedNodeId) return null;
    return getNodeTelemetry(probedNodeId, result, displayCircuit, metrics, ch1Probe, ch2Probe);
  }, [ch1Probe, ch2Probe, displayCircuit, metrics, probedNodeId, result]);

  const selectedComponent = useMemo(() => {
    if (!selectedComponentId) return null;
    return displayCircuit.components.find((c) => c.id === selectedComponentId) ?? null;
  }, [displayCircuit.components, selectedComponentId]);

  const handleSelectNode = (nodeId: string) => {
    onClearHighlight?.();
    if (dmm.open && dmm.mode !== 'I') {
      if (dmm.activeLead === 'red') {
        onChangeDmm({ redNodeId: nodeId, activeLead: 'black' });
      } else {
        onChangeDmm({ blackNodeId: nodeId, activeLead: 'red' });
      }
      return;
    }
    setProbedState({ presetId: preset.id, nodeId });
    setSelectedCompState({ presetId: preset.id, componentId: null });
  };

  const handleSelectComponent = (componentId: string) => {
    onClearHighlight?.();
    if (faultQuiz?.active && faultQuiz.pickingMode && onDiagnoseComponent) {
      onDiagnoseComponent(componentId);
      setSelectedCompState({ presetId: preset.id, componentId: null });
      return;
    }
    if (dmm.open && dmm.mode === 'I') {
      onChangeDmm({ currentComponentId: componentId });
      return;
    }
    setSelectedCompState({ presetId: preset.id, componentId });
    setProbedState({ presetId: preset.id, nodeId: null });
  };

  const handleClearSelection = () => {
    onClearHighlight?.();
    setSelectedCompState({ presetId: preset.id, componentId: null });
    setProbedState({ presetId: preset.id, nodeId: null });
  };

  const effectiveSelectedComponentId = selectedComponentId ?? highlightedComponentId;

  const showFlowToggle = mode === 'hybrid' || mode === 'schematic';
  const isPickingDiagnosis = Boolean(faultQuiz?.active && faultQuiz.pickingMode);
  const showTopLeftContext =
    (faultInjection && !faultQuiz?.active) || Boolean(selectedDrawerItem);

  return (
    <main
      onClick={handleClearSelection}
      className={`flex-1 min-w-0 min-h-0 relative vb-stage-grid overflow-hidden flex items-center justify-center p-1.5 sm:p-2.5 ${
        isPickingDiagnosis ? 'cursor-crosshair ring-2 ring-inset ring-cyan-400/60' : ''
      }`}
    >
      {/* Contextual Top-Left Badges Only (no redundant mode/preset sub-header) */}
      {showTopLeftContext && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute top-2 left-2.5 z-20 flex items-center gap-1.5"
        >
          {faultInjection && !faultQuiz?.active && (
            <div className="px-2 py-0.5 rounded-md bg-red-950/90 border border-red-500/60 text-[10px] font-bold font-mono-tabular text-red-200 flex items-center gap-1 shadow-md animate-pulse">
              <AlertTriangle size={10} className="text-red-400" />
              <span>FAULT INJECTED</span>
            </div>
          )}

          {selectedDrawerItem && (
            <div className="px-2 py-0.5 rounded-md bg-cyan-950/85 border border-cyan-400/40 text-[10px] text-cyan-200 flex items-center gap-1.5 shadow-md">
              <Sparkles size={10} className="text-cyan-300 shrink-0" />
              <span>
                <strong className="font-semibold text-[#F1F5F9]">{selectedDrawerItem.name}</strong>{' '}
                <span className="font-mono-tabular text-cyan-200/80">
                  ({selectedDrawerItem.spec})
                </span>
              </span>
              {onClearDrawerItem && (
                <button
                  type="button"
                  onClick={onClearDrawerItem}
                  aria-label="Clear selected part"
                  className="ml-0.5 text-cyan-300/80 hover:text-white cursor-pointer"
                >
                  <X size={11} />
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Top-Right Stage Overlay Controls: Compact Handheld DMM Toggle + Flow Direction Pill */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="absolute top-2 right-2.5 z-20 flex items-center gap-1.5"
      >
        <button
          type="button"
          onClick={() => onChangeDmm({ open: !dmm.open, collapsed: false })}
          aria-pressed={dmm.open}
          title="Toggle 4-Mode Handheld Multimeter (V / I / Ω / Continuity)"
          className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold font-mono-tabular backdrop-blur-sm border transition-all cursor-pointer shadow-sm ${
            dmm.open
              ? 'bg-amber-500/20 text-amber-200 border-amber-400/60 shadow-[0_0_10px_rgba(245,158,11,0.22)]'
              : 'bg-[#11171f]/85 text-[#CBD5E1] border-slate-700/75 hover:text-white hover:border-slate-500'
          }`}
        >
          <Gauge size={10} className={dmm.open ? 'text-amber-300' : 'text-cyan-300'} />
          <span>DMM</span>
        </button>

        {showFlowToggle && (
          <div
            className="flex items-center rounded-full bg-[#11171f]/85 backdrop-blur-sm border border-slate-700/75 p-0.5 shadow-sm"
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
              title="Conventional current flow (+)"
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
              title="Electron flow (e⁻)"
              className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold font-mono-tabular transition-all cursor-pointer ${
                flowMode === 'electron'
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/45'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9] border border-transparent'
              }`}
            >
              e⁻
            </button>
          </div>
        )}
      </div>

      {/* Floating Draggable 4-Mode Handheld Multimeter */}
      <MultimeterWidget
        dmm={dmm}
        circuit={activeCircuit}
        result={result}
        onChangeDmm={onChangeDmm}
        onClose={() => onChangeDmm({ open: false })}
      />

      {/* Main Responsive Stage Canvas Frame */}
      <div className="relative w-full h-full flex items-center justify-center">
        {mode === 'schematic' ? (
          <SchematicStage
            presetId={preset.id}
            displayCircuit={displayCircuit}
            componentOverrides={componentOverrides}
            result={result}
            latestResultRef={latestResultRef}
            isRunning={isRunning}
            flowMode={flowMode}
            probedNodeId={probedNodeId}
            selectedComponentId={effectiveSelectedComponentId}
            dmmRedNodeId={dmm.open && dmm.mode !== 'I' ? dmm.redNodeId : null}
            dmmBlackNodeId={dmm.open && dmm.mode !== 'I' ? dmm.blackNodeId : null}
            dmmCurrentComponentId={dmm.open && dmm.mode === 'I' ? dmm.currentComponentId : null}
            ch1Probe={ch1Probe}
            ch2Probe={ch2Probe}
            onSelectNode={handleSelectNode}
            onSelectComponent={handleSelectComponent}
            onClearSelection={handleClearSelection}
          />
        ) : (
          <BreadboardStage
            presetId={preset.id}
            mode={mode}
            displayCircuit={displayCircuit}
            componentOverrides={componentOverrides}
            result={result}
            latestResultRef={latestResultRef}
            isRunning={isRunning}
            flowMode={flowMode}
            probedNodeId={probedNodeId}
            selectedComponentId={effectiveSelectedComponentId}
            dmmRedNodeId={dmm.open && dmm.mode !== 'I' ? dmm.redNodeId : null}
            dmmBlackNodeId={dmm.open && dmm.mode !== 'I' ? dmm.blackNodeId : null}
            dmmCurrentComponentId={dmm.open && dmm.mode === 'I' ? dmm.currentComponentId : null}
            ch1Probe={ch1Probe}
            ch2Probe={ch2Probe}
            onSelectNode={handleSelectNode}
            onSelectComponent={handleSelectComponent}
            onClearSelection={handleClearSelection}
          />
        )}

        {/* Dismissible Floating PROBE NODE Card (auto-anchored in outer corner away from center circuit) */}
        {probedTelemetry && activeNodeAnchorNorm && (
          <ProbeOverlay
            telemetry={probedTelemetry}
            anchorNorm={activeNodeAnchorNorm}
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
            onClose={() => setProbedState({ presetId: preset.id, nodeId: null })}
          />
        )}

        {/* Floating Component Quick-Edit Pill */}
        {selectedComponent && activeCompAnchorNorm && (
          <ComponentQuickEdit
            component={selectedComponent}
            readout={result.components[selectedComponent.id]}
            override={componentOverrides[selectedComponent.id]}
            anchorNorm={activeCompAnchorNorm}
            onUpdate={(patch) => onUpdateComponentOverride(selectedComponent.id, patch)}
            onReset={() => onResetComponentOverride(selectedComponent.id)}
            onClose={handleClearSelection}
          />
        )}
      </div>

      {/* Subtle Schematic Voltage Color Legend (Schematic mode only) */}
      {mode === 'schematic' && (
        <div className="absolute bottom-2 left-2.5 z-10 pointer-events-none flex items-center gap-2 px-2 py-0.5 rounded-full bg-[#0f151d]/80 border border-slate-800/80 text-[9.5px] text-[#94A3B8] font-mono-tabular">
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
      )}
    </main>
  );
}
