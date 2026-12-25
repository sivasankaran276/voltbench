import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Cpu,
  FileDown,
  Gauge,
  HelpCircle,
  Laptop,
  Pause,
  Play,
  Power,
  Sliders,
  Sparkles,
  Thermometer,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { DIY_PRESET_ID } from '../data/diyCircuits';
import type { DiyCircuitState } from '../data/diyCircuits';
import {
  computeLab08SensorResistance,
  computeVirtualAdcReadout,
} from '../data/starterCircuits';
import type {
  BenchPsuSettings,
  FunctionGenSettings,
  LabPreset,
} from '../data/starterCircuits';
import type { Circuit, SimulationResult } from '../engine';
import type {
  ComponentOverride,
  DsoRingBuffer,
  ScopeMetrics,
} from '../hooks/useSimulation';

export interface MobileCompanionViewProps {
  presets: readonly LabPreset[];
  activePreset: LabPreset;
  isDiyMode: boolean;
  diyState: DiyCircuitState;
  displayCircuit: Circuit;
  onSelectPreset: (id: string) => void;
  isRunning: boolean;
  onToggleRun: () => void;
  psu: BenchPsuSettings;
  psuMeasuredVoltage: number;
  psuMeasuredCurrent: number;
  onChangePsu: (patch: Partial<BenchPsuSettings>) => void;
  funcGen: FunctionGenSettings;
  onChangeFuncGen: (patch: Partial<FunctionGenSettings>) => void;
  lab08TempC: number;
  onChangeLab08TempC: (tempC: number) => void;
  lab10Vgs: number;
  onChangeLab10Vgs: (vgs: number) => void;
  onUpdateComponentOverride: (componentId: string, patch: ComponentOverride) => void;
  dsoBufferRef: RefObject<DsoRingBuffer>;
  voltsPerDiv: number;
  timePerDiv: number;
  verticalPosition: number;
  ch1Label: string;
  ch2Label: string;
  metrics: ScopeMetrics;
  result: SimulationResult;
  onShareLabLink: () => Promise<string>;
  onOpenExportModal: () => void;
  onSwitchToDesktopWorkbench: () => void;
}

const FREQ_QUICK_CHIPS = [50, 160, 500, 1000, 2000] as const;

function formatFreqShort(hz: number): string {
  if (!Number.isFinite(hz) || hz < 0.5) return 'DC';
  if (hz >= 1000) return `${(hz / 1000).toFixed(hz >= 1000 ? 1 : 2)} kHz`;
  return `${hz.toFixed(0)} Hz`;
}

function formatSignedVolts(v: number): string {
  if (!Number.isFinite(v)) return '0.00';
  return v < 0 ? `−${Math.abs(v).toFixed(2)}` : v.toFixed(2);
}

/**
 * Lightweight 60fps responsive DSO waveform canvas tailored for mobile viewports.
 */
