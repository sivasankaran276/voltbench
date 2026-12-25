import type { ScopeProbeDef } from '../../data/starterCircuits';
import type { Circuit, ComponentReadout, SimulationResult } from '../../engine';
import type { ScopeMetrics } from '../../hooks/useSimulation';
import type { Point2D } from './breadboardGeometry';

/**
 * Exact screen-to-SVG coordinate conversion using DOMPoint + inverse Screen CTM.
 * Maps pointer client coordinates 1:1 to SVG viewBox units regardless of viewport
 * letterboxing, browser zoom, or collapsed side panels.
 */
export function screenToSvg(
  svg: SVGSVGElement | null,
  clientX: number,
  clientY: number,
): Point2D | null {
  if (!svg) return null;
  const ctm = svg.getScreenCTM();
  if (!ctm) return null;
  try {
    const inv = ctm.inverse();
    const transformed =
      typeof DOMPoint !== 'undefined'
        ? new DOMPoint(clientX, clientY).matrixTransform(inv)
        : (() => {
            const pt = svg.createSVGPoint();
            pt.x = clientX;
            pt.y = clientY;
            return pt.matrixTransform(inv);
          })();
    if (!Number.isFinite(transformed.x) || !Number.isFinite(transformed.y)) {
      return null;
    }
    return { x: transformed.x, y: transformed.y };
  } catch {
    return null;
  }
}

export interface ResistorBandColor {
  name: string;
  hex: string;
  highlight: string;
}

const DIGIT_BANDS: readonly ResistorBandColor[] = [
  { name: 'Black', hex: '#14171c', highlight: '#333a45' },
  { name: 'Brown', hex: '#6e3b1e', highlight: '#94522d' },
  { name: 'Red', hex: '#c8232c', highlight: '#ef4444' },
  { name: 'Orange', hex: '#e66a17', highlight: '#fb923c' },
  { name: 'Yellow', hex: '#e5b91a', highlight: '#fde047' },
  { name: 'Green', hex: '#1f8a4c', highlight: '#34d399' },
  { name: 'Blue', hex: '#2563eb', highlight: '#60a5fa' },
  { name: 'Violet', hex: '#7c3aed', highlight: '#a78bfa' },
  { name: 'Grey', hex: '#6b7280', highlight: '#9ca3af' },
  { name: 'White', hex: '#e5e7eb', highlight: '#ffffff' },
];

const GOLD_BAND: ResistorBandColor = { name: 'Gold', hex: '#c9a236', highlight: '#f3d77a' };
const SILVER_BAND: ResistorBandColor = { name: 'Silver', hex: '#a1aab5', highlight: '#e2e8f0' };

/**
 * Computes standard 4-band EIA resistor color bands [d1, d2, multiplier, tolerance(±5% Gold)]
 * for any positive resistance value (0.1 Ω .. 99 MΩ).
 */
export function computeResistorBands(
  ohms: number,
): [ResistorBandColor, ResistorBandColor, ResistorBandColor, ResistorBandColor] {
  const safe = Number.isFinite(ohms) && ohms > 0 ? ohms : 1000;
  const clamped = Math.min(Math.max(safe, 0.1), 99e6);

  const exp = Math.floor(Math.log10(clamped));
  const normalized = clamped / Math.pow(10, exp); // [1, 10)
  let twoDigits = Math.round(normalized * 10); // 10 .. 100
  let multExp = exp - 1;

  if (twoDigits >= 100) {
    twoDigits = 10;
    multExp += 1;
  }

  const d1 = Math.min(Math.max(Math.floor(twoDigits / 10), 0), 9);
  const d2 = Math.min(Math.max(twoDigits % 10, 0), 9);

  let multBand: ResistorBandColor;
  if (multExp === -1) {
    multBand = GOLD_BAND;
  } else if (multExp <= -2) {
    multBand = SILVER_BAND;
  } else {
    multBand = DIGIT_BANDS[Math.min(Math.max(multExp, 0), 9)];
  }

  return [DIGIT_BANDS[d1], DIGIT_BANDS[d2], multBand, GOLD_BAND];
}

/**
 * Maps a live node voltage to an engineering color:
 * - Positive (> +0.15 V): warm amber -> orange -> red
 * - Ground / ~0 V: neutral slate
 * - Negative (< -0.15 V): cool cyan -> electric blue
 */
export function voltageToColor(voltage: number, isGround = false): string {
  if (isGround || !Number.isFinite(voltage) || Math.abs(voltage) < 0.12) {
    return '#94a3b8';
  }
  const mag = Math.min(Math.abs(voltage) / 10, 1);
  if (voltage > 0) {
    // Interpolate amber (#f59e0b) -> red-orange (#ef4444)
    const r = Math.round(245 + (239 - 245) * mag);
    const g = Math.round(158 + (68 - 158) * mag);
    const b = Math.round(11 + (68 - 11) * mag);
    return `rgb(${r}, ${g}, ${b})`;
  }
  // Negative: cyan (#38bdf8) -> deep blue (#3b82f6)
  const r = Math.round(56 + (59 - 56) * mag);
  const g = Math.round(189 + (130 - 189) * mag);
  const b = Math.round(248 + (246 - 248) * mag);
  return `rgb(${r}, ${g}, ${b})`;
}

