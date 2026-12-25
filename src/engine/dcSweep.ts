import { compileNetlist, solveDC } from './mnaSolver';
import type {
  BjtRegion,
  Circuit,
  CircuitComponent,
  MosfetRegion,
  SimulationState,
  SolverOptions,
} from './types';

export interface DcSweepSecondaryConfig {
  /** Component ID of the secondary DC/AC source or resistor to step. */
  sourceId: string;
  /** Which parameter to step on the secondary component (default: 'voltage'). */
  parameter?: 'voltage' | 'resistance';
  /** Explicit discrete step levels (e.g., 3–5 V_GS or V_BB values). */
  values?: readonly number[];
  /** Start value when `values` is omitted. */
  startV?: number;
  /** Stop value when `values` is omitted. */
  stopV?: number;
  /** Number of discrete steps when `values` is omitted (default: 4). */
  steps?: number;
  /** Optional display label prefix (defaults to sourceId). */
  label?: string;
}

export interface DcSweepConfig {
  /** Primary DC source or AC source (sweeps dcOffset) component ID. */
  sourceId: string;
  /** Sweep start voltage in Volts. */
  startV: number;
  /** Sweep stop voltage in Volts. */
  stopV: number;
  /** Number of sample points along the primary axis (default: 51, min: 2). */
  steps?: number;
  /** Optional subset of node IDs to record (records all nodes when omitted). */
  nodes?: readonly string[];
  /** Optional subset of component IDs to record (records all components when omitted). */
  componentIds?: readonly string[];
  /** Optional nested secondary parameter sweep for family-of-curves plots. */
  secondary?: DcSweepSecondaryConfig;
  /** Optional MNA solver options forwarded to `solveDC`. */
  solverOptions?: SolverOptions;
}

export interface DcSweepBjtReadout {
  region: BjtRegion;
  vbe: number;
  vce: number;
  ib: number;
  ic: number;
  ie: number;
  power: number;
}

export interface DcSweepMosfetReadout {
  region: MosfetRegion;
  vgs: number;
  vds: number;
  id: number;
  power: number;
}

export interface DcSweepPoint {
  sweepValue: number;
  converged: boolean;
  iterations: number;
  nodeVoltages: Record<string, number>;
  branchCurrents: Record<string, number>;
  componentVoltages: Record<string, number>;
  componentPowers: Record<string, number>;
  bjtReadouts: Record<string, DcSweepBjtReadout>;
  mosfetReadouts: Record<string, DcSweepMosfetReadout>;
}

export interface DcSweepSeries {
  seriesIndex: number;
  label: string;
  secondarySourceId: string | null;
  secondaryValue: number | null;
  points: DcSweepPoint[];
}

export type DcSweepStatus =
  | 'ok'
  | 'no_circuit'
  | 'no_ground'
  | 'invalid_source'
  | 'shorted_source';

export interface DcSweepResult {
  ok: boolean;
  status: DcSweepStatus;
  message: string;
  sourceId: string;
  startV: number;
  stopV: number;
  steps: number;
  series: DcSweepSeries[];
  /** Convenience alias for `series[0]?.points ?? []` (single-parameter sweep). */
  points: DcSweepPoint[];
  totalIterations: number;
  averageIterations: number;
}

function finiteOrZero(val: number | undefined): number {
  return val !== undefined && Number.isFinite(val) ? val : 0;
}

function buildEmptyResult(
  status: Exclude<DcSweepStatus, 'ok'>,
  message: string,
  config: DcSweepConfig,
  steps: number,
): DcSweepResult {
  return {
    ok: false,
    status,
    message,
    sourceId: config.sourceId,
    startV: config.startV,
    stopV: config.stopV,
    steps,
    series: [],
    points: [],
    totalIterations: 0,
    averageIterations: 0,
  };
}

