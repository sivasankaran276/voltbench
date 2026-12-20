import { Wrench } from 'lucide-react';
import type { BenchPsuSettings, FunctionGenSettings } from '../data/starterCircuits';
import type { AcWaveform } from '../engine';
import { BenchPowerSupply } from './BenchPowerSupply';
import { ComponentDrawer } from './ComponentDrawer';
import type { DrawerComponentItem } from './ComponentDrawer';
import { FunctionGenerator } from './FunctionGenerator';

export interface EquipmentRackProps {
  psu: BenchPsuSettings;
  psuMeasuredVoltage: number;
  psuMeasuredCurrent: number;
  psuInCurrentLimit: boolean;
  psuActiveInLab: boolean;
  onChangePsu: (patch: Partial<BenchPsuSettings>) => void;
  funcGen: FunctionGenSettings;
  onChangeFuncGen: (patch: Partial<FunctionGenSettings>) => void;
  onSelectWaveform: (waveform: AcWaveform) => void;
  selectedDrawerItem: DrawerComponentItem | null;
  onSelectDrawerItem: (item: DrawerComponentItem | null) => void;
}

export function EquipmentRack({
  psu,
  psuMeasuredVoltage,
  psuMeasuredCurrent,
  psuInCurrentLimit,
  psuActiveInLab,
  onChangePsu,
  funcGen,
  onChangeFuncGen,
  onSelectWaveform,
  selectedDrawerItem,
  onSelectDrawerItem,
}: EquipmentRackProps) {
  return (
    <aside className="w-[280px] shrink-0 bg-[#151b22]/95 border-r border-black/60 shadow-[inset_-1px_0_0_rgba(255,255,255,0.05)] flex flex-col min-h-0 select-none">
      {/* Rack Header */}
      <div className="px-3 py-2 border-b border-slate-800/80 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1.5">
          <Wrench size={12} className="text-slate-400" />
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
            Equipment &amp; Inventory
          </h2>
        </div>
        <span className="text-[9px] vb-mono text-slate-500">RACK 1</span>
      </div>

      {/* Rack Modules */}
      <div className="p-2.5 flex flex-col gap-2.5 flex-1 min-h-0 overflow-y-auto vb-scroll">
        <BenchPowerSupply
          settings={psu}
          measuredVoltage={psuMeasuredVoltage}
          measuredCurrent={psuMeasuredCurrent}
          inCurrentLimit={psuInCurrentLimit}
          isActiveInLab={psuActiveInLab}
          onChange={onChangePsu}
        />

        <FunctionGenerator
          settings={funcGen}
          onChange={onChangeFuncGen}
          onSelectWaveform={onSelectWaveform}
        />

        <ComponentDrawer
          selectedComponentId={selectedDrawerItem?.id ?? null}
          onSelectComponent={onSelectDrawerItem}
        />
      </div>
    </aside>
  );
}
