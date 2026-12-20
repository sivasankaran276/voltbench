import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createInitialState,
  stepTransient,
} from '../engine';
import type {
  AcWaveform,
  Circuit,
  SimulationResult,
  SimulationState,
} from '../engine';
import {
  DEFAULT_LAB08_TEMP_C,
  STARTER_LAB_PRESETS,
  getPresetById,
} from '../data/starterCircuits';
import type {
  BenchPsuSettings,
  FunctionGenSettings,
  LabPreset,
  ScopeProbeDef,
} from '../data/starterCircuits';
import {
  INITIAL_FAULT_QUIZ_STATE,
  applyFaultScenario,
  pickRandomFault,
} from '../utils/faultQuiz';
import type { FaultQuizState, FaultScenario } from '../utils/faultQuiz';
import {
  buildShareUrl,
  decodeLabStateFromHash,
  encodeLabStateToHash,
} from '../utils/shareUrl';
import type { ComponentOverride, ViewMode } from '../utils/shareUrl';

export type { ComponentOverride, ViewMode };
export type { FaultQuizState, FaultScenario };

export const DSO_BUFFER_CAPACITY = 2048;

export interface DsoRingBuffer {
  readonly capacity: number;
  time: Float32Array;
  ch1: Float32Array;
  ch2: Float32Array;
  head: number;
  count: number;
  lastDt: number;
}

export interface ScopeMetrics {
  ch1Vpp: number;
  ch1Vdc: number;
  ch1Freq: number;
  ch2Vpp: number;
  ch2Vdc: number;
  ch2Ripple: number;
  isClipping: boolean;
  clipReason: string | null;
}

export interface SimulationSnapshot {
  result: SimulationResult;
  simTime: number;
  metrics: ScopeMetrics;
  psuMeasuredVoltage: number;
  psuMeasuredCurrent: number;
  psuInCurrentLimit: boolean;
}

function formatResistanceShort(ohms: number): string {
  if (ohms >= 1e6) return `${Number((ohms / 1e6).toFixed(2))}MΩ`;
  if (ohms >= 1e3) return `${Number((ohms / 1e3).toFixed(2))}kΩ`;
  return `${Number(ohms.toFixed(ohms < 10 ? 1 : 0))}Ω`;
}

function formatCapacitanceShort(farads: number): string {
  if (farads >= 1e-3) return `${Number((farads * 1e3).toFixed(1))}mF`;
  if (farads >= 1e-6) return `${Number((farads * 1e6).toFixed(1))}µF`;
  if (farads >= 1e-9) return `${Number((farads * 1e9).toFixed(1))}nF`;
  return `${Number((farads * 1e12).toFixed(0))}pF`;
}

function applyComponentOverrides(
  base: Circuit,
  overrides: Record<string, ComponentOverride>,
  includeDisabled: boolean,
): Circuit {
  const keys = Object.keys(overrides);
  if (keys.length === 0) return base;

  const components = base.components
    .filter((comp) => {
      if (includeDisabled) return true;
      const ov = overrides[comp.id];
      return ov?.enabled !== false;
    })
    .map((comp) => {
      const ov = overrides[comp.id];
      if (!ov) return comp;
      if (comp.type === 'resistor' && ov.resistance !== undefined) {
        const resistance = Math.max(1, ov.resistance);
        return {
          ...comp,
          resistance,
          label: `${comp.id} (${formatResistanceShort(resistance)})`,
        };
      }
      if (comp.type === 'capacitor' && ov.capacitance !== undefined) {
        const capacitance = Math.max(1e-12, ov.capacitance);
        return {
          ...comp,
          capacitance,
          label: `${comp.id} (${formatCapacitanceShort(capacitance)})`,
        };
      }
      if (comp.type === 'switch' && ov.closed !== undefined) {
        return {
          ...comp,
          closed: ov.closed,
        };
      }
      if (comp.type === 'transformer' && ov.turnsRatio !== undefined) {
        const turnsRatio = Math.min(Math.max(ov.turnsRatio, 0.1), 10);
        return {
          ...comp,
          turnsRatio,
          label: `${comp.id} (n=${turnsRatio.toFixed(2)})`,
        };
      }
      return comp;
    });

  return { ...base, components };
}

function createRingBuffer(capacity: number): DsoRingBuffer {
  return {
    capacity,
    time: new Float32Array(capacity),
    ch1: new Float32Array(capacity),
    ch2: new Float32Array(capacity),
    head: 0,
    count: 0,
    lastDt: 0.0002,
  };
}

