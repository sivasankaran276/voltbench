import { getComponentLabel } from '../engine';
import type { Circuit, SimulationResult } from '../engine';

export type BatteryPresetId =
  | '9v-alkaline'
  | '4xaa-nimh'
  | '18650-liion'
  | 'cr2032-coin'
  | 'custom';

export interface BatteryPreset {
  id: Exclude<BatteryPresetId, 'custom'>;
  name: string;
  shortName: string;
  capacityMah: number;
  nominalVoltage: number;
  maxContinuousMa: number;
}

export const BATTERY_PRESETS: readonly BatteryPreset[] = [
  {
    id: '9v-alkaline',
    name: '9V Alkaline (550 mAh)',
    shortName: '9V Alkaline',
    capacityMah: 550,
    nominalVoltage: 9.0,
    maxContinuousMa: 150,
  },
  {
    id: '4xaa-nimh',
    name: '4×AA NiMH (2500 mAh)',
    shortName: '4×AA NiMH',
    capacityMah: 2500,
    nominalVoltage: 4.8,
    maxContinuousMa: 2000,
  },
  {
    id: '18650-liion',
    name: '18650 Li-Ion (3000 mAh)',
    shortName: '18650 Li-Ion',
    capacityMah: 3000,
    nominalVoltage: 3.7,
    maxContinuousMa: 5000,
  },
  {
    id: 'cr2032-coin',
    name: 'CR2032 Coin (220 mAh)',
    shortName: 'CR2032 Coin',
    capacityMah: 220,
    nominalVoltage: 3.0,
    maxContinuousMa: 15,
  },
] as const;

export interface ComponentPowerShare {
  componentId: string;
  label: string;
  type: string;
  powerMw: number;
  sharePercent: number;
}

export interface PowerBudgetReport {
  /** Total active source power in milliwatts (mW). */
  totalSourcePowerMw: number;
  /** Total load power dissipated across non-source components in milliwatts (mW). */
  totalLoadPowerMw: number;
  /** Total supply current magnitude drawn from active sources in milliamps (mA). */
  totalSupplyCurrentMa: number;
  /** True when the circuit is driven primarily by AC sources (Function Gen / Mains). */
  isAcPowered: boolean;
  /** Human-readable power source classification. */
  supplyKindLabel: string;
  /** Selected battery capacity in mAh. */
  batteryCapacityMah: number;
  /** Selected battery display label. */
  batteryLabel: string;
  /** Estimated continuous battery runtime in hours (null if AC-powered; Infinity if ~0 mA). */
  runtimeHours: number | null;
  /** Formatted runtime label (e.g., "27.1 hrs", "42 min", "AC Mains / Bench PSU"). */
  runtimeDisplay: string;
  /** Optional warning if current exceeds cell's practical continuous discharge rating. */
  batteryWarning: string | null;
  /** Per-component dissipation share sorted highest-first. */
  shares: ComponentPowerShare[];
}

export function formatRuntimeHours(hours: number | null): string {
  if (hours === null) return 'AC Mains / Bench PSU';
  if (!Number.isFinite(hours) || hours > 9999) return '> 999 hrs (Standby)';
  if (hours >= 48) {
    const days = Math.floor(hours / 24);
    const remH = Math.round(hours - days * 24);
    return remH > 0 ? `${days}d ${remH}h` : `${days}d`;
  }
  if (hours >= 1) {
    return `${hours.toFixed(hours >= 10 ? 1 : 2)} hrs`;
  }
  const mins = hours * 60;
  if (mins >= 1) {
    return `${mins.toFixed(mins >= 10 ? 0 : 1)} min`;
  }
  const secs = Math.max(1, Math.round(mins * 60));
  return `${secs} sec`;
}

/**
 * Computes total source power (mW), total supply current (mA), per-component dissipation share (%),
 * and estimated continuous battery runtime for the active circuit.
 */
