import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  GripHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { Circuit, SimulationResult } from '../engine';
import { createContinuityBeeper } from '../utils/continuityAudio';
import type { ContinuityBeeper } from '../utils/continuityAudio';
import {
  CONTINUITY_THRESHOLD_OHMS,
  formatDmmCurrent,
  formatDmmResistance,
  formatDmmVoltage,
  measureOffPowerResistance,
} from '../utils/dmmMeasurement';
import type { DmmMode, DmmState } from '../utils/dmmMeasurement';

export interface MultimeterWidgetProps {
  dmm: DmmState;
  circuit: Circuit;
  result: SimulationResult;
  onChangeDmm: (patch: Partial<DmmState>) => void;
  onClose: () => void;
}

const MODE_BUTTONS: readonly { id: DmmMode; label: string; title: string }[] = [
  { id: 'V', label: 'V', title: 'DC / AC RMS Voltage between Red (+) and Black (−) leads' },
  { id: 'I', label: 'I', title: 'Branch Current on clicked component' },
  { id: 'OHM', label: 'Ω', title: 'Off-Power Equivalent Resistance between two nodes' },
  { id: 'CONT', label: '🔊', title: 'Continuity Test (< 50 Ω 2 kHz audible beep)' },
];

function getNodeShortLabel(circuit: Circuit, result: SimulationResult, nodeId: string | null): string {
  if (!nodeId) return '—';
  const nodeMeta = circuit.nodes?.find((n) => n.id === nodeId);
  if (nodeMeta?.label) return nodeMeta.label;
  if (result.nodes[nodeId]?.isGround) return 'GND';
  return nodeId;
}

export function MultimeterWidget({
  dmm,
  circuit,
  result,
  onChangeDmm,
  onClose,
}: MultimeterWidgetProps) {
  const [pos, setPos] = useState<{ x: number; y: number }>({ x: 14, y: 46 });
  const dragRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const beeperRef = useRef<ContinuityBeeper | null>(null);

  // Lightweight rolling voltage history for AC RMS readout between arbitrary Red & Black nodes
  const vHistoryRef = useRef<{ key: string; samples: number[] }>({
    key: '',
    samples: [],
  });
  const [rmsStats, setRmsStats] = useState<{ vDc: number; vRms: number; vAcRms: number }>({
    vDc: 0,
    vRms: 0,
    vAcRms: 0,
  });

  const hasGround = useMemo(
    () =>
      circuit.components.some((c) => c.type === 'ground') ||
      (circuit.nodes?.some((n) => n.isGround) ?? false),
    [circuit],
  );

  const groundNodeId = useMemo(() => {
    const gndComp = circuit.components.find((c) => c.type === 'ground');
    if (gndComp && gndComp.type === 'ground') return gndComp.terminals.gnd;
    return circuit.nodes?.find((n) => n.isGround)?.id ?? 'gnd';
  }, [circuit]);

  const vDiff = useMemo(() => {
    if (!dmm.redNodeId || !dmm.blackNodeId) return null;
    const vr = result.nodeVoltages[dmm.redNodeId];
    const vb = result.nodeVoltages[dmm.blackNodeId];
    if (vr === undefined || vb === undefined) return null;
    return vr - vb;
  }, [dmm.blackNodeId, dmm.redNodeId, result.nodeVoltages]);

  // Update rolling DC / AC RMS window on each snapshot tick while in V mode
  useEffect(() => {
    if (!dmm.open || dmm.mode !== 'V' || vDiff === null) return;
    const key = `${circuit.id ?? ''}|${dmm.redNodeId ?? ''}|${dmm.blackNodeId ?? ''}`;
    if (vHistoryRef.current.key !== key) {
      vHistoryRef.current = { key, samples: [] };
    }
    const samples = vHistoryRef.current.samples;
    samples.push(vDiff);
    if (samples.length > 48) {
      samples.shift();
    }
    let sum = 0;
    let sumSq = 0;
    for (const s of samples) {
      sum += s;
      sumSq += s * s;
    }
    const n = samples.length || 1;
    const vDc = sum / n;
    const vRms = Math.sqrt(sumSq / n);
    const vAcRms = Math.sqrt(Math.max(0, sumSq / n - vDc * vDc));
    setRmsStats({ vDc, vRms, vAcRms });
  }, [circuit.id, dmm.blackNodeId, dmm.mode, dmm.open, dmm.redNodeId, result.time, vDiff]);

  // Off-power resistance calculation (memoized to topology + probe nodes; zero 60fps overhead)
  const measuredOhms = useMemo<number | null>(() => {
    if (!dmm.open || (dmm.mode !== 'OHM' && dmm.mode !== 'CONT')) return null;
    if (!dmm.redNodeId || !dmm.blackNodeId) return null;
    return measureOffPowerResistance(circuit, dmm.redNodeId, dmm.blackNodeId);
  }, [circuit, dmm.blackNodeId, dmm.mode, dmm.open, dmm.redNodeId]);

  const isContinuityShort =
    dmm.open &&
    dmm.mode === 'CONT' &&
    measuredOhms !== null &&
    Number.isFinite(measuredOhms) &&
    measuredOhms < CONTINUITY_THRESHOLD_OHMS;

  // Web Audio API 2 kHz continuity oscillator lifecycle
  useEffect(() => {
    const beeper = createContinuityBeeper(false);
    beeperRef.current = beeper;
    return () => {
      beeper.dispose();
      beeperRef.current = null;
    };
  }, []);

  useEffect(() => {
    beeperRef.current?.setMuted(dmm.muted);
  }, [dmm.muted]);

  useEffect(() => {
    beeperRef.current?.setActive(isContinuityShort);
  }, [isContinuityShort]);

  // Drag handler for floating handheld meter
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!dragRef.current) return;
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      setPos({
        x: Math.max(8, dragRef.current.originX + dx),
        y: Math.max(8, dragRef.current.originY + dy),
      });
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  if (!dmm.open) return null;

  const handleHeaderPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.stopPropagation();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX: pos.x,
      originY: pos.y,
    };
  };

  // Compute formatted primary LCD readout & sub-label
  let primaryValue = '---';
  let primaryUnit = '';
  let subReadout = '';
  let lcdColorClass = 'vb-lcd-green';

  if (dmm.mode === 'V') {
    if (vDiff === null) {
      primaryValue = '----';
      primaryUnit = 'V';
      subReadout = 'Click 2 nodes to place Red (+) & Black (−)';
    } else {
      const hasAc = rmsStats.vAcRms > 0.04;
      if (hasAc) {
        const fmt = formatDmmVoltage(rmsStats.vRms);
        primaryValue = fmt.value.replace(/^\+/, '');
        primaryUnit = `${fmt.unit}rms`;
        subReadout = `DC ${rmsStats.vDc.toFixed(2)}V · AC ${rmsStats.vAcRms.toFixed(2)}Vrms`;
        lcdColorClass = 'vb-lcd-cyan';
      } else {
        const fmt = formatDmmVoltage(vDiff);
        primaryValue = fmt.value;
        primaryUnit = fmt.unit;
        subReadout = 'DC Auto-Range';
        lcdColorClass = 'vb-lcd-green';
      }
    }
  } else if (dmm.mode === 'I') {
    const comp = dmm.currentComponentId
      ? circuit.components.find((c) => c.id === dmm.currentComponentId)
      : null;
    const ro = comp ? result.components[comp.id] : undefined;
    if (!comp || !ro) {
      primaryValue = '----';
      primaryUnit = 'mA';
      subReadout = 'Click any component to measure branch I';
    } else {
      const amps =
        comp.type === 'npn_bjt'
          ? (ro.ic ?? ro.current)
          : comp.type === 'nmos'
            ? (ro.id ?? ro.current)
            : comp.type === 'relay'
              ? (ro.coilCurrent ?? ro.current)
              : ro.current;
      const fmt = formatDmmCurrent(amps);
      primaryValue = fmt.value;
      primaryUnit = fmt.unit;
      subReadout = `Branch ${comp.id} · P = ${(Math.abs(ro.power) * 1000).toFixed(1)} mW`;
      lcdColorClass = 'vb-lcd-amber';
    }
  } else if (dmm.mode === 'OHM') {
    if (measuredOhms === null) {
      primaryValue = '----';
      primaryUnit = 'Ω';
      subReadout = 'Click 2 nodes (off-power passive solve)';
    } else {
      const fmt = formatDmmResistance(measuredOhms);
      primaryValue = fmt.value;
      primaryUnit = fmt.unit;
      subReadout = Number.isFinite(measuredOhms) ? 'Off-Power Passive R_eq' : 'Open Circuit (OL)';
      lcdColorClass = Number.isFinite(measuredOhms) ? 'vb-lcd-cyan' : 'vb-lcd-amber';
    }
  } else if (dmm.mode === 'CONT') {
    if (measuredOhms === null) {
      primaryValue = '----';
      primaryUnit = 'Ω';
      subReadout = 'Click 2 nodes · Beeps < 50 Ω';
    } else {
      const fmt = formatDmmResistance(measuredOhms);
      primaryValue = fmt.value;
      primaryUnit = fmt.unit;
      subReadout = isContinuityShort
        ? 'CONTINUITY (< 50 Ω) · 2 kHz BEEP'
        : 'NO CONTINUITY (≥ 50 Ω)';
      lcdColorClass = isContinuityShort ? 'vb-lcd-green' : 'vb-lcd-amber';
    }
  }

  const redLabel = getNodeShortLabel(circuit, result, dmm.redNodeId);
  const blackLabel = getNodeShortLabel(circuit, result, dmm.blackNodeId);

  return (
    <aside
      aria-label="Handheld Digital Multimeter"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
      className="absolute z-30 w-[244px] rounded-xl vb-bezel-panel border border-slate-600/75 shadow-[0_18px_42px_rgba(0,0,0,0.72)] select-none overflow-hidden"
    >
      {/* Draggable Matte Bezel Header */}
      <div
        onPointerDown={handleHeaderPointerDown}
        className="px-2.5 py-1.5 bg-[#1b222a] border-b border-black/65 flex items-center justify-between gap-1.5 cursor-grab active:cursor-grabbing"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <GripHorizontal size={12} className="text-slate-500 shrink-0" />
          <span className="panel-silkscreen !text-amber-300 tracking-[0.14em]">VB-DMM 4</span>
          {dmm.collapsed && (
            <span className={`font-mono-tabular text-[11px] font-bold truncate ${lcdColorClass}`}>
              {primaryValue} {primaryUnit}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {dmm.mode === 'CONT' && (
            <button
              type="button"
              onClick={() => onChangeDmm({ muted: !dmm.muted })}
              aria-label={dmm.muted ? 'Unmute continuity buzzer' : 'Mute continuity buzzer'}
              title={dmm.muted ? 'Unmute 2 kHz continuity beep' : 'Mute 2 kHz continuity beep'}
              className={`w-5 h-5 rounded flex items-center justify-center border cursor-pointer ${
                dmm.muted
                  ? 'bg-slate-800/80 border-slate-700 text-slate-400'
                  : 'bg-emerald-950/70 border-emerald-500/50 text-emerald-300'
              }`}
            >
              {dmm.muted ? <VolumeX size={11} /> : <Volume2 size={11} />}
            </button>
          )}
          <button
            type="button"
            onClick={() => onChangeDmm({ collapsed: !dmm.collapsed })}
            aria-label={dmm.collapsed ? 'Expand multimeter' : 'Collapse multimeter'}
            className="w-5 h-5 rounded flex items-center justify-center text-[#94A3B8] hover:text-white hover:bg-slate-700/60 cursor-pointer"
          >
            {dmm.collapsed ? <ChevronDown size={12} /> : <ChevronUp size={12} />}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close multimeter"
            className="w-5 h-5 rounded flex items-center justify-center text-[#94A3B8] hover:text-white hover:bg-slate-700/60 cursor-pointer"
          >
            <X size={12} />
          </button>
        </div>
      </div>

      {!dmm.collapsed && (
        <div className="p-2.5 space-y-2 bg-[#141b22]/96">
          {/* Recessed Auto-Ranging LCD Readout */}
          <div className="rounded-lg vb-lcd px-2.5 py-2 border border-slate-700/80">
            <div className="flex items-center justify-between text-[9px] font-mono-tabular uppercase tracking-[0.08em] text-[#94A3B8] mb-0.5">
              <span>
                {dmm.mode === 'V'
                  ? 'VOLTS (DC/RMS)'
                  : dmm.mode === 'I'
                    ? 'BRANCH AMPS'
                    : dmm.mode === 'OHM'
                      ? 'RESISTANCE (OFF-PWR)'
                      : 'CONTINUITY (<50Ω)'}
              </span>
              {isContinuityShort && (
                <span className="px-1 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 font-bold animate-pulse">
                  BEEP
                </span>
              )}
            </div>

            <div className="flex items-baseline justify-end gap-1.5 font-mono-tabular leading-none py-0.5">
              <span className={`text-[24px] font-bold lcd-digits ${lcdColorClass}`}>
                {primaryValue}
              </span>
              <span className="text-[12px] font-semibold text-[#94A3B8] min-w-[24px]">
                {primaryUnit}
              </span>
            </div>

            <div className="text-[9.5px] font-mono-tabular text-[#94A3B8] truncate text-right mt-1">
              {subReadout}
            </div>
          </div>

          {/* 4-Mode Selector Dial Strip */}
          <div
            role="radiogroup"
            aria-label="Multimeter measurement mode"
            className="grid grid-cols-4 gap-1 bg-[#0e141b] p-0.5 rounded-md border border-slate-700/70"
          >
            {MODE_BUTTONS.map((btn) => {
              const active = dmm.mode === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  title={btn.title}
                  onClick={() => onChangeDmm({ mode: btn.id })}
                  className={`py-1 rounded text-[11px] font-bold font-mono-tabular transition-all cursor-pointer border ${
                    active
                      ? 'bg-amber-500/20 text-amber-200 border-amber-400/60 shadow-[0_0_8px_rgba(245,158,11,0.2)]'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9] border-transparent'
                  }`}
                >
                  {btn.label}
                </button>
              );
            })}
          </div>

          {/* Probe Lead Terminals */}
          {dmm.mode === 'I' ? (
            <div className="rounded-md bg-[#0e141b] border border-slate-700/70 px-2 py-1.5 flex items-center justify-between gap-2 text-[10.5px] font-mono-tabular">
              <span className="text-[#94A3B8]">Series Probe:</span>
              <span className="font-semibold text-amber-200 truncate">
                {dmm.currentComponentId ?? 'Click any component'}
              </span>
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onChangeDmm({ activeLead: 'red' })}
                  className={`px-2 py-1 rounded-md border text-left transition-all cursor-pointer ${
                    dmm.activeLead === 'red'
                      ? 'bg-red-950/75 border-red-400/75 shadow-[0_0_8px_rgba(239,68,68,0.25)]'
                      : 'bg-[#0e141b] border-slate-700/70 hover:border-red-500/40'
                  }`}
                >
                  <div className="flex items-center justify-between text-[9px] font-bold uppercase tracking-[0.06em] text-red-300">
                    <span>RED (+)</span>
                    {dmm.activeLead === 'red' && <span className="text-[8px]">ARMED</span>}
                  </div>
                  <div className="font-mono-tabular text-[10.5px] text-[#F1F5F9] truncate mt-0.5">
                    {redLabel}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onChangeDmm({ activeLead: 'black' })}
                  className={`px-2 py-1 rounded-md border text-left transition-all cursor-pointer ${
                    dmm.activeLead === 'black'
                      ? 'bg-slate-800/90 border-cyan-400/75 shadow-[0_0_8px_rgba(34,211,238,0.2)]'
                      : 'bg-[#0e141b] border-slate-700/70 hover:border-slate-500'
                  }`}
                >
                  <div className="flex items-center justify-between text-[9px] font-bold uppercase tracking-[0.06em] text-slate-300">
                    <span>BLK (−)</span>
                    {dmm.activeLead === 'black' && (
                      <span className="text-[8px] text-cyan-300">ARMED</span>
                    )}
                  </div>
                  <div className="font-mono-tabular text-[10.5px] text-[#F1F5F9] truncate mt-0.5">
                    {blackLabel}
                  </div>
                </button>
              </div>

              <div className="flex items-center justify-between gap-1.5 text-[9.5px] font-mono-tabular">
                <button
                  type="button"
                  onClick={() =>
                    onChangeDmm({
                      redNodeId: dmm.blackNodeId,
                      blackNodeId: dmm.redNodeId,
                    })
                  }
                  className="vb-btn px-2 py-0.5 rounded text-[#CBD5E1] hover:text-white flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeftRight size={10} />
                  <span>Swap</span>
                </button>

                {hasGround && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeDmm({ blackNodeId: groundNodeId, activeLead: 'red' })
                    }
                    className="vb-btn px-2 py-0.5 rounded text-[#CBD5E1] hover:text-emerald-200 cursor-pointer"
                  >
                    BLK → GND
                  </button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    onChangeDmm({
                      redNodeId: null,
                      blackNodeId: hasGround ? groundNodeId : null,
                      activeLead: 'red',
                    })
                  }
                  className="vb-btn px-2 py-0.5 rounded text-[#94A3B8] hover:text-white cursor-pointer"
                >
                  Reset
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
