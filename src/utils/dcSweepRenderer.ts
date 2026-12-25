import { runDcSweep } from '../engine/dcSweep';
import {
  DEFAULT_BJT_BETA,
  DEFAULT_BJT_BETA_R,
  DEFAULT_BJT_IS,
  DEFAULT_BJT_MAX_POWER,
  DEFAULT_BJT_VAF,
  DEFAULT_BJT_VT,
  DEFAULT_NMOS_KP,
  DEFAULT_NMOS_LAMBDA,
  DEFAULT_NMOS_MAX_POWER,
  DEFAULT_NMOS_VTH,
} from '../engine/models';
import { compileNetlist } from '../engine/mnaSolver';
import type {
  Circuit,
  CircuitComponent,
  NmosComponent,
  NpnBjtComponent,
  SimulationResult,
} from '../engine/types';
import type { ScopeProbeDef } from '../data/starterCircuits';

export type DcPlotMode = 'output_iv' | 'transfer';

export interface DcCurvePoint {
  x: number;
  y: number;
  sweepValue: number;
  region?: string;
}

export interface DcCurveSeries {
  label: string;
  shortLabel: string;
  color: string;
  glow: string;
  points: DcCurvePoint[];
}

export interface DcQPoint {
  x: number;
  y: number;
  label: string;
  region?: string;
}

export interface DcQAxisHint {
  xKey: 'vce' | 'vds' | 'vgs' | 'vb' | 'vin';
  yKey: 'ic_ma' | 'id_ma' | 'vc' | 'vout' | 'i_ma';
  sourceId?: string;
  nodeId?: string;
}

export interface DcPlotData {
  ok: boolean;
  status: 'ok' | 'no_circuit' | 'no_ground' | 'no_source' | 'error';
  message: string;
  mode: DcPlotMode;
  supportsModeToggle: boolean;
  deviceKind: 'bjt' | 'nmos' | 'diode' | 'generic';
  targetComponentId?: string;
  title: string;
  xLabel: string;
  xUnit: string;
  yLabel: string;
  yUnit: string;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  series: DcCurveSeries[];
  qPoint: DcQPoint | null;
  vthMarker?: number | null;
  qAxisHint?: DcQAxisHint;
}

export interface DcCursorSample {
  x: number;
  y: number;
  xUnit: string;
  yUnit: string;
  seriesLabel: string;
  color: string;
  region?: string;
}

export interface DcRenderOptions {
  cursorPoint?: DcCursorSample | null;
  liveQPoint?: DcQPoint | null;
}

export const DC_PLOT_PADDING = {
  left: 42,
  right: 14,
  top: 22,
  bottom: 20,
} as const;

const CURVE_PALETTE: readonly { color: string; glow: string }[] = [
  { color: '#F59E0B', glow: 'rgba(245, 158, 11, 0.52)' }, // amber
  { color: '#22D3EE', glow: 'rgba(34, 211, 238, 0.52)' }, // cyan
  { color: '#34D399', glow: 'rgba(52, 211, 153, 0.52)' }, // emerald
  { color: '#A78BFA', glow: 'rgba(167, 139, 250, 0.52)' }, // violet
];

function finiteOrZero(val: number | undefined): number {
  return val !== undefined && Number.isFinite(val) ? val : 0;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(Math.max(val, min), max);
}

function formatAxisTick(value: number, span: number): string {
  if (!Number.isFinite(value)) return '0';
  const abs = Math.abs(value);
  if (abs < 1e-6) return '0';
  const sign = value < 0 ? '−' : '';
  if (span >= 40) return `${sign}${Math.round(abs)}`;
  if (span >= 4) return `${sign}${abs.toFixed(1)}`;
  if (span >= 0.4) return `${sign}${abs.toFixed(2)}`;
  return `${sign}${abs.toFixed(3)}`;
}

function formatSignedNum(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return (0).toFixed(decimals);
  if (Math.abs(value) < Math.pow(10, -decimals) / 2) return (0).toFixed(decimals);
  return value < 0 ? `−${Math.abs(value).toFixed(decimals)}` : value.toFixed(decimals);
}

function computeNiceUpperBound(maxVal: number, fallback = 10): number {
  if (!Number.isFinite(maxVal) || maxVal <= 1e-9) return fallback;
  const target = maxVal * 1.12;
  const pow = Math.pow(10, Math.floor(Math.log10(target)));
  const norm = target / pow;
  let nice = 10;
  if (norm <= 1.2) nice = 1.2;
  else if (norm <= 1.5) nice = 1.5;
  else if (norm <= 2) nice = 2;
  else if (norm <= 2.5) nice = 2.5;
  else if (norm <= 3) nice = 3;
  else if (norm <= 4) nice = 4;
  else if (norm <= 5) nice = 5;
  else if (norm <= 6) nice = 6;
  else if (norm <= 8) nice = 8;
  return nice * pow;
}

function computeRange(
  series: readonly DcCurveSeries[],
  qPoint: DcQPoint | null,
  xForceZeroMin = true,
  yForceZeroMin = true,
): { xMin: number; xMax: number; yMin: number; yMax: number } {
  let rawXMin = Infinity;
  let rawXMax = -Infinity;
  let rawYMin = Infinity;
  let rawYMax = -Infinity;

  for (const s of series) {
    for (const p of s.points) {
      if (Number.isFinite(p.x)) {
        if (p.x < rawXMin) rawXMin = p.x;
        if (p.x > rawXMax) rawXMax = p.x;
      }
      if (Number.isFinite(p.y)) {
        if (p.y < rawYMin) rawYMin = p.y;
        if (p.y > rawYMax) rawYMax = p.y;
      }
    }
  }

  if (qPoint && Number.isFinite(qPoint.x) && Number.isFinite(qPoint.y)) {
    if (qPoint.x < rawXMin) rawXMin = qPoint.x;
    if (qPoint.x > rawXMax) rawXMax = qPoint.x;
    if (qPoint.y < rawYMin) rawYMin = qPoint.y;
    if (qPoint.y > rawYMax) rawYMax = qPoint.y;
  }

  if (!Number.isFinite(rawXMin) || !Number.isFinite(rawXMax)) {
    return { xMin: 0, xMax: 10, yMin: 0, yMax: 10 };
  }

  const xMin = xForceZeroMin ? Math.min(0, rawXMin) : rawXMin;
  let xMax = rawXMax;
  if (xMax <= xMin + 1e-6) xMax = xMin + 10;

  let yMin = yForceZeroMin ? Math.min(0, rawYMin) : rawYMin;
  let yMax = rawYMax;
  if (yMin >= 0) {
    yMin = 0;
    yMax = computeNiceUpperBound(rawYMax, 10);
  } else {
    const pad = Math.max((rawYMax - rawYMin) * 0.12, 0.5);
    yMin = rawYMin - pad;
    yMax = rawYMax + pad;
  }
  if (yMax <= yMin + 1e-6) yMax = yMin + 10;

  return { xMin, xMax, yMin, yMax };
}