function resolveSecondaryLevels(
  secondary: DcSweepSecondaryConfig | undefined,
): (number | null)[] {
  if (!secondary) return [null];
  if (secondary.values && secondary.values.length > 0) {
    const clean = secondary.values.filter((v) => Number.isFinite(v));
    if (clean.length > 0) return clean;
  }
  const start = secondary.startV;
  const stop = secondary.stopV;
  if (
    start !== undefined &&
    stop !== undefined &&
    Number.isFinite(start) &&
    Number.isFinite(stop)
  ) {
    const count = Math.max(2, Math.round(secondary.steps ?? 4));
    const levels: number[] = [];
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      levels.push(start + t * (stop - start));
    }
    return levels;
  }
  return [null];
}

function applySweptParameters(
  baseComponents: readonly CircuitComponent[],
  primarySourceId: string,
  primaryVoltage: number,
  secondary: DcSweepSecondaryConfig | undefined,
  secondaryValue: number | null,
): CircuitComponent[] {
  const secParam = secondary?.parameter ?? 'voltage';
  return baseComponents.map((comp) => {
    if (comp.id === primarySourceId) {
      if (comp.type === 'dc_source') {
        return { ...comp, voltage: primaryVoltage, enabled: true };
      }
      if (comp.type === 'ac_source') {
        return { ...comp, amplitude: 0, dcOffset: primaryVoltage, enabled: true };
      }
    }
    if (secondary && secondaryValue !== null && comp.id === secondary.sourceId) {
      if (secParam === 'resistance' && comp.type === 'resistor') {
        return { ...comp, resistance: Math.max(secondaryValue, 1e-6) };
      }
      if (secParam === 'voltage') {
        if (comp.type === 'dc_source') {
          return { ...comp, voltage: secondaryValue, enabled: true };
        }
        if (comp.type === 'ac_source') {
          return { ...comp, amplitude: 0, dcOffset: secondaryValue, enabled: true };
        }
      }
    }
    return comp;
  });
}

function formatSeriesLabel(
  secondary: DcSweepSecondaryConfig | undefined,
  value: number | null,
): string {
  if (!secondary || value === null) {
    return 'Primary Sweep';
  }
  const base = secondary.label ?? secondary.sourceId;
  const unit = secondary.parameter === 'resistance' ? 'Ω' : 'V';
  return `${base} = ${Number(value.toPrecision(4))} ${unit}`;
}

/**
 * Headless DC Sweep & Nested I–V Curve Tracer Engine.
 *
 * Uses warm-starting from the previous converged sweep point's `SimulationState`
 * so nonlinear BJT/MOSFET sweeps converge in 2–5 iterations per step with zero NaNs.
 */