function pushSample(buf: DsoRingBuffer, t: number, v1: number, v2: number, dt: number): void {
  buf.time[buf.head] = t;
  buf.ch1[buf.head] = v1;
  buf.ch2[buf.head] = v2;
  buf.head = (buf.head + 1) % buf.capacity;
  if (buf.count < buf.capacity) {
    buf.count += 1;
  }
  buf.lastDt = dt;
}

function clearRingBuffer(buf: DsoRingBuffer): void {
  buf.head = 0;
  buf.count = 0;
}

function sampleProbe(
  nodeVoltages: Record<string, number>,
  posNode: string,
  negNode?: string,
): number {
  const vp = nodeVoltages[posNode] ?? 0;
  const vn = negNode ? (nodeVoltages[negNode] ?? 0) : 0;
  const diff = vp - vn;
  return Number.isFinite(diff) ? diff : 0;
}

function computeAdaptiveDt(preset: LabPreset, funcGen: FunctionGenSettings): number {
  if (preset.usesFuncGen && funcGen.frequency > 0) {
    // 80 samples per AC cycle gives crisp Backward Euler accuracy and smooth DSO traces across 1 Hz .. 10 kHz
    const targetDt = 1 / (funcGen.frequency * 80);
    return Math.min(Math.max(targetDt, 1e-6), 0.005);
  }
  return 0.00025;
}

function computeScopeMetrics(
  buf: DsoRingBuffer,
  result: SimulationResult,
  voltsPerDiv: number,
  funcGenFreq: number,
  usesFuncGen: boolean,
): ScopeMetrics {
  const count = buf.count;
  if (count < 4) {
    return {
      ch1Vpp: 0,
      ch1Vdc: 0,
      ch1Freq: 0,
      ch2Vpp: 0,
      ch2Vdc: 0,
      ch2Ripple: 0,
      isClipping: result.faults.some((f) => f.type === 'RAIL_CLIPPING'),
      clipReason: result.faults.some((f) => f.type === 'RAIL_CLIPPING') ? 'RAIL' : null,
    };
  }

  const samplesPerCycle =
    usesFuncGen && funcGenFreq > 0 && buf.lastDt > 0
      ? Math.round(1 / (funcGenFreq * buf.lastDt))
      : 100;
  const windowLen = Math.min(count, Math.max(samplesPerCycle * 3, 120), 640);
  const startOffset = count - windowLen;
  const oldestIdx = (buf.head - count + buf.capacity) % buf.capacity;

  let ch1Min = Infinity;
  let ch1Max = -Infinity;
  let ch1Sum = 0;
  let ch2Min = Infinity;
  let ch2Max = -Infinity;
  let ch2Sum = 0;

  for (let i = startOffset; i < count; i++) {
    const idx = (oldestIdx + i) % buf.capacity;
    const v1 = buf.ch1[idx];
    const v2 = buf.ch2[idx];
    if (v1 < ch1Min) ch1Min = v1;
    if (v1 > ch1Max) ch1Max = v1;
    ch1Sum += v1;
    if (v2 < ch2Min) ch2Min = v2;
    if (v2 > ch2Max) ch2Max = v2;
    ch2Sum += v2;
  }

  const ch1Vdc = ch1Sum / windowLen;
  const ch2Vdc = ch2Sum / windowLen;
  const ch1Vpp = Math.max(0, ch1Max - ch1Min);
  const ch2Vpp = Math.max(0, ch2Max - ch2Min);

  let ch1Freq = 0;
  if (ch1Vpp > 0.05) {
    const mid = (ch1Min + ch1Max) / 2;
    const crossings: number[] = [];
    let prevV = buf.ch1[(oldestIdx + startOffset) % buf.capacity];
    let prevT = buf.time[(oldestIdx + startOffset) % buf.capacity];

    for (let i = startOffset + 1; i < count; i++) {
      const idx = (oldestIdx + i) % buf.capacity;
      const v = buf.ch1[idx];
      const t = buf.time[idx];
      if (prevV < mid && v >= mid) {
        const frac = v !== prevV ? (mid - prevV) / (v - prevV) : 0;
        crossings.push(prevT + frac * (t - prevT));
      }
      prevV = v;
      prevT = t;
    }

    if (crossings.length >= 2) {
      const avgPeriod =
        (crossings[crossings.length - 1] - crossings[0]) / (crossings.length - 1);
      if (avgPeriod > 0 && Number.isFinite(avgPeriod)) {
        ch1Freq = 1 / avgPeriod;
      }
    }
  }

  const hasRailClip =
    result.faults.some((f) => f.type === 'RAIL_CLIPPING') ||
    Object.values(result.components).some((c) => c.clipping === true);
  const halfScreenVolts = voltsPerDiv * 4;
  const ch1Over = Math.max(Math.abs(ch1Max), Math.abs(ch1Min)) > halfScreenVolts * 1.02;
  const ch2Over = Math.max(Math.abs(ch2Max), Math.abs(ch2Min)) > halfScreenVolts * 1.02;

  const isClipping = hasRailClip || ch1Over || ch2Over;
  const clipReason = hasRailClip ? 'RAIL CLIPPING' : ch1Over || ch2Over ? 'SCOPE CLIP' : null;

  return {
    ch1Vpp,
    ch1Vdc,
    ch1Freq,
    ch2Vpp,
    ch2Vdc,
    ch2Ripple: ch2Vpp,
    isClipping,
    clipReason,
  };
}

