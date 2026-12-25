# ⚡ VoltBench

**A browser-native electronics lab workbench and SPICE-grade circuit simulator built for engineering students — zero login, zero paywalls, and installable offline.**

![VoltBench Workspace](public/og-preview.png)

🔗 **Live App:** [voltbench-ten.vercel.app](https://voltbench-ten.vercel.app/)

---

## Why VoltBench?

Most browser simulators either gate basic circuit size and exports behind paywalls or stop at basic time-domain animations, while desktop SPICE tools require heavy setup and lack real-time bench intuition. **VoltBench** bridges both: real-time animated breadboard and 3D hardware intuition backed by a custom client-side Modified Nodal Analysis (MNA) physics engine.

## Flagship Features

* **5-Mode Digital Storage Oscilloscope (DSO):**
  * **Time:** Dual-channel (`CH1`, `CH2`) + differential math trace (`CH1 − CH2`) + draggable `C1`/`C2` cursors (`Δt`, `1/Δt`, `ΔV`).
  * **XY (Lissajous):** Phosphor-trail phase plots with live phase-shift estimation.
  * **FFT Spectrum:** Radix-2 Hann-windowed spectrum (`dBV` / `Vrms`) with fundamental peak & harmonic markers (`THD%`).
  * **AC Bode Analyzer:** Complex-impedance small-signal frequency sweep (Magnitude `dB` & Phase `°`) with automatic `-3 dB` cutoff (`fc`) annotation.
  * **DC Sweep / I–V Curve Tracer:** Nested 4-curve BJT (`I_C–V_CE`) and MOSFET (`I_D–V_DS`) families, transfer curves, and a live moving **Q-Point** crosshair.
* **4 Synchronized Views:** Switch seamlessly between **3D Bench** (procedural Three.js components & electrical cutaways), **Breadboard**, **Hybrid**, and **Schematic**.
* **10 Guided Curriculum Labs:**
  1. Voltage Divider & Thermal Loading
  2. RC Low-Pass Filter & Frequency Response
  3. LED Current Limiting & Safety
  4. Full-Wave Bridge Rectifier with RC Filter
  5. Inverting Op-Amp (`LM741`) & Rail Clipping
  6. Transformer Isolation & Turns Ratio
  7. Electromechanical SPDT Relay & DC Motor Driver
  8. Sensor-to-MCU Signal Conditioning (Wheatstone Bridge + 12-bit ADC)
  9. Common-Emitter NPN BJT Amplifier (`2N2222`)
  10. N-MOSFET Switch & I–V Characteristics (`2N7000`)
* **Interactive DIY Sandbox (17 Components):** Place, rotate (`R`), wire (click-click or drag-drop with automatic T-junctions), tune live values, sync directly to **3D Bench**, save locally to **My Circuits**, or share complete custom circuits via compressed `#lab=` URLs.
* **Student Lab Launch Kit:**
  * **1-Click Pre-Lab Export:** Printable *Simulated vs. Bench Measured* PDF lab sheets, RFC-4180 **CSV** sweep tables, dark-studio **PNG** snapshots, and LTspice/KiCad-compatible **SPICE (`.cir`)** netlists.
  * **Fault Injection & Live Lab Assistant:** Practice diagnosing real lab faults with real-time explanations and Viva Q&As.
  * **Mobile Viva Companion & Offline PWA:** Responsive phone view for pre-viva revision outside the lab, installable via Workbox service worker for zero-signal lab rooms.

## Physics & Architecture

VoltBench runs **100% client-side** in TypeScript with zero backend dependencies:

* **Transient & DC MNA Engine (`src/engine/mnaSolver.ts`, `models.ts`):** Backward Euler time-stepping + Newton-Raphson nonlinear solver featuring Ebers-Moll NPN BJT (SPICE3f5 `pnjlim` junction limiting), Shichman-Hodges Level-1 N-MOSFET, piecewise-linear Diode/Zener/LED, 5-stage homotopy source-stepping fallback, and real-time thermal power tracking.
* **AC Small-Signal Solver (`src/engine/acSolver.ts`, `complexMatrix.ts`):** Complex dense linear solver with partial pivoting (`Y_C = jωC`, branch-current inductor stamps, and hybrid-π / MOSFET small-signal linearization around the DC Q-point).
* **Headless DC & Lab Sweeps (`src/engine/dcSweep.ts`, `src/utils/labSweep.ts`):** Warm-started 1D/2D sweeps running cleanly outside the 60fps `requestAnimationFrame` loop.

## Local Development

```bash
git clone [https://github.com/sivasankaran276/voltbench.git](https://github.com/sivasankaran276/voltbench.git)
cd voltbench
npm install
npm run dev