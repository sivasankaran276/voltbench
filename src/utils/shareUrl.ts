import LZString from 'lz-string';
import type { AcWaveform, ComponentType } from '../engine';
import type {
  DiyCircuitState,
  DiyComponentParams,
  DiyJunction,
  DiyPlacedComponent,
  DiyRotation,
  DiyWire,
  DiyWireEndpoint,
} from '../data/diyCircuits';
import type { BenchPsuSettings, FunctionGenSettings, ScopeProbeDef } from '../data/starterCircuits';

export type ViewMode = '3d' | 'breadboard' | 'hybrid' | 'schematic';

export interface ComponentOverride {
  resistance?: number;
  capacitance?: number;
  inductance?: number;
  position?: number;
  voltage?: number;
  amplitude?: number;
  frequency?: number;
  waveform?: AcWaveform;
  vz?: number;
  color?: string;
  /** For toggleable components such as smoothing capacitors or sources (default true). */
  enabled?: boolean;
  /** For SPST switches (e.g., Lab 07 relay coil switch). */
  closed?: boolean;
  /** For transformers (e.g., Lab 06 turns ratio n = Ns / Np). */
  turnsRatio?: number;
  /** For NPN BJTs. */
  beta?: number;
  vaf?: number;
  /** For N-MOSFETs. */
  vth?: number;
  kp?: number;
  lambda?: number;
  /** Maximum rated power dissipation in Watts. */
  maxPower?: number;
}

export interface SharedLabState {
  presetId: string;
  psu: BenchPsuSettings;
  funcGen: FunctionGenSettings;
  componentOverrides: Record<string, ComponentOverride>;
  viewMode: ViewMode;
  lab08TempC: number;
  lab10Vgs?: number;
  faultInjection?: boolean;
  diyCircuit?: DiyCircuitState;
}

const VALID_VIEW_MODES: readonly ViewMode[] = ['3d', 'breadboard', 'hybrid', 'schematic'];
const VALID_WAVEFORMS: readonly AcWaveform[] = ['sine', 'square', 'triangle'];
const VALID_COMPONENT_TYPES: readonly ComponentType[] = [
  'ground',
  'dc_source',
  'ac_source',
  'resistor',
  'potentiometer',
  'capacitor',
  'inductor',
  'diode',
  'zener',
  'led',
  'switch',
  'opamp',
  'transformer',
  'relay',
  'dc_motor',
  'npn_bjt',
  'nmos',
];
const VALID_ROTATIONS: readonly DiyRotation[] = [0, 90, 180, 270];
const HASH_PREFIX = '#lab=';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clampFinite(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return Math.min(Math.max(value, min), max);
}