function MobileDsoCanvas({
  dsoBufferRef,
  voltsPerDiv,
  timePerDiv,
  verticalPosition,
}: {
  dsoBufferRef: RefObject<DsoRingBuffer>;
  voltsPerDiv: number;
  timePerDiv: number;
  verticalPosition: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const configRef = useRef({ voltsPerDiv, timePerDiv, verticalPosition });

  useEffect(() => {
    configRef.current = { voltsPerDiv, timePerDiv, verticalPosition };
  }, [timePerDiv, verticalPosition, voltsPerDiv]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrapper = wrapperRef.current;
    if (!canvas || !wrapper) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 320;
    let height = 176;

    const resize = () => {
      const rect = wrapper.getBoundingClientRect();
      width = Math.max(180, Math.floor(rect.width));
      height = Math.max(120, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrapper);

    let rafId = 0;

    const draw = () => {
      const { voltsPerDiv: vDiv, timePerDiv: tDiv, verticalPosition: vPos } = configRef.current;
      const HORIZ_DIVS = 10;
      const VERT_DIVS = 8;
      const dx = width / HORIZ_DIVS;
      const dy = height / VERT_DIVS;
      const midX = width / 2;
      const midY = height / 2;

      ctx.fillStyle = '#071115';
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 1; i < HORIZ_DIVS; i++) {
        const x = Math.round(i * dx) + 0.5;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
      }
      for (let j = 1; j < VERT_DIVS; j++) {
        const y = Math.round(j * dy) + 0.5;
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }
      ctx.stroke();

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.beginPath();
      ctx.moveTo(0, Math.round(midY) + 0.5);
      ctx.lineTo(width, Math.round(midY) + 0.5);
      ctx.moveTo(Math.round(midX) + 0.5, 0);
      ctx.lineTo(Math.round(midX) + 0.5, height);
      ctx.stroke();

      const buf = dsoBufferRef.current;
      const count = buf.count;
      const cap = buf.capacity;
      const windowTime = tDiv * HORIZ_DIVS;

      if (count >= 2) {
        const oldestIdx = (buf.head - count + cap) % cap;
        const newestIdx = (buf.head - 1 + cap) % cap;
        const tEnd = buf.time[newestIdx];

        const scanLen = Math.min(count, 400);
        let c1Min = Infinity;
        let c1Max = -Infinity;
        for (let k = count - scanLen; k < count; k++) {
          const v = buf.ch1[(oldestIdx + k) % cap];
          if (v < c1Min) c1Min = v;
          if (v > c1Max) c1Max = v;
        }
        const trigLevel = (c1Min + c1Max) / 2;
        const hasAcTrigger = c1Max - c1Min > 0.1;

        let tStart = tEnd - windowTime;
        if (hasAcTrigger) {
          const latestAllowedStart = tEnd - windowTime;
          for (let k = count - 2; k >= 1; k--) {
            const idxCurr = (oldestIdx + k) % cap;
            const tCurr = buf.time[idxCurr];
            if (tCurr > latestAllowedStart) continue;
            const idxPrev = (oldestIdx + k - 1) % cap;
            const vPrev = buf.ch1[idxPrev];
            const vCurr = buf.ch1[idxCurr];
            if (vPrev < trigLevel && vCurr >= trigLevel) {
              const frac = vCurr !== vPrev ? (trigLevel - vPrev) / (vCurr - vPrev) : 0;
              tStart = buf.time[idxPrev] + frac * (tCurr - buf.time[idxPrev]);
              break;
            }
          }
        }

        const voltsToY = (volts: number) => midY - (volts / vDiv + vPos) * dy;

        const drawTrace = (data: Float32Array, stroke: string, glow: string) => {
          ctx.save();
          ctx.strokeStyle = stroke;
          ctx.lineWidth = 2;
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          ctx.shadowColor = glow;
          ctx.shadowBlur = 5;
          ctx.beginPath();
          let started = false;
          for (let k = 0; k < count; k++) {
            const idx = (oldestIdx + k) % cap;
            const t = buf.time[idx];
            if (t < tStart - buf.lastDt * 2) continue;
            if (t > tStart + windowTime + buf.lastDt * 2) break;
            const x = ((t - tStart) / windowTime) * width;
            const y = voltsToY(data[idx]);
            if (!started) {
              ctx.moveTo(x, y);
              started = true;
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.stroke();
          ctx.restore();
        };

        drawTrace(buf.ch1, '#FACC15', 'rgba(250, 204, 21, 0.55)');
        drawTrace(buf.ch2, '#22D3EE', 'rgba(34, 211, 238, 0.55)');
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [dsoBufferRef]);

  return (
    <div
      ref={wrapperRef}
      className="vb-scope-cavity rounded-lg overflow-hidden relative w-full h-44"
    >
      <canvas ref={canvasRef} data-voltbench-dso-canvas="true" className="block w-full h-full" />
    </div>
  );
}

export function MobileCompanionView({
  presets,
  activePreset,
  isDiyMode,
  diyState,
  displayCircuit,
  onSelectPreset,
  isRunning,
  onToggleRun,
  psu,
  psuMeasuredVoltage,
  psuMeasuredCurrent,
  onChangePsu,
  funcGen,
  onChangeFuncGen,
  lab08TempC,
  onChangeLab08TempC,
  lab10Vgs,
  onChangeLab10Vgs,
  onUpdateComponentOverride,
  dsoBufferRef,
  voltsPerDiv,
  timePerDiv,
  verticalPosition,
  ch1Label,
  ch2Label,
  metrics,
  result,
  onShareLabLink,
  onOpenExportModal,
  onSwitchToDesktopWorkbench,
}: MobileCompanionViewProps) {
  const [copied, setCopied] = useState(false);

  const handleCopyLink = async () => {
    await onShareLabLink();
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  // Lab 07 Relay telemetry
  const swComp = displayCircuit.components.find((c) => c.id === 'SW1' && c.type === 'switch');
  const swClosed = swComp && swComp.type === 'switch' ? swComp.closed : true;
  const relayReadout = result.components['K1'];
  const motorReadout = result.components['M1'];
  const relayEnergized = relayReadout?.energized === true;
  const motorRpm = Math.round(motorReadout?.rpm ?? 0);
  const motorBackEmf = motorReadout?.backEmf ?? 0;

  // Lab 08 Sensor + ADC telemetry
  const rSens = computeLab08SensorResistance(lab08TempC);
  const vAdc = result.nodeVoltages['v_adc'] ?? 0;
  const clampConducting = result.components['D_CLAMP']?.conducting === true;
  const adc = computeVirtualAdcReadout(vAdc, clampConducting);

  // Lab 10 N-MOSFET telemetry
  const m1Ro = result.components['M1'];
  const m1Vds = m1Ro?.vds ?? 0;
  const m1IdMa = (m1Ro?.id ?? 0) * 1000;
  const m1PdMw = (m1Ro?.power ?? 0) * 1000;
  const m1Region = m1Ro?.mosfetRegion ?? 'cutoff';

  const faults = result.faults;
  const hasErrors = faults.some((f) => f.severity === 'error');

  return (
    <div className="w-screen h-dvh overflow-y-auto vb-scroll vb-studio-bg text-[#CBD5E1] flex flex-col">
      {/* Compact Sticky Mobile Header */}
      <header className="sticky top-0 z-30 vb-topbar px-3 py-2.5 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-md bg-gradient-to-br from-amber-400 to-yellow-500 flex items-center justify-center shadow-[0_0_10px_rgba(250,204,21,0.35)] shrink-0">
            <Zap size={13} className="text-slate-950 fill-slate-950" strokeWidth={2.5} />
          </div>
          <div className="min-w-0">
            <div className="font-display text-[15px] font-bold tracking-[-0.02em] text-[#F1F5F9] leading-none">
              Volt<span className="text-amber-300">Bench</span>
            </div>
            <div className="text-[9px] font-mono-tabular uppercase tracking-[0.1em] text-cyan-300/85 mt-0.5">
              Mobile Viva Companion
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenExportModal}
            aria-label="Export Lab Sheet"
            className="vb-btn h-8 px-2.5 rounded-md text-[11px] font-semibold text-cyan-200 flex items-center gap-1 cursor-pointer"
          >
            <FileDown size={13} className="text-cyan-300" />
            <span>Export</span>
          </button>
          <button
            type="button"
            onClick={onSwitchToDesktopWorkbench}
            title="Open Full Desktop Workbench"
            className="vb-btn h-8 px-2.5 rounded-md text-[11px] font-semibold text-[#CBD5E1] flex items-center gap-1 cursor-pointer"
          >
            <Laptop size={13} className="text-amber-300" />
            <span>Desktop</span>
          </button>
        </div>
      </header>

      <main className="p-3 space-y-3 pb-8 max-w-xl mx-auto w-full">
        {/* Lab Selector Dropdown */}
        <div className="relative">
          <select
            aria-label="Select Lab Preset"
            value={activePreset.id}
            onChange={(e) => onSelectPreset(e.target.value)}
            className="w-full appearance-none bg-[#161d26] text-[#F1F5F9] text-[13px] font-semibold pl-3 pr-9 py-2.5 rounded-lg border border-slate-600/60 shadow-[inset_0_1px_2px_rgba(0,0,0,0.65)] focus:outline-none focus:border-cyan-400/70"
          >
            <option value={DIY_PRESET_ID} className="bg-[#161c23] text-cyan-300 font-semibold">
              DIY Sandbox (Build Your Own)
            </option>
            {presets.map((p) => (
              <option key={p.id} value={p.id} className="bg-[#161c23] text-[#F1F5F9]">
                {p.shortName}
              </option>
            ))}
          </select>
          <ChevronDown
            size={15}
            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
        </div>

        {/* Subtle Laptop Hint Banner + 1-Tap Copy Link */}
        <div className="rounded-lg px-3 py-2 bg-[#141c26]/95 border border-cyan-500/25 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 text-[11.5px] text-[#CBD5E1]">
            <Laptop size={14} className="text-cyan-300 shrink-0" />
            <span className="leading-snug">Best on laptop for full 3D &amp; DIY wiring</span>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold flex items-center gap-1 border shrink-0 cursor-pointer transition-colors ${
              copied
                ? 'bg-emerald-950/80 border-emerald-400/60 text-emerald-200'
                : 'vb-btn text-[#F1F5F9]'
            }`}
          >
            {copied ? <Check size={12} /> : <Copy size={12} />}
            <span>{copied ? 'Copied!' : 'Copy Link'}</span>
          </button>
        </div>

        {/* Live Responsive DSO Waveform Card */}
        <section className="vb-bezel-panel rounded-xl overflow-hidden">
          <div className="px-3 py-2 bg-[#1d242c] border-b border-black/55 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Activity size={13} className="text-cyan-300 shrink-0" />
              <span className="panel-silkscreen text-[#CBD5E1] truncate">
                Live DSO Oscilloscope
              </span>
            </div>

            <button
              type="button"
              onClick={onToggleRun}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold font-mono-tabular border flex items-center gap-1.5 cursor-pointer ${
                isRunning
                  ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-200'
                  : 'bg-amber-950/70 border-amber-500/50 text-amber-200'
              }`}
            >
              {isRunning ? <Pause size={12} /> : <Play size={12} />}
              <span>{isRunning ? 'Pause' : 'Run'}</span>
            </button>
          </div>

          <div className="p-2.5 space-y-2.5 bg-[#121820]">
            <MobileDsoCanvas
              dsoBufferRef={dsoBufferRef}
              voltsPerDiv={voltsPerDiv}
              timePerDiv={timePerDiv}
              verticalPosition={verticalPosition}
            />

            {/* CH1 & CH2 Live Readout Cards */}
            <div className="grid grid-cols-2 gap-2 font-mono-tabular">
              <div className="rounded-lg bg-[#161d25] border border-yellow-400/35 px-2.5 py-2">
                <div className="text-[9.5px] font-bold uppercase tracking-[0.06em] text-yellow-300 truncate">
                  CH1 · {ch1Label}
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-1">
                  <span className="text-[14px] font-bold text-[#F1F5F9]">
                    {metrics.ch1Vpp.toFixed(1)}
                    <span className="text-[9.5px] text-[#94A3B8] ml-0.5">Vpp</span>
                  </span>
                  <span className="text-[11px] font-semibold text-yellow-200">
                    {formatFreqShort(metrics.ch1Freq)}
                  </span>
                </div>
              </div>

              <div className="rounded-lg bg-[#161d25] border border-cyan-400/35 px-2.5 py-2">
                <div className="text-[9.5px] font-bold uppercase tracking-[0.06em] text-cyan-300 truncate">
                  CH2 · {ch2Label}
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-1">
                  <span className="text-[14px] font-bold text-[#F1F5F9]">
                    {formatSignedVolts(metrics.ch2Vdc)}
                    <span className="text-[9.5px] text-[#94A3B8] ml-0.5">Vdc</span>
                  </span>
                  <span className="text-[11px] font-semibold text-cyan-200">
                    {metrics.ch2Ripple.toFixed(2)} Vpp
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Touch-Friendly Key Controls for Active Lab */}
        <section className="vb-bezel-panel rounded-xl overflow-hidden">
          <div className="px-3 py-2 bg-[#1d242c] border-b border-black/55 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Sliders size={13} className="text-amber-300" />
              <span className="panel-silkscreen text-[#CBD5E1]">Lab Bench Controls</span>
            </div>
            <span className="text-[10px] font-mono-tabular text-cyan-300">{activePreset.code}</span>
          </div>

          <div className="p-3 space-y-3.5 bg-[#121820]">
            {isDiyMode && (
              <div className="rounded-lg p-3 bg-[#161e28] border border-slate-700/75 space-y-2 text-[12px]">
                <p className="text-[#CBD5E1] leading-relaxed">
                  Custom DIY Sandbox circuit loaded with{' '}
                  <strong className="text-[#F1F5F9] font-mono-tabular">
                    {diyState.components.length}
                  </strong>{' '}
                  components and{' '}
                  <strong className="text-[#F1F5F9] font-mono-tabular">
                    {diyState.wires.length}
                  </strong>{' '}
                  wires. Open the desktop workbench to place parts or route orthogonal wires.
                </p>
              </div>
            )}

            {/* Bench PSU Voltage Slider */}
            {!isDiyMode && activePreset.usesPsu && (
              <div className="vb-card rounded-lg p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-emerald-300">
                    Bench PSU Voltage
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular text-[13px] font-bold vb-lcd-green">
                      {psuMeasuredVoltage.toFixed(1)} V · {(psuMeasuredCurrent * 1e3).toFixed(0)} mA
                    </span>
                    <button
                      type="button"
                      onClick={() => onChangePsu({ enabled: !psu.enabled })}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold font-mono-tabular border cursor-pointer ${
                        psu.enabled
                          ? 'bg-emerald-950/75 border-emerald-500/50 text-emerald-200'
                          : 'bg-slate-800 border-slate-600 text-slate-400'
                      }`}
                    >
                      {psu.enabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  aria-label="Bench PSU Voltage"
                  min={0}
                  max={24}
                  step={0.5}
                  value={psu.voltage}
                  onChange={(e) => onChangePsu({ voltage: Number(e.target.value), enabled: true })}
                  className="vb-slider w-full h-6"
                />
                <div className="flex justify-between text-[10px] font-mono-tabular text-[#64748B]">
                  <span>0 V</span>
                  <span>6 V</span>
                  <span>12 V</span>
                  <span>18 V</span>
                  <span>24 V</span>
                </div>
              </div>
            )}

            {/* Function Generator Frequency & Amplitude Sliders */}
            {!isDiyMode && activePreset.usesFuncGen && (
              <div className="vb-card rounded-lg p-3 space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-cyan-300">
                      Function Gen Frequency
                    </span>
                    <span className="font-mono-tabular text-[13px] font-bold vb-lcd-cyan">
                      {formatFreqShort(funcGen.frequency)}
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Function Generator Frequency"
                    min={10}
                    max={3000}
                    step={10}
                    value={Math.min(3000, Math.max(10, funcGen.frequency))}
                    onChange={(e) =>
                      onChangeFuncGen({ frequency: Number(e.target.value), enabled: true })
                    }
                    className="vb-slider w-full h-6"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {FREQ_QUICK_CHIPS.map((hz) => (
                      <button
                        key={hz}
                        type="button"
                        onClick={() => onChangeFuncGen({ frequency: hz, enabled: true })}
                        className={`px-2 py-1 rounded text-[10.5px] font-mono-tabular font-semibold border cursor-pointer ${
                          Math.abs(funcGen.frequency - hz) < 5
                            ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                            : 'bg-[#121820] border-slate-700/80 text-[#94A3B8]'
                        }`}
                      >
                        {formatFreqShort(hz)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-slate-800/80">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-amber-300">
                      Function Gen Amplitude
                    </span>
                    <span className="font-mono-tabular text-[13px] font-bold vb-lcd-amber">
                      {funcGen.amplitudeVpp.toFixed(1)} Vpp
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Function Generator Amplitude"
                    min={0.5}
                    max={20}
                    step={0.5}
                    value={funcGen.amplitudeVpp}
                    onChange={(e) =>
                      onChangeFuncGen({ amplitudeVpp: Number(e.target.value), enabled: true })
                    }
                    className="vb-slider w-full h-6"
                  />
                </div>
              </div>
            )}

            {/* Lab 07 Relay Coil Switch Control */}
            {activePreset.hasRelaySwitchControl && (
              <div className="vb-card rounded-lg p-3 space-y-2.5">
                <button
                  type="button"
                  onClick={() => onUpdateComponentOverride('SW1', { closed: !swClosed })}
                  className={`w-full py-2.5 px-3 rounded-lg text-[12.5px] font-bold font-mono-tabular border flex items-center justify-center gap-2 cursor-pointer transition-all ${
                    swClosed
                      ? 'bg-emerald-950/85 text-emerald-200 border-emerald-500/60'
                      : 'bg-slate-800/90 text-amber-200 border-amber-500/50'
                  }`}
                >
                  <Power size={15} />
                  <span>SW1 Relay Switch: {swClosed ? 'CLOSED (ENERGIZED)' : 'OPEN (RELEASED)'}</span>
                </button>

                <div className="grid grid-cols-3 gap-1.5 font-mono-tabular text-center">
                  <div className="rounded bg-[#0b1416] border border-slate-700/80 py-1.5 px-1">
                    <div className="text-[9px] text-[#94A3B8]">COIL K1</div>
                    <div
                      className={`text-[11px] font-bold ${
                        relayEnergized ? 'text-emerald-300' : 'text-amber-300'
                      }`}
                    >
                      {relayEnergized ? 'ON (NO)' : 'IDLE (NC)'}
                    </div>
                  </div>
                  <div className="rounded bg-[#0b1416] border border-slate-700/80 py-1.5 px-1">
                    <div className="text-[9px] text-[#94A3B8] flex items-center justify-center gap-0.5">
                      <Gauge size={10} /> SPEED
                    </div>
                    <div className="text-[11px] font-bold text-cyan-300">{motorRpm} RPM</div>
                  </div>
                  <div className="rounded bg-[#0b1416] border border-slate-700/80 py-1.5 px-1">
                    <div className="text-[9px] text-[#94A3B8]">BACK-EMF</div>
                    <div className="text-[11px] font-bold text-amber-300">
                      {motorBackEmf.toFixed(2)} V
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Lab 08 Sensor Temperature Slider + 12-Bit ADC Readout */}
            {activePreset.hasSensorAdcHud && (
              <div className="vb-card rounded-lg p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-amber-300 flex items-center gap-1.5">
                    <Thermometer size={13} />
                    <span>Sensor Temp</span>
                  </span>
                  <span className="font-mono-tabular text-[12.5px] font-bold text-amber-300">
                    {lab08TempC.toFixed(0)} °C · {(rSens / 1000).toFixed(2)} kΩ
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Lab 08 Sensor Temperature"
                  min={0}
                  max={100}
                  step={1}
                  value={lab08TempC}
                  onChange={(e) => onChangeLab08TempC(Number(e.target.value))}
                  className="vb-slider w-full h-6"
                />

                <div className="rounded-md vb-lcd p-2.5 border border-cyan-500/30 font-mono-tabular flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[10px] text-cyan-300 font-bold">
                    <Cpu size={13} />
                    <span>12-BIT ADC</span>
                  </div>
                  <div className="flex items-center gap-3 text-[12px]">
                    <span>
                      <strong className={adc.clampActive ? 'vb-lcd-amber' : 'vb-lcd-green'}>
                        {adc.vAdc.toFixed(2)} V
                      </strong>
                    </span>
                    <span>
                      <strong className="vb-lcd-cyan">{adc.count}</strong>
                      <span className="text-[#64748B] text-[10px]">/4095</span>
                    </span>
                  </div>
                </div>

                {adc.clampActive && (
                  <div
                    role="alert"
                    className="px-2.5 py-1.5 rounded-md bg-amber-950/90 border border-amber-400/70 text-[10.5px] font-bold font-mono-tabular text-amber-200 flex items-center gap-1.5"
                  >
                    <AlertTriangle size={13} className="text-amber-400 shrink-0" />
                    <span>3.3 V CLAMP DIODE ACTIVE (MCU Pin Protected)</span>
                  </div>
                )}
              </div>
            )}

            {/* Lab 10 N-MOSFET Gate Voltage V_GS Slider + Live Region HUD */}
            {activePreset.hasMosfetGateControl && (
              <div className="vb-card rounded-lg p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-amber-300 flex items-center gap-1.5">
                    <Sliders size={13} />
                    <span>Gate Voltage V_GS</span>
                  </span>
                  <span className="font-mono-tabular text-[12.5px] font-bold text-amber-300">
                    {lab10Vgs.toFixed(1)} V ·{' '}
                    <span className="uppercase text-cyan-300">{m1Region}</span>
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Lab 10 MOSFET Gate Voltage V_GS"
                  min={0}
                  max={5}
                  step={0.1}
                  value={lab10Vgs}
                  onChange={(e) => onChangeLab10Vgs(Number(Number(e.target.value).toFixed(1)))}
                  className="vb-slider w-full h-6"
                />
                <div className="flex flex-wrap gap-1.5">
                  {[0, 2.5, 3.0, 5.0].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => onChangeLab10Vgs(v)}
                      className={`px-2 py-1 rounded text-[10.5px] font-mono-tabular font-semibold border cursor-pointer ${
                        Math.abs(lab10Vgs - v) < 0.05
                          ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                          : 'bg-[#121820] border-slate-700/80 text-[#94A3B8]'
                      }`}
                    >
                      {v === 0 ? '0V' : `${v.toFixed(1)}V`}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-1.5 font-mono-tabular text-center">
                  <div className="rounded bg-[#0b1416] border border-slate-700/80 py-1.5 px-1">
                    <div className="text-[9px] text-[#94A3B8]">V_DS</div>
                    <div className="text-[11px] font-bold text-cyan-300">{m1Vds.toFixed(2)} V</div>
                  </div>
                  <div className="rounded bg-[#0b1416] border border-slate-700/80 py-1.5 px-1">
                    <div className="text-[9px] text-[#94A3B8]">I_D</div>
                    <div className="text-[11px] font-bold text-emerald-300">{m1IdMa.toFixed(1)} mA</div>
                  </div>
                  <div className="rounded bg-[#0b1416] border border-slate-700/80 py-1.5 px-1">
                    <div className="text-[9px] text-[#94A3B8]">P_D</div>
                    <div className="text-[11px] font-bold text-amber-300">{m1PdMw.toFixed(1)} mW</div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Live Lab Assistant Bullets */}
        <section className="vb-bezel-panel rounded-xl overflow-hidden">
          <div className="px-3 py-2 bg-[#1d242c] border-b border-black/55 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Sparkles size={13} className="text-cyan-300" />
              <span className="panel-silkscreen text-[#CBD5E1]">Live Lab Assistant</span>
            </div>
            {faults.length > 0 ? (
              <span
                className={`text-[9.5px] font-bold font-mono-tabular px-2 py-0.5 rounded border flex items-center gap-1 ${
                  hasErrors
                    ? 'bg-red-950/85 text-red-200 border-red-500/60'
                    : 'bg-amber-950/85 text-amber-200 border-amber-500/60'
                }`}
              >
                {hasErrors ? <AlertOctagon size={10} /> : <AlertTriangle size={10} />}
                <span>
                  {faults.length} {faults.length === 1 ? 'FAULT' : 'FAULTS'}
                </span>
              </span>
            ) : (
              <span className="text-[9.5px] font-bold font-mono-tabular px-2 py-0.5 rounded bg-emerald-950/65 text-emerald-300 border border-emerald-500/35 flex items-center gap-1">
                <CheckCircle2 size={10} />
                <span>NOMINAL</span>
              </span>
            )}
          </div>

          <div className="p-3 space-y-2.5 bg-[#121820] text-[12.5px] leading-relaxed">
            {faults.map((f, idx) => (
              <div
                key={`${f.type}-${idx}`}
                className={`rounded-md p-2.5 border text-[12px] ${
                  f.severity === 'error'
                    ? 'bg-red-950/55 border-red-500/50 text-red-100'
                    : 'bg-amber-950/50 border-amber-500/50 text-amber-100'
                }`}
              >
                <strong className="font-mono-tabular text-[10px] uppercase tracking-[0.06em] mr-1.5">
                  [{f.type}]
                </strong>
                <span>{f.message}</span>
              </div>
            ))}

            <ul className="space-y-2">
              {result.explanation.map((bullet, idx) => (
                <li key={idx} className="flex items-start gap-2 text-[#CBD5E1]">
                  <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 mt-2 shrink-0" />
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Formulas Card */}
        <section className="vb-bezel-panel rounded-xl overflow-hidden">
          <div className="px-3 py-2 bg-[#1d242c] border-b border-black/55 flex items-center gap-1.5">
            <Calculator size={13} className="text-cyan-400" />
            <span className="panel-silkscreen text-[#CBD5E1]">Key Formulas</span>
          </div>
          <div className="p-3 space-y-2 bg-[#121820]">
            {activePreset.formulas.map((f, idx) => (
              <div
                key={idx}
                className="rounded-md bg-[#0a1118] border border-slate-700/75 px-3 py-2"
              >
                <div className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[#94A3B8]">
                  {f.label}
                </div>
                <div className="font-mono-tabular text-[12.5px] font-semibold text-cyan-200 mt-1">
                  {f.expression}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Expandable Pre-Viva Q&A Cards */}
        <section className="vb-bezel-panel rounded-xl overflow-hidden">
          <div className="px-3 py-2 bg-[#1d242c] border-b border-black/55 flex items-center gap-1.5">
            <HelpCircle size={13} className="text-violet-300" />
            <span className="panel-silkscreen text-[#CBD5E1]">Pre-Viva Q&amp;A Revision</span>
          </div>
          <div className="p-3 space-y-2.5 bg-[#121820]">
            {activePreset.vivaQuestions.map((vq, idx) => (
              <details
                key={idx}
                className="rounded-lg bg-[#0e151e] border border-slate-700/75 px-3 py-2.5 group open:border-cyan-500/45"
              >
                <summary className="cursor-pointer font-medium text-[12.5px] text-[#F1F5F9] list-none flex items-start justify-between gap-2.5 leading-snug">
                  <span className="flex items-start gap-2">
                    <strong className="text-cyan-300 font-mono-tabular text-[10.5px] bg-cyan-950/75 border border-cyan-500/35 rounded px-1.5 py-0.5 shrink-0">
                      Q{idx + 1}
                    </strong>
                    <span>{vq.question}</span>
                  </span>
                  <span className="text-[10px] font-mono-tabular font-semibold uppercase text-[#94A3B8] group-open:hidden shrink-0 pt-0.5">
                    Tap
                  </span>
                  <span className="text-[10px] font-mono-tabular font-semibold uppercase text-cyan-300 hidden group-open:inline shrink-0 pt-0.5">
                    Hide
                  </span>
                </summary>
                <p className="mt-2.5 pt-2.5 border-t border-slate-800/90 text-[12px] leading-relaxed text-[#CBD5E1]">
                  {vq.answer}
                </p>
              </details>
            ))}
          </div>
        </section>

        {/* Bottom Actions: Export Pre-Lab Sheet + Open Full Desktop Workbench */}
        <div className="grid grid-cols-1 gap-2 pt-1">
          <button
            type="button"
            onClick={onOpenExportModal}
            className="w-full py-2.5 px-4 rounded-lg text-[13px] font-bold bg-gradient-to-b from-cyan-400 to-sky-500 text-slate-950 flex items-center justify-center gap-2 cursor-pointer"
          >
            <FileDown size={15} />
            <span>Export Pre-Lab Sheet (PDF / CSV)</span>
          </button>
          <button
            type="button"
            onClick={onSwitchToDesktopWorkbench}
            className="vb-btn w-full py-2.5 px-4 rounded-lg text-[12.5px] font-semibold text-[#CBD5E1] flex items-center justify-center gap-2 cursor-pointer"
          >
            <Laptop size={14} className="text-amber-300" />
            <span>Open Full Desktop Workbench</span>
          </button>
        </div>
      </main>
    </div>
  );
}