function findBenchPsuComponent(circuit: Circuit) {
  return (
    circuit.components.find((c) => c.type === 'dc_source' && c.id === 'V_PSU') ??
    circuit.components.find((c) => c.type === 'dc_source')
  );
}

function stepCircuitWithPsuLimit(
  baseCircuit: Circuit,
  prevState: SimulationState,
  currentPsu: BenchPsuSettings,
  dt: number,
): SimulationResult {
  let res = stepTransient(baseCircuit, prevState, dt);

  const dcComp = findBenchPsuComponent(baseCircuit);
  if (dcComp && dcComp.type === 'dc_source' && currentPsu.enabled) {
    const dcReadout = res.components[dcComp.id];
    const measuredI = Math.abs(dcReadout?.current ?? 0);
    if (measuredI > currentPsu.currentLimit + 1e-6 && measuredI > 1e-9) {
      const scale = currentPsu.currentLimit / measuredI;
      const clampedCircuit: Circuit = {
        ...baseCircuit,
        components: baseCircuit.components.map((c) =>
          c.id === dcComp.id && c.type === 'dc_source'
            ? { ...c, voltage: currentPsu.voltage * scale }
            : c,
        ),
      };
      res = stepTransient(clampedCircuit, prevState, dt);
    }
  }

  return res;
}

function createSnapshot(
  circuit: Circuit,
  preset: LabPreset,
  currentPsu: BenchPsuSettings,
  currentFg: FunctionGenSettings,
  currentVoltsPerDiv: number,
  buf: DsoRingBuffer,
  res: SimulationResult,
): SimulationSnapshot {
  const dcComp = findBenchPsuComponent(circuit);
  const dcReadout = dcComp ? res.components[dcComp.id] : undefined;

  const psuMeasuredVoltage = currentPsu.enabled
    ? dcReadout
      ? Math.abs(dcReadout.voltageDrop)
      : currentPsu.voltage
    : 0;
  const psuMeasuredCurrent = currentPsu.enabled && dcReadout ? Math.abs(dcReadout.current) : 0;
  const psuInCurrentLimit =
    currentPsu.enabled &&
    dcReadout !== undefined &&
    psuMeasuredCurrent >= currentPsu.currentLimit * 0.985 &&
    psuMeasuredVoltage < currentPsu.voltage - 0.02;

  const metrics = computeScopeMetrics(
    buf,
    res,
    currentVoltsPerDiv,
    currentFg.frequency,
    preset.usesFuncGen,
  );

  return {
    result: res,
    simTime: res.time,
    metrics,
    psuMeasuredVoltage,
    psuMeasuredCurrent,
    psuInCurrentLimit,
  };
}

function createWarmupBundle(
  circuit: Circuit,
  preset: LabPreset,
  currentPsu: BenchPsuSettings,
  currentFg: FunctionGenSettings,
  currentVoltsPerDiv: number,
) {
  let state = createInitialState(circuit);
  const buffer = createRingBuffer(DSO_BUFFER_CAPACITY);
  const dt = computeAdaptiveDt(preset, currentFg);

  let lastRes: SimulationResult | null = null;
  for (let i = 0; i < 320; i++) {
    lastRes = stepCircuitWithPsuLimit(circuit, state, currentPsu, dt);
    state = lastRes.state;
    const v1 = sampleProbe(lastRes.nodeVoltages, preset.ch1Probe.posNode, preset.ch1Probe.negNode);
    const v2 = sampleProbe(lastRes.nodeVoltages, preset.ch2Probe.posNode, preset.ch2Probe.negNode);
    pushSample(buffer, lastRes.time, v1, v2, dt);
  }

  const finalRes = lastRes!;
  const snapshot = createSnapshot(
    circuit,
    preset,
    currentPsu,
    currentFg,
    currentVoltsPerDiv,
    buffer,
    finalRes,
  );

  return { state, buffer, lastResult: finalRes, snapshot };
}

