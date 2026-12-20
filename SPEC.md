# VoltBench — Tactile Dark-Studio Electronic & Electrical Circuit Simulator

## 1. Product Vision
A zero-install, browser-based circuit simulator built for Electronics & Electrical Engineering students. Combines a tactile dark-studio hardware bench aesthetic, real Modified Nodal Analysis (MNA) physics, live plain-English circuit narration, physical failure modeling, fault-injection quizzes, and interactive 3D procedural component/machine models.

## 2. Tech Stack
- **Frontend:** Vite + React + TypeScript + Tailwind CSS v4 + Lucide Icons
- **3D Engine:** `three`, `@react-three/fiber`, `@react-three/drei` (procedural meshes only — no external `.glb` dependencies)
- **2D Canvas & Scope:** HTML5 Canvas 2D / SVG for crisp breadboard, hybrid, schematic views, and 60fps dual-channel DSO
- **Sharing:** `lz-string` URL hash serializer (zero backend required)
- **Testing:** Vitest (mandatory physics verification before UI integration)

## 3. Visual Design System (Tactile Dark-Studio Bench)
- **Workspace Background:** Matte dark slate/charcoal `#11161C` with soft studio radial vignette
- **Instrument Bezels:** Brushed aluminum / gunmetal panels (`#242B33` to `#3A434D` subtle linear gradients, `1px` top specular highlight, inset shadows)
- **Instrument Readouts:** High-contrast recessed LCD/7-segment displays (`#0B1416` bg, `#39FF9C` / `#38BDF8` monospace digits)
- **Oscilloscope Traces:** CH1 Yellow `#FACC15`, CH2 Cyan `#22D3EE`, Trigger/Warning Amber `#F59E0B`, Fault/Overheat Red `#EF4444`
- **Tactile Controls:** Draggable rotary knobs (vertical drag or mouse wheel to adjust Voltage, Frequency, Volts/Div, Time/Div), illuminated power buttons, physical toggle switches

## 4. Layout Structure (4-Zone Workbench)
1. **Top Command Bar (48px):**
   - VoltBench logo, Lab Preset Selector, Simulation Status (`RUNNING` / `PAUSED`), `Single Step (Slow-Mo)` button, Speed slider, Time readout
   - `FAULT INJECTION` toggle (student diagnostic quiz mode)
   - 4-Way View Switcher: `3D Bench` | `Breadboard` | `Hybrid` | `Schematic`
   - `Share Lab Link` (URL hash serializer) & `Lab Manual` drawer button
2. **Left Equipment Rack (280px):**
   - **Bench Power Supply:** Live Voltage (`0–24V`) & Current Limit rotary knobs + output toggle
   - **Compact Function Generator:** AC Sine / Square / Triangle, Frequency (`1Hz–10kHz`), Amplitude (`0–20Vpp`)
   - **Tactile Component Drawer:** Categorized tiles (Resistors, Caps, Diodes, LEDs, ICs, Switches, Potentiometer, and Electrical Devices: Transformer, Relay, DC Motor)
3. **Center Interactive Stage:**
   - Switches cleanly between `3D Bench` (Three.js OrbitControls), `Breadboard`, `Hybrid` (breadboard + glowing schematic overlay), and `Schematic`
   - Floating interactive **Probe Tooltip** when hovering/clicking nodes (`TP`, `V`, `I`, `P`, `Ripple`)
   - Visual Fault Indicators: glowing orange/red thermal aura on overloaded resistors, burned LED icon, clipping badge on op-amps
4. **Bottom Instrumentation Dock (220px):**
   - **Left (60%): Digital Storage Oscilloscope (DSO)** — Dual-channel canvas waveform plotter, rotary Volts/Div & Time/Div knobs, auto-annotated metrics (`Vpp`, `Vdc`, `Freq`, `Ripple`, `Clipping`)
   - **Right (40%): Lab Assistant & Real-Time Explainer** — 3–4 concise bullet points narrating active current paths, diode conduction states, electrical machine state, and thermal safety checks

## 5. Physics Engine (`src/engine/` — Pure TypeScript, Zero React)
- **Solver:** Modified Nodal Analysis (MNA) with Gaussian elimination + partial pivoting and small `Gmin = 1e-9 S` conductance for numerical stability
- **Transient:** Backward Euler companion models for Capacitors (`Geq = C / dt`) and Inductors (`Geq = dt / L`)
- **Nonlinear Devices (Piecewise-Linear Newton iteration, max 20 iters/step):**
  - Diode (`Vf = 0.7V`), LED (`Vf = 2.0V`, `Imax = 20mA`)
  - Rail-clamped Op-Amp (`Aol = 1e5`, clamped to `VCC / VEE`)
- **Electrical Device Models:**
  - **Ideal Transformer:** MNA stamp coupling `Vs = n * Vp` and `Ip = -n * Is`
  - **SPDT Relay:** Coil resistance `Rcoil` with pull-in / drop-out current hysteresis switching NC/NO contacts
  - **DC Motor:** Armature `Ra`, `La` + Back-EMF `Eb = Ke * omega`, mechanical step `J * d(omega)/dt + B * omega = Kt * Ia`
- **Fault & Safety Engine:** Detects floating nodes, shorted voltage sources, resistor power overload (`P > Prated`, default `0.25W`), LED overcurrent (`I > 20mA`), and op-amp rail clipping without returning `NaN`