export function runDcSweep(
  circuit: Circuit,
  config: DcSweepConfig,
): DcSweepResult {
  const steps = Math.max(2, Math.round(config.steps ?? 51));

  if (!circuit || circuit.components.length === 0) {
    return buildEmptyResult('no_circuit', 'Circuit contains no components.', config, steps);
  }

  if (!Number.isFinite(config.startV) || !Number.isFinite(config.stopV)) {
    return buildEmptyResult(
      'invalid_source',
      'Sweep startV and stopV must be finite numbers.',
      config,
      steps,
    );
  }

  const netlist = compileNetlist(circuit);
  if (!netlist.hasGround || netlist.nodeCount === 0) {
    return buildEmptyResult(
      'no_ground',
      'Add a Ground reference before running a DC sweep.',
      config,
      steps,
    );
  }

  const primaryComp = circuit.components.find(
    (c) =>
      c.id === config.sourceId &&
      (c.type === 'dc_source' || c.type === 'ac_source'),
  );
  if (!primaryComp) {
    return buildEmptyResult(
      'invalid_source',
      `Primary sweep source "${config.sourceId}" was not found as a DC or AC voltage source.`,
      config,
      steps,
    );
  }

  const nodeFilter = config.nodes ? new Set(config.nodes) : null;
  const compFilter = config.componentIds ? new Set(config.componentIds) : null;
  const secondaryLevels = resolveSecondaryLevels(config.secondary);
  const series: DcSweepSeries[] = [];

  let totalIterations = 0;
  let totalPoints = 0;
  let firstPointWarmState: SimulationState | undefined;

  for (let sIdx = 0; sIdx < secondaryLevels.length; sIdx++) {
    const secVal = secondaryLevels[sIdx];
    const points: DcSweepPoint[] = [];
    let warmState: SimulationState | undefined = firstPointWarmState;

    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      const sweepValue = config.startV + t * (config.stopV - config.startV);
      const sweptCircuit: Circuit = {
        ...circuit,
        components: applySweptParameters(
          circuit.components,
          config.sourceId,
          sweepValue,
          config.secondary,
          secVal,
        ),
      };

      const res = solveDC(sweptCircuit, config.solverOptions, warmState);

      if (res.faults.some((f) => f.type === 'SHORTED_VOLTAGE_SOURCE')) {
        return buildEmptyResult(
          'shorted_source',
          `Shorted voltage source detected at ${config.sourceId} = ${sweepValue.toFixed(3)} V.`,
          config,
          steps,
        );
      }

      if (res.converged) {
        warmState = res.state;
        if (i === 0) {
          firstPointWarmState = res.state;
        }
      }

      totalIterations += res.iterations;
      totalPoints += 1;

      const nodeVoltages: Record<string, number> = {};
      if (nodeFilter) {
        for (const nodeId of nodeFilter) {
          nodeVoltages[nodeId] = finiteOrZero(res.nodeVoltages[nodeId]);
        }
      } else {
        for (const [nodeId, voltage] of Object.entries(res.nodeVoltages)) {
          nodeVoltages[nodeId] = finiteOrZero(voltage);
        }
      }

      const branchCurrents: Record<string, number> = {};
      const componentVoltages: Record<string, number> = {};
      const componentPowers: Record<string, number> = {};
      const bjtReadouts: Record<string, DcSweepBjtReadout> = {};
      const mosfetReadouts: Record<string, DcSweepMosfetReadout> = {};

      for (const [compId, ro] of Object.entries(res.components)) {
        if (compFilter && !compFilter.has(compId)) continue;
        branchCurrents[compId] = finiteOrZero(ro.current);
        componentVoltages[compId] = finiteOrZero(ro.voltageDrop);
        componentPowers[compId] = finiteOrZero(ro.power);

        if (ro.type === 'npn_bjt' && ro.bjtRegion) {
          bjtReadouts[compId] = {
            region: ro.bjtRegion,
            vbe: finiteOrZero(ro.vbe),
            vce: finiteOrZero(ro.vce),
            ib: finiteOrZero(ro.ib),
            ic: finiteOrZero(ro.ic),
            ie: finiteOrZero(ro.ie),
            power: finiteOrZero(ro.power),
          };
        } else if (ro.type === 'nmos' && ro.mosfetRegion) {
          mosfetReadouts[compId] = {
            region: ro.mosfetRegion,
            vgs: finiteOrZero(ro.vgs),
            vds: finiteOrZero(ro.vds),
            id: finiteOrZero(ro.id),
            power: finiteOrZero(ro.power),
          };
        }
      }

      points.push({
        sweepValue,
        converged: res.converged,
        iterations: res.iterations,
        nodeVoltages,
        branchCurrents,
        componentVoltages,
        componentPowers,
        bjtReadouts,
        mosfetReadouts,
      });
    }

    series.push({
      seriesIndex: sIdx,
      label: formatSeriesLabel(config.secondary, secVal),
      secondarySourceId:
        config.secondary && secVal !== null ? config.secondary.sourceId : null,
      secondaryValue: secVal,
      points,
    });
  }

  return {
    ok: true,
    status: 'ok',
    message: 'OK',
    sourceId: config.sourceId,
    startV: config.startV,
    stopV: config.stopV,
    steps,
    series,
    points: series[0]?.points ?? [],
    totalIterations,
    averageIterations: totalPoints > 0 ? totalIterations / totalPoints : 0,
  };
}
