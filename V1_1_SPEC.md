# VoltBench v1.1–v1.2 Flagship Upgrade Spec

## Core Architectural Guardrails (Non-Negotiable)
1. **Zero UI Re-Congestion:** Add ZERO new buttons to `TopCommandBar.tsx` and ZERO new sidebars.
   - All new instrument/analysis views (`Time | XY | FFT | Bode | DC Sweep`) live inside the existing Bottom Dock (`Oscilloscope.tsx` / dock header).
   - SPICE `.cir` export lives inside the existing `LabReportModal.tsx`.
   - Local "My Circuits" Save/Open lives inside the existing DIY starter bar in `DiyEditorStage.tsx`.
2. **Preserve 60fps & Existing Baseline:** Keep all 60+ existing Vitest tests passing, 0 `oxlint` warnings, and clean `tsc -b && vite build`. Do not slow down the `requestAnimationFrame` MNA transient loop.
3. **Typography & Aesthetic:** Follow the existing 3-font hardware system (`Space Grotesk`, `IBM Plex Sans`, `JetBrains Mono` with `tabular-nums`) and matte dark-slate studio palette (`#11161C`).
4. **Analytical Verification Gate:** Every mathematical engine addition (FFT, AC Bode, BJT/MOSFET) must include textbook-verified Vitest assertions before UI merge.

## Stage Roadmap
- **Stage 1 (`feat/v1-1-scope-interop`):** Pro Scope (`Time | XY | FFT`, draggable `ΔV`/`Δt`/`1/Δt` cursors, `CH1 − CH2` math trace), Local "My Circuits" Shelf (`localStorage`), SPICE `.cir` Netlist Export, and Offline PWA (`vite-plugin-pwa`). Zero changes to `mnaSolver.ts`.
- **Stage 2 (`feat/v1-1-bode`):** Complex-impedance AC Small-Signal solver (`complexMatrix.ts`, `acSolver.ts`) + `Bode` tab (Log-freq Magnitude dB & Phase° with auto `-3 dB` marker). Verified on Lab 02 RC LPF (`-3.01 dB ± 0.05 dB`, `-45° ± 0.5°` at `fc = 1/(2πRC)`).
- **Stage 3 (`feat/v1-2-transistors`):** Split into **3A (Engine only):** NPN BJT (Ebers-Moll + `pnjlim` clamping) & N-MOSFET (Shichman-Hodges) + `runDcSweep()`, then **3B (UI + Labs):** 2D/3D renderers, `DC Sweep` I–V plotter tab, and Labs 09–10.