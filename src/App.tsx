import { Suspense, lazy, useState } from 'react';
import { EquipmentRack } from './components/EquipmentRack';
import type { DrawerComponentItem } from './components/ComponentDrawer';
import { ExplainerPanel } from './components/ExplainerPanel';
import { FaultQuizBanner } from './components/FaultQuizBanner';
import { LabManualDrawer } from './components/LabManualDrawer';
import { LabStageOverlayControls } from './components/LabStageOverlayControls';
import { Oscilloscope } from './components/Oscilloscope';
import { Stage2D } from './components/Stage2D';
import { Stage3DErrorBoundary, Stage3DLoadingSkeleton } from './components/Stage3DBoundary';
import { TopCommandBar } from './components/TopCommandBar';
import { useSimulation } from './hooks/useSimulation';

const LazyStage3D = lazy(() =>
  import('./components/Stage3D').then((mod) => ({ default: mod.Stage3D })),
);

export function App() {
  const sim = useSimulation();
  const [labManualOpen, setLabManualOpen] = useState(false);
  const [selectedDrawerItem, setSelectedDrawerItem] = useState<DrawerComponentItem | null>(null);

  return (
    <div className="w-screen h-screen overflow-hidden flex flex-col vb-studio-bg text-slate-200">
      {/* Zone 1: Top Command Bar (48px) */}
      <TopCommandBar
        presets={sim.presets}
        activePresetId={sim.activePreset.id}
        onSelectPreset={sim.selectPreset}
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
        onOpenLabManual={() => setLabManualOpen(true)}
      />

      {/* Main Workbench Area: Left Equipment Rack + Right Column (Center Stage + Bottom Dock) */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Zone 2: Left Equipment Rack (280px) */}
        <EquipmentRack
          psu={sim.psu}
          psuMeasuredVoltage={sim.snapshot.psuMeasuredVoltage}
          psuMeasuredCurrent={sim.snapshot.psuMeasuredCurrent}
          psuInCurrentLimit={sim.snapshot.psuInCurrentLimit}
          psuActiveInLab={sim.activePreset.usesPsu}
          onChangePsu={sim.updatePsu}
          funcGen={sim.funcGen}
          onChangeFuncGen={sim.updateFuncGen}
          onSelectWaveform={sim.setWaveform}
          selectedDrawerItem={selectedDrawerItem}
          onSelectDrawerItem={setSelectedDrawerItem}
        />

        {/* Right Side: Zone 3 (Center Stage) + Zone 4 (Bottom Instrumentation Dock) */}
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
            onUpdateComponentOverride={sim.updateComponentOverride}
          />

          {/* Zone 3: Center Interactive Stage (2D Breadboard / Hybrid / Schematic or Lazy 3D Bench) */}
          {sim.viewMode === '3d' ? (
            <Stage3DErrorBoundary onSwitchTo2D={() => sim.setViewMode('breadboard')}>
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
                />
              </Suspense>
            </Stage3DErrorBoundary>
          ) : (
            <Stage2D
              mode={sim.viewMode}
              preset={sim.activePreset}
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
            />
          )}

          {/* Zone 4: Bottom Instrumentation Dock (220px) */}
          <footer className="h-[220px] shrink-0 border-t border-black/70 bg-[#12171e]/95 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] p-2.5 flex gap-2.5 overflow-hidden">
            {/* Left 60%: Digital Storage Oscilloscope */}
            <div className="basis-[60%] min-w-0 h-full">
              <Oscilloscope
                dsoBufferRef={sim.dsoBufferRef}
                metrics={sim.snapshot.metrics}
                ch1Label={sim.ch1Probe.label}
                ch2Label={sim.ch2Probe.label}
                voltsPerDiv={sim.voltsPerDiv}
                onChangeVoltsPerDiv={sim.setVoltsPerDiv}
                timePerDiv={sim.timePerDiv}
                onChangeTimePerDiv={sim.setTimePerDiv}
                verticalPosition={sim.verticalPosition}
                onChangeVerticalPosition={sim.setVerticalPosition}
              />
            </div>

            {/* Right 40%: Lab Assistant & Real-Time Explainer */}
            <div className="basis-[40%] min-w-0 h-full">
              <ExplainerPanel
                explanation={sim.snapshot.result.explanation}
                faults={sim.snapshot.result.faults}
                converged={sim.snapshot.result.converged}
              />
            </div>
          </footer>
        </div>
      </div>

      <LabManualDrawer
        open={labManualOpen}
        onClose={() => setLabManualOpen(false)}
        preset={sim.activePreset}
        faultInjection={sim.faultInjection}
      />
    </div>
  );
}

export default App;