export function computePowerBudget(
  circuit: Circuit,
  result: SimulationResult,
  batteryPresetId: BatteryPresetId = '9v-alkaline',
  customCapacityMah = 1000,
): PowerBudgetReport {
  let dcPowerW = 0;
  let acPowerW = 0;
  let dcCurrentA = 0;
  let acCurrentA = 0;
  let activeDcSources = 0;
  let activeAcSources = 0;

  const rawLoads: Array<{ componentId: string; label: string; type: string; powerW: number }> = [];

  for (const comp of circuit.components) {
    const ro = result.components[comp.id];
    if (!ro) continue;

    if (comp.type === 'dc_source') {
      if (comp.enabled !== false) {
        activeDcSources += 1;
        const deliveredW = Math.max(0, ro.power);
        dcPowerW += deliveredW;
        dcCurrentA += Math.abs(ro.current);
      }
      continue;
    }

    if (comp.type === 'ac_source') {
      if (comp.enabled !== false && comp.amplitude > 1e-6) {
        activeAcSources += 1;
        // For instantaneous AC snapshots, estimate RMS power smoothly from peak/instantaneous
        const instW = Math.abs(ro.power);
        acPowerW += instW;
        acCurrentA += Math.abs(ro.current);
      }
      continue;
    }

    if (comp.type === 'ground') continue;

    const dissipatedW = Math.max(0, Math.abs(ro.power));
    if (dissipatedW > 1e-9 || comp.type === 'resistor' || comp.type === 'led') {
      rawLoads.push({
        componentId: comp.id,
        label: getComponentLabel(comp),
        type: comp.type,
        powerW: dissipatedW,
      });
    }
  }

  // AC-driven if AC sources exist and either no DC sources exist or AC is the sole active power source
  const isAcPowered = activeAcSources > 0 && activeDcSources === 0;

  const totalLoadPowerW = rawLoads.reduce((acc, item) => acc + item.powerW, 0);
  const rawSourcePowerW = dcPowerW + acPowerW;
  const effectiveSourcePowerW = rawSourcePowerW > 1e-9 ? rawSourcePowerW : totalLoadPowerW;
  const totalSourcePowerMw = effectiveSourcePowerW * 1000;
  const totalLoadPowerMw = totalLoadPowerW * 1000;
  const totalSupplyCurrentMa = (dcCurrentA + acCurrentA) * 1000;

  const denomW = totalLoadPowerW > 1e-12 ? totalLoadPowerW : 1;
  const shares: ComponentPowerShare[] = rawLoads
    .map((item) => ({
      componentId: item.componentId,
      label: item.label,
      type: item.type,
      powerMw: item.powerW * 1000,
      sharePercent: totalLoadPowerW > 1e-12 ? (item.powerW / denomW) * 100 : 0,
    }))
    .sort((a, b) => b.powerMw - a.powerMw);

  const preset =
    batteryPresetId === 'custom'
      ? null
      : (BATTERY_PRESETS.find((b) => b.id === batteryPresetId) ?? BATTERY_PRESETS[0]);

  const safeCustomMah = Math.max(10, Number.isFinite(customCapacityMah) ? customCapacityMah : 1000);
  const batteryCapacityMah = preset ? preset.capacityMah : safeCustomMah;
  const batteryLabel = preset ? preset.name : `Custom (${Math.round(safeCustomMah)} mAh)`;

  let runtimeHours: number | null = null;
  let batteryWarning: string | null = null;

  if (!isAcPowered) {
    if (totalSupplyCurrentMa <= 1e-4) {
      runtimeHours = Infinity;
    } else {
      runtimeHours = batteryCapacityMah / totalSupplyCurrentMa;
    }

    if (preset && totalSupplyCurrentMa > preset.maxContinuousMa) {
      batteryWarning = `Load ${totalSupplyCurrentMa.toFixed(1)} mA exceeds ${preset.shortName} continuous rating (~${preset.maxContinuousMa} mA).`;
    }
  }

  return {
    totalSourcePowerMw,
    totalLoadPowerMw,
    totalSupplyCurrentMa,
    isAcPowered,
    supplyKindLabel: isAcPowered
      ? 'AC Mains / Bench PSU'
      : activeAcSources > 0
        ? 'DC + AC Bench Supply'
        : 'DC Supply',
    batteryCapacityMah,
    batteryLabel,
    runtimeHours,
    runtimeDisplay: formatRuntimeHours(runtimeHours),
    batteryWarning,
    shares,
  };
}
