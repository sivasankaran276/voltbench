import { ChevronsLeft, ChevronsRight, Cpu, Sliders } from 'lucide-react';
import { useState } from 'react';
import type { BenchPsuSettings, FunctionGenSettings } from '../data/starterCircuits';
import type { AcWaveform } from '../engine';
import { BenchPowerSupply } from './BenchPowerSupply';
import { ComponentDrawer } from './ComponentDrawer';
import type { DrawerComponentItem } from './ComponentDrawer';
import { FunctionGenerator } from './FunctionGenerator';

export type RackTab = 'instruments' | 'parts';

export interface EquipmentRackProps {
  presetId: string;
  isDiyMode?: boolean;
  activeTab: RackTab;
  onChangeActiveTab: (tab: RackTab) => void;
  collapsed: boolean;
  onChangeCollapsed: (collapsed: boolean) => void;
  psu: BenchPsuSettings;
  psuMeasuredVoltage: number;
  psuMeasuredCurrent: number;
  psuInCurrentLimit: boolean;
  psuActiveInLab: boolean;
  funcGenActiveInLab: boolean;
  onChangePsu: (patch: Partial<BenchPsuSettings>) => void;
  funcGen: FunctionGenSettings;
  onChangeFuncGen: (patch: Partial<FunctionGenSettings>) => void;
  onSelectWaveform: (waveform: AcWaveform) => void;
  selectedDrawerItem: DrawerComponentItem | null;
  onSelectDrawerItem: (item: DrawerComponentItem | null) => void;
}