function sanitizeOverrides(raw: unknown): Record<string, ComponentOverride> | undefined {
  if (!isRecord(raw)) return undefined;
  const out: Record<string, ComponentOverride> = {};
  for (const [id, entry] of Object.entries(raw)) {
    if (!id || id.length > 48 || !isRecord(entry)) continue;
    const clean: ComponentOverride = {};
    const r = clampFinite(entry.resistance, 1, 1e8);
    if (r !== undefined) clean.resistance = r;
    const c = clampFinite(entry.capacitance, 1e-12, 1);
    if (c !== undefined) clean.capacitance = c;
    const l = clampFinite(entry.inductance, 1e-9, 100);
    if (l !== undefined) clean.inductance = l;
    const pos = clampFinite(entry.position, 0, 1);
    if (pos !== undefined) clean.position = pos;
    const v = clampFinite(entry.voltage, -24, 24);
    if (v !== undefined) clean.voltage = v;
    const amp = clampFinite(entry.amplitude, 0, 24);
    if (amp !== undefined) clean.amplitude = amp;
    const freq = clampFinite(entry.frequency, 1, 10000);
    if (freq !== undefined) clean.frequency = freq;
    if (typeof entry.waveform === 'string' && (VALID_WAVEFORMS as readonly string[]).includes(entry.waveform)) {
      clean.waveform = entry.waveform as AcWaveform;
    }
    const vz = clampFinite(entry.vz, 1.2, 24);
    if (vz !== undefined) clean.vz = vz;
    if (typeof entry.color === 'string' && entry.color.length <= 16) clean.color = entry.color;
    if (typeof entry.enabled === 'boolean') clean.enabled = entry.enabled;
    if (typeof entry.closed === 'boolean') clean.closed = entry.closed;
    const n = clampFinite(entry.turnsRatio, 0.1, 10);
    if (n !== undefined) clean.turnsRatio = n;
    const beta = clampFinite(entry.beta, 1, 1000);
    if (beta !== undefined) clean.beta = beta;
    const vaf = clampFinite(entry.vaf, 10, 500);
    if (vaf !== undefined) clean.vaf = vaf;
    const vth = clampFinite(entry.vth, 0.1, 10);
    if (vth !== undefined) clean.vth = vth;
    const kp = clampFinite(entry.kp, 0.0001, 2);
    if (kp !== undefined) clean.kp = kp;
    const lambda = clampFinite(entry.lambda, 0, 0.5);
    if (lambda !== undefined) clean.lambda = lambda;
    const maxPower = clampFinite(entry.maxPower, 0.05, 50);
    if (maxPower !== undefined) clean.maxPower = maxPower;
    if (Object.keys(clean).length > 0) {
      out[id] = clean;
    }
  }
  return out;
}

function sanitizeDiyParams(raw: unknown): DiyComponentParams {
  if (!isRecord(raw)) return {};
  const out: DiyComponentParams = {};
  const voltage = clampFinite(raw.voltage, -24, 24);
  if (voltage !== undefined) out.voltage = voltage;
  const amplitude = clampFinite(raw.amplitude, 0, 24);
  if (amplitude !== undefined) out.amplitude = amplitude;
  const frequency = clampFinite(raw.frequency, 1, 10000);
  if (frequency !== undefined) out.frequency = frequency;
  if (typeof raw.waveform === 'string' && (VALID_WAVEFORMS as readonly string[]).includes(raw.waveform)) {
    out.waveform = raw.waveform as AcWaveform;
  }
  const resistance = clampFinite(raw.resistance, 1, 1e8);
  if (resistance !== undefined) out.resistance = resistance;
  const ratedPower = clampFinite(raw.ratedPower, 0.05, 50);
  if (ratedPower !== undefined) out.ratedPower = ratedPower;
  const position = clampFinite(raw.position, 0, 1);
  if (position !== undefined) out.position = position;
  const capacitance = clampFinite(raw.capacitance, 1e-12, 1);
  if (capacitance !== undefined) out.capacitance = capacitance;
  const inductance = clampFinite(raw.inductance, 1e-9, 100);
  if (inductance !== undefined) out.inductance = inductance;
  const vf = clampFinite(raw.vf, 0.1, 10);
  if (vf !== undefined) out.vf = vf;
  const vz = clampFinite(raw.vz, 1.2, 24);
  if (vz !== undefined) out.vz = vz;
  const maxCurrent = clampFinite(raw.maxCurrent, 0.001, 5);
  if (maxCurrent !== undefined) out.maxCurrent = maxCurrent;
  if (typeof raw.color === 'string' && raw.color.length <= 16) out.color = raw.color;
  if (typeof raw.closed === 'boolean') out.closed = raw.closed;
  const turnsRatio = clampFinite(raw.turnsRatio, 0.1, 10);
  if (turnsRatio !== undefined) out.turnsRatio = turnsRatio;
  const vSatPos = clampFinite(raw.vSatPos, 1, 30);
  if (vSatPos !== undefined) out.vSatPos = vSatPos;
  const vSatNeg = clampFinite(raw.vSatNeg, -30, -1);
  if (vSatNeg !== undefined) out.vSatNeg = vSatNeg;
  if (typeof raw.enabled === 'boolean') out.enabled = raw.enabled;
  const beta = clampFinite(raw.beta, 1, 1000);
  if (beta !== undefined) out.beta = beta;
  const vaf = clampFinite(raw.vaf, 10, 500);
  if (vaf !== undefined) out.vaf = vaf;
  const vth = clampFinite(raw.vth, 0.1, 10);
  if (vth !== undefined) out.vth = vth;
  const kp = clampFinite(raw.kp, 0.0001, 2);
  if (kp !== undefined) out.kp = kp;
  const lambda = clampFinite(raw.lambda, 0, 0.5);
  if (lambda !== undefined) out.lambda = lambda;
  const maxPower = clampFinite(raw.maxPower, 0.05, 50);
  if (maxPower !== undefined) out.maxPower = maxPower;
  return out;
}

function sanitizeDiyEndpoint(raw: unknown): DiyWireEndpoint | null {
  if (!isRecord(raw)) return null;
  if (
    raw.kind === 'pin' &&
    typeof raw.componentId === 'string' &&
    raw.componentId.length > 0 &&
    raw.componentId.length <= 32 &&
    typeof raw.pinId === 'string' &&
    raw.pinId.length > 0 &&
    raw.pinId.length <= 24
  ) {
    return { kind: 'pin', componentId: raw.componentId, pinId: raw.pinId };
  }
  if (
    raw.kind === 'junction' &&
    typeof raw.junctionId === 'string' &&
    raw.junctionId.length > 0 &&
    raw.junctionId.length <= 32
  ) {
    return { kind: 'junction', junctionId: raw.junctionId };
  }
  return null;
}

function sanitizeProbeDef(raw: unknown): ScopeProbeDef | undefined {
  if (!isRecord(raw)) return undefined;
  if (typeof raw.label !== 'string' || typeof raw.posNode !== 'string') return undefined;
  if (!raw.posNode.trim() || raw.posNode.length > 64) return undefined;
  const out: ScopeProbeDef = {
    label: raw.label.slice(0, 48),
    posNode: raw.posNode.trim(),
  };
  if (typeof raw.negNode === 'string' && raw.negNode.trim().length > 0 && raw.negNode.length <= 64) {
    out.negNode = raw.negNode.trim();
  }
  return out;
}

export function sanitizeDiyCircuit(raw: unknown): DiyCircuitState | undefined {
  if (!isRecord(raw)) return undefined;
  if (!Array.isArray(raw.components) || !Array.isArray(raw.wires)) return undefined;

  const components: DiyPlacedComponent[] = [];
  for (const item of raw.components) {
    if (!isRecord(item)) continue;
    if (typeof item.id !== 'string' || !item.id || item.id.length > 32) continue;
    if (
      typeof item.type !== 'string' ||
      !(VALID_COMPONENT_TYPES as readonly string[]).includes(item.type)
    ) {
      continue;
    }
    const x = clampFinite(item.x, 20, 980);
    const y = clampFinite(item.y, 20, 540);
    if (x === undefined || y === undefined) continue;
    const rot =
      typeof item.rotation === 'number' && (VALID_ROTATIONS as readonly number[]).includes(item.rotation)
        ? (item.rotation as DiyRotation)
        : 0;
    components.push({
      id: item.id,
      type: item.type as ComponentType,
      x,
      y,
      rotation: rot,
      params: sanitizeDiyParams(item.params),
    });
  }

  const junctions: DiyJunction[] = [];
  if (Array.isArray(raw.junctions)) {
    for (const j of raw.junctions) {
      if (!isRecord(j)) continue;
      if (typeof j.id !== 'string' || !j.id || j.id.length > 32) continue;
      const x = clampFinite(j.x, 20, 980);
      const y = clampFinite(j.y, 20, 540);
      if (x === undefined || y === undefined) continue;
      junctions.push({ id: j.id, x, y });
    }
  }

  const wires: DiyWire[] = [];
  for (const w of raw.wires) {
    if (!isRecord(w)) continue;
    if (typeof w.id !== 'string' || !w.id || w.id.length > 32) continue;
    const from = sanitizeDiyEndpoint(w.from);
    const to = sanitizeDiyEndpoint(w.to);
    if (!from || !to) continue;
    wires.push({ id: w.id, from, to });
  }

  const starterId =
    raw.starterId === 'blank' ||
    raw.starterId === 'led-5v' ||
    raw.starterId === 'zener-5v1' ||
    raw.starterId === 'bjt-switch' ||
    raw.starterId === 'custom'
      ? raw.starterId
      : 'custom';

  const ch1Probe = sanitizeProbeDef(raw.ch1Probe);
  const ch2Probe = sanitizeProbeDef(raw.ch2Probe);

  return {
    starterId,
    components,
    wires,
    junctions,
    ...(ch1Probe ? { ch1Probe } : {}),
    ...(ch2Probe ? { ch2Probe } : {}),
  };
}

/**
 * Compresses full VoltBench lab state (including custom DIY circuits) into a `#lab=<lz-string>` URL hash.
 */
export function encodeLabStateToHash(state: SharedLabState): string {
  const compact: Record<string, unknown> = {
    presetId: state.presetId,
    psu: {
      voltage: Number(state.psu.voltage.toFixed(3)),
      currentLimit: Number(state.psu.currentLimit.toFixed(3)),
      enabled: Boolean(state.psu.enabled),
    },
    funcGen: {
      waveform: state.funcGen.waveform,
      frequency: Number(state.funcGen.frequency.toFixed(2)),
      amplitudeVpp: Number(state.funcGen.amplitudeVpp.toFixed(3)),
      enabled: Boolean(state.funcGen.enabled),
    },
    viewMode: state.viewMode,
    lab08TempC: Number(Math.min(Math.max(state.lab08TempC, 0), 100).toFixed(1)),
  };

  if (state.componentOverrides && Object.keys(state.componentOverrides).length > 0) {
    compact.componentOverrides = state.componentOverrides;
  }

  if (state.lab10Vgs !== undefined && Number.isFinite(state.lab10Vgs)) {
    compact.lab10Vgs = Number(Math.min(Math.max(state.lab10Vgs, 0), 5).toFixed(2));
  }

  if (state.faultInjection) {
    compact.faultInjection = true;
  }

  if (state.diyCircuit) {
    compact.diyCircuit = {
      starterId: state.diyCircuit.starterId ?? 'custom',
      components: state.diyCircuit.components.map((c) => ({
        id: c.id,
        type: c.type,
        x: Math.round(c.x),
        y: Math.round(c.y),
        rotation: c.rotation,
        params: c.params,
      })),
      junctions: state.diyCircuit.junctions.map((j) => ({
        id: j.id,
        x: Math.round(j.x),
        y: Math.round(j.y),
      })),
      wires: state.diyCircuit.wires,
      ...(state.diyCircuit.ch1Probe ? { ch1Probe: state.diyCircuit.ch1Probe } : {}),
      ...(state.diyCircuit.ch2Probe ? { ch2Probe: state.diyCircuit.ch2Probe } : {}),
    };
  }

  const encoded = LZString.compressToEncodedURIComponent(JSON.stringify(compact));
  return `${HASH_PREFIX}${encoded}`;
}

export interface DecodedLabState {
  presetId?: string;
  psu?: Partial<BenchPsuSettings>;
  funcGen?: Partial<FunctionGenSettings>;
  componentOverrides?: Record<string, ComponentOverride>;
  viewMode?: ViewMode;
  lab08TempC?: number;
  lab10Vgs?: number;
  faultInjection?: boolean;
  diyCircuit?: DiyCircuitState;
}