export function formatVoltage(v: number): string {
  if (!Number.isFinite(v)) return '0.00 V';
  if (Math.abs(v) >= 0.01 || v === 0) return `${v.toFixed(2)} V`;
  return `${(v * 1e3).toFixed(1)} mV`;
}

export function formatCurrent(a: number): string {
  if (!Number.isFinite(a)) return '0.00 mA';
  const abs = Math.abs(a);
  if (abs >= 1) return `${a.toFixed(3)} A`;
  if (abs >= 1e-3) return `${(a * 1e3).toFixed(1)} mA`;
  if (abs >= 1e-6) return `${(a * 1e6).toFixed(1)} µA`;
  return '0.0 mA';
}

export function formatPower(w: number): string {
  if (!Number.isFinite(w)) return '0.0 mW';
  const abs = Math.abs(w);
  if (abs >= 1) return `${w.toFixed(2)} W`;
  if (abs >= 1e-3) return `${(w * 1e3).toFixed(1)} mW`;
  return `${(w * 1e6).toFixed(0)} µW`;
}

export function formatResistance(ohms: number): string {
  if (!Number.isFinite(ohms)) return '1 kΩ';
  if (ohms >= 1e6) return `${Number((ohms / 1e6).toFixed(2))} MΩ`;
  if (ohms >= 1e3) return `${Number((ohms / 1e3).toFixed(2))} kΩ`;
  return `${Number(ohms.toFixed(ohms < 10 ? 1 : 0))} Ω`;
}

export function formatCapacitance(farads: number): string {
  if (!Number.isFinite(farads)) return '100 µF';
  if (farads >= 1e-3) return `${Number((farads * 1e3).toFixed(1))} mF`;
  if (farads >= 1e-6) return `${Number((farads * 1e6).toFixed(1))} µF`;
  if (farads >= 1e-9) return `${Number((farads * 1e9).toFixed(1))} nF`;
  return `${Number((farads * 1e12).toFixed(0))} pF`;
}

export function formatInductance(henries: number): string {
  if (!Number.isFinite(henries)) return '10 mH';
  if (henries >= 1) return `${Number(henries.toFixed(2))} H`;
  if (henries >= 1e-3) return `${Number((henries * 1e3).toFixed(1))} mH`;
  return `${Number((henries * 1e6).toFixed(0))} µH`;
}

export interface NodeTelemetry {
  nodeId: string;
  label: string;
  voltage: number;
  current: number;
  power: number;
  ripple: number | null;
  isGround: boolean;
}

/**
 * Extracts meaningful probe telemetry (V, associated branch I & P, and Ripple)
 * for any circuit node clicked by the student.
 */
export function getNodeTelemetry(
  nodeId: string,
  result: SimulationResult,
  circuit: Circuit,
  metrics: ScopeMetrics,
  ch1Probe: ScopeProbeDef,
  ch2Probe: ScopeProbeDef,
): NodeTelemetry {
  const nodeInfo = result.nodes[nodeId];
  const voltage = nodeInfo?.voltage ?? result.nodeVoltages[nodeId] ?? 0;
  const isGround = nodeInfo?.isGround ?? nodeId === 'gnd';
  const label = nodeInfo?.label ?? nodeId.toUpperCase();

  // Find connected resistive/load or active branch component to report meaningful current & power
  // Match either exact nodeId or any terminal sharing the same canonical netId (important for DIY wired nets)
  const targetNetId = nodeInfo?.netId;
  let bestReadout: ComponentReadout | undefined;
  const connected = circuit.components.filter((comp) => {
    if (comp.type === 'ground') return false;
    const vals = Object.values(comp.terminals) as string[];
    return vals.some((t) => {
      if (t === nodeId) return true;
      if (targetNetId && result.nodes[t]?.netId === targetNetId) return true;
      return false;
    });
  });

  const preferredOrder: Array<string> = [
    'resistor',
    'potentiometer',
    'led',
    'zener',
    'diode',
    'opamp',
    'npn_bjt',
    'nmos',
    'capacitor',
    'inductor',
    'dc_motor',
    'relay',
    'transformer',
    'switch',
    'dc_source',
    'ac_source',
  ];

  for (const kind of preferredOrder) {
    const match = connected.find((c) => c.type === kind && result.components[c.id]);
    if (match) {
      bestReadout = result.components[match.id];
      break;
    }
  }

  const current = bestReadout ? Math.abs(bestReadout.current) : 0;
  const power = bestReadout ? Math.abs(bestReadout.power) : Math.abs(voltage * current);

  let ripple: number | null = null;
  if (nodeId === ch2Probe.posNode) {
    ripple = metrics.ch2Ripple;
  } else if (nodeId === ch1Probe.posNode) {
    ripple = metrics.ch1Vpp;
  } else if (isGround) {
    ripple = 0;
  }

  return {
    nodeId,
    label,
    voltage,
    current,
    power,
    ripple,
    isGround,
  };
}