export function EquipmentRack({
  presetId,
  isDiyMode = false,
  activeTab,
  onChangeActiveTab,
  collapsed,
  onChangeCollapsed,
  psu,
  psuMeasuredVoltage,
  psuMeasuredCurrent,
  psuInCurrentLimit,
  psuActiveInLab,
  funcGenActiveInLab,
  onChangePsu,
  funcGen,
  onChangeFuncGen,
  onSelectWaveform,
  selectedDrawerItem,
  onSelectDrawerItem,
}: EquipmentRackProps) {

  // Per-preset manual accordion overrides so switching labs auto-expands the active source
  const [accordionOverride, setAccordionOverride] = useState<{
    presetId: string;
    psuOpen?: boolean;
    funcGenOpen?: boolean;
  }>({ presetId });

  const defaultPsuOpen = psuActiveInLab || !funcGenActiveInLab;
  const defaultFuncGenOpen = funcGenActiveInLab;

  const psuExpanded =
    accordionOverride.presetId === presetId && accordionOverride.psuOpen !== undefined
      ? accordionOverride.psuOpen
      : defaultPsuOpen;
  const funcGenExpanded =
    accordionOverride.presetId === presetId && accordionOverride.funcGenOpen !== undefined
      ? accordionOverride.funcGenOpen
      : defaultFuncGenOpen;

  const togglePsuExpanded = () => {
    setAccordionOverride((prev) => ({
      presetId,
      funcGenOpen: prev.presetId === presetId ? prev.funcGenOpen : undefined,
      psuOpen: !psuExpanded,
    }));
  };

  const toggleFuncGenExpanded = () => {
    setAccordionOverride((prev) => ({
      presetId,
      psuOpen: prev.presetId === presetId ? prev.psuOpen : undefined,
      funcGenOpen: !funcGenExpanded,
    }));
  };

  if (collapsed) {
    return (
      <aside
        aria-label="Equipment Rack (collapsed)"
        className="w-[44px] shrink-0 bg-[#151b22]/95 border-r border-black/60 shadow-[inset_-1px_0_0_rgba(255,255,255,0.05)] flex flex-col items-center py-2 gap-2 select-none transition-[width] duration-200 ease-out"
      >
        {/* Expand button */}
        <button
          type="button"
          onClick={() => onChangeCollapsed(false)}
          title="Expand equipment panel"
          aria-label="Expand equipment panel"
          className="vb-btn w-7 h-7 rounded flex items-center justify-center text-[#CBD5E1] hover:text-[#F1F5F9] cursor-pointer"
        >
          <ChevronsRight size={14} />
        </button>

        <div className="w-5 h-px bg-slate-800" />

        {/* Quick-expand Instruments icon */}
        <button
          type="button"
          onClick={() => {
            onChangeActiveTab('instruments');
            onChangeCollapsed(false);
          }}
          title="Open Instruments (PSU & Function Generator)"
          aria-label="Open Instruments"
          className={`relative w-8 h-8 rounded-md flex items-center justify-center border transition-colors cursor-pointer ${
            activeTab === 'instruments'
              ? 'bg-[#222b35] border-cyan-400/45 text-cyan-300'
              : 'bg-transparent border-transparent text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#1e2630]'
          }`}
        >
          <Sliders size={15} />
          {(psu.enabled && psuActiveInLab) || (funcGen.enabled && funcGenActiveInLab) ? (
            <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-[#39FF9C] shadow-[0_0_5px_#39FF9C]" />
          ) : null}
        </button>

        {/* Quick-expand Parts icon */}
        <button
          type="button"
          onClick={() => {
            onChangeActiveTab('parts');
            onChangeCollapsed(false);
          }}
          title="Open Parts Drawer"
          aria-label="Open Parts Drawer"
          className={`relative w-8 h-8 rounded-md flex items-center justify-center border transition-colors cursor-pointer ${
            activeTab === 'parts'
              ? 'bg-[#222b35] border-cyan-400/45 text-cyan-300'
              : 'bg-transparent border-transparent text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#1e2630]'
          }`}
        >
          <Cpu size={15} />
          {selectedDrawerItem && (
            <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-cyan-400 shadow-[0_0_5px_#22d3ee]" />
          )}
        </button>

        {/* Subtle vertical live readout footer */}
        <div className="mt-auto pb-1 flex flex-col items-center gap-1.5 text-[9px] font-mono-tabular text-[#64748B]">
          {psuActiveInLab && (
            <span
              title={`PSU: ${psuMeasuredVoltage.toFixed(1)} V`}
              className="writing-vertical text-emerald-300/80 font-semibold"
              style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
            >
              {psu.enabled ? `${psuMeasuredVoltage.toFixed(1)}V` : 'STBY'}
            </span>
          )}
          {funcGenActiveInLab && (
            <span
              title={`Func Gen: ${funcGen.frequency} Hz`}
              className="text-cyan-300/80 font-semibold"
              style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
            >
              {funcGen.enabled
                ? funcGen.frequency >= 1000
                  ? `${(funcGen.frequency / 1000).toFixed(1)}k`
                  : `${Math.round(funcGen.frequency)}Hz`
                : 'MUTE'}
            </span>
          )}
        </div>
      </aside>
    );
  }

  return (
    <aside
      aria-label="Equipment Rack"
      className="w-[256px] shrink-0 bg-[#151b22]/95 border-r border-black/60 shadow-[inset_-1px_0_0_rgba(255,255,255,0.05)] flex flex-col min-h-0 select-none transition-[width] duration-200 ease-out"
    >
      {/* Top Tab Switcher + Collapse Button */}
      <div className="px-2 py-1.5 border-b border-slate-800/80 flex items-center justify-between gap-1.5 shrink-0">
        <div
          role="tablist"
          aria-label="Left panel section"
          className="flex-1 grid grid-cols-2 bg-[#0f141a] p-0.5 rounded-md border border-slate-700/70 shadow-[inset_0_1px_2px_rgba(0,0,0,0.75)]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'instruments'}
            onClick={() => onChangeActiveTab('instruments')}
            className={`py-1 px-2 rounded text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'instruments'
                ? 'bg-gradient-to-b from-[#303b47] to-[#232b34] text-cyan-200 border border-cyan-400/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]'
                : 'text-[#94A3B8] hover:text-[#F1F5F9] border border-transparent'
            }`}
          >
            <Sliders size={11} />
            <span>Instruments</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'parts'}
            onClick={() => onChangeActiveTab('parts')}
            className={`py-1 px-2 rounded text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'parts'
                ? 'bg-gradient-to-b from-[#303b47] to-[#232b34] text-cyan-200 border border-cyan-400/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]'
                : 'text-[#94A3B8] hover:text-[#F1F5F9] border border-transparent'
            }`}
          >
            <Cpu size={11} />
            <span>Parts</span>
            {selectedDrawerItem && (
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shrink-0" />
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={() => onChangeCollapsed(true)}
          title="Collapse left panel"
          aria-label="Collapse left panel"
          className="vb-btn h-7 w-7 rounded flex items-center justify-center text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer shrink-0"
        >
          <ChevronsLeft size={14} />
        </button>
      </div>

      {/* Tab Content */}
      {activeTab === 'instruments' ? (
        <div className="p-2 flex flex-col gap-2 flex-1 min-h-0 overflow-y-auto vb-scroll">
          <BenchPowerSupply
            settings={psu}
            measuredVoltage={psuMeasuredVoltage}
            measuredCurrent={psuMeasuredCurrent}
            inCurrentLimit={psuInCurrentLimit}
            isActiveInLab={psuActiveInLab}
            expanded={psuExpanded}
            onToggleExpanded={togglePsuExpanded}
            onChange={onChangePsu}
          />

          <FunctionGenerator
            settings={funcGen}
            isActiveInLab={funcGenActiveInLab}
            expanded={funcGenExpanded}
            onToggleExpanded={toggleFuncGenExpanded}
            onChange={onChangeFuncGen}
            onSelectWaveform={onSelectWaveform}
          />
        </div>
      ) : (
        <div className="p-2 flex flex-col flex-1 min-h-0 overflow-hidden">
          <ComponentDrawer
            selectedComponentId={selectedDrawerItem?.id ?? null}
            onSelectComponent={onSelectDrawerItem}
            isDiyMode={isDiyMode}
          />
        </div>
      )}
    </aside>
  );
}
