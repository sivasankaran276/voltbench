import type { DiyCircuitState } from '../data/diyCircuits';
import { sanitizeDiyCircuit } from './shareUrl';

export const SAVED_CIRCUITS_STORAGE_KEY = 'voltbench.savedCircuits.v1';

export interface SavedCircuitEntry {
  id: string;
  name: string;
  updatedAt: number;
  componentCount: number;
  state: DiyCircuitState;
}

export interface SaveCircuitResult {
  ok: boolean;
  entry?: SavedCircuitEntry;
  entries: SavedCircuitEntry[];
  error?: string;
}

function getDefaultStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore restricted/private storage access errors
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Serializes a DiyCircuitState into the exact clean schema shared with shareUrl.ts.
 */
export function serializeDiyStateForStorage(state: DiyCircuitState): DiyCircuitState {
  return {
    starterId: state.starterId ?? 'custom',
    components: state.components.map((c) => ({
      id: c.id,
      type: c.type,
      x: Math.round(c.x),
      y: Math.round(c.y),
      rotation: c.rotation,
      params: { ...c.params },
    })),
    junctions: state.junctions.map((j) => ({
      id: j.id,
      x: Math.round(j.x),
      y: Math.round(j.y),
    })),
    wires: state.wires.map((w) => ({
      id: w.id,
      from: { ...w.from },
      to: { ...w.to },
    })),
    ...(state.ch1Probe ? { ch1Probe: { ...state.ch1Probe } } : {}),
    ...(state.ch2Probe ? { ch2Probe: { ...state.ch2Probe } } : {}),
  };
}

function generateCircuitId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `ckt_${Date.now().toString(36)}_${rand}`;
}

/**
 * Safely loads and validates all locally saved DIY circuits from localStorage.
 * Recovers gracefully (returning `[]`) if storage is missing, empty, or corrupted.
 */
export function loadSavedCircuits(storage?: Storage | null): SavedCircuitEntry[] {
  const store = storage === undefined ? getDefaultStorage() : storage;
  if (!store) return [];

  try {
    const raw = store.getItem(SAVED_CIRCUITS_STORAGE_KEY);
    if (!raw) return [];

    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const entries: SavedCircuitEntry[] = [];
    const seenIds = new Set<string>();

    for (const item of parsed) {
      if (!isRecord(item)) continue;
      if (typeof item.id !== 'string' || !item.id.trim() || seenIds.has(item.id)) continue;
      if (typeof item.name !== 'string' || !item.name.trim()) continue;

      const sanitizedState = sanitizeDiyCircuit(item.state);
      if (!sanitizedState) continue;

      const updatedAt =
        typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt)
          ? item.updatedAt
          : Date.now();

      seenIds.add(item.id);
      entries.push({
        id: item.id,
        name: item.name.trim().slice(0, 64),
        updatedAt,
        componentCount: sanitizedState.components.length,
        state: sanitizedState,
      });
    }

    entries.sort((a, b) => b.updatedAt - a.updatedAt);
    return entries;
  } catch {
    return [];
  }
}

function persistSavedCircuits(
  entries: SavedCircuitEntry[],
  storage?: Storage | null,
): { ok: boolean; error?: string } {
  const store = storage === undefined ? getDefaultStorage() : storage;
  if (!store) {
    return { ok: false, error: 'Local storage is unavailable in this browser context.' };
  }

  try {
    store.setItem(SAVED_CIRCUITS_STORAGE_KEY, JSON.stringify(entries));
    return { ok: true };
  } catch (err) {
    const isQuota =
      err instanceof Error &&
      (err.name === 'QuotaExceededError' || /quota/i.test(err.message));
    return {
      ok: false,
      error: isQuota
        ? 'Browser storage quota exceeded. Delete an older saved circuit and try again.'
        : 'Unable to save circuit to local storage.',
    };
  }
}

/**
 * Saves a named custom DIY circuit to localStorage (or updates an existing entry by ID).
 */
export function saveCircuitEntry(
  name: string,
  state: DiyCircuitState,
  options?: { id?: string; storage?: Storage | null; now?: number },
): SaveCircuitResult {
  const storage = options?.storage;
  const existing = loadSavedCircuits(storage);
  const cleanName = name.trim().slice(0, 64) || 'Untitled Circuit';
  const serialized = serializeDiyStateForStorage(state);
  const now = options?.now ?? Date.now();

  const targetId = options?.id?.trim() || generateCircuitId();
  const entry: SavedCircuitEntry = {
    id: targetId,
    name: cleanName,
    updatedAt: now,
    componentCount: serialized.components.length,
    state: serialized,
  };

  const next = [entry, ...existing.filter((item) => item.id !== targetId)].sort(
    (a, b) => b.updatedAt - a.updatedAt,
  );

  const writeRes = persistSavedCircuits(next, storage);
  if (!writeRes.ok) {
    return {
      ok: false,
      entries: existing,
      error: writeRes.error,
    };
  }

  return {
    ok: true,
    entry,
    entries: next,
  };
}

/**
 * Duplicates a saved circuit by ID with a "(Copy)" suffix.
 */
export function duplicateSavedCircuit(
  id: string,
  storage?: Storage | null,
  now = Date.now(),
): SaveCircuitResult {
  const existing = loadSavedCircuits(storage);
  const source = existing.find((item) => item.id === id);
  if (!source) {
    return {
      ok: false,
      entries: existing,
      error: 'Saved circuit not found.',
    };
  }

  const copyName = `${source.name.replace(/\s*\(Copy\)$/i, '')} (Copy)`.slice(0, 64);
  return saveCircuitEntry(copyName, source.state, { storage, now });
}

/**
 * Deletes a saved circuit by ID and returns the remaining list.
 */
export function deleteSavedCircuit(
  id: string,
  storage?: Storage | null,
): SavedCircuitEntry[] {
  const existing = loadSavedCircuits(storage);
  const next = existing.filter((item) => item.id !== id);
  persistSavedCircuits(next, storage);
  return next;
}
