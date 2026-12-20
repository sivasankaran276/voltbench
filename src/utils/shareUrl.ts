import LZString from 'lz-string';
import type { AcWaveform } from '../engine';
import type { BenchPsuSettings, FunctionGenSettings } from '../data/starterCircuits';

export type ViewMode = '3d' | 'breadboard' | 'hybrid' | 'schematic';

export interface ComponentOverride {
  resistance?: number;
  capacitance?: number;
  /** For toggleable components such as smoothing capacitors (default true). */
  enabled?: boolean;
  /** For SPST switches (e.g., Lab 07 relay coil switch). */
  closed?: boolean;
  /** For transformers (e.g., Lab 06 turns ratio n = Ns / Np). */
  turnsRatio?: number;
}

export interface SharedLabState {
  presetId: string;
  psu: BenchPsuSettings;
  funcGen: FunctionGenSettings;
  componentOverrides: Record<string, ComponentOverride>;
  viewMode: ViewMode;
  lab08TempC: number;
  faultInjection?: boolean;
}

const VALID_VIEW_MODES: readonly ViewMode[] = ['3d', 'breadboard', 'hybrid', 'schematic'];
const VALID_WAVEFORMS: readonly AcWaveform[] = ['sine', 'square', 'triangle'];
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
    if (typeof entry.enabled === 'boolean') clean.enabled = entry.enabled;
    if (typeof entry.closed === 'boolean') clean.closed = entry.closed;
    const n = clampFinite(entry.turnsRatio, 0.1, 10);
    if (n !== undefined) clean.turnsRatio = n;
    if (Object.keys(clean).length > 0) {
      out[id] = clean;
    }
  }
  return out;
}

/**
 * Compresses full VoltBench lab state into a `#lab=<lz-string>` URL hash.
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

  if (state.faultInjection) {
    compact.faultInjection = true;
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
  faultInjection?: boolean;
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

    if (typeof parsed.faultInjection === 'boolean') {
      result.faultInjection = parsed.faultInjection;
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