/**
 * Safely parses a `#lab=<lz-string>` URL hash into validated partial lab state.
 * Returns `null` for missing, empty, or corrupted hashes without throwing.
 */
export function decodeLabStateFromHash(hash: string): DecodedLabState | null {
  try {
    if (typeof hash !== 'string' || !hash.startsWith(HASH_PREFIX)) {
      return null;
    }
    const encoded = hash.slice(HASH_PREFIX.length).trim();
    if (!encoded) return null;

    const json = LZString.decompressFromEncodedURIComponent(encoded);
    if (!json) return null;

    const parsed: unknown = JSON.parse(json);
    if (!isRecord(parsed)) return null;

    const result: DecodedLabState = {};

    if (typeof parsed.presetId === 'string' && parsed.presetId.trim().length > 0) {
      result.presetId = parsed.presetId.trim();
    }

    if (isRecord(parsed.psu)) {
      const psu: Partial<BenchPsuSettings> = {};
      const voltage = clampFinite(parsed.psu.voltage, 0, 24);
      if (voltage !== undefined) psu.voltage = voltage;
      const currentLimit = clampFinite(parsed.psu.currentLimit, 0.05, 5.0);
      if (currentLimit !== undefined) psu.currentLimit = currentLimit;
      if (typeof parsed.psu.enabled === 'boolean') psu.enabled = parsed.psu.enabled;
      if (Object.keys(psu).length > 0) result.psu = psu;
    }

    if (isRecord(parsed.funcGen)) {
      const fg: Partial<FunctionGenSettings> = {};
      if (
        typeof parsed.funcGen.waveform === 'string' &&
        (VALID_WAVEFORMS as readonly string[]).includes(parsed.funcGen.waveform)
      ) {
        fg.waveform = parsed.funcGen.waveform as AcWaveform;
      }
      const frequency = clampFinite(parsed.funcGen.frequency, 1, 10000);
      if (frequency !== undefined) fg.frequency = frequency;
      const amplitudeVpp = clampFinite(parsed.funcGen.amplitudeVpp, 0, 20);
      if (amplitudeVpp !== undefined) fg.amplitudeVpp = amplitudeVpp;
      if (typeof parsed.funcGen.enabled === 'boolean') fg.enabled = parsed.funcGen.enabled;
      if (Object.keys(fg).length > 0) result.funcGen = fg;
    }

    const overrides = sanitizeOverrides(parsed.componentOverrides);
    if (overrides) {
      result.componentOverrides = overrides;
    }

    if (
      typeof parsed.viewMode === 'string' &&
      (VALID_VIEW_MODES as readonly string[]).includes(parsed.viewMode)
    ) {
      result.viewMode = parsed.viewMode as ViewMode;
    }

    const tempC = clampFinite(parsed.lab08TempC, 0, 100);
    if (tempC !== undefined) {
      result.lab08TempC = tempC;
    }

    const vgs = clampFinite(parsed.lab10Vgs, 0, 5);
    if (vgs !== undefined) {
      result.lab10Vgs = vgs;
    }

    if (typeof parsed.faultInjection === 'boolean') {
      result.faultInjection = parsed.faultInjection;
    }

    const diyCircuit = sanitizeDiyCircuit(parsed.diyCircuit);
    if (diyCircuit) {
      result.diyCircuit = diyCircuit;
    }

    // Must contain at least one recognized key
    return Object.keys(result).length > 0 ? result : null;
  } catch {
    return null;
  }
}

/**
 * Builds the full shareable URL string for the current lab state.
 */
export function buildShareUrl(
  state: SharedLabState,
  origin = typeof window !== 'undefined' ? window.location.origin : '',
  pathname = typeof window !== 'undefined' ? window.location.pathname : '/',
): string {
  const hash = encodeLabStateToHash(state);
  return `${origin}${pathname}${hash}`;
}