function buildSolverCircuit(
  preset: LabPreset,
  psu: BenchPsuSettings,
  funcGen: FunctionGenSettings,
  overrides: Record<string, ComponentOverride>,
  lab08TempC: number,
  faultScenario: FaultScenario | null,
): Circuit {
  const base = preset.buildCircuit(psu, funcGen, false, { lab08TempC });
  const withOverrides = applyComponentOverrides(base, overrides, false);
  return applyFaultScenario(withOverrides, faultScenario);
}

export function useSimulation() {
  const initialHash = useMemo(
    () => (typeof window !== 'undefined' ? decodeLabStateFromHash(window.location.hash) : null),
    [],
  );

  const initialPreset = useMemo(
    () => getPresetById(initialHash?.presetId ?? STARTER_LAB_PRESETS[0].id),
    [initialHash],
  );

  const initialPsu = useMemo<BenchPsuSettings>(
    () => ({
      ...initialPreset.defaultPsu,
      ...(initialHash?.psu ?? {}),
    }),
    [initialHash, initialPreset],
  );

  const initialFuncGen = useMemo<FunctionGenSettings>(
    () => ({
      ...initialPreset.defaultFuncGen,
      ...(initialHash?.funcGen ?? {}),
    }),
    [initialHash, initialPreset],
  );

  const initialOverrides = useMemo<Record<string, ComponentOverride>>(
    () => initialHash?.componentOverrides ?? {},
    [initialHash],
  );

  const initialLab08TempC = initialHash?.lab08TempC ?? DEFAULT_LAB08_TEMP_C;

  const initialFaultState = useMemo<FaultQuizState>(() => {
    if (!initialHash?.faultInjection) return INITIAL_FAULT_QUIZ_STATE;
    const base = initialPreset.buildCircuit(initialPsu, initialFuncGen, false, {
      lab08TempC: initialLab08TempC,
    });
    const scenario = pickRandomFault(initialPreset.id, base);
    if (!scenario) return INITIAL_FAULT_QUIZ_STATE;
    return {
      active: true,
      scenario,
      pickingMode: false,
      status: 'active',
      attempts: 0,
      solvedCount: 0,
      totalQuestions: 1,
      lastWrongComponentId: null,
    };
  }, [initialFuncGen, initialHash, initialLab08TempC, initialPreset, initialPsu]);

  const [presetId, setPresetId] = useState<string>(initialPreset.id);
  const [viewMode, setViewMode] = useState<ViewMode>(initialHash?.viewMode ?? 'breadboard');
  const [isRunning, setIsRunning] = useState<boolean>(true);
  const [speed, setSpeed] = useState<number>(0.45);
  const [faultQuiz, setFaultQuiz] = useState<FaultQuizState>(initialFaultState);
  const [lab08TempC, setLab08TempCState] = useState<number>(initialLab08TempC);

  const [psu, setPsuState] = useState<BenchPsuSettings>(initialPsu);
  const [funcGen, setFuncGenState] = useState<FunctionGenSettings>(initialFuncGen);

  const [voltsPerDiv, setVoltsPerDiv] = useState<number>(initialPreset.defaultVoltsPerDiv);
  const [timePerDiv, setTimePerDiv] = useState<number>(initialPreset.defaultTimePerDiv);
  const [verticalPosition, setVerticalPosition] = useState<number>(0);

  const [componentOverrides, setComponentOverrides] =
    useState<Record<string, ComponentOverride>>(initialOverrides);
  const [ch1Probe, setCh1Probe] = useState<ScopeProbeDef>(initialPreset.ch1Probe);
  const [ch2Probe, setCh2Probe] = useState<ScopeProbeDef>(initialPreset.ch2Probe);

  const activePreset = useMemo(() => getPresetById(presetId), [presetId]);
  const faultInjection = faultQuiz.active;
  const activeFaultScenario = faultQuiz.active ? faultQuiz.scenario : null;

  /** Clean base circuit (no secret fault mutated onto labels). */
  const rawPresetCircuit = useMemo(
    () => activePreset.buildCircuit(psu, funcGen, false, { lab08TempC }),
    [activePreset, psu, funcGen, lab08TempC],
  );

  /**
   * Display circuit shown on 2D/3D stage.
   * Keeps nominal component labels/color bands during active Fault Quiz so the faulty part stays hidden!
   */
  const displayCircuit = useMemo(
    () => applyComponentOverrides(rawPresetCircuit, componentOverrides, true),
    [rawPresetCircuit, componentOverrides],
  );

  /** Active electrical circuit passed into the MNA solver (omits bypassed caps + applies secret fault). */
  const activeCircuit = useMemo(() => {
    const withOverrides = applyComponentOverrides(rawPresetCircuit, componentOverrides, false);
    return applyFaultScenario(withOverrides, activeFaultScenario);
  }, [rawPresetCircuit, componentOverrides, activeFaultScenario]);

  // Pure one-time initial warmup
  const [initialWarmup] = useState(() =>
    createWarmupBundle(
      buildSolverCircuit(
        initialPreset,
        initialPsu,
        initialFuncGen,
        initialOverrides,
        initialLab08TempC,
        initialFaultState.active ? initialFaultState.scenario : null,
      ),
      initialPreset,
      initialPsu,
      initialFuncGen,
      initialPreset.defaultVoltsPerDiv,
    ),
  );

  // Refs for hot 60fps loop (zero React allocations per step)
  const circuitRef = useRef<Circuit>(activeCircuit);
  const presetRef = useRef<LabPreset>(activePreset);
  const psuRef = useRef<BenchPsuSettings>(psu);
  const funcGenRef = useRef<FunctionGenSettings>(funcGen);
  const speedRef = useRef<number>(speed);
  const voltsPerDivRef = useRef<number>(voltsPerDiv);
  const overridesRef = useRef<Record<string, ComponentOverride>>(componentOverrides);
  const lab08TempRef = useRef<number>(lab08TempC);
  const faultScenarioRef = useRef<FaultScenario | null>(activeFaultScenario);
  const ch1ProbeRef = useRef<ScopeProbeDef>(ch1Probe);
  const ch2ProbeRef = useRef<ScopeProbeDef>(ch2Probe);

  const simStateRef = useRef<SimulationState>(initialWarmup.state);
  const dsoBufferRef = useRef<DsoRingBuffer>(initialWarmup.buffer);
  const latestResultRef = useRef<SimulationResult | null>(initialWarmup.lastResult);
  const lastUiPushRef = useRef<number>(0);

  const [snapshot, setSnapshot] = useState<SimulationSnapshot>(initialWarmup.snapshot);

  useEffect(() => {
    circuitRef.current = activeCircuit;
    presetRef.current = activePreset;
    psuRef.current = psu;
    funcGenRef.current = funcGen;
    speedRef.current = speed;
    voltsPerDivRef.current = voltsPerDiv;
    overridesRef.current = componentOverrides;
    lab08TempRef.current = lab08TempC;
    faultScenarioRef.current = activeFaultScenario;
    ch1ProbeRef.current = ch1Probe;
    ch2ProbeRef.current = ch2Probe;
  }, [
    activeCircuit,
    activeFaultScenario,
    activePreset,
    ch1Probe,
    ch2Probe,
    componentOverrides,
    funcGen,
    lab08TempC,
    psu,
    speed,
    voltsPerDiv,
  ]);

  const executeSingleStep = useCallback((dt: number): SimulationResult => {
    const res = stepCircuitWithPsuLimit(
      circuitRef.current,
      simStateRef.current,
      psuRef.current,
      dt,
    );

    simStateRef.current = res.state;
    latestResultRef.current = res;

    const p1 = ch1ProbeRef.current;
    const p2 = ch2ProbeRef.current;
    const v1 = sampleProbe(res.nodeVoltages, p1.posNode, p1.negNode);
    const v2 = sampleProbe(res.nodeVoltages, p2.posNode, p2.negNode);
    pushSample(dsoBufferRef.current, res.time, v1, v2, dt);

    return res;
  }, []);

  const buildSnapshotFromResult = useCallback((res: SimulationResult): SimulationSnapshot => {
    return createSnapshot(
      circuitRef.current,
      presetRef.current,
      psuRef.current,
      funcGenRef.current,
      voltsPerDivRef.current,
      dsoBufferRef.current,
      res,
    );
  }, []);

  const prewarmSimulation = useCallback(
    (
      circuit: Circuit,
      preset: LabPreset,
      currentPsu: BenchPsuSettings,
      currentFg: FunctionGenSettings,
      currentVoltsPerDiv: number,
    ): SimulationSnapshot => {
      circuitRef.current = circuit;
      presetRef.current = preset;
      psuRef.current = currentPsu;
      funcGenRef.current = currentFg;
      voltsPerDivRef.current = currentVoltsPerDiv;
      ch1ProbeRef.current = preset.ch1Probe;
      ch2ProbeRef.current = preset.ch2Probe;

      simStateRef.current = createInitialState(circuit);
      clearRingBuffer(dsoBufferRef.current);

      const dt = computeAdaptiveDt(preset, currentFg);
      let lastRes: SimulationResult | null = null;
      for (let i = 0; i < 320; i++) {
        lastRes = executeSingleStep(dt);
      }

      return buildSnapshotFromResult(lastRes!);
    },
    [buildSnapshotFromResult, executeSingleStep],
  );

  // Main 60fps requestAnimationFrame physics loop with throttled ~16.6 Hz React state updates
  useEffect(() => {
    if (!isRunning) return;

    let rafId = 0;
    let lastFrameTs = performance.now();
    let timeAccumulator = 0;

    const tick = (now: number) => {
      const elapsedSec = Math.min(Math.max((now - lastFrameTs) / 1000, 0), 0.05);
      lastFrameTs = now;

      const preset = presetRef.current;
      const fg = funcGenRef.current;
      const dt = computeAdaptiveDt(preset, fg);

      const speedVal = speedRef.current;
      const simRate =
        preset.usesFuncGen && fg.frequency > 0
          ? (speedVal * 5.0) / fg.frequency
          : speedVal * 0.12;

      timeAccumulator += elapsedSec * simRate;

      const maxStepsPerFrame = 36;
      let stepsRun = 0;
      let lastRes = latestResultRef.current;

      while (timeAccumulator >= dt && stepsRun < maxStepsPerFrame) {
        lastRes = executeSingleStep(dt);
        timeAccumulator -= dt;
        stepsRun += 1;
      }

      if (stepsRun >= maxStepsPerFrame) {
        timeAccumulator = 0;
      }

      if (lastRes && now - lastUiPushRef.current >= 60) {
        lastUiPushRef.current = now;
        setSnapshot(buildSnapshotFromResult(lastRes));
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [buildSnapshotFromResult, executeSingleStep, isRunning]);

  const refreshIfPaused = useCallback(
    (
      nextCircuit: Circuit,
      nextPreset: LabPreset,
      nextPsu: BenchPsuSettings,
      nextFg: FunctionGenSettings,
    ) => {
      circuitRef.current = nextCircuit;
      presetRef.current = nextPreset;
      psuRef.current = nextPsu;
      funcGenRef.current = nextFg;
      if (!isRunning) {
        const dt = computeAdaptiveDt(nextPreset, nextFg);
        const res = executeSingleStep(dt);
        setSnapshot(buildSnapshotFromResult(res));
      }
    },
    [buildSnapshotFromResult, executeSingleStep, isRunning],
  );

  const selectPreset = useCallback(
    (nextPresetId: string) => {
      const nextPreset = getPresetById(nextPresetId);
      setPresetId(nextPreset.id);
      setPsuState(nextPreset.defaultPsu);
      setFuncGenState(nextPreset.defaultFuncGen);
      setFaultQuiz((prev) => ({
        ...INITIAL_FAULT_QUIZ_STATE,
        solvedCount: prev.solvedCount,
        totalQuestions: prev.totalQuestions,
      }));
      faultScenarioRef.current = null;
      setComponentOverrides({});
      overridesRef.current = {};
      setLab08TempCState(DEFAULT_LAB08_TEMP_C);
      lab08TempRef.current = DEFAULT_LAB08_TEMP_C;
      setCh1Probe(nextPreset.ch1Probe);
      setCh2Probe(nextPreset.ch2Probe);
      setVoltsPerDiv(nextPreset.defaultVoltsPerDiv);
      setTimePerDiv(nextPreset.defaultTimePerDiv);
      setVerticalPosition(0);

      const nextCircuit = nextPreset.buildCircuit(
        nextPreset.defaultPsu,
        nextPreset.defaultFuncGen,
        false,
        { lab08TempC: DEFAULT_LAB08_TEMP_C },
      );
      const nextSnap = prewarmSimulation(
        nextCircuit,
        nextPreset,
        nextPreset.defaultPsu,
        nextPreset.defaultFuncGen,
        nextPreset.defaultVoltsPerDiv,
      );
      setSnapshot(nextSnap);
    },
    [prewarmSimulation],
  );

  const toggleRun = useCallback(() => {
    setIsRunning((prev) => !prev);
  }, []);

  const singleStep = useCallback(() => {
    setIsRunning(false);
    const dt = computeAdaptiveDt(presetRef.current, funcGenRef.current);
    let res = latestResultRef.current;
    for (let i = 0; i < 4; i++) {
      res = executeSingleStep(dt);
    }
    if (res) {
      setSnapshot(buildSnapshotFromResult(res));
    }
  }, [buildSnapshotFromResult, executeSingleStep]);

  const updatePsu = useCallback(
    (patch: Partial<BenchPsuSettings>) => {
      setPsuState((prev) => {
        const next = { ...prev, ...patch };
        const nextCircuit = buildSolverCircuit(
          activePreset,
          next,
          funcGenRef.current,
          overridesRef.current,
          lab08TempRef.current,
          faultScenarioRef.current,
        );
        refreshIfPaused(nextCircuit, activePreset, next, funcGenRef.current);
        return next;
      });
    },
    [activePreset, refreshIfPaused],
  );

  const updateFuncGen = useCallback(
    (patch: Partial<FunctionGenSettings>) => {
      setFuncGenState((prev) => {
        const next = { ...prev, ...patch };
        const nextCircuit = buildSolverCircuit(
          activePreset,
          psuRef.current,
          next,
          overridesRef.current,
          lab08TempRef.current,
          faultScenarioRef.current,
        );
        refreshIfPaused(nextCircuit, activePreset, psuRef.current, next);
        return next;
      });
    },
    [activePreset, refreshIfPaused],
  );

  const setLab08TempC = useCallback(
    (nextTemp: number) => {
      const clamped = Math.min(Math.max(Number.isFinite(nextTemp) ? nextTemp : DEFAULT_LAB08_TEMP_C, 0), 100);
      setLab08TempCState(clamped);
      lab08TempRef.current = clamped;
      const nextCircuit = buildSolverCircuit(
        activePreset,
        psuRef.current,
        funcGenRef.current,
        overridesRef.current,
        clamped,
        faultScenarioRef.current,
      );
      refreshIfPaused(nextCircuit, activePreset, psuRef.current, funcGenRef.current);
    },
    [activePreset, refreshIfPaused],
  );

  // Interactive Fault Injection Quiz Mode
  const toggleFaultInjection = useCallback(
    (nextFault: boolean) => {
      setComponentOverrides({});
      overridesRef.current = {};

      if (!nextFault) {
        faultScenarioRef.current = null;
        setFaultQuiz((prev) => ({
          ...prev,
          active: false,
          scenario: null,
          pickingMode: false,
          status: 'idle',
          lastWrongComponentId: null,
        }));
        const cleanCircuit = buildSolverCircuit(
          activePreset,
          psuRef.current,
          funcGenRef.current,
          {},
          lab08TempRef.current,
          null,
        );
        const snap = prewarmSimulation(
          cleanCircuit,
          activePreset,
          psuRef.current,
          funcGenRef.current,
          voltsPerDivRef.current,
        );
        setSnapshot(snap);
        return;
      }

      const base = activePreset.buildCircuit(psuRef.current, funcGenRef.current, false, {
        lab08TempC: lab08TempRef.current,
      });
      const scenario = pickRandomFault(activePreset.id, base);
      faultScenarioRef.current = scenario;
      setFaultQuiz((prev) => ({
        ...prev,
        active: Boolean(scenario),
        scenario,
        pickingMode: false,
        status: scenario ? 'active' : 'idle',
        totalQuestions: scenario ? prev.totalQuestions + 1 : prev.totalQuestions,
        lastWrongComponentId: null,
      }));

      const faultedCircuit = applyFaultScenario(base, scenario);
      const snap = prewarmSimulation(
        faultedCircuit,
        activePreset,
        psuRef.current,
        funcGenRef.current,
        voltsPerDivRef.current,
      );
      setSnapshot(snap);
    },
    [activePreset, prewarmSimulation],
  );

  const nextRandomFault = useCallback(() => {
    setComponentOverrides({});
    overridesRef.current = {};
    const base = activePreset.buildCircuit(psuRef.current, funcGenRef.current, false, {
      lab08TempC: lab08TempRef.current,
    });
    const scenario = pickRandomFault(activePreset.id, base, faultScenarioRef.current?.id);
    faultScenarioRef.current = scenario;
    setFaultQuiz((prev) => ({
      ...prev,
      active: Boolean(scenario),
      scenario,
      pickingMode: false,
      status: scenario ? 'active' : 'idle',
      totalQuestions: scenario ? prev.totalQuestions + 1 : prev.totalQuestions,
      lastWrongComponentId: null,
    }));

    const faultedCircuit = applyFaultScenario(base, scenario);
    const snap = prewarmSimulation(
      faultedCircuit,
      activePreset,
      psuRef.current,
      funcGenRef.current,
      voltsPerDivRef.current,
    );
    setSnapshot(snap);
  }, [activePreset, prewarmSimulation]);

  const startDiagnosePick = useCallback(() => {
    setFaultQuiz((prev) =>
      prev.active && prev.status === 'active'
        ? { ...prev, pickingMode: true, lastWrongComponentId: null }
        : prev,
    );
  }, []);

  const cancelDiagnosePick = useCallback(() => {
    setFaultQuiz((prev) => ({ ...prev, pickingMode: false }));
  }, []);

  const submitDiagnosis = useCallback((componentId: string) => {
    setFaultQuiz((prev) => {
      if (!prev.active || !prev.scenario || prev.status !== 'active') return prev;
      const isCorrect = prev.scenario.componentId === componentId;
      if (isCorrect) {
        return {
          ...prev,
          pickingMode: false,
          status: 'solved',
          attempts: prev.attempts + 1,
          solvedCount: prev.solvedCount + 1,
          lastWrongComponentId: null,
        };
      }
      return {
        ...prev,
        pickingMode: false,
        attempts: prev.attempts + 1,
        lastWrongComponentId: componentId,
      };
    });
  }, []);

  const revealFaultAnswer = useCallback(() => {
    setFaultQuiz((prev) =>
      prev.active && prev.scenario
        ? { ...prev, pickingMode: false, status: 'revealed', lastWrongComponentId: null }
        : prev,
    );
  }, []);

  const updateComponentOverride = useCallback(
    (componentId: string, patch: ComponentOverride) => {
      setComponentOverrides((prev) => {
        const next: Record<string, ComponentOverride> = {
          ...prev,
          [componentId]: {
            ...prev[componentId],
            ...patch,
          },
        };
        overridesRef.current = next;
        const nextCircuit = buildSolverCircuit(
          activePreset,
          psuRef.current,
          funcGenRef.current,
          next,
          lab08TempRef.current,
          faultScenarioRef.current,
        );
        refreshIfPaused(nextCircuit, activePreset, psuRef.current, funcGenRef.current);
        return next;
      });
    },
    [activePreset, refreshIfPaused],
  );

  const resetComponentOverride = useCallback(
    (componentId: string) => {
      setComponentOverrides((prev) => {
        if (!(componentId in prev)) return prev;
        const next = { ...prev };
        delete next[componentId];
        overridesRef.current = next;
        const nextCircuit = buildSolverCircuit(
          activePreset,
          psuRef.current,
          funcGenRef.current,
          next,
          lab08TempRef.current,
          faultScenarioRef.current,
        );
        refreshIfPaused(nextCircuit, activePreset, psuRef.current, funcGenRef.current);
        return next;
      });
    },
    [activePreset, refreshIfPaused],
  );

  const assignProbe = useCallback(
    (channel: 'ch1' | 'ch2', probe: ScopeProbeDef) => {
      if (channel === 'ch1') {
        setCh1Probe(probe);
        ch1ProbeRef.current = probe;
      } else {
        setCh2Probe(probe);
        ch2ProbeRef.current = probe;
      }
      if (!isRunning && latestResultRef.current) {
        setSnapshot(buildSnapshotFromResult(latestResultRef.current));
      }
    },
    [buildSnapshotFromResult, isRunning],
  );

  const resetProbes = useCallback(() => {
    setCh1Probe(activePreset.ch1Probe);
    setCh2Probe(activePreset.ch2Probe);
    ch1ProbeRef.current = activePreset.ch1Probe;
    ch2ProbeRef.current = activePreset.ch2Probe;
  }, [activePreset]);

  const setWaveform = useCallback(
    (waveform: AcWaveform) => {
      updateFuncGen({ waveform });
    },
    [updateFuncGen],
  );

  const shareLabLink = useCallback(async (): Promise<string> => {
    const payload = {
      presetId,
      psu,
      funcGen,
      componentOverrides,
      viewMode,
      lab08TempC,
      faultInjection,
    };
    const hash = encodeLabStateToHash(payload);
    const url = buildShareUrl(payload);
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', hash);
    }
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      }
    } catch {
      // Clipboard may be unavailable in non-HTTPS contexts; URL hash is still updated
    }
    return url;
  }, [componentOverrides, faultInjection, funcGen, lab08TempC, presetId, psu, viewMode]);

  return {
    presets: STARTER_LAB_PRESETS,
    activePreset,
    activeCircuit,
    displayCircuit,
    componentOverrides,
    updateComponentOverride,
    resetComponentOverride,
    ch1Probe,
    ch2Probe,
    assignProbe,
    resetProbes,
    viewMode,
    setViewMode,
    isRunning,
    toggleRun,
    singleStep,
    speed,
    setSpeed,
    faultInjection,
    faultQuiz,
    toggleFaultInjection,
    startDiagnosePick,
    cancelDiagnosePick,
    submitDiagnosis,
    revealFaultAnswer,
    nextRandomFault,
    lab08TempC,
    setLab08TempC,
    psu,
    updatePsu,
    funcGen,
    updateFuncGen,
    setWaveform,
    voltsPerDiv,
    setVoltsPerDiv,
    timePerDiv,
    setTimePerDiv,
    verticalPosition,
    setVerticalPosition,
    dsoBufferRef,
    latestResultRef,
    snapshot,
    selectPreset,
    shareLabLink,
  };
}