function emptyPlot(
  status: DcPlotData['status'],
  message: string,
  mode: DcPlotMode = 'output_iv',
): DcPlotData {
  return {
    ok: false,
    status,
    message,
    mode,
    supportsModeToggle: false,
    deviceKind: 'generic',
    title: 'DC Sweep',
    xLabel: 'V_in',
    xUnit: 'V',
    yLabel: 'V_out',
    yUnit: 'V',
    xMin: 0,
    xMax: 10,
    yMin: 0,
    yMax: 10,
    series: [],
    qPoint: null,
  };
}

function findMaxDcVoltage(circuit: Circuit): number {
  let maxV = 0;
  for (const c of circuit.components) {
    if (c.type === 'dc_source' && c.enabled !== false && Number.isFinite(c.voltage)) {
      maxV = Math.max(maxV, Math.abs(c.voltage));
    }
  }
  return maxV;
}

function findPrimaryDcSource(circuit: Circuit): CircuitComponent | null {
  return (
    circuit.components.find((c) => c.type === 'dc_source' && c.id === 'V_PSU') ??
    circuit.components.find((c) => c.type === 'dc_source' && c.enabled !== false) ??
    circuit.components.find((c) => c.type === 'dc_source') ??
    null
  );
}

function findDirectDcSourceForNet(
  circuit: Circuit,
  targetNodeId: string,
): Extract<CircuitComponent, { type: 'dc_source' }> | null {
  const netlist = compileNetlist(circuit);
  const targetNet = netlist.nodeToNet.get(targetNodeId);
  if (!targetNet) return null;

  // BFS through resistive elements (skipping capacitors, inductors, transistors, diodes)
  const visited = new Set<string>([targetNet]);
  const queue: string[] = [targetNet];

  while (queue.length > 0) {
    const net = queue.shift()!;
    for (const c of circuit.components) {
      if (c.type === 'dc_source' && c.enabled !== false) {
        const posNet = netlist.nodeToNet.get(c.terminals.pos);
        if (posNet === net) {
          return c;
        }
      } else if (c.type === 'resistor') {
        const na = netlist.nodeToNet.get(c.terminals.a);
        const nb = netlist.nodeToNet.get(c.terminals.b);
        if (na === net && nb && nb !== 'GND' && !visited.has(nb)) {
          visited.add(nb);
          queue.push(nb);
        } else if (nb === net && na && na !== 'GND' && !visited.has(na)) {
          visited.add(na);
          queue.push(na);
        }
      } else if (c.type === 'switch' && c.closed) {
        const na = netlist.nodeToNet.get(c.terminals.a);
        const nb = netlist.nodeToNet.get(c.terminals.b);
        if (na === net && nb && nb !== 'GND' && !visited.has(nb)) {
          visited.add(nb);
          queue.push(nb);
        } else if (nb === net && na && na !== 'GND' && !visited.has(na)) {
          visited.add(na);
          queue.push(na);
        }
      }
    }
  }

  return null;
}

