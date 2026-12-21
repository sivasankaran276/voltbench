import { Canvas } from '@react-three/fiber';
import {
  AlertTriangle,
  ArrowLeftRight,
  Box,
  Camera,
  Cog,
  Cpu,
  Eye,
  Focus,
  Layers,
  RefreshCw,
  Sparkles,
  Zap,
} from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type {
  BenchPsuSettings,
  FunctionGenSettings,
  LabPreset,
} from '../../data/starterCircuits';
import type { DiyCircuitState, DiyComponentParams } from '../../data/diyCircuits';
import type { Circuit, SimulationResult } from '../../engine';
import type { ComponentOverride, FaultQuizState } from '../../hooks/useSimulation';
import type { DrawerComponentItem } from '../ComponentDrawer';
import { getBreadboardLayout } from '../Stage2D/circuitLayouts';
import { ComponentQuickEdit } from '../Stage2D/ComponentQuickEdit';
import { DEFAULT_CUTAWAY_PARAMS } from './cutawayPhysics';
import type { CutawayDeviceParams, CutawayDeviceType } from './cutawayPhysics';
import { buildDiyBreadboardLayout } from './diyBenchAdapter';
import type { UpdateCutawayHudFn } from './ElectricalCutaways3D';
import { StudioScene } from './StudioScene';
import type { CameraPresetId, CameraPresetRequest, Stage3DMode } from './StudioScene';

export interface Stage3DProps {
  preset: LabPreset;
  displayCircuit: Circuit;
  componentOverrides: Record<string, ComponentOverride>;
  onUpdateComponentOverride: (componentId: string, patch: ComponentOverride) => void;
  onResetComponentOverride: (componentId: string) => void;
  result: SimulationResult;
  latestResultRef: RefObject<SimulationResult | null>;
  psu: BenchPsuSettings;
  funcGen: FunctionGenSettings;
  isRunning: boolean;
  speed: number;
  faultInjection: boolean;
  faultQuiz?: FaultQuizState;
  onDiagnoseComponent?: (componentId: string) => void;
  selectedDrawerItem: DrawerComponentItem | null;
  isDiyMode?: boolean;
  diyState?: DiyCircuitState;
  onUpdateDiyComponentParams?: (componentId: string, patch: Partial<DiyComponentParams>) => void;
}

const CUTAWAY_TABS: ReadonlyArray<{
  id: CutawayDeviceType;
  label: string;
  shortSpec: string;
}> = [
  { id: 'transformer', label: 'Transformer', shortSpec: 'E-I Core · AC Flux' },
  { id: 'relay', label: 'SPDT Relay', shortSpec: '100 Ω Coil · NC/NO' },
  { id: 'dc_motor', label: 'Brushed DC Motor', shortSpec: 'Stator · Commutator' },
];

const TURNS_RATIO_OPTIONS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 0.5, label: '2:1 Step-Down' },
  { value: 1.0, label: '1:1 Isolation' },
  { value: 2.0, label: '1:2 Step-Up' },
];

const DRAWER_TO_CUTAWAY: Partial<Record<string, CutawayDeviceType>> = {
  transformer: 'transformer',
  relay: 'relay',
  'dc-motor': 'dc_motor',
  dc_motor: 'dc_motor',
};

export function Stage3D({
  preset,
  displayCircuit,
  componentOverrides,
  onUpdateComponentOverride,
  onResetComponentOverride,
  result,
  latestResultRef,
  psu,
  funcGen,
  isRunning,
  speed,
  faultInjection,
  faultQuiz,
  onDiagnoseComponent,
  selectedDrawerItem,
  isDiyMode = false,
  diyState,
  onUpdateDiyComponentParams,
}: Stage3DProps) {
  const containerRef = useRef<HTMLElement>(null);

  // Scoped 3D mode & cutaway device per preset so Lab 06 smoothly opens in Transformer Cutaway
  // while Lab 07 opens on the 3D Breadboard Bench (with snapping 3D Relay & spinning DC Motor)
  // and keeps the Cutaway Lab paired to the lab's electrical machine.
  const [modeOverride, setModeOverride] = useState<{
    presetId: string;
    mode: Stage3DMode;
  } | null>(null);
  const [cutawayOverride, setCutawayOverride] = useState<{
    presetId: string;
    device: CutawayDeviceType;
  } | null>(null);
  const [cutawayParams, setCutawayParams] = useState<CutawayDeviceParams>(DEFAULT_CUTAWAY_PARAMS);

  const stageMode: Stage3DMode =
    modeOverride?.presetId === preset.id
      ? modeOverride.mode
      : preset.id === 'lab06-stepdown-transformer'
        ? 'cutaway'
        : 'bench';

  const cutawayDevice: CutawayDeviceType =
    cutawayOverride?.presetId === preset.id
      ? cutawayOverride.device
      : preset.pairedCutawayDevice ?? 'transformer';

  const setStageMode = useCallback(
    (nextMode: Stage3DMode) => {
      setModeOverride({ presetId: preset.id, mode: nextMode });
    },
    [preset.id],
  );

  const setCutawayDevice = useCallback(
    (nextDevice: CutawayDeviceType) => {
      setCutawayOverride({ presetId: preset.id, device: nextDevice });
    },
    [preset.id],
  );

  // Sync transformer turns ratio between Lab 06's T1 and 3D Cutaway params
  const circuitTransformer = useMemo(
    () => displayCircuit.components.find((c) => c.type === 'transformer'),
    [displayCircuit.components],
  );
  const effectiveCutawayParams = useMemo<CutawayDeviceParams>(
    () =>
      circuitTransformer && circuitTransformer.type === 'transformer'
        ? { ...cutawayParams, turnsRatio: circuitTransformer.turnsRatio }
        : cutawayParams,
    [circuitTransformer, cutawayParams],
  );

  // X-Ray Casing Opacity: 100% = solid housing, 0% = completely peeled back clear X-Ray
  const [casingOpacityPct, setCasingOpacityPct] = useState<number>(45);

  const [cameraRequest, setCameraRequest] = useState<CameraPresetRequest>({
    preset: 'isometric',
    nonce: 0,
  });

  // Track selected component scoped to active preset (auto-clears on preset switch)
  const [selectionState, setSelectionState] = useState<{
    presetId: string;
    componentId: string | null;
    anchorNorm: { x: number; y: number };
  }>({
    presetId: preset.id,
    componentId: null,
    anchorNorm: { x: 0.72, y: 0.42 },
  });

  const [contextLost, setContextLost] = useState(false);
  const [canvasKey, setCanvasKey] = useState(0);

  // Owned direct-DOM refs for 60fps zero-re-render Cutaway Telemetry HUD
  const primaryValueRef = useRef<HTMLDivElement>(null);
  const secondaryValueRef = useRef<HTMLDivElement>(null);
  const tertiaryValueRef = useRef<HTMLDivElement>(null);
  const statusBadgeRef = useRef<HTMLSpanElement>(null);

  const handleUpdateHud = useCallback<UpdateCutawayHudFn>(
    (primary, secondary, tertiary, status) => {
      if (primaryValueRef.current) primaryValueRef.current.textContent = primary;
      if (secondaryValueRef.current) secondaryValueRef.current.textContent = secondary;
      if (tertiaryValueRef.current) tertiaryValueRef.current.textContent = tertiary;
      if (statusBadgeRef.current) statusBadgeRef.current.textContent = status;
    },
    [],
  );

  const bbLayout = useMemo(
    () => (isDiyMode && diyState ? buildDiyBreadboardLayout(diyState) : getBreadboardLayout(preset.id)),
    [diyState, isDiyMode, preset.id],
  );

  const selectedComponentId =
    stageMode === 'bench' && selectionState.presetId === preset.id
      ? selectionState.componentId
      : null;

  const selectedComponent = useMemo(() => {
    if (!selectedComponentId) return null;
    return displayCircuit.components.find((c) => c.id === selectedComponentId) ?? null;
  }, [displayCircuit.components, selectedComponentId]);

  const requestCameraPreset = useCallback((nextPreset: CameraPresetId) => {
    setCameraRequest((prev) => ({ preset: nextPreset, nonce: prev.nonce + 1 }));
  }, []);

  const isPickingDiagnosis = Boolean(faultQuiz?.active && faultQuiz.pickingMode);

  const handleSelectComponent = useCallback(
    (componentId: string, clientX: number, clientY: number) => {
      if (isPickingDiagnosis && onDiagnoseComponent) {
        onDiagnoseComponent(componentId);
        setSelectionState((prev) => ({ ...prev, presetId: preset.id, componentId: null }));
        return;
      }
      const rect = containerRef.current?.getBoundingClientRect();
      const x = rect && rect.width > 0 ? Math.min(Math.max((clientX - rect.left) / rect.width, 0.12), 0.88) : 0.72;
      const y = rect && rect.height > 0 ? Math.min(Math.max((clientY - rect.top) / rect.height, 0.15), 0.72) : 0.42;
      setSelectionState({
        presetId: preset.id,
        componentId,
        anchorNorm: { x, y },
      });
    },
    [isPickingDiagnosis, onDiagnoseComponent, preset.id],
  );

  const handleClearSelection = useCallback(() => {
    setSelectionState((prev) =>
      prev.componentId === null ? prev : { ...prev, presetId: preset.id, componentId: null },
    );
  }, [preset.id]);

  const drawerCutawayMatch = selectedDrawerItem
    ? DRAWER_TO_CUTAWAY[selectedDrawerItem.id]
    : undefined;

  // Static labels for the active Cutaway HUD (numeric values update live via DOM refs in useFrame)
  const hudMeta = useMemo(() => {
    if (cutawayDevice === 'transformer') {
      return {
        title: 'SINGLE-PHASE TRANSFORMER',
        driverHint: 'Driven by Function Generator (AC Amplitude & Frequency)',
        l1: 'Primary Vp',
        l2: 'Secondary Vs',
        l3: 'Turns Ratio',
      };
    }
    if (cutawayDevice === 'relay') {
      return {
        title: 'SPDT ELECTROMAGNETIC RELAY',
        driverHint: 'Sweep Bench PSU Voltage across 1.5 V (drop-out) – 3.0 V (pull-in)',
        l1: 'Coil Current',
        l2: 'Active Contact',
        l3: 'Pull / Drop',
      };
    }
    return {
      title: 'BRUSHED DC MOTOR',
      driverHint: 'Driven by Bench PSU Voltage · Toggle Polarity to reverse ω',
      l1: 'Shaft Speed',
      l2: 'Armature Ia',
      l3: 'Back-EMF Eb',
    };
  }, [cutawayDevice]);

  return (
    <main
      ref={containerRef}
      className={`flex-1 min-w-0 min-h-0 relative bg-[#11161C] overflow-hidden select-none ${
        isPickingDiagnosis ? 'cursor-crosshair ring-2 ring-inset ring-cyan-400/60' : ''
      }`}
    >
      {/* WebGL Context Lost Recovery Overlay */}
      {contextLost ? (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#11161C] p-6">
          <div className="vb-bezel-panel rounded-xl p-5 max-w-sm text-center space-y-3">
            <div className="w-10 h-10 mx-auto rounded-lg bg-amber-950/70 border border-amber-500/40 flex items-center justify-center text-amber-300">
              <AlertTriangle size={20} />
            </div>
            <h2 className="font-display text-sm font-semibold text-[#F1F5F9]">
              WebGL Context Interrupted
            </h2>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              The browser paused the 3D GPU context. Click below to re-initialize the Dark-Studio 3D Bench.
            </p>
            <button
              type="button"
              onClick={() => {
                setContextLost(false);
                setCanvasKey((k) => k + 1);
              }}
              className="vb-btn px-3 py-1.5 rounded-md text-xs font-semibold text-cyan-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw size={13} />
              <span>Reload 3D Viewport</span>
            </button>
          </div>
        </div>
      ) : (
        <Canvas
          key={canvasKey}
          shadows
          dpr={[1, 2]}
          camera={{ position: [0.85, 5.25, 7.35], fov: 40, near: 0.1, far: 80 }}
          gl={{ antialias: true, powerPreference: 'high-performance' }}
          onCreated={({ gl }) => {
            const canvas = gl.domElement;
            const handleLost = (e: Event) => {
              e.preventDefault();
              setContextLost(true);
            };
            const handleRestored = () => {
              setContextLost(false);
            };
            canvas.addEventListener('webglcontextlost', handleLost, false);
            canvas.addEventListener('webglcontextrestored', handleRestored, false);
          }}
        >
          <StudioScene
            stageMode={stageMode}
            cutawayDevice={cutawayDevice}
            cutawayParams={effectiveCutawayParams}
            cameraRequest={cameraRequest}
            casingOpacity={casingOpacityPct / 100}
            presetId={preset.id}
            layout={bbLayout}
            displayCircuit={displayCircuit}
            componentOverrides={componentOverrides}
            latestResultRef={latestResultRef}
            psu={psu}
            funcGen={funcGen}
            isRunning={isRunning}
            speed={speed}
            selectedComponentId={selectedComponentId}
            onSelectComponent={handleSelectComponent}
            onClearSelection={handleClearSelection}
            onUpdateHud={handleUpdateHud}
          />
        </Canvas>
      )}

      {/* TOP FLOATING 3D STUDIO OVERLAY TOOLBAR */}
      <div className="absolute top-2.5 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        {/* Left: Mode Toggle (3D Breadboard Bench vs 3D Electrical Cutaway Lab) + Fault Pill */}
        <div className="flex items-center gap-2 pointer-events-auto">
          <div
            className="flex items-center rounded-lg bg-[#121820]/90 backdrop-blur-md border border-slate-700/80 p-0.5 shadow-[0_8px_24px_rgba(0,0,0,0.55)]"
            role="tablist"
            aria-label="3D Stage Mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={stageMode === 'bench'}
              onClick={() => {
                setStageMode('bench');
                setCameraRequest((prev) => ({ preset: 'isometric', nonce: prev.nonce + 1 }));
              }}
              className={`px-2.5 py-1 rounded-md text-[10.5px] font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                stageMode === 'bench'
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50 shadow-[0_0_12px_rgba(34,211,238,0.18)]'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <Cpu size={12} />
              <span>3D Breadboard Bench</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={stageMode === 'cutaway'}
              onClick={() => {
                setStageMode('cutaway');
                setSelectionState((prev) => ({ ...prev, componentId: null }));
                setCameraRequest((prev) => ({ preset: 'isometric', nonce: prev.nonce + 1 }));
              }}
              className={`px-2.5 py-1 rounded-md text-[10.5px] font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                stageMode === 'cutaway'
                  ? 'bg-amber-500/20 text-amber-200 border border-amber-400/50 shadow-[0_0_12px_rgba(245,158,11,0.18)]'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <Cog size={12} />
              <span>3D Electrical Cutaway Lab</span>
            </button>
          </div>

          {stageMode === 'bench' && faultInjection && !faultQuiz?.active && (
            <div className="px-2 py-1 rounded-md bg-red-950/90 border border-red-500/60 text-[10px] font-bold vb-mono text-red-200 flex items-center gap-1 shadow-md animate-pulse">
              <AlertTriangle size={11} className="text-red-400" />
              <span>FAULT INJECTED</span>
            </div>
          )}

          {drawerCutawayMatch && stageMode === 'bench' && (
            <button
              type="button"
              onClick={() => {
                setCutawayDevice(drawerCutawayMatch);
                setStageMode('cutaway');
              }}
              className="px-2.5 py-1 rounded-md bg-amber-950/85 hover:bg-amber-900/80 border border-amber-400/50 text-[10px] font-semibold text-amber-200 flex items-center gap-1.5 shadow-md cursor-pointer transition-colors"
            >
              <Sparkles size={11} className="text-amber-300" />
              <span>Inspect {selectedDrawerItem?.name} Cutaway</span>
            </button>
          )}
        </div>

        {/* Right: Camera Presets + X-Ray Casing Opacity Slider */}
        <div className="flex flex-wrap items-center gap-2 pointer-events-auto">
          {/* Camera Preset Buttons */}
          <div
            className="flex items-center rounded-lg bg-[#121820]/90 backdrop-blur-md border border-slate-700/80 p-0.5 shadow-[0_8px_24px_rgba(0,0,0,0.55)]"
            role="group"
            aria-label="3D Camera Presets"
          >
            <span className="px-1.5 text-[9.5px] vb-mono text-slate-500 hidden sm:inline-flex items-center gap-1">
              <Camera size={10} />
            </span>
            {(
              [
                { id: 'top', label: 'Top-Down', icon: Layers },
                { id: 'isometric', label: 'Isometric Bench', icon: Box },
                { id: 'focus', label: 'Focus Component', icon: Focus },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = cameraRequest.preset === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => requestCameraPreset(id)}
                  className={`px-2 py-1 rounded-md text-[10px] font-semibold flex items-center gap-1 transition-all cursor-pointer ${
                    active
                      ? 'bg-slate-700/85 text-slate-100 border border-slate-500/70'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  <Icon size={11} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          {/* X-Ray Casing Opacity Slider (0%-100%) */}
          <div
            className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[#121820]/90 backdrop-blur-md border border-slate-700/80 shadow-[0_8px_24px_rgba(0,0,0,0.55)]"
            title="Adjust casing opacity (0% = full X-Ray clear, 100% = solid housing)"
          >
            <Eye size={12} className="text-cyan-300 shrink-0" />
            <span className="text-[10px] font-semibold text-[#CBD5E1] whitespace-nowrap">
              X-Ray Casing
            </span>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={casingOpacityPct}
              aria-label="X-Ray Casing Opacity"
              onChange={(e) => setCasingOpacityPct(Number(e.target.value))}
              className="vb-slider w-20 sm:w-24"
            />
            <span className="text-[10.5px] font-mono-tabular font-bold text-cyan-300 w-9 text-right">
              {casingOpacityPct}
              <span className="text-[9px] font-medium text-[#94A3B8]">%</span>
            </span>
          </div>
        </div>
      </div>

      {/* CUTAWAY LAB: 3-DEVICE SWITCHER + LIVE TELEMETRY HUD */}
      {stageMode === 'cutaway' && (
        <>
          {/* Top-Left Second Row: 3-Device Switcher */}
          <div className="absolute top-14 left-3 z-20 flex flex-col gap-2 pointer-events-auto">
            <div
              className="flex items-center gap-1 rounded-lg bg-[#121820]/90 backdrop-blur-md border border-slate-700/80 p-1 shadow-[0_8px_24px_rgba(0,0,0,0.55)]"
              role="tablist"
              aria-label="Electrical Cutaway Device Switcher"
            >
              {CUTAWAY_TABS.map((tab) => {
                const active = cutawayDevice === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setCutawayDevice(tab.id);
                      setCameraRequest((prev) => ({ preset: 'isometric', nonce: prev.nonce + 1 }));
                    }}
                    className={`px-2.5 py-1 rounded-md text-left transition-all cursor-pointer ${
                      active
                        ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/60'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 border border-transparent'
                    }`}
                  >
                    <div className="text-[10.5px] font-bold leading-tight">{tab.label}</div>
                    <div className="text-[8.5px] vb-mono text-slate-400 leading-tight mt-0.5">
                      {tab.shortSpec}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Device-Specific Quick Controls (Turns Ratio / Motor Polarity & Load) */}
            {cutawayDevice === 'transformer' && (
              <div className="flex items-center gap-1 rounded-lg bg-[#121820]/88 backdrop-blur-md border border-slate-700/75 px-2 py-1 shadow-md w-fit">
                <span className="text-[9.5px] vb-mono text-slate-400 mr-1">Ratio:</span>
                {TURNS_RATIO_OPTIONS.map((opt) => {
                  const active = Math.abs(effectiveCutawayParams.turnsRatio - opt.value) < 0.02;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        setCutawayParams((prev) => ({ ...prev, turnsRatio: opt.value }));
                        if (circuitTransformer) {
                          onUpdateComponentOverride(circuitTransformer.id, { turnsRatio: opt.value });
                        }
                      }}
                      className={`px-1.5 py-0.5 rounded text-[9.5px] vb-mono border cursor-pointer transition-colors ${
                        active
                          ? 'bg-amber-500/20 text-amber-200 border-amber-400/60'
                          : 'bg-slate-800/70 text-slate-300 border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            )}

            {cutawayDevice === 'dc_motor' && (
              <div className="flex items-center gap-1.5 rounded-lg bg-[#121820]/88 backdrop-blur-md border border-slate-700/75 px-2 py-1 shadow-md w-fit">
                <button
                  type="button"
                  onClick={() =>
                    setCutawayParams((prev) => ({
                      ...prev,
                      motorPolarity: prev.motorPolarity === 1 ? -1 : 1,
                    }))
                  }
                  className={`px-2 py-0.5 rounded text-[9.5px] font-bold vb-mono border inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    cutawayParams.motorPolarity === 1
                      ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/50'
                      : 'bg-amber-950/80 text-amber-300 border-amber-500/50'
                  }`}
                >
                  <ArrowLeftRight size={10} />
                  <span>{cutawayParams.motorPolarity === 1 ? 'POLARITY + (FWD)' : 'POLARITY − (REV)'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCutawayParams((prev) => ({
                      ...prev,
                      motorLoadTorque: prev.motorLoadTorque > 0 ? 0 : 0.08,
                    }))
                  }
                  className={`px-2 py-0.5 rounded text-[9.5px] font-bold vb-mono border cursor-pointer transition-colors ${
                    cutawayParams.motorLoadTorque > 0
                      ? 'bg-red-950/80 text-red-300 border-red-500/50'
                      : 'bg-slate-800/75 text-slate-300 border-slate-700 hover:border-slate-500'
                  }`}
                >
                  {cutawayParams.motorLoadTorque > 0 ? 'SHAFT LOAD: ON' : 'SHAFT LOAD: FREE'}
                </button>
              </div>
            )}
          </div>

          {/* Bottom-Right Live Recessed LCD Cutaway HUD (Direct-DOM Ref Updates = 0 React Re-Renders) */}
          <aside className="absolute bottom-3 right-3 z-20 w-[274px] vb-bezel-panel rounded-lg p-2.5 pointer-events-auto">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="panel-silkscreen text-[#CBD5E1] flex items-center gap-1 truncate">
                <Zap size={11} className="text-amber-400 shrink-0" />
                <span className="truncate">{hudMeta.title}</span>
              </span>
              <span
                ref={statusBadgeRef}
                className="text-[8.5px] font-bold font-mono-tabular px-1.5 py-0.5 rounded bg-cyan-950/80 text-cyan-300 border border-cyan-500/40 whitespace-nowrap shrink-0"
              >
                LIVE MNA
              </span>
            </div>

            <div className="vb-lcd rounded-md p-2 grid grid-cols-3 gap-1.5 font-mono-tabular">
              <div className="min-w-0">
                <div className="text-[8.5px] font-semibold uppercase text-[#94A3B8] tracking-[0.08em] truncate">
                  {hudMeta.l1}
                </div>
                <div
                  ref={primaryValueRef}
                  className="text-[12px] font-bold lcd-digits vb-lcd-green mt-0.5 truncate"
                >
                  0.00
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[8.5px] font-semibold uppercase text-[#94A3B8] tracking-[0.08em] truncate">
                  {hudMeta.l2}
                </div>
                <div
                  ref={secondaryValueRef}
                  className="text-[12px] font-bold lcd-digits vb-lcd-cyan mt-0.5 truncate"
                >
                  0.00
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[8.5px] font-semibold uppercase text-[#94A3B8] tracking-[0.08em] truncate">
                  {hudMeta.l3}
                </div>
                <div
                  ref={tertiaryValueRef}
                  className="text-[12px] font-bold lcd-digits vb-lcd-amber mt-0.5 truncate"
                >
                  —
                </div>
              </div>
            </div>

            <p className="text-[9.5px] text-[#94A3B8] mt-1.5 leading-snug">
              {hudMeta.driverHint}
            </p>
          </aside>
        </>
      )}

      {/* BREADBOARD BENCH MODE: CLICKED 3D COMPONENT QUICK-EDIT POPOVER */}
      {stageMode === 'bench' && selectedComponent && (
        <ComponentQuickEdit
          component={selectedComponent}
          readout={result.components[selectedComponent.id]}
          override={componentOverrides[selectedComponent.id]}
          anchorNorm={selectionState.anchorNorm}
          isDiyMode={isDiyMode}
          onUpdate={(patch) => {
            if (isDiyMode && onUpdateDiyComponentParams) {
              onUpdateDiyComponentParams(selectedComponent.id, patch);
            } else {
              onUpdateComponentOverride(selectedComponent.id, patch);
            }
          }}
          onReset={() => onResetComponentOverride(selectedComponent.id)}
          onClose={handleClearSelection}
        />
      )}

      {/* Bottom-Left Subtle Studio Interaction Legend */}
      <div className="absolute bottom-2.5 left-3 z-10 flex items-center gap-2 pointer-events-none text-[10px] text-[#94A3B8]">
        <span className="px-2 py-0.5 rounded bg-[#0f151d]/85 border border-slate-800/80">
          {stageMode === 'bench' ? (
            <>
              <strong className="font-semibold font-mono-tabular text-[#F1F5F9]">{preset.code}</strong> · Drag to orbit · Click any{' '}
              <strong className="font-semibold text-[#F1F5F9]">3D part</strong> to tune live
            </>
          ) : (
            <>
              Drag to inspect cutaway · Slide <strong className="font-semibold text-[#F1F5F9]">X-Ray Casing</strong> to peel housing
            </>
          )}
        </span>
      </div>
    </main>
  );
}

export default Stage3D;
