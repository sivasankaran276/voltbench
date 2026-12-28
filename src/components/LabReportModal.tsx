import {
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  FileCode2,
  FileDown,
  FileSpreadsheet,
  FileText,
  ImageDown,
  Info,
  Printer,
  RefreshCw,
  Table2,
  User,
  Wrench,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { RefObject } from 'react';
import type {
  BenchPsuSettings,
  FunctionGenSettings,
  LabPreset,
} from '../data/starterCircuits';
import { solveDC } from '../engine';
import type { Circuit, SimulationResult } from '../engine';
import type { AcBodeResult } from '../engine/acSolver';
import {
  downloadBuildListCsv,
  downloadBuildListMarkdown,
  generateBuildList,
  openPrintableBomSheet,
} from '../utils/bomExport';
import type { DcPlotData } from '../utils/dcSweepRenderer';
import type {
  ComponentOverride,
  DsoRingBuffer,
  ScopeMetrics,
  ScopeMode,
} from '../hooks/useSimulation';
import {
  captureDsoCanvasSnapshot,
  captureStageSvgSnapshot,
  downloadLabSnapshotPng,
  downloadObservationCsv,
  loadStudentMeta,
  openPrintableLabReport,
  saveStudentMeta,
} from '../utils/labReportExport';
import type {
  CapturedDsoPng,
  CapturedStageSvg,
  StudentReportMeta,
} from '../utils/labReportExport';
import { generateLabObservationTable } from '../utils/labSweep';
import { downloadSpiceNetlist, generateSpiceNetlist } from '../utils/spiceExport';

export interface LabReportModalProps {
  open: boolean;
  onClose: () => void;
  preset: LabPreset;
  psu: BenchPsuSettings;
  funcGen: FunctionGenSettings;
  componentOverrides: Record<string, ComponentOverride>;
  activeCircuit: Circuit;
  result?: SimulationResult;
  dsoBufferRef: RefObject<DsoRingBuffer>;
  voltsPerDiv: number;
  timePerDiv: number;
  verticalPosition: number;
  ch1Label: string;
  ch2Label: string;
  metrics: ScopeMetrics;
  scopeMode?: ScopeMode;
  bodeResult?: AcBodeResult | null;
  dcPlotData?: DcPlotData | null;
}

export function LabReportModal(props: LabReportModalProps) {
  if (!props.open) return null;
  return <LabReportModalContent {...props} />;
}

function LabReportModalContent({
  onClose,
  preset,
  psu,
  funcGen,
  componentOverrides,
  activeCircuit,
  result,
  dsoBufferRef,
  voltsPerDiv,
  timePerDiv,
  verticalPosition,
  ch1Label,
  ch2Label,
  metrics,
  scopeMode = 'time',
  bodeResult = null,
  dcPlotData = null,
}: LabReportModalProps) {
  const [student, setStudent] = useState<StudentReportMeta>(() => loadStudentMeta());
  const [stageSvg, setStageSvg] = useState<CapturedStageSvg | null>(null);
  const [dsoPng, setDsoPng] = useState<CapturedDsoPng | null>(null);
  const [busyAction, setBusyAction] = useState<'pdf' | 'csv' | 'png' | 'cir' | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [copiedCir, setCopiedCir] = useState(false);
  const [activeSheetTab, setActiveSheetTab] = useState<'observations' | 'bom'>('observations');
  const [checkedNets, setCheckedNets] = useState<Record<string, boolean>>({});

  const captureVisuals = useCallback(() => {
    setStageSvg(captureStageSvgSnapshot());
    setDsoPng(
      captureDsoCanvasSnapshot({
        buffer: dsoBufferRef.current,
        voltsPerDiv,
        timePerDiv,
        verticalPosition,
        scopeMode,
        bodeResult,
        dcPlotData,
      }),
    );
  }, [bodeResult, dcPlotData, dsoBufferRef, scopeMode, timePerDiv, verticalPosition, voltsPerDiv]);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      captureVisuals();
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [captureVisuals]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const observationTable = useMemo(
    () =>
      generateLabObservationTable({
        preset,
        psu,
        funcGen,
        componentOverrides,
        diyCircuit: activeCircuit,
      }),
    [activeCircuit, componentOverrides, funcGen, preset, psu],
  );

  const buildList = useMemo(
    () =>
      generateBuildList(activeCircuit, result ?? solveDC(activeCircuit), {
        title: preset.name,
        presetCode: preset.code,
      }),
    [activeCircuit, preset.code, preset.name, result],
  );

  const handleStudentChange = (field: keyof StudentReportMeta, value: string) => {
    setStudent((prev) => {
      const next = { ...prev, [field]: value };
      saveStudentMeta(next);
      return next;
    });
  };

  const handlePrintPdf = () => {
    setBusyAction('pdf');
    try {
      const ok = openPrintableLabReport({
        preset,
        table: observationTable,
        student,
        stageSvg,
        dsoPng,
        ch1Label,
        ch2Label,
        metrics,
        bodeResult,
        dcPlotData,
      });
      setStatusNotice(
        ok
          ? 'Print preview opened — choose "Save as PDF" in your print dialog.'
          : 'Unable to open print preview in this browser.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadCsv = () => {
    setBusyAction('csv');
    try {
      downloadObservationCsv(observationTable);
      setStatusNotice('Observation CSV downloaded (includes Bench Measured & % Error columns).');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadPng = async () => {
    setBusyAction('png');
    try {
      const ok = await downloadLabSnapshotPng({
        preset,
        student,
        stageSvg,
        dsoPng,
        ch1Label,
        ch2Label,
        metrics,
        bodeResult,
        dcPlotData,
      });
      setStatusNotice(
        ok ? 'Dark-studio Circuit + DSO Snapshot PNG saved.' : 'Snapshot PNG export failed.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadSpice = () => {
    setBusyAction('cir');
    try {
      downloadSpiceNetlist(activeCircuit, {
        title: preset.name,
        presetCode: preset.code,
        timePerDiv,
        author: student.name,
      });
      setStatusNotice(
        'SPICE netlist (.cir) downloaded — ready to open directly in LTspice, ngspice, or KiCad.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopySpice = async () => {
    const cir = generateSpiceNetlist(activeCircuit, {
      title: preset.name,
      presetCode: preset.code,
      timePerDiv,
      author: student.name,
    });
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(cir);
        setCopiedCir(true);
        window.setTimeout(() => setCopiedCir(false), 1800);
        setStatusNotice('SPICE .cir netlist copied to clipboard.');
        return;
      }
      setStatusNotice('Clipboard access unavailable — use Download SPICE (.cir) instead.');
    } catch {
      setStatusNotice('Clipboard copy blocked — use Download SPICE (.cir) instead.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="lab-report-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/70 backdrop-blur-[3px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] vb-bezel-panel rounded-xl overflow-hidden flex flex-col border border-slate-600/60 shadow-[0_24px_60px_rgba(0,0,0,0.75)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-4 py-3 bg-[#1b222a] border-b border-black/60 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-md bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center shrink-0">
              <FileDown size={15} className="text-cyan-300" />
            </div>
            <div className="min-w-0">
              <h2
                id="lab-report-modal-title"
                className="font-display text-[15px] font-bold tracking-[-0.01em] text-[#F1F5F9] truncate"
              >
                Pre-Lab Verification &amp; Observation Sheet Export
              </h2>
              <p className="text-[11px] font-mono-tabular text-cyan-300/90 truncate">
                {preset.name}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="vb-btn w-7 h-7 rounded flex items-center justify-center text-[#CBD5E1] hover:text-[#F1F5F9] cursor-pointer shrink-0"
          >
            <X size={14} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto vb-scroll p-4 space-y-4 bg-[#121820]">
          {/* Student Header Fields (saved in localStorage) */}
          <div className="vb-card rounded-lg p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 panel-silkscreen text-[#CBD5E1]">
                <User size={12} className="text-amber-300" />
                <span>Student Sheet Header (Optional · Auto-Saved)</span>
              </div>
              <span className="text-[10px] text-[#64748B] font-mono-tabular">
                Leave blank for handwritten fill-in lines
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <label className="space-y-1 block">
                <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#94A3B8]">
                  Student Name
                </span>
                <input
                  type="text"
                  value={student.name}
                  onChange={(e) => handleStudentChange('name', e.target.value)}
                  placeholder="e.g. Aarav Sharma"
                  className="w-full px-2.5 py-1.5 rounded bg-[#0c1219] border border-slate-700/80 text-[12px] text-[#F1F5F9] placeholder:text-slate-600 focus:outline-none focus:border-cyan-400/70"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#94A3B8]">
                  Roll No.
                </span>
                <input
                  type="text"
                  value={student.rollNo}
                  onChange={(e) => handleStudentChange('rollNo', e.target.value)}
                  placeholder="e.g. 23ECE042"
                  className="w-full px-2.5 py-1.5 rounded bg-[#0c1219] border border-slate-700/80 text-[12px] font-mono-tabular text-[#F1F5F9] placeholder:text-slate-600 focus:outline-none focus:border-cyan-400/70"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#94A3B8]">
                  Batch / Dept
                </span>
                <input
                  type="text"
                  value={student.batchDept}
                  onChange={(e) => handleStudentChange('batchDept', e.target.value)}
                  placeholder="e.g. ECE · Batch B2"
                  className="w-full px-2.5 py-1.5 rounded bg-[#0c1219] border border-slate-700/80 text-[12px] text-[#F1F5F9] placeholder:text-slate-600 focus:outline-none focus:border-cyan-400/70"
                />
              </label>
            </div>
          </div>

          {/* Captured Thumbnail Status Strip */}
          <div className="vb-card rounded-lg p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="panel-silkscreen text-[#CBD5E1]">Visual Captures</span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono-tabular font-semibold border ${
                    stageSvg
                      ? 'bg-emerald-950/60 text-emerald-300 border-emerald-500/40'
                      : 'bg-amber-950/60 text-amber-300 border-amber-500/40'
                  }`}
                >
                  {stageSvg ? <CheckCircle2 size={10} /> : <Info size={10} />}
                  <span>{stageSvg ? '2D Circuit SVG Ready' : '2D SVG Inactive (3D / Mobile)'}</span>
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono-tabular font-semibold border ${
                    dsoPng
                      ? 'bg-cyan-950/60 text-cyan-300 border-cyan-500/40'
                      : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}
                >
                  <CheckCircle2 size={10} />
                  <span>
                    {dsoPng
                      ? dsoPng.mode === 'dc'
                        ? 'Live DC I–V Plot Ready'
                        : dsoPng.mode === 'bode'
                          ? 'Live Bode Plot Ready'
                          : dsoPng.mode === 'fft'
                            ? 'Live FFT Plot Ready'
                            : dsoPng.mode === 'xy'
                              ? 'Live XY Plot Ready'
                              : 'Live DSO Trace Ready'
                      : 'DSO Unavailable'}
                  </span>
                </span>
              </div>

              <button
                type="button"
                onClick={captureVisuals}
                className="vb-btn px-2 py-1 rounded text-[10.5px] font-semibold text-[#CBD5E1] hover:text-[#F1F5F9] flex items-center gap-1 cursor-pointer shrink-0"
              >
                <RefreshCw size={11} />
                <span>Re-capture</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="rounded-md bg-[#0a1017] border border-slate-700/70 p-2 flex flex-col gap-1.5">
                <span className="text-[9.5px] font-mono-tabular uppercase tracking-[0.08em] text-[#94A3B8]">
                  Circuit Stage Thumbnail
                </span>
                <div className="h-24 flex items-center justify-center overflow-hidden rounded bg-[#0d131a]">
                  {stageSvg ? (
                    <img
                      src={stageSvg.dataUrl}
                      alt="Captured 2D circuit thumbnail"
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-[10.5px] text-[#64748B] text-center px-3">
                      Switch to Breadboard, Hybrid, or Schematic view to embed 2D SVG diagram.
                    </span>
                  )}
                </div>
              </div>

              <div className="rounded-md bg-[#0a1017] border border-slate-700/70 p-2 flex flex-col gap-1.5">
                <span className="text-[9.5px] font-mono-tabular uppercase tracking-[0.08em] text-[#94A3B8]">
                  {dsoPng?.mode === 'dc'
                    ? 'DC Sweep / I–V Characteristics'
                    : dsoPng?.mode === 'bode'
                      ? 'Bode Frequency Response'
                      : dsoPng?.mode === 'fft'
                        ? 'FFT Spectrum Thumbnail'
                        : dsoPng?.mode === 'xy'
                          ? 'XY Lissajous Thumbnail'
                          : `DSO Waveform Thumbnail (${ch1Label} · ${ch2Label})`}
                </span>
                <div className="h-24 flex items-center justify-center overflow-hidden rounded bg-[#071115]">
                  {dsoPng ? (
                    <img
                      src={dsoPng.dataUrl}
                      alt="Captured DSO oscilloscope thumbnail"
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-[10.5px] text-[#64748B]">No DSO samples available.</span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Sheet Mode Switcher: Observation Table vs. Build It For Real (BOM & Wiring) */}
          <div className="vb-card rounded-lg p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                role="tablist"
                aria-label="Lab report sheet view"
                className="flex items-center bg-[#0f141a] p-0.5 rounded border border-slate-700/70"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSheetTab === 'observations'}
                  onClick={() => setActiveSheetTab('observations')}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-all ${
                    activeSheetTab === 'observations'
                      ? 'bg-[#2b3540] text-cyan-200 border border-cyan-400/35'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9] border border-transparent'
                  }`}
                >
                  <Table2 size={12} />
                  <span>Observation Table</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSheetTab === 'bom'}
                  onClick={() => setActiveSheetTab('bom')}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-all ${
                    activeSheetTab === 'bom'
                      ? 'bg-[#2b3540] text-amber-200 border border-amber-400/40'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9] border border-transparent'
                  }`}
                >
                  <Wrench size={12} />
                  <span>Build It For Real (BOM &amp; Wiring)</span>
                </button>
              </div>

              {activeSheetTab === 'observations' ? (
                <span className="text-[10px] font-mono-tabular text-[#94A3B8]">
                  {observationTable.rows.length} rows · Headless MNA Solver
                </span>
              ) : (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      downloadBuildListMarkdown(buildList);
                      setStatusNotice('Build It For Real BOM & Wiring Markdown (.md) downloaded.');
                    }}
                    className="vb-btn px-2 py-1 rounded text-[10.5px] font-semibold text-[#F1F5F9] hover:text-cyan-200 flex items-center gap-1 cursor-pointer"
                  >
                    <FileText size={11} className="text-cyan-300" />
                    <span>BOM .md</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      downloadBuildListCsv(buildList);
                      setStatusNotice('Build It For Real BOM & Wiring CSV (.csv) downloaded.');
                    }}
                    className="vb-btn px-2 py-1 rounded text-[10.5px] font-semibold text-[#F1F5F9] hover:text-emerald-200 flex items-center gap-1 cursor-pointer"
                  >
                    <FileSpreadsheet size={11} className="text-emerald-400" />
                    <span>BOM .csv</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const ok = openPrintableBomSheet(buildList);
                      setStatusNotice(
                        ok
                          ? 'Printable BOM & Wiring Checklist opened.'
                          : 'Popup blocked — use BOM .md or BOM .csv download instead.',
                      );
                    }}
                    className="vb-btn px-2 py-1 rounded text-[10.5px] font-semibold text-[#F1F5F9] hover:text-amber-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Printer size={11} className="text-amber-300" />
                    <span>Print BOM</span>
                  </button>
                </div>
              )}
            </div>

            {activeSheetTab === 'observations' ? (
              <>
                <p className="text-[11px] text-[#94A3B8]">{observationTable.sweepDescription}</p>

                <div className="overflow-x-auto vb-scroll rounded-md border border-slate-700/80">
                  <table className="w-full border-collapse text-[11px] font-mono-tabular">
                    <thead>
                      <tr className="bg-[#182029] text-[#CBD5E1]">
                        {observationTable.columns.map((col) => {
                          const isBench = col === 'Bench Measured' || col === '% Error';
                          return (
                            <th
                              key={col}
                              className={`px-2.5 py-2 text-left font-semibold border-b border-r border-slate-700/70 last:border-r-0 whitespace-nowrap ${
                                isBench ? 'bg-amber-950/35 text-amber-200' : ''
                              }`}
                            >
                              {col}
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {observationTable.rows.map((row, rIdx) => (
                        <tr
                          key={rIdx}
                          className="odd:bg-[#0e141c] even:bg-[#111821] hover:bg-[#17212d] transition-colors"
                        >
                          {row.map((cell, cIdx) => {
                            const colName = observationTable.columns[cIdx] ?? '';
                            const isBench = colName === 'Bench Measured' || colName === '% Error';
                            const isAlert =
                              cell.includes('OVERHEAT') ||
                              cell.includes('OVERCURRENT') ||
                              cell.includes('CLIPPED') ||
                              cell.includes('CLAMPED');
                            const isSafe =
                              cell.startsWith('Safe') || cell === 'Linear' || cell === 'Nominal';

                            return (
                              <td
                                key={cIdx}
                                className={`px-2.5 py-1.5 border-b border-r border-slate-800/80 last:border-r-0 whitespace-nowrap ${
                                  isBench
                                    ? 'bg-amber-950/10 text-slate-600 italic min-w-[92px]'
                                    : isAlert
                                      ? 'text-red-300 font-semibold'
                                      : isSafe
                                        ? 'text-emerald-300'
                                        : 'text-[#F1F5F9]'
                                }`}
                              >
                                {isBench ? '—' : cell}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <div className="space-y-3">
                <p className="text-[11px] text-[#94A3B8]">
                  Physical bench parts ({buildList.totalPartCount} total) with 2× safety-derated wattage/voltage ratings from live simulation, plus pin-to-pin wiring checklist ({buildList.totalNets} nets).
                </p>

                {buildList.equipment.length > 0 && (
                  <div className="rounded-md bg-[#0e141c] border border-slate-700/70 px-3 py-2 text-[11px]">
                    <div className="text-[9.5px] font-bold uppercase tracking-[0.08em] text-cyan-300 mb-1">
                      Bench Equipment
                    </div>
                    <ul className="space-y-0.5 font-mono-tabular text-[#CBD5E1]">
                      {buildList.equipment.map((eq, idx) => (
                        <li key={idx}>• {eq}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="overflow-x-auto vb-scroll rounded-md border border-slate-700/80">
                  <table className="w-full border-collapse text-[11px] font-mono-tabular">
                    <thead>
                      <tr className="bg-[#182029] text-[#CBD5E1]">
                        <th className="px-2.5 py-2 text-left font-semibold border-b border-r border-slate-700/70">
                          Qty
                        </th>
                        <th className="px-2.5 py-2 text-left font-semibold border-b border-r border-slate-700/70">
                          Part Type
                        </th>
                        <th className="px-2.5 py-2 text-left font-semibold border-b border-r border-slate-700/70">
                          Value / Spec
                        </th>
                        <th className="px-2.5 py-2 text-left font-semibold border-b border-r border-slate-700/70">
                          Designators
                        </th>
                        <th className="px-2.5 py-2 text-left font-semibold border-b border-r border-slate-700/70">
                          Min Rating
                        </th>
                        <th className="px-2.5 py-2 text-left font-semibold border-b border-slate-700/70">
                          Notes
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {buildList.bom.map((item, idx) => (
                        <tr
                          key={`${item.partType}-${item.value}-${idx}`}
                          className="odd:bg-[#0e141c] even:bg-[#111821]"
                        >
                          <td className="px-2.5 py-1.5 border-b border-r border-slate-800/80 font-bold text-cyan-200">
                            {item.quantity}
                          </td>
                          <td className="px-2.5 py-1.5 border-b border-r border-slate-800/80 text-[#F1F5F9]">
                            {item.partType}
                          </td>
                          <td className="px-2.5 py-1.5 border-b border-r border-slate-800/80 font-semibold text-amber-200">
                            {item.value}
                          </td>
                          <td className="px-2.5 py-1.5 border-b border-r border-slate-800/80 text-[#CBD5E1]">
                            {item.designators.join(', ')}
                          </td>
                          <td className="px-2.5 py-1.5 border-b border-r border-slate-800/80 text-emerald-300">
                            {item.minRating}
                          </td>
                          <td className="px-2.5 py-1.5 border-b border-slate-800/80 text-[#94A3B8]">
                            {item.notes}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Pin-to-Pin Wiring Checklist */}
                <div className="rounded-md bg-[#0e141c] border border-slate-700/70 p-2.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-amber-300">
                    <ClipboardList size={12} />
                    <span>Pin-to-Pin Wiring Checklist</span>
                  </div>
                  <ul className="space-y-1">
                    {buildList.wiring.map((step) => {
                      const done = Boolean(checkedNets[step.netId]);
                      return (
                        <li key={step.netId}>
                          <label className="flex items-start gap-2 text-[11px] cursor-pointer hover:text-white">
                            <input
                              type="checkbox"
                              checked={done}
                              onChange={() =>
                                setCheckedNets((prev) => ({
                                  ...prev,
                                  [step.netId]: !prev[step.netId],
                                }))
                              }
                              className="mt-0.5 accent-cyan-400 cursor-pointer"
                            />
                            <span className={done ? 'line-through text-slate-500' : 'text-[#CBD5E1]'}>
                              <strong className="font-mono-tabular text-[#F1F5F9]">
                                {step.netLabel}:
                              </strong>{' '}
                              {step.instruction}
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
            )}
          </div>

          {statusNotice && (
            <div
              role="status"
              aria-live="polite"
              className="px-3 py-2 rounded-md bg-cyan-950/50 border border-cyan-500/40 text-cyan-200 text-[11.5px] font-medium flex items-center gap-2"
            >
              <CheckCircle2 size={14} className="text-cyan-300 shrink-0" />
              <span>{statusNotice}</span>
            </div>
          )}
        </div>

        {/* Footer with Crisp Action Buttons (SPICE .cir + CSV + PNG + PDF) */}
        <div className="px-4 py-3 bg-[#192028] border-t border-black/60 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <span className="text-[10.5px] text-[#94A3B8] hidden lg:inline">
            100% client-side export · LTspice / KiCad compatible
          </span>

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleCopySpice()}
              title="Copy SPICE .cir netlist to clipboard"
              className="vb-btn px-2.5 py-1.5 rounded-md text-[11.5px] font-semibold text-[#CBD5E1] hover:text-purple-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {copiedCir ? (
                <Check size={13} className="text-emerald-400" />
              ) : (
                <Copy size={13} className="text-purple-300" />
              )}
              <span>{copiedCir ? 'Copied .cir' : 'Copy .cir'}</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleDownloadSpice}
              className="vb-btn px-3 py-1.5 rounded-md text-[12px] font-semibold text-[#F1F5F9] hover:text-purple-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <FileCode2 size={14} className="text-purple-300" />
              <span>Download SPICE (.cir)</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleDownloadCsv}
              className="vb-btn px-3 py-1.5 rounded-md text-[12px] font-semibold text-[#F1F5F9] hover:text-emerald-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <FileSpreadsheet size={14} className="text-emerald-400" />
              <span>Download CSV</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleDownloadPng()}
              className="vb-btn px-3 py-1.5 rounded-md text-[12px] font-semibold text-[#F1F5F9] hover:text-amber-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <ImageDown size={14} className="text-amber-300" />
              <span>Save Snapshot PNG</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handlePrintPdf}
              className="px-3.5 py-1.5 rounded-md text-[12px] font-bold bg-gradient-to-b from-cyan-400 to-sky-500 hover:from-cyan-300 hover:to-sky-400 text-slate-950 shadow-[0_0_16px_rgba(34,211,238,0.28)] flex items-center gap-1.5 cursor-pointer transition-all disabled:opacity-50"
            >
              <Printer size={14} />
              <span>Print / Save PDF</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