function buildBjtOutputPlot(
  circuit: Circuit,
  q: NpnBjtComponent,
  liveResult: SimulationResult | null,
): DcPlotData {
  const maxDcV = findMaxDcVoltage(circuit);
  const vceMax = Math.round(clamp(maxDcV || 12, 5, 24));

  const qRo = liveResult?.components[q.id];
  const liveIb = qRo?.ib !== undefined && Number.isFinite(qRo.ib) ? qRo.ib : 0;
  let ibLevels: number[];
  if (liveIb >= 2e-6 && liveIb <= 200e-6) {
    const baseStep = Math.max(2, Math.round((liveIb * 1e6) / 2));
    ibLevels = [
      Math.max(2, Math.round(liveIb * 1e6 - baseStep)) * 1e-6,
      Math.max(4, Math.round(liveIb * 1e6)) * 1e-6,
      Math.max(6, Math.round(liveIb * 1e6 + baseStep)) * 1e-6,
      Math.max(8, Math.round(liveIb * 1e6 + baseStep * 2)) * 1e-6,
    ];
  } else {
    ibLevels = [10e-6, 20e-6, 30e-6, 40e-6];
  }

  const rBaseChar = 100000;
  const vbbLevels = ibLevels.map((ib) => 0.7 + ib * rBaseChar);

  const charCircuit: Circuit = {
    id: `${q.id}-char`,
    name: `${q.id} Characterization`,
    components: [
      { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
      { id: 'VCE_SWEEP', type: 'dc_source', terminals: { pos: 'vc', neg: 'gnd' }, voltage: 5 },
      { id: 'VBB_STEP', type: 'dc_source', terminals: { pos: 'vbb', neg: 'gnd' }, voltage: 2 },
      {
        id: 'RB_CHAR',
        type: 'resistor',
        terminals: { a: 'vbb', b: 'vb' },
        resistance: rBaseChar,
        ratedPower: 10,
      },
      {
        id: q.id,
        type: 'npn_bjt',
        label: q.label ?? q.id,
        terminals: { collector: 'vc', base: 'vb', emitter: 'gnd' },
        beta: q.beta ?? DEFAULT_BJT_BETA,
        betaR: q.betaR ?? DEFAULT_BJT_BETA_R,
        is: q.is ?? DEFAULT_BJT_IS,
        vt: q.vt ?? DEFAULT_BJT_VT,
        vaf: q.vaf ?? DEFAULT_BJT_VAF,
        maxPower: q.maxPower ?? DEFAULT_BJT_MAX_POWER,
      },
    ],
  };

  const sweep = runDcSweep(charCircuit, {
    sourceId: 'VCE_SWEEP',
    startV: 0,
    stopV: vceMax,
    steps: 45,
    secondary: {
      sourceId: 'VBB_STEP',
      values: vbbLevels,
      label: 'V_BB',
    },
  });

  if (!sweep.ok) {
    return emptyPlot('error', sweep.message, 'output_iv');
  }

  const series: DcCurveSeries[] = sweep.series.map((s, idx) => {
    const pal = CURVE_PALETTE[idx % CURVE_PALETTE.length];
    const ibUa = Math.round(ibLevels[idx] * 1e6);
    return {
      label: `I_B ≈ ${ibUa} µA`,
      shortLabel: `${ibUa}µA`,
      color: pal.color,
      glow: pal.glow,
      points: s.points.map((pt) => {
        const ro = pt.bjtReadouts[q.id];
        return {
          x: pt.sweepValue,
          y: Math.max(0, finiteOrZero(ro?.ic) * 1000),
          sweepValue: pt.sweepValue,
          region: ro?.region,
        };
      }),
    };
  });

  const qPoint: DcQPoint | null =
    qRo && qRo.vce !== undefined && qRo.ic !== undefined
      ? {
          x: qRo.vce,
          y: qRo.ic * 1000,
          label: `Q: (${formatSignedNum(qRo.vce, 2)} V, ${formatSignedNum(qRo.ic * 1000, 2)} mA)`,
          region: qRo.bjtRegion,
        }
      : null;

  const range = computeRange(series, qPoint, true, true);

  return {
    ok: true,
    status: 'ok',
    message: 'OK',
    mode: 'output_iv',
    supportsModeToggle: true,
    deviceKind: 'bjt',
    targetComponentId: q.id,
    title: `${q.id} I_C vs V_CE`,
    xLabel: 'V_CE',
    xUnit: 'V',
    yLabel: 'I_C',
    yUnit: 'mA',
    ...range,
    series,
    qPoint,
    qAxisHint: { xKey: 'vce', yKey: 'ic_ma' },
  };
}

function buildBjtTransferPlot(
  circuit: Circuit,
  q: NpnBjtComponent,
  liveResult: SimulationResult | null,
): DcPlotData {
  const maxDcV = findMaxDcVoltage(circuit);
  const vccMax = Math.round(clamp(maxDcV || 12, 5, 24));
  const netlist = compileNetlist(circuit);
  const baseNet = netlist.nodeToNet.get(q.terminals.base);

  // Detect AC-coupled base (coupling capacitor connected to base node)
  const hasCouplingCap = circuit.components.some((c) => {
    if (c.type !== 'capacitor') return false;
    const na = netlist.nodeToNet.get(c.terminals.a);
    const nb = netlist.nodeToNet.get(c.terminals.b);
    return na === baseNet || nb === baseNet;
  });

  const directDc = !hasCouplingCap
    ? findDirectDcSourceForNet(circuit, q.terminals.base)
    : null;
  const qRo = liveResult?.components[q.id];
  const vcLive = finiteOrZero(liveResult?.nodeVoltages[q.terminals.collector]);
  const vbLive = finiteOrZero(liveResult?.nodeVoltages[q.terminals.base]);

  let sweepSourceId = 'V_B_SWEEP';
  let sweepCircuit: Circuit;
  let startV = 0;
  let stopV = 5;
  let xLabel = 'V_in';
  let qPoint: DcQPoint | null = null;
  let qAxisHint: DcQAxisHint;

  if (directDc && directDc.id !== 'V_PSU') {
    sweepSourceId = directDc.id;
    sweepCircuit = circuit;
    stopV = Math.max(5, Math.abs(directDc.voltage));
    xLabel = directDc.id;
    const vSrcLive = finiteOrZero(liveResult?.nodeVoltages[directDc.terminals.pos]);
    qPoint = {
      x: vSrcLive,
      y: vcLive,
      label: `Q: (${formatSignedNum(vSrcLive, 2)} V, ${formatSignedNum(vcLive, 2)} V)`,
      region: qRo?.bjtRegion,
    };
    qAxisHint = {
      xKey: 'vin',
      yKey: 'vc',
      sourceId: directDc.id,
      nodeId: q.terminals.collector,
    };
  } else {
    // Replace divider resistors tied to base with a swept DC base bias source
    const filtered = circuit.components.filter((c) => {
      if (c.type === 'resistor') {
        const na = netlist.nodeToNet.get(c.terminals.a);
        const nb = netlist.nodeToNet.get(c.terminals.b);
        if (na === baseNet || nb === baseNet) return false;
      }
      return true;
    });
    filtered.push({
      id: 'V_B_SWEEP',
      type: 'dc_source',
      terminals: { pos: q.terminals.base, neg: q.terminals.emitter === 'gnd' ? 'gnd' : 'gnd' },
      voltage: vbLive || 1.5,
      enabled: true,
    });
    sweepCircuit = { ...circuit, components: filtered };
    startV = 0;
    stopV = Number(Math.min(4.0, Math.max(3.0, vccMax * 0.45)).toFixed(1));
    xLabel = 'V_B';
    qPoint = {
      x: vbLive,
      y: vcLive,
      label: `Q: (${formatSignedNum(vbLive, 2)} V, ${formatSignedNum(vcLive, 2)} V)`,
      region: qRo?.bjtRegion,
    };
    qAxisHint = {
      xKey: 'vb',
      yKey: 'vc',
      nodeId: q.terminals.collector,
    };
  }

  const sweep = runDcSweep(sweepCircuit, {
    sourceId: sweepSourceId,
    startV,
    stopV,
    steps: 51,
  });

  if (!sweep.ok) {
    return emptyPlot('error', sweep.message, 'transfer');
  }

  const pal = CURVE_PALETTE[1];
  const series: DcCurveSeries[] = [
    {
      label: `V_C vs ${xLabel}`,
      shortLabel: 'V_C',
      color: pal.color,
      glow: pal.glow,
      points: sweep.points.map((pt) => ({
        x: pt.sweepValue,
        y: finiteOrZero(pt.nodeVoltages[q.terminals.collector]),
        sweepValue: pt.sweepValue,
        region: pt.bjtReadouts[q.id]?.region,
      })),
    },
  ];

  const range = computeRange(series, qPoint, true, true);

  return {
    ok: true,
    status: 'ok',
    message: 'OK',
    mode: 'transfer',
    supportsModeToggle: true,
    deviceKind: 'bjt',
    targetComponentId: q.id,
    title: `${q.id} Transfer (V_C vs ${xLabel})`,
    xLabel,
    xUnit: 'V',
    yLabel: 'V_C',
    yUnit: 'V',
    ...range,
    series,
    qPoint,
    qAxisHint,
  };
}

function buildNmosOutputPlot(
  circuit: Circuit,
  m: NmosComponent,
  liveResult: SimulationResult | null,
): DcPlotData {
  const maxDcV = findMaxDcVoltage(circuit);
  const vdsMax = Math.round(clamp(maxDcV || 12, 5, 24));
  const vth = m.vth ?? DEFAULT_NMOS_VTH;
  const kp = m.kp ?? DEFAULT_NMOS_KP;
  const lambda = m.lambda ?? DEFAULT_NMOS_LAMBDA;
  const mRo = liveResult?.components[m.id];
  const liveVgs = finiteOrZero(mRo?.vgs);

  const topVgs = liveVgs > vth + 2.05 ? Math.min(liveVgs, vth + 3.5) : vth + 2.0;
  const vgsLevels = [
    Number((vth + 0.5).toFixed(2)),
    Number((vth + 1.0).toFixed(2)),
    Number((vth + 1.5).toFixed(2)),
    Number(topVgs.toFixed(2)),
  ];

  const charCircuit: Circuit = {
    id: `${m.id}-char`,
    name: `${m.id} Characterization`,
    components: [
      { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
      { id: 'VDS_SWEEP', type: 'dc_source', terminals: { pos: 'vd', neg: 'gnd' }, voltage: 5 },
      { id: 'VGS_STEP', type: 'dc_source', terminals: { pos: 'vg', neg: 'gnd' }, voltage: 3 },
      {
        id: m.id,
        type: 'nmos',
        label: m.label ?? m.id,
        terminals: { drain: 'vd', gate: 'vg', source: 'gnd' },
        vth,
        kp,
        lambda,
        maxPower: m.maxPower ?? DEFAULT_NMOS_MAX_POWER,
      },
    ],
  };

  const sweep = runDcSweep(charCircuit, {
    sourceId: 'VDS_SWEEP',
    startV: 0,
    stopV: vdsMax,
    steps: 45,
    secondary: {
      sourceId: 'VGS_STEP',
      values: vgsLevels,
      label: 'V_GS',
    },
  });

  if (!sweep.ok) {
    return emptyPlot('error', sweep.message, 'output_iv');
  }

  const series: DcCurveSeries[] = sweep.series.map((s, idx) => {
    const pal = CURVE_PALETTE[idx % CURVE_PALETTE.length];
    const vgsVal = vgsLevels[idx];
    return {
      label: `V_GS = ${vgsVal.toFixed(1)} V`,
      shortLabel: `${vgsVal.toFixed(1)}V`,
      color: pal.color,
      glow: pal.glow,
      points: s.points.map((pt) => {
        const ro = pt.mosfetReadouts[m.id];
        return {
          x: pt.sweepValue,
          y: Math.max(0, finiteOrZero(ro?.id) * 1000),
          sweepValue: pt.sweepValue,
          region: ro?.region,
        };
      }),
    };
  });

  const qPoint: DcQPoint | null =
    mRo && mRo.vds !== undefined && mRo.id !== undefined
      ? {
          x: mRo.vds,
          y: mRo.id * 1000,
          label: `Q: (${formatSignedNum(mRo.vds, 2)} V, ${formatSignedNum(mRo.id * 1000, 2)} mA)`,
          region: mRo.mosfetRegion,
        }
      : null;

  const range = computeRange(series, qPoint, true, true);

  return {
    ok: true,
    status: 'ok',
    message: 'OK',
    mode: 'output_iv',
    supportsModeToggle: true,
    deviceKind: 'nmos',
    targetComponentId: m.id,
    title: `${m.id} I_D vs V_DS`,
    xLabel: 'V_DS',
    xUnit: 'V',
    yLabel: 'I_D',
    yUnit: 'mA',
    ...range,
    series,
    qPoint,
    qAxisHint: { xKey: 'vds', yKey: 'id_ma' },
  };
}

function buildNmosTransferPlot(
  circuit: Circuit,
  m: NmosComponent,
  liveResult: SimulationResult | null,
): DcPlotData {
  const vth = m.vth ?? DEFAULT_NMOS_VTH;
  const kp = m.kp ?? DEFAULT_NMOS_KP;
  const lambda = m.lambda ?? DEFAULT_NMOS_LAMBDA;
  const mRo = liveResult?.components[m.id];
  const stopV = Number(Math.max(5, vth + 3).toFixed(1));

  const gateSrc = findDirectDcSourceForNet(circuit, m.terminals.gate);
  const useActualCircuit = gateSrc !== null && gateSrc.id !== 'V_PSU';

  const sweepCircuit: Circuit = useActualCircuit
    ? circuit
    : {
        id: `${m.id}-xfer`,
        name: `${m.id} Transfer`,
        components: [
          { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
          {
            id: 'VDS_FIX',
            type: 'dc_source',
            terminals: { pos: 'vd', neg: 'gnd' },
            voltage: Math.max(5, finiteOrZero(mRo?.vds)),
          },
          { id: 'VGS_SWEEP', type: 'dc_source', terminals: { pos: 'vg', neg: 'gnd' }, voltage: 3 },
          {
            id: m.id,
            type: 'nmos',
            label: m.label ?? m.id,
            terminals: { drain: 'vd', gate: 'vg', source: 'gnd' },
            vth,
            kp,
            lambda,
            maxPower: m.maxPower ?? DEFAULT_NMOS_MAX_POWER,
          },
        ],
      };

  const sweepSourceId = useActualCircuit ? gateSrc!.id : 'VGS_SWEEP';
  const sweep = runDcSweep(sweepCircuit, {
    sourceId: sweepSourceId,
    startV: 0,
    stopV,
    steps: 51,
  });

  if (!sweep.ok) {
    return emptyPlot('error', sweep.message, 'transfer');
  }

  const pal = CURVE_PALETTE[1];
  const series: DcCurveSeries[] = [
    {
      label: useActualCircuit ? `I_D vs ${gateSrc!.id}` : `I_D vs V_GS`,
      shortLabel: 'I_D',
      color: pal.color,
      glow: pal.glow,
      points: sweep.points.map((pt) => {
        const ro = pt.mosfetReadouts[m.id];
        return {
          x: pt.sweepValue,
          y: Math.max(0, finiteOrZero(ro?.id) * 1000),
          sweepValue: pt.sweepValue,
          region: ro?.region,
        };
      }),
    },
  ];

  const qPoint: DcQPoint | null =
    mRo && mRo.vgs !== undefined && mRo.id !== undefined
      ? {
          x: mRo.vgs,
          y: mRo.id * 1000,
          label: `Q: (${formatSignedNum(mRo.vgs, 2)} V, ${formatSignedNum(mRo.id * 1000, 2)} mA)`,
          region: mRo.mosfetRegion,
        }
      : null;

  const range = computeRange(series, qPoint, true, true);

  return {
    ok: true,
    status: 'ok',
    message: 'OK',
    mode: 'transfer',
    supportsModeToggle: true,
    deviceKind: 'nmos',
    targetComponentId: m.id,
    title: `${m.id} Transfer (I_D vs V_GS)`,
    xLabel: 'V_GS',
    xUnit: 'V',
    yLabel: 'I_D',
    yUnit: 'mA',
    ...range,
    series,
    qPoint,
    vthMarker: vth,
    qAxisHint: { xKey: 'vgs', yKey: 'id_ma' },
  };
}

function buildDiodePlot(
  circuit: Circuit,
  device: CircuitComponent,
  src: Extract<CircuitComponent, { type: 'dc_source' }>,
  liveResult: SimulationResult | null,
  ch2Probe: ScopeProbeDef,
  mode: DcPlotMode,
): DcPlotData {
  const stopV = Number(Math.max(12, Math.abs(src.voltage) * 1.25).toFixed(1));
  const sweep = runDcSweep(circuit, {
    sourceId: src.id,
    startV: 0,
    stopV,
    steps: 51,
  });

  if (!sweep.ok) {
    return emptyPlot('error', sweep.message, mode);
  }

  const pal = mode === 'output_iv' ? CURVE_PALETTE[0] : CURVE_PALETTE[1];
  const vSrcLive = finiteOrZero(liveResult?.components[src.id]?.voltageDrop);
  const devRo = liveResult?.components[device.id];

  if (mode === 'output_iv') {
    const iLiveMa = Math.abs(finiteOrZero(devRo?.current)) * 1000;
    const series: DcCurveSeries[] = [
      {
        label: `|I_${device.id}| vs ${src.id}`,
        shortLabel: device.id,
        color: pal.color,
        glow: pal.glow,
        points: sweep.points.map((pt) => ({
          x: pt.sweepValue,
          y: Math.abs(finiteOrZero(pt.branchCurrents[device.id])) * 1000,
          sweepValue: pt.sweepValue,
        })),
      },
    ];
    const qPoint: DcQPoint | null = liveResult
      ? {
          x: Math.abs(vSrcLive),
          y: iLiveMa,
          label: `Q: (${formatSignedNum(Math.abs(vSrcLive), 2)} V, ${formatSignedNum(iLiveMa, 2)} mA)`,
        }
      : null;
    const range = computeRange(series, qPoint, true, true);
    return {
      ok: true,
      status: 'ok',
      message: 'OK',
      mode: 'output_iv',
      supportsModeToggle: true,
      deviceKind: 'diode',
      targetComponentId: device.id,
      title: `${device.id} I–V (${src.id} Sweep)`,
      xLabel: src.id,
      xUnit: 'V',
      yLabel: `I_${device.id}`,
      yUnit: 'mA',
      ...range,
      series,
      qPoint,
      qAxisHint: { xKey: 'vin', yKey: 'i_ma', sourceId: src.id, nodeId: device.id },
    };
  }

  const vOutLive =
    finiteOrZero(liveResult?.nodeVoltages[ch2Probe.posNode]) -
    (ch2Probe.negNode ? finiteOrZero(liveResult?.nodeVoltages[ch2Probe.negNode]) : 0);
  const series: DcCurveSeries[] = [
    {
      label: `V_out vs ${src.id}`,
      shortLabel: 'V_out',
      color: pal.color,
      glow: pal.glow,
      points: sweep.points.map((pt) => {
        const vp = finiteOrZero(pt.nodeVoltages[ch2Probe.posNode]);
        const vn = ch2Probe.negNode ? finiteOrZero(pt.nodeVoltages[ch2Probe.negNode]) : 0;
        return {
          x: pt.sweepValue,
          y: vp - vn,
          sweepValue: pt.sweepValue,
        };
      }),
    },
  ];
  const qPoint: DcQPoint | null = liveResult
    ? {
        x: Math.abs(vSrcLive),
        y: vOutLive,
        label: `Q: (${formatSignedNum(Math.abs(vSrcLive), 2)} V, ${formatSignedNum(vOutLive, 2)} V)`,
      }
    : null;
  const range = computeRange(series, qPoint, true, true);
  return {
    ok: true,
    status: 'ok',
    message: 'OK',
    mode: 'transfer',
    supportsModeToggle: true,
    deviceKind: 'diode',
    targetComponentId: device.id,
    title: `Transfer (V_out vs ${src.id})`,
    xLabel: src.id,
    xUnit: 'V',
    yLabel: 'V_out',
    yUnit: 'V',
    ...range,
    series,
    qPoint,
    qAxisHint: { xKey: 'vin', yKey: 'vout', sourceId: src.id, nodeId: ch2Probe.posNode },
  };
}

function buildGenericTransferPlot(
  circuit: Circuit,
  liveResult: SimulationResult | null,
  ch2Probe: ScopeProbeDef,
): DcPlotData {
  const hasOpAmp = circuit.components.some((c) => c.type === 'opamp');
  const acSrc = circuit.components.find((c) => c.type === 'ac_source');
  const dcSrc = findPrimaryDcSource(circuit);

  let sweepSource: CircuitComponent | null = null;
  let startV = 0;
  let stopV = 12;

  if (hasOpAmp && acSrc && acSrc.type === 'ac_source') {
    sweepSource = acSrc;
    startV = -4;
    stopV = 4;
  } else if (dcSrc && dcSrc.type === 'dc_source') {
    sweepSource = dcSrc;
    startV = 0;
    stopV = Number(Math.max(12, Math.abs(dcSrc.voltage) * 1.2).toFixed(1));
  } else if (acSrc && acSrc.type === 'ac_source') {
    sweepSource = acSrc;
    const span = Math.max(5, Math.abs(acSrc.amplitude));
    startV = -span;
    stopV = span;
  }

  if (!sweepSource) {
    return emptyPlot(
      'no_source',
      'Add a Ground reference and a DC or AC voltage source to run a DC Sweep.',
      'transfer',
    );
  }

  const sweep = runDcSweep(circuit, {
    sourceId: sweepSource.id,
    startV,
    stopV,
    steps: 51,
  });

  if (!sweep.ok) {
    return emptyPlot('error', sweep.message, 'transfer');
  }

  const pal = CURVE_PALETTE[1];
  const series: DcCurveSeries[] = [
    {
      label: `${ch2Probe.label} vs ${sweepSource.id}`,
      shortLabel: 'V_out',
      color: pal.color,
      glow: pal.glow,
      points: sweep.points.map((pt) => {
        const vp = finiteOrZero(pt.nodeVoltages[ch2Probe.posNode]);
        const vn = ch2Probe.negNode ? finiteOrZero(pt.nodeVoltages[ch2Probe.negNode]) : 0;
        return {
          x: pt.sweepValue,
          y: vp - vn,
          sweepValue: pt.sweepValue,
        };
      }),
    },
  ];

  const vOutLive = liveResult
    ? finiteOrZero(liveResult.nodeVoltages[ch2Probe.posNode]) -
      (ch2Probe.negNode ? finiteOrZero(liveResult.nodeVoltages[ch2Probe.negNode]) : 0)
    : 0;
  const xLive = liveResult
    ? sweepSource.type === 'dc_source'
      ? sweepSource.enabled === false
        ? 0
        : sweepSource.voltage
      : finiteOrZero(liveResult.nodeVoltages[sweepSource.terminals.pos])
    : 0;

  const qPoint: DcQPoint | null = liveResult
    ? {
        x: xLive,
        y: vOutLive,
        label: `Q: (${formatSignedNum(xLive, 2)} V, ${formatSignedNum(vOutLive, 2)} V)`,
      }
    : null;

  const range = computeRange(series, qPoint, startV >= 0, false);

  return {
    ok: true,
    status: 'ok',
    message: 'OK',
    mode: 'transfer',
    supportsModeToggle: false,
    deviceKind: 'generic',
    title: `DC Transfer (V_out vs ${sweepSource.id})`,
    xLabel: sweepSource.id,
    xUnit: 'V',
    yLabel: 'V_out',
    yUnit: 'V',
    ...range,
    series,
    qPoint,
    qAxisHint: {
      xKey: 'vin',
      yKey: 'vout',
      sourceId: sweepSource.id,
      nodeId: ch2Probe.posNode,
    },
  };
}

/**
 * Auto-selects and executes the appropriate DC Sweep / I–V curve family for any circuit.
 * Strictly invoked outside the 60fps transient requestAnimationFrame loop.
 */
export function computeDcPlotData(
  circuit: Circuit | null | undefined,
  liveResult: SimulationResult | null,
  _ch1Probe: ScopeProbeDef,
  ch2Probe: ScopeProbeDef,
  preferredMode: DcPlotMode = 'output_iv',
): DcPlotData {
  if (!circuit || circuit.components.length === 0) {
    return emptyPlot('no_circuit', 'Place components with a Ground and DC source to trace I–V curves.');
  }

  const netlist = compileNetlist(circuit);
  if (!netlist.hasGround || netlist.nodeCount === 0) {
    return emptyPlot('no_ground', 'Add a Ground (GND) reference before running a DC sweep.');
  }

  const bjt = circuit.components.find((c): c is NpnBjtComponent => c.type === 'npn_bjt');
  if (bjt) {
    return preferredMode === 'transfer'
      ? buildBjtTransferPlot(circuit, bjt, liveResult)
      : buildBjtOutputPlot(circuit, bjt, liveResult);
  }

  const nmos = circuit.components.find((c): c is NmosComponent => c.type === 'nmos');
  if (nmos) {
    return preferredMode === 'transfer'
      ? buildNmosTransferPlot(circuit, nmos, liveResult)
      : buildNmosOutputPlot(circuit, nmos, liveResult);
  }

  const hasOpAmp = circuit.components.some((c) => c.type === 'opamp');
  const diodeLike = circuit.components.find(
    (c) => c.type === 'zener' || c.type === 'led' || c.type === 'diode',
  );
  const dcSrc = findPrimaryDcSource(circuit);

  if (!hasOpAmp && diodeLike && dcSrc && dcSrc.type === 'dc_source') {
    return buildDiodePlot(circuit, diodeLike, dcSrc, liveResult, ch2Probe, preferredMode);
  }

  return buildGenericTransferPlot(circuit, liveResult, ch2Probe);
}

/**
 * Updates the live Q-point coordinates smoothly at 60fps from `latestResultRef` without rerunning sweeps.
 */
export function computeLiveDcQPoint(
  plotData: DcPlotData | null,
  liveResult: SimulationResult | null,
): DcQPoint | null {
  if (!plotData || !plotData.ok || !liveResult) {
    return plotData?.qPoint ?? null;
  }

  const hint = plotData.qAxisHint;
  if (!hint) return plotData.qPoint;

  if (plotData.deviceKind === 'bjt' && plotData.targetComponentId) {
    const ro = liveResult.components[plotData.targetComponentId];
    if (!ro) return plotData.qPoint;
    if (hint.xKey === 'vce' && ro.vce !== undefined && ro.ic !== undefined) {
      return {
        x: ro.vce,
        y: ro.ic * 1000,
        label: `Q: (${formatSignedNum(ro.vce, 2)} V, ${formatSignedNum(ro.ic * 1000, 2)} mA)`,
        region: ro.bjtRegion,
      };
    }
    if (hint.nodeId) {
      const y = finiteOrZero(liveResult.nodeVoltages[hint.nodeId]);
      const x =
        hint.xKey === 'vb'
          ? finiteOrZero(ro.vbe)
          : hint.sourceId
            ? finiteOrZero(liveResult.nodeVoltages[`${hint.sourceId}.pos`])
            : (plotData.qPoint?.x ?? 0);
      return {
        x,
        y,
        label: `Q: (${formatSignedNum(x, 2)} V, ${formatSignedNum(y, 2)} V)`,
        region: ro.bjtRegion,
      };
    }
  }

  if (plotData.deviceKind === 'nmos' && plotData.targetComponentId) {
    const ro = liveResult.components[plotData.targetComponentId];
    if (!ro) return plotData.qPoint;
    if (hint.xKey === 'vds' && ro.vds !== undefined && ro.id !== undefined) {
      return {
        x: ro.vds,
        y: ro.id * 1000,
        label: `Q: (${formatSignedNum(ro.vds, 2)} V, ${formatSignedNum(ro.id * 1000, 2)} mA)`,
        region: ro.mosfetRegion,
      };
    }
    if (hint.xKey === 'vgs' && ro.vgs !== undefined && ro.id !== undefined) {
      return {
        x: ro.vgs,
        y: ro.id * 1000,
        label: `Q: (${formatSignedNum(ro.vgs, 2)} V, ${formatSignedNum(ro.id * 1000, 2)} mA)`,
        region: ro.mosfetRegion,
      };
    }
  }

  if (plotData.deviceKind === 'diode' && hint.sourceId && hint.nodeId) {
    const srcRo = liveResult.components[hint.sourceId];
    const x = Math.abs(finiteOrZero(srcRo?.voltageDrop));
    if (hint.yKey === 'i_ma') {
      const y = Math.abs(finiteOrZero(liveResult.components[hint.nodeId]?.current)) * 1000;
      return {
        x,
        y,
        label: `Q: (${formatSignedNum(x, 2)} V, ${formatSignedNum(y, 2)} mA)`,
      };
    }
    const y = finiteOrZero(liveResult.nodeVoltages[hint.nodeId]);
    return {
      x,
      y,
      label: `Q: (${formatSignedNum(x, 2)} V, ${formatSignedNum(y, 2)} V)`,
    };
  }

  return plotData.qPoint;
}

/**
 * Finds the nearest curve sample to a canvas pointer position for interactive hover/drag readout.
 */
export function sampleDcPlotAtCanvasPos(
  plotData: DcPlotData | null,
  px: number,
  py: number,
  width: number,
  height: number,
): DcCursorSample | null {
  if (!plotData || !plotData.ok || plotData.series.length === 0) return null;

  const { left, right, top, bottom } = DC_PLOT_PADDING;
  const plotW = Math.max(60, width - left - right);
  const plotH = Math.max(36, height - top - bottom);
  if (px < left - 8 || px > left + plotW + 8 || py < top - 8 || py > top + plotH + 8) {
    return null;
  }

  const xSpan = Math.max(plotData.xMax - plotData.xMin, 1e-6);
  const ySpan = Math.max(plotData.yMax - plotData.yMin, 1e-6);

  let best: DcCursorSample | null = null;
  let bestDistSq = Infinity;

  for (const s of plotData.series) {
    for (const pt of s.points) {
      const sx = left + ((pt.x - plotData.xMin) / xSpan) * plotW;
      const sy = top + (1 - (pt.y - plotData.yMin) / ySpan) * plotH;
      const dx = sx - px;
      const dy = sy - py;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = {
          x: pt.x,
          y: pt.y,
          xUnit: plotData.xUnit,
          yUnit: plotData.yUnit,
          seriesLabel: s.label,
          color: s.color,
          region: pt.region,
        };
      }
    }
  }

  return best;
}

function drawPill(
  ctx: CanvasRenderingContext2D,
  width: number,
  text: string,
  align: 'left' | 'right',
  accent?: string,
): void {
  ctx.save();
  ctx.font = '500 9.5px "JetBrains Mono", ui-monospace, Consolas, monospace';
  const tm = ctx.measureText(text);
  const pillW = Math.min(tm.width + 12, Math.max(60, width - 12));
  const x = align === 'left' ? 6 : Math.max(6, width - pillW - 6);
  ctx.fillStyle = 'rgba(7, 17, 21, 0.88)';
  ctx.fillRect(x, 4, pillW, 14);
  if (accent) {
    ctx.strokeStyle = accent;
    ctx.lineWidth = 0.75;
    ctx.strokeRect(x + 0.5, 4.5, pillW - 1, 13);
  }
  ctx.fillStyle = accent ? '#F1F5F9' : 'rgba(203, 213, 225, 0.88)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + 6, 11, Math.max(40, pillW - 10));
  ctx.restore();
}

function drawBackdrop(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  ctx.fillStyle = '#071115';
  ctx.fillRect(0, 0, width, height);

  const bgGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    10,
    width * 0.5,
    height * 0.5,
    width * 0.72,
  );
  bgGrad.addColorStop(0, 'rgba(34, 211, 238, 0.05)');
  bgGrad.addColorStop(1, 'rgba(0, 0, 0, 0.34)');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);
}

/**
 * Draws a razor-sharp dark-CRT DC Sweep / Transistor I–V Curve Family plot onto a 2D canvas.
 * Shared between the live Oscilloscope canvas and offscreen Lab Report snapshots.
 */
export function renderDcSweepToCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  plotData: DcPlotData | null,
  options: DcRenderOptions = {},
): void {
  drawBackdrop(ctx, width, height);

  const padLeft = DC_PLOT_PADDING.left;
  const padRight = DC_PLOT_PADDING.right;
  const padTop = DC_PLOT_PADDING.top;
  const padBottom = DC_PLOT_PADDING.bottom;
  const plotW = Math.max(60, width - padLeft - padRight);
  const plotH = Math.max(36, height - padTop - padBottom);

  const hasValid = Boolean(plotData && plotData.ok && plotData.series.length > 0);
  const xMin = hasValid && plotData ? plotData.xMin : 0;
  const xMax = hasValid && plotData ? plotData.xMax : 12;
  const yMin = hasValid && plotData ? plotData.yMin : 0;
  const yMax = hasValid && plotData ? plotData.yMax : 10;
  const xSpan = Math.max(xMax - xMin, 1e-6);
  const ySpan = Math.max(yMax - yMin, 1e-6);

  // Graticule grid (5 vertical cols × 4 horizontal rows)
  const vCols = 5;
  const hRows = 4;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let c = 0; c <= vCols; c++) {
    const x = Math.round(padLeft + (c / vCols) * plotW) + 0.5;
    ctx.moveTo(x, padTop);
    ctx.lineTo(x, padTop + plotH);
  }
  for (let r = 0; r <= hRows; r++) {
    const y = Math.round(padTop + (r / hRows) * plotH) + 0.5;
    ctx.moveTo(padLeft, y);
    ctx.lineTo(padLeft + plotW, y);
  }
  ctx.stroke();

  // Zero-axis highlight when negative values appear
  if (yMin < 0 && yMax > 0) {
    const yZero = Math.round(padTop + (1 - (0 - yMin) / ySpan) * plotH) + 0.5;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.beginPath();
    ctx.moveTo(padLeft, yZero);
    ctx.lineTo(padLeft + plotW, yZero);
    ctx.stroke();
  }
  if (xMin < 0 && xMax > 0) {
    const xZero = Math.round(padLeft + ((0 - xMin) / xSpan) * plotW) + 0.5;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.beginPath();
    ctx.moveTo(xZero, padTop);
    ctx.lineTo(xZero, padTop + plotH);
    ctx.stroke();
  }

  // Axis tick labels
  ctx.save();
  ctx.font = '500 8.5px "JetBrains Mono", ui-monospace, Consolas, monospace';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(203, 213, 225, 0.78)';
  for (let r = 0; r <= hRows; r++) {
    const y = padTop + (r / hRows) * plotH;
    const val = yMin + (1 - r / hRows) * ySpan;
    ctx.fillText(formatAxisTick(val, ySpan), padLeft - 4, y);
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(148, 163, 184, 0.82)';
  for (let c = 0; c <= vCols; c++) {
    const x = padLeft + (c / vCols) * plotW;
    const val = xMin + (c / vCols) * xSpan;
    const lbl =
      c === vCols
        ? `${formatAxisTick(val, xSpan)}${plotData?.xUnit ?? 'V'}`
        : formatAxisTick(val, xSpan);
    ctx.fillText(lbl, Math.min(Math.max(x, 18), width - 16), padTop + plotH + 4);
  }

  // Y-axis unit tag vertically centered? Keep crisp at top-left plot edge inside left margin
  if (plotData?.yUnit) {
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = 'rgba(34, 211, 238, 0.72)';
    ctx.fillText(plotData.yUnit, padLeft - 4, padTop - 2);
  }
  ctx.restore();

  drawPill(ctx, width, plotData?.title ?? 'DC Sweep', 'left');

  if (!hasValid || !plotData) {
    const msg =
      plotData?.message ||
      'Add a Ground reference and a DC voltage source to trace I–V curves.';
    const boxW = Math.min(plotW - 16, 380);
    const boxH = 38;
    const bx = padLeft + (plotW - boxW) / 2;
    const by = padTop + (plotH - boxH) / 2;

    ctx.save();
    ctx.fillStyle = 'rgba(10, 18, 24, 0.90)';
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.45)';
    ctx.lineWidth = 1;
    ctx.fillRect(bx, by, boxW, boxH);
    ctx.strokeRect(bx + 0.5, by + 0.5, boxW - 1, boxH - 1);

    ctx.fillStyle = 'rgba(203, 213, 225, 0.88)';
    ctx.font = '500 9.5px "IBM Plex Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(msg, padLeft + plotW / 2, by + boxH / 2, boxW - 16);
    ctx.restore();
    return;
  }

  const toX = (val: number) => padLeft + ((val - xMin) / xSpan) * plotW;
  const toY = (val: number) => padTop + (1 - (val - yMin) / ySpan) * plotH;

  // Clip traces cleanly inside the graticule area
  ctx.save();
  ctx.beginPath();
  ctx.rect(padLeft, padTop - 2, plotW, plotH + 4);
  ctx.clip();

  // Optional vertical V_TH threshold marker for MOSFET transfer curves
  if (
    plotData.vthMarker !== null &&
    plotData.vthMarker !== undefined &&
    plotData.vthMarker >= xMin &&
    plotData.vthMarker <= xMax
  ) {
    const vx = Math.round(toX(plotData.vthMarker)) + 0.5;
    ctx.save();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(vx, padTop);
    ctx.lineTo(vx, padTop + plotH);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#FACC15';
    ctx.font = '700 8.5px "JetBrains Mono", ui-monospace, Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(`V_TH ${plotData.vthMarker.toFixed(1)}V`, Math.min(vx + 4, padLeft + plotW - 56), padTop + 3);
    ctx.restore();
  }

  // Render curves (nested multi-curve family or single transfer curve)
  const endLabels: { y: number; text: string; color: string }[] = [];
  for (const s of plotData.series) {
    if (s.points.length < 2) continue;
    ctx.save();
    ctx.strokeStyle = s.color;
    ctx.lineWidth = plotData.series.length > 1 ? 1.85 : 2.15;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.shadowColor = s.glow;
    ctx.shadowBlur = 5;
    ctx.beginPath();
    for (let i = 0; i < s.points.length; i++) {
      const p = s.points[i];
      const px = toX(p.x);
      const py = toY(p.y);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();

    if (plotData.series.length > 1) {
      const last = s.points[s.points.length - 1];
      endLabels.push({
        y: clamp(toY(last.y), padTop + 8, padTop + plotH - 8),
        text: s.shortLabel,
        color: s.color,
      });
    }
  }

  // Prevent right-edge curve labels from colliding vertically
  endLabels.sort((a, b) => a.y - b.y);
  for (let i = 1; i < endLabels.length; i++) {
    if (endLabels[i].y - endLabels[i - 1].y < 10) {
      endLabels[i].y = Math.min(padTop + plotH - 6, endLabels[i - 1].y + 10);
    }
  }

  ctx.font = '700 8px "JetBrains Mono", ui-monospace, Consolas, monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const lbl of endLabels) {
    ctx.fillStyle = 'rgba(7, 17, 21, 0.8)';
    const w = ctx.measureText(lbl.text).width + 4;
    ctx.fillRect(padLeft + plotW - w - 2, lbl.y - 5, w, 10);
    ctx.fillStyle = lbl.color;
    ctx.fillText(lbl.text, padLeft + plotW - 4, lbl.y);
  }

  // Live Q-Point crosshair dot
  const qPoint = options.liveQPoint ?? plotData.qPoint;
  if (qPoint && Number.isFinite(qPoint.x) && Number.isFinite(qPoint.y)) {
    const qx = toX(clamp(qPoint.x, xMin, xMax));
    const qy = toY(clamp(qPoint.y, yMin, yMax));

    ctx.save();
    ctx.strokeStyle = 'rgba(57, 255, 156, 0.55)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 2]);
    ctx.beginPath();
    ctx.moveTo(qx, padTop);
    ctx.lineTo(qx, padTop + plotH);
    ctx.moveTo(padLeft, qy);
    ctx.lineTo(padLeft + plotW, qy);
    ctx.stroke();
    ctx.setLineDash([]);

    // Outer emerald glow ring
    ctx.fillStyle = '#39FF9C';
    ctx.shadowColor = 'rgba(57, 255, 156, 0.85)';
    ctx.shadowBlur = 9;
    ctx.beginPath();
    ctx.arc(qx, qy, 4.4, 0, Math.PI * 2);
    ctx.fill();

    // Crisp bright center core
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.arc(qx, qy, 1.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Interactive hover/drag cursor crosshair & highlight ring
  const cursor = options.cursorPoint;
  if (cursor && Number.isFinite(cursor.x) && Number.isFinite(cursor.y)) {
    const cx = toX(cursor.x);
    const cy = toY(cursor.y);
    ctx.save();
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(Math.round(cx) + 0.5, padTop);
    ctx.lineTo(Math.round(cx) + 0.5, padTop + plotH);
    ctx.stroke();

    ctx.fillStyle = '#071115';
    ctx.strokeStyle = cursor.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();

  // Top-right Q-Point summary badge
  if (qPoint) {
    const regionTag = qPoint.region ? ` · ${qPoint.region.toUpperCase()}` : '';
    drawPill(
      ctx,
      width,
      `${formatSignedNum(qPoint.x, 1)}${plotData.xUnit}, ${formatSignedNum(qPoint.y, 1)}${plotData.yUnit}${regionTag}`,
      'right',
      'rgba(57, 255, 156, 0.5)',
    );
  }
}
