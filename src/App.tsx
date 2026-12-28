import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Columns2,
  Sparkles,
} from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { EquipmentRack } from './components/EquipmentRack';
import type { RackTab } from './components/EquipmentRack';
import type { DrawerComponentItem } from './components/ComponentDrawer';
import { ExplainerPanel } from './components/ExplainerPanel';
import { FaultQuizBanner } from './components/FaultQuizBanner';
import { LabManualDrawer } from './components/LabManualDrawer';
import { LabReportModal } from './components/LabReportModal';
import { LabStageOverlayControls } from './components/LabStageOverlayControls';
import { MobileCompanionView } from './components/MobileCompanionView';
import { INITIAL_DMM_STATE } from './utils/dmmMeasurement';
import type { DmmState } from './utils/dmmMeasurement';
import { Oscilloscope } from './components/Oscilloscope';
import { DiyEditorStage, Stage2D } from './components/Stage2D';
import { Stage3DErrorBoundary, Stage3DLoadingSkeleton } from './components/Stage3DBoundary';
import { TopCommandBar } from './components/TopCommandBar';
import { DIY_PRESET_ID } from './data/diyCircuits';
import { useSimulation } from './hooks/useSimulation';
import {
  clearCampaignProgressStore,
  evaluateLabGoals,
  getCampaignProgressSnapshot,
  subscribeCampaignProgress,
  syncCampaignProgressGoal,
} from './utils/labCampaign';

const LazyStage3D = lazy(() =>
  import('./components/Stage3D').then((mod) => ({ default: mod.Stage3D })),
);

type BottomDockMode = 'split' | 'scope' | 'assistant';

const DOCK_TABS: readonly { id: BottomDockMode; label: string }[] = [
  { id: 'split', label: 'Split' },
  { id: 'scope', label: 'Scope' },
  { id: 'assistant', label: 'Assistant' },
];

function formatDockFreq(hz: number): string {
  if (!Number.isFinite(hz) || hz < 0.5) return 'DC';
  if (hz >= 1000) return `${(hz / 1000).toFixed(2)} kHz`;
  return `${hz.toFixed(1)} Hz`;
}

function formatSignedVolts(v: number): string {
  if (!Number.isFinite(v)) return '0.00';
  return v < 0 ? `−${Math.abs(v).toFixed(2)}` : v.toFixed(2);
}

export function App() {
  const sim = useSimulation();
  const [labManualOpen, setLabManualOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [forceDesktopMode, setForceDesktopMode] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );
  const [selectedDrawerItem, setSelectedDrawerItem] = useState<DrawerComponentItem | null>(null);
  const [rackTab, setRackTab] = useState<RackTab>(() => (sim.isDiyMode ? 'parts' : 'instruments'));
  const [rackCollapsed, setRackCollapsed] = useState(false);
  const [dockMode, setDockMode] = useState<BottomDockMode>('split');
  const [dockMinimized, setDockMinimized] = useState(false);
  const [dmm, setDmm] = useState<DmmState>(INITIAL_DMM_STATE);
  const [highlightedComponentId, setHighlightedComponentId] = useState<string | null>(null);
  const campaignProgress = useSyncExternalStore(
    subscribeCampaignProgress,
    getCampaignProgressSnapshot,
  );

  const handleChangeDmm = useCallback((patch: Partial<DmmState>) => {
    setDmm((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleResetCampaign = useCallback(() => {
    clearCampaignProgressStore();
  }, []);

  const handleHighlightComponent = useCallback(
    (componentId: string) => {
      setHighlightedComponentId(componentId);
      if (sim.viewMode === '3d') {
        sim.setViewMode(sim.isDiyMode ? 'schematic' : 'breadboard');
      }
    },
    [sim],
  );

  const goalEvaluation = useMemo(() => {
    if (sim.isDiyMode) return null;
    return evaluateLabGoals(
      sim.activePreset.id,
      sim.activeCircuit,
      sim.snapshot.result,
      sim.bodeResult,
      sim.snapshot.metrics,
    );
  }, [
    sim.activeCircuit,
    sim.activePreset.id,
    sim.bodeResult,
    sim.isDiyMode,
    sim.snapshot.metrics,
    sim.snapshot.result,
  ]);

  // Synchronize newly achieved guided objectives to external localStorage (`voltbench.campaign.v1`)
  useEffect(() => {
    if (!goalEvaluation || sim.faultInjection || sim.isDiyMode) return;
    syncCampaignProgressGoal(sim.activePreset.id, goalEvaluation);
  }, [goalEvaluation, sim.activePreset.id, sim.faultInjection, sim.isDiyMode]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const handleSelectPreset = (nextId: string) => {
    sim.selectPreset(nextId);
    setHighlightedComponentId(null);
    setDmm((prev) => ({
      ...prev,
      redNodeId: null,
      blackNodeId: nextId === DIY_PRESET_ID ? null : 'gnd',
      currentComponentId: null,
      activeLead: 'red',
    }));
    if (nextId === DIY_PRESET_ID) {
      setRackTab('parts');
      setRackCollapsed(false);
    } else {
      setSelectedDrawerItem(null);
    }
  };

  const faults = sim.snapshot.result.faults;
  const faultCount = faults.length;
  const hasFaultErrors = faults.some((f) => f.severity === 'error');
  const metrics = sim.snapshot.metrics;

  const handleSelectDockTab = (mode: BottomDockMode) => {
    setDockMode(mode);
    if (dockMinimized) {
      setDockMinimized(false);
    }
  };

  if (isMobileViewport && !forceDesktopMode) {
    return (
      <>
        <MobileCompanionView
          presets={sim.presets}
          activePreset={sim.activePreset}
          isDiyMode={sim.isDiyMode}
          diyState={sim.diyState}
          displayCircuit={sim.displayCircuit}
          onSelectPreset={handleSelectPreset}
          isRunning={sim.isRunning}
          onToggleRun={sim.toggleRun}
          psu={sim.psu}
          psuMeasuredVoltage={sim.snapshot.psuMeasuredVoltage}
          psuMeasuredCurrent={sim.snapshot.psuMeasuredCurrent}
          onChangePsu={sim.updatePsu}
          funcGen={sim.funcGen}
          onChangeFuncGen={sim.updateFuncGen}
          lab08TempC={sim.lab08TempC}
          onChangeLab08TempC={sim.setLab08TempC}
          lab10Vgs={sim.lab10Vgs}
          onChangeLab10Vgs={sim.setLab10Vgs}
          onUpdateComponentOverride={sim.updateComponentOverride}
          dsoBufferRef={sim.dsoBufferRef}
          voltsPerDiv={sim.voltsPerDiv}
          timePerDiv={sim.timePerDiv}
          verticalPosition={sim.verticalPosition}
          ch1Label={sim.ch1Probe.label}
          ch2Label={sim.ch2Probe.label}
          metrics={sim.snapshot.metrics}
          result={sim.snapshot.result}
          onShareLabLink={sim.shareLabLink}
          onOpenExportModal={() => setExportModalOpen(true)}
          onSwitchToDesktopWorkbench={() => setForceDesktopMode(true)}
        />
        <LabReportModal
          open={exportModalOpen}
          onClose={() => setExportModalOpen(false)}
          preset={sim.activePreset}
          psu={sim.psu}
          funcGen={sim.funcGen}
          componentOverrides={sim.componentOverrides}
          activeCircuit={sim.activeCircuit}
          result={sim.snapshot.result}
          dsoBufferRef={sim.dsoBufferRef}
          voltsPerDiv={sim.voltsPerDiv}
          timePerDiv={sim.timePerDiv}
          verticalPosition={sim.verticalPosition}
          ch1Label={sim.ch1Probe.label}
          ch2Label={sim.ch2Probe.label}
          metrics={sim.snapshot.metrics}
          scopeMode={sim.scopeMode}
          bodeResult={sim.bodeResult}
          dcPlotData={sim.dcPlotData}
        />
      </>
    );
  }

  return (
    <div className="w-screen h-screen overflow-hidden flex flex-col vb-studio-bg text-[#CBD5E1]">
      {/* Zone 1: Top Command Bar (48px) */}
      <TopCommandBar
        presets={sim.presets}
        activePresetId={sim.activePreset.id}
        onSelectPreset={handleSelectPreset}
        isRunning={sim.isRunning}
        onToggleRun={sim.toggleRun}
        onSingleStep={sim.singleStep}
        speed={sim.speed}
        onChangeSpeed={sim.setSpeed}
        simTime={sim.snapshot.simTime}
        faultInjection={sim.faultInjection}
        onToggleFaultInjection={sim.toggleFaultInjection}
        viewMode={sim.viewMode}
        onChangeViewMode={sim.setViewMode}
        onShareLabLink={sim.shareLabLink}
        onOpenExportModal={() => setExportModalOpen(true)}
        onOpenLabManual={() => setLabManualOpen(true)}
      />

      {/* Main Workbench Area: Left Tabbed/Collapsible Rack + Right Column (Center Stage + Bottom Dock) */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Zone 2: Left Equipment Rack (256px expanded / 44px collapsed) */}
        <EquipmentRack
          presetId={sim.activePreset.id}
          isDiyMode={sim.isDiyMode}
          activeTab={rackTab}
          onChangeActiveTab={setRackTab}
          collapsed={rackCollapsed}
          onChangeCollapsed={setRackCollapsed}
          psu={sim.psu}
          psuMeasuredVoltage={sim.snapshot.psuMeasuredVoltage}
          psuMeasuredCurrent={sim.snapshot.psuMeasuredCurrent}
          psuInCurrentLimit={sim.snapshot.psuInCurrentLimit}
          psuActiveInLab={sim.activePreset.usesPsu}
          funcGenActiveInLab={sim.activePreset.usesFuncGen}
          onChangePsu={sim.updatePsu}
          funcGen={sim.funcGen}
          onChangeFuncGen={sim.updateFuncGen}
          onSelectWaveform={sim.setWaveform}
          selectedDrawerItem={selectedDrawerItem}
          onSelectDrawerItem={setSelectedDrawerItem}
        />

        {/* Right Side: Zone 3 (Center Stage) + Zone 4 (Collapsible & Switchable Bottom Dock) */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          {/* Interactive Fault Injection Quiz Banner (shown when Fault Injection is ON) */}
          <FaultQuizBanner
            quiz={sim.faultQuiz}
            onStartDiagnose={sim.startDiagnosePick}
            onCancelDiagnose={sim.cancelDiagnosePick}
            onRevealAnswer={sim.revealFaultAnswer}
            onNextRandomFault={sim.nextRandomFault}
          />

          {/* Lab-Specific Inline Controls (Lab 07 Relay Coil Switch / Lab 08 Temp Slider + 12-bit MCU ADC HUD) */}
          <LabStageOverlayControls
            preset={sim.activePreset}
            displayCircuit={sim.displayCircuit}
            result={sim.snapshot.result}
            lab08TempC={sim.lab08TempC}
            onChangeLab08TempC={sim.setLab08TempC}
            lab10Vgs={sim.lab10Vgs}
            onChangeLab10Vgs={sim.setLab10Vgs}
            onUpdateComponentOverride={sim.updateComponentOverride}
          />

          {/* Zone 3: Center Interactive Stage (DIY Editor, 2D Breadboard / Hybrid / Schematic, or Lazy 3D Bench) */}
          {sim.viewMode === '3d' ? (
            <Stage3DErrorBoundary onSwitchTo2D={() => sim.setViewMode(sim.isDiyMode ? 'schematic' : 'breadboard')}>
              <Suspense fallback={<Stage3DLoadingSkeleton />}>
                <LazyStage3D
                  preset={sim.activePreset}
                  displayCircuit={sim.displayCircuit}
                  componentOverrides={sim.componentOverrides}
                  onUpdateComponentOverride={sim.updateComponentOverride}
                  onResetComponentOverride={sim.resetComponentOverride}
                  result={sim.snapshot.result}
                  latestResultRef={sim.latestResultRef}
                  psu={sim.psu}
                  funcGen={sim.funcGen}
                  isRunning={sim.isRunning}
                  speed={sim.speed}
                  faultInjection={sim.faultInjection}
                  faultQuiz={sim.faultQuiz}
                  onDiagnoseComponent={sim.submitDiagnosis}
                  selectedDrawerItem={selectedDrawerItem}
                  isDiyMode={sim.isDiyMode}
                  diyState={sim.diyState}
                  onUpdateDiyComponentParams={sim.updateDiyComponentParams}
                />
              </Suspense>
            </Stage3DErrorBoundary>
          ) : sim.isDiyMode ? (
            <DiyEditorStage
              diyState={sim.diyState}
              activeCircuit={sim.activeCircuit}
              displayCircuit={sim.displayCircuit}
              result={sim.snapshot.result}
              latestResultRef={sim.latestResultRef}
              metrics={sim.snapshot.metrics}
              isRunning={sim.isRunning}
              ch1Probe={sim.ch1Probe}
              ch2Probe={sim.ch2Probe}
              onAssignProbe={sim.assignProbe}
              onResetProbes={sim.resetProbes}
              selectedDrawerItem={selectedDrawerItem}
              onClearDrawerItem={() => setSelectedDrawerItem(null)}
              canUndo={sim.canUndoDiy}
              onLoadStarter={sim.loadDiyStarter}
              onLoadSavedCircuit={sim.loadDiyState}
              onPlaceComponent={sim.placeDiyComponent}
              onStartMoveComponent={sim.startMoveDiyComponent}
              onMoveComponent={sim.moveDiyComponent}
              onRotateComponent={sim.rotateDiyComponent}
              onDuplicateComponent={sim.duplicateDiyComponent}
              onDeleteComponent={sim.deleteDiyComponent}
              onUpdateComponentParams={sim.updateDiyComponentParams}
              onAddWire={sim.addDiyWire}
              onSplitWireAndConnect={sim.splitDiyWireAndConnect}
              onDeleteWire={sim.deleteDiyWire}
              onUndo={sim.undoDiy}
              onClear={sim.clearDiy}
              dmm={dmm}
              onChangeDmm={handleChangeDmm}
              highlightedComponentId={highlightedComponentId}
              onClearHighlight={() => setHighlightedComponentId(null)}
            />
          ) : (
            <Stage2D
              mode={sim.viewMode}
              preset={sim.activePreset}
              activeCircuit={sim.activeCircuit}
              displayCircuit={sim.displayCircuit}
              componentOverrides={sim.componentOverrides}
              onUpdateComponentOverride={sim.updateComponentOverride}
              onResetComponentOverride={sim.resetComponentOverride}
              result={sim.snapshot.result}
              latestResultRef={sim.latestResultRef}
              metrics={sim.snapshot.metrics}
              isRunning={sim.isRunning}
              faultInjection={sim.faultInjection}
              faultQuiz={sim.faultQuiz}
              onDiagnoseComponent={sim.submitDiagnosis}
              ch1Probe={sim.ch1Probe}
              ch2Probe={sim.ch2Probe}
              onAssignProbe={sim.assignProbe}
              onResetProbes={sim.resetProbes}
              selectedDrawerItem={selectedDrawerItem}
              onClearDrawerItem={() => setSelectedDrawerItem(null)}
              dmm={dmm}
              onChangeDmm={handleChangeDmm}
              highlightedComponentId={highlightedComponentId}
              onClearHighlight={() => setHighlightedComponentId(null)}
            />
          )}

          {/* Zone 4: Collapsible & Switchable Bottom Instrumentation Dock */}
          <footer
            aria-label="Instrumentation Dock"
            className={`shrink-0 border-t border-black/75 bg-[#12171e]/96 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] flex flex-col overflow-hidden transition-[height] duration-200 ease-out ${
              dockMinimized ? 'h-8' : 'h-[196px]'
            }`}
          >
            {/* Sleek 32px Dock Header Bar / Minimized Live Status Strip */}
            <div className="h-8 shrink-0 px-2.5 bg-[#192028] border-b border-black/50 flex items-center justify-between gap-2 select-none">
              {/* Left: Dock Mode Tabs (Split | Scope | Assistant) */}
              <div
                role="tablist"
                aria-label="Bottom dock layout"
                className="flex items-center bg-[#0f141a] p-0.5 rounded border border-slate-700/70"
              >
                {DOCK_TABS.map((tab) => {
                  const active = !dockMinimized && dockMode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => handleSelectDockTab(tab.id)}
                      className={`px-2 py-0.5 rounded text-[10.5px] font-semibold flex items-center gap-1 transition-all cursor-pointer ${
                        active
                          ? 'bg-[#2b3540] text-cyan-200 border border-cyan-400/35'
                          : 'text-[#94A3B8] hover:text-[#F1F5F9] border border-transparent'
                      }`}
                    >
                      {tab.id === 'split' && <Columns2 size={10} />}
                      {tab.id === 'scope' && <Activity size={10} />}
                      {tab.id === 'assistant' && <Sparkles size={10} />}
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Center: Live Single-Line Telemetry Summary (prominent when minimized, subtle when single-tabbed) */}
              <div className="flex items-center gap-2 min-w-0 overflow-hidden font-mono-tabular text-[10.5px]">
                {(dockMinimized || dockMode === 'assistant') && (
                  <>
                    <span className="inline-flex items-baseline gap-1 px-2 py-0.5 rounded bg-[#11171f] border border-yellow-400/30 whitespace-nowrap">
                      <span className="text-[9px] font-bold text-yellow-300">CH1</span>
                      <strong className="text-[#F1F5F9] font-semibold">
                        {metrics.ch1Vpp.toFixed(1)}
                      </strong>
                      <span className="text-[9px] text-[#94A3B8]">Vpp</span>
                      <span className="text-[#475569]">·</span>
                      <span className="text-yellow-200/90 text-[10px]">
                        {formatDockFreq(metrics.ch1Freq)}
                      </span>
                    </span>

                    <span className="inline-flex items-baseline gap-1 px-2 py-0.5 rounded bg-[#11171f] border border-cyan-400/30 whitespace-nowrap">
                      <span className="text-[9px] font-bold text-cyan-300">CH2</span>
                      <strong className="text-[#F1F5F9] font-semibold">
                        {formatSignedVolts(metrics.ch2Vdc)}
                      </strong>
                      <span className="text-[9px] text-[#94A3B8]">Vdc</span>
                      <span className="text-[#475569]">·</span>
                      <span className="text-cyan-200/90 text-[10px]">
                        {metrics.ch2Ripple.toFixed(2)} Vpp
                      </span>
                    </span>
                  </>
                )}

                {metrics.isClipping && (dockMinimized || dockMode === 'assistant') && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-950/85 border border-red-500/60 text-red-200 text-[9.5px] font-bold whitespace-nowrap animate-pulse">
                    <AlertTriangle size={10} />
                    <span>{metrics.clipReason ?? 'CLIPPING'}</span>
                  </span>
                )}

                {(dockMinimized || dockMode === 'scope') && (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[9.5px] font-bold whitespace-nowrap ${
                      faultCount > 0
                        ? hasFaultErrors
                          ? 'bg-red-950/85 text-red-200 border-red-500/60'
                          : 'bg-amber-950/85 text-amber-200 border-amber-500/60'
                        : 'bg-emerald-950/60 text-emerald-300 border-emerald-500/35'
                    }`}
                  >
                    {faultCount > 0 ? (
                      hasFaultErrors ? (
                        <AlertOctagon size={10} />
                      ) : (
                        <AlertTriangle size={10} />
                      )
                    ) : (
                      <CheckCircle2 size={10} />
                    )}
                    <span>
                      {faultCount > 0
                        ? `${faultCount} ${faultCount === 1 ? 'Fault' : 'Faults'}`
                        : '0 Faults'}
                    </span>
                  </span>
                )}
              </div>

              {/* Right: Minimize / Expand Toggle */}
              <button
                type="button"
                onClick={() => setDockMinimized((prev) => !prev)}
                aria-expanded={!dockMinimized}
                aria-label={dockMinimized ? 'Expand bottom dock' : 'Minimize bottom dock'}
                title={dockMinimized ? 'Expand instrumentation dock' : 'Minimize instrumentation dock'}
                className="vb-btn h-6 px-2 rounded flex items-center gap-1 text-[10px] font-semibold text-[#CBD5E1] hover:text-[#F1F5F9] cursor-pointer shrink-0"
              >
                <span className="hidden sm:inline">{dockMinimized ? 'Expand' : 'Minimize'}</span>
                {dockMinimized ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </button>
            </div>

            {/* Dock Body (164px when open) */}
            {!dockMinimized && (
              <div className="flex-1 min-h-0 p-1.5 flex gap-2 overflow-hidden">
                {(dockMode === 'split' || dockMode === 'scope') && (
                  <div
                    className={`${
                      dockMode === 'split' ? 'basis-[64%]' : 'flex-1'
                    } min-w-0 h-full`}
                  >
                    <Oscilloscope
                      dsoBufferRef={sim.dsoBufferRef}
                      metrics={sim.snapshot.metrics}
                      ch1Label={sim.ch1Probe.label}
                      ch2Label={sim.ch2Probe.label}
                      ch1Probe={sim.ch1Probe}
                      ch2Probe={sim.ch2Probe}
                      voltsPerDiv={sim.voltsPerDiv}
                      onChangeVoltsPerDiv={sim.setVoltsPerDiv}
                      timePerDiv={sim.timePerDiv}
                      onChangeTimePerDiv={sim.setTimePerDiv}
                      verticalPosition={sim.verticalPosition}
                      onChangeVerticalPosition={sim.setVerticalPosition}
                      scopeMode={sim.scopeMode}
                      onChangeScopeMode={sim.setScopeMode}
                      bodeSpanId={sim.bodeSpanId}
                      onChangeBodeSpanId={sim.setBodeSpanId}
                      bodeResult={sim.bodeResult}
                      dcPlotMode={sim.dcPlotMode}
                      onChangeDcPlotMode={sim.setDcPlotMode}
                      dcPlotData={sim.dcPlotData}
                      latestResultRef={sim.latestResultRef}
                    />
                  </div>
                )}

                {(dockMode === 'split' || dockMode === 'assistant') && (
                  <div
                    className={`${
                      dockMode === 'split' ? 'basis-[36%]' : 'flex-1'
                    } min-w-0 h-full`}
                  >
                    <ExplainerPanel
                      explanation={sim.snapshot.result.explanation}
                      faults={sim.snapshot.result.faults}
                      converged={sim.snapshot.result.converged}
                      circuit={sim.activeCircuit}
                      result={sim.snapshot.result}
                      presetId={sim.activePreset.id}
                      bodeResult={sim.bodeResult}
                      metrics={sim.snapshot.metrics}
                      goalEvaluation={goalEvaluation}
                      campaignProgress={campaignProgress}
                      onHighlightComponent={handleHighlightComponent}
                    />
                  </div>
                )}
              </div>
            )}
          </footer>
        </div>
      </div>

      <LabManualDrawer
        open={labManualOpen}
        onClose={() => setLabManualOpen(false)}
        preset={sim.activePreset}
        faultInjection={sim.faultInjection}
        goalEvaluation={goalEvaluation}
        campaignProgress={campaignProgress}
        onResetCampaign={handleResetCampaign}
      />

      <LabReportModal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        preset={sim.activePreset}
        psu={sim.psu}
        funcGen={sim.funcGen}
        componentOverrides={sim.componentOverrides}
        activeCircuit={sim.activeCircuit}
        dsoBufferRef={sim.dsoBufferRef}
        voltsPerDiv={sim.voltsPerDiv}
        timePerDiv={sim.timePerDiv}
        verticalPosition={sim.verticalPosition}
        ch1Label={sim.ch1Probe.label}
        ch2Label={sim.ch2Probe.label}
        metrics={sim.snapshot.metrics}
        scopeMode={sim.scopeMode}
        bodeResult={sim.bodeResult}
        dcPlotData={sim.dcPlotData}
      />
    </div>
  );
}

export default App;
