import {
  DEFAULT_MOTOR_DAMPING,
  DEFAULT_MOTOR_INERTIA,
  DEFAULT_MOTOR_KE,
  DEFAULT_MOTOR_KT,
  DEFAULT_MOTOR_LA,
  DEFAULT_MOTOR_RA,
  DEFAULT_RELAY_COIL_RESISTANCE,
  DEFAULT_RELAY_DROP_OUT_CURRENT,
  DEFAULT_RELAY_PULL_IN_CURRENT,
} from '../engine';
import type { AcWaveform, Circuit } from '../engine';

export interface BenchPsuSettings {
  voltage: number; // 0 - 24 V
  currentLimit: number; // 0.05 - 5.0 A
  enabled: boolean;
}

export interface FunctionGenSettings {
  waveform: AcWaveform;
  frequency: number; // 1 Hz - 10000 Hz
  amplitudeVpp: number; // 0 - 20 Vpp
  enabled: boolean;
}

export interface ScopeProbeDef {
  label: string;
  posNode: string;
  /** Optional negative reference node for differential probing (defaults to GND = 0 V). */
  negNode?: string;
}

export interface BuildCircuitOptions {
  /** Simulated temperature in °C (0 - 100) used by Lab 08 sensor bridge. */
  lab08TempC?: number;
  /** Gate-source drive voltage V_GS in Volts (0.0 - 5.0) used by Lab 10 N-MOSFET switch. */
  lab10Vgs?: number;
}

export interface LabFormula {
  label: string;
  expression: string;
}

export interface LabVivaQuestion {
  question: string;
  answer: string;
}

export interface LabPreset {
  id: string;
  code: string;
  name: string;
  shortName: string;
  description: string;
  objectives: string[];
  formulas: LabFormula[];
  vivaQuestions: LabVivaQuestion[];
  theoryBullets: string[];
  faultHint: string;
  usesPsu: boolean;
  usesFuncGen: boolean;
  defaultPsu: BenchPsuSettings;
  defaultFuncGen: FunctionGenSettings;
  defaultVoltsPerDiv: number;
  defaultTimePerDiv: number; // seconds per division
  ch1Probe: ScopeProbeDef;
  ch2Probe: ScopeProbeDef;
  /** Optional preferred 3D Cutaway pairing when inspecting electrical machines in 3D view. */
  pairedCutawayDevice?: 'transformer' | 'relay' | 'dc_motor';
  /** Whether Lab 08 Temperature Slider & 12-bit MCU ADC HUD should be shown. */
  hasSensorAdcHud?: boolean;
  /** Whether Lab 07 inline Relay Coil Switch control bar should be shown. */
  hasRelaySwitchControl?: boolean;
  /** Whether Lab 10 inline MOSFET Gate Voltage V_GS slider & region HUD should be shown. */
  hasMosfetGateControl?: boolean;
  buildCircuit: (
    psu: BenchPsuSettings,
    funcGen: FunctionGenSettings,
    faultInjected: boolean,
    options?: BuildCircuitOptions,
  ) => Circuit;
}

export const DEFAULT_LAB08_TEMP_C = 45;
export const DEFAULT_LAB10_VGS = 3.0;

/**
 * Computes Lab 08 PTC/RTD temperature sensor resistance (1.00 kΩ at 0°C -> 1.40 kΩ at 100°C).
 */
export function computeLab08SensorResistance(tempC: number): number {
  const clamped = Math.min(Math.max(Number.isFinite(tempC) ? tempC : DEFAULT_LAB08_TEMP_C, 0), 100);
  return Math.round(1000 + clamped * 4);
}

export interface VirtualAdcReadout {
  vAdc: number;
  clampedVoltage: number;
  count: number; // 0 .. 4095
  binary: string; // 12-bit binary grouped as "xxxx xxxx xxxx"
  rawBinary: string; // 12-bit ungrouped "xxxxxxxxxxxx"
  clampActive: boolean;
  percentFullScale: number;
}

/**
 * Computes the virtual 12-bit MCU ADC telemetry (Vref = 3.3 V) from node voltage `v_adc`.
 */
export function computeVirtualAdcReadout(
  vAdc: number,
  clampDiodeConducting = false,
): VirtualAdcReadout {
  const safeV = Number.isFinite(vAdc) ? vAdc : 0;
  const clampedVoltage = Math.min(Math.max(safeV, 0), 3.3);
  const count = Math.min(4095, Math.max(0, Math.round((clampedVoltage / 3.3) * 4095)));
  const rawBinary = count.toString(2).padStart(12, '0');
  const binary = `${rawBinary.slice(0, 4)} ${rawBinary.slice(4, 8)} ${rawBinary.slice(8, 12)}`;
  const clampActive = clampDiodeConducting || safeV >= 3.295;
  const percentFullScale = (count / 4095) * 100;

  return {
    vAdc: safeV,
    clampedVoltage,
    count,
    binary,
    rawBinary,
    clampActive,
    percentFullScale,
  };
}

export const STARTER_LAB_PRESETS: readonly LabPreset[] = [
  // ==========================================================================
  // LAB 01: VOLTAGE DIVIDER & THERMAL OVERLOAD DEMO
  // ==========================================================================
  {
    id: 'lab01-voltage-divider',
    code: 'Lab 01',
    name: 'Lab 01: Voltage Divider & Thermal Overload Demo',
    shortName: 'Lab 01: Voltage Divider & Thermal Overload',
    description:
      'A classic two-resistor DC voltage divider (R1 = 120 Ω, R2 = 470 Ω, rated 0.25 W) driven by a 12 V Bench PSU. Lowering R2 pushes branch current past the 1/4 W thermal envelope and triggers live OVERHEAT glow.',
    objectives: [
      'Verify the resistive voltage-divider ratio Vout = Vin · R2 / (R1 + R2) across multiple PSU voltages.',
      'Calculate per-resistor power dissipation P = I²·R and identify which resistor reaches its 0.25 W rating first.',
      'Click R2 on the stage and lower its resistance (e.g., to 220 Ω or 100 Ω) to trigger live thermal OVERHEAT warnings.',
    ],
    formulas: [
      { label: 'Divider Output', expression: 'Vout = V_PSU × R2 / (R1 + R2)' },
      { label: 'Series Current', expression: 'I = V_PSU / (R1 + R2)' },
      { label: 'Resistor Power', expression: 'P_R = I² × R = V_R² / R  (limit: 0.25 W)' },
    ],
    vivaQuestions: [
      {
        question: 'Why does lowering R2 from 470 Ω to 47 Ω cause R1 to overheat instead of staying cool?',
        answer:
          'Lowering R2 reduces total series resistance (R1 + R2), increasing series current I. Because P_R1 = I²·R1 scales with current squared, R1 absorbs more of the supply voltage and exceeds 0.25 W.',
      },
      {
        question: 'At what value of R2 does R2 itself dissipate maximum power for a fixed R1?',
        answer:
          'By the Maximum Power Transfer Theorem, P_R2 peaks when R2 = R1 (120 Ω), dissipating V_PSU² / (4·R1) = 144 / 480 = 0.30 W (> 0.25 W rating).',
      },
    ],
    theoryBullets: [
      'At V_PSU = 12.0 V with R1 = 120 Ω and R2 = 470 Ω, I = 20.3 mA and TP2 = 9.56 V (both resistors stay safely below 0.25 W).',
      'Click R2 and slide it down to 220 Ω or 100 Ω: power exceeds 0.25 W, lighting the cherry-red thermal OVERHEAT aura on both 2D and 3D benches.',
      'Raise Bench PSU voltage or adjust Current Limit to watch constant-current (CC) protection clamp the rail.',
    ],
    faultHint:
      'Toggle Fault Injection to launch a randomized diagnostic challenge (e.g., open R1/R2 or 10× drifted resistance) and identify the faulty part by probing TP2.',
    usesPsu: true,
    usesFuncGen: false,
    defaultPsu: { voltage: 12.0, currentLimit: 1.0, enabled: true },
    defaultFuncGen: {
      waveform: 'sine',
      frequency: 50,
      amplitudeVpp: 10.0,
      enabled: false,
    },
    defaultVoltsPerDiv: 5,
    defaultTimePerDiv: 0.005,
    ch1Probe: { label: 'PSU Rail (VCC)', posNode: 'vcc' },
    ch2Probe: { label: 'Divider Tap (TP2)', posNode: 'v_div' },
    buildCircuit: (psu, _funcGen, faultInjected) => ({
      id: 'lab01-voltage-divider',
      name: 'Lab 01: Voltage Divider & Thermal Overload Demo',
      nodes: [
        { id: 'gnd', label: 'GND', isGround: true },
        { id: 'vcc', label: 'VCC (PSU+)' },
        { id: 'v_div', label: 'TP2 (Vdiv)' },
      ],
      components: [
        { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
        {
          id: 'V_PSU',
          type: 'dc_source',
          label: 'Bench PSU',
          terminals: { pos: 'vcc', neg: 'gnd' },
          voltage: psu.voltage,
          currentLimit: psu.currentLimit,
          enabled: psu.enabled,
        },
        {
          id: 'R1',
          type: 'resistor',
          label: 'R1 (120Ω)',
          terminals: { a: 'vcc', b: 'v_div' },
          resistance: 120,
          ratedPower: 0.25,
        },
        {
          id: 'R2',
          type: 'resistor',
          label: faultInjected ? 'R2 (47Ω)' : 'R2 (470Ω)',
          terminals: { a: 'v_div', b: 'gnd' },
          resistance: faultInjected ? 47 : 470,
          ratedPower: 0.25,
        },
      ],
    }),
  },

  // ==========================================================================
  // LAB 02: RC LOW-PASS FILTER (FREQUENCY SWEEP)
  // ==========================================================================
  {
    id: 'lab02-rc-lowpass',
    code: 'Lab 02',
    name: 'Lab 02: RC Low-Pass Filter (Attenuation & Phase Shift)',
    shortName: 'Lab 02: RC Low-Pass Filter',
    description:
      'A first-order passive RC low-pass filter (R1 = 1 kΩ, C1 = 1 µF, cutoff fc = 159.2 Hz) driven by the Function Generator. Sweep frequency from 20 Hz to 2 kHz to observe −3 dB attenuation and up to −90° phase lag between CH1 and CH2.',
    objectives: [
      'Measure the −3 dB cutoff frequency fc = 1 / (2π·R1·C1) ≈ 159.2 Hz where Vout ≈ 0.707 · Vin.',
      'Compare CH1 (Vin) and CH2 (Vout) across low (30 Hz), cutoff (160 Hz), and high (1 kHz) frequencies.',
      'Observe how phase lag grows from ~0° in the passband to −45° at fc and approaches −90° in the stopband.',
    ],
    formulas: [
      { label: 'Cutoff Frequency', expression: 'fc = 1 / (2π · R1 · C1) ≈ 159.2 Hz' },
      { label: 'Gain Magnitude', expression: '|H(f)| = 1 / √(1 + (f / fc)²)' },
      { label: 'Phase Shift', expression: 'φ(f) = −arctan(f / fc)' },
    ],
    vivaQuestions: [
      {
        question: 'What is the output amplitude ratio and phase shift right at the cutoff frequency fc?',
        answer:
          'At f = fc, |H(fc)| = 1/√2 ≈ 0.707 (−3.01 dB, half power) and the output lags the input by exactly 45°.',
      },
      {
        question: 'What happens to the cutoff frequency if you switch C1 from 1 µF to 10 µF?',
        answer:
          'Since fc is inversely proportional to C, increasing C1 by 10× lowers the cutoff frequency by 10× from 159.2 Hz down to 15.9 Hz.',
      },
    ],
    theoryBullets: [
      'With R1 = 1 kΩ and C1 = 1 µF, the RC time constant is τ = 1.0 ms and −3 dB cutoff is fc = 159.2 Hz.',
      'At the default 160 Hz sweep point, CH2 drops to ~70.5% of CH1 amplitude (~7.05 Vpp for 10 Vpp input) with ~45° lag.',
      'Turn the Function Generator Frequency knob up to 1 kHz to watch CH2 attenuate below 1.6 Vpp, or switch to Square Wave to see exponential RC charging curves.',
    ],
    faultHint:
      'Toggle Fault Injection to test open/shorted C1 or drifted/open R1 faults using the dual-channel DSO.',
    usesPsu: false,
    usesFuncGen: true,
    defaultPsu: { voltage: 5.0, currentLimit: 1.0, enabled: false },
    defaultFuncGen: {
      waveform: 'sine',
      frequency: 160,
      amplitudeVpp: 10.0,
      enabled: true,
    },
    defaultVoltsPerDiv: 2,
    defaultTimePerDiv: 0.002,
    ch1Probe: { label: 'Input Vin (CH1)', posNode: 'v_in' },
    ch2Probe: { label: 'Filtered Vout (TP2)', posNode: 'v_out' },
    buildCircuit: (_psu, funcGen, faultInjected) => ({
      id: 'lab02-rc-lowpass',
      name: 'Lab 02: RC Low-Pass Filter',
      nodes: [
        { id: 'gnd', label: 'GND', isGround: true },
        { id: 'v_in', label: 'TP1 (Vin)' },
        { id: 'v_out', label: 'TP2 (Vout)' },
      ],
      components: [
        { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
        {
          id: 'V_AC',
          type: 'ac_source',
          label: 'V_AC',
          terminals: { pos: 'v_in', neg: 'gnd' },
          waveform: funcGen.waveform,
          amplitude: funcGen.amplitudeVpp / 2,
          frequency: funcGen.frequency,
          enabled: funcGen.enabled,
        },
        {
          id: 'R1',
          type: 'resistor',
          label: faultInjected ? 'R1 (10kΩ)' : 'R1 (1kΩ)',
          terminals: { a: 'v_in', b: 'v_out' },
          resistance: faultInjected ? 10000 : 1000,
          ratedPower: 0.25,
        },
        {
          id: 'C1',
          type: 'capacitor',
          label: 'C1 (1µF)',
          terminals: { a: 'v_out', b: 'gnd' },
          capacitance: 1e-6,
          initialVoltage: 0,
        },
      ],
    }),
  },

  // ==========================================================================
  // LAB 03: LED CURRENT LIMITING SAFETY LAB
  // ==========================================================================
  {
    id: 'lab03-led-safety',
    code: 'Lab 03',
    name: 'Lab 03: LED Current Limiting Safety Lab',
    shortName: 'Lab 03: LED Current Limiting Safety Lab',
    description:
      'Starts deliberately misconfigured with an unsafe 47 Ω resistor on a 5 V supply so students immediately observe LED_OVERCURRENT (~64 mA > 20 mA max). Click R1 and raise it to ≥ 180 Ω (e.g., 220 Ω) to bring LED1 into safe illumination.',
    objectives: [
      'Diagnose why the starter 47 Ω resistor triggers instant LED_OVERCURRENT on a 5.0 V rail.',
      'Calculate the minimum safe resistor R_min = (V_PSU − Vf) / I_max = (5.0 − 2.0) / 0.020 = 150 Ω.',
      'Click R1 on the stage and tune it to 220 Ω or 330 Ω to restore safe glow (~9–14 mA) and clear the fault.',
    ],
    formulas: [
      { label: 'LED Forward Current', expression: 'I_LED = (V_PSU − Vf) / R1' },
      { label: 'Minimum Safe Resistor', expression: 'R_min = (V_PSU − 2.0 V) / 0.020 A = 150 Ω' },
      { label: 'Resistor Dissipation', expression: 'P_R1 = I_LED² × R1' },
    ],
    vivaQuestions: [
      {
        question: 'Why can you not connect a 2.0 V LED directly across a 5.0 V bench power supply?',
        answer:
          'Above its forward threshold Vf ≈ 2.0 V, an LED has very low dynamic resistance; without a series current-limiting resistor, current spikes far beyond 20 mA and destroys the semiconductor junction.',
      },
      {
        question: 'If V_PSU is raised to 12 V, what resistor value keeps LED current near 15 mA?',
        answer:
          'R = (12 V − 2 V) / 0.015 A = 667 Ω (nearest standard E12 value is 680 Ω, dissipating ~0.15 W).',
      },
    ],
    theoryBullets: [
      'Initial state uses an unsafe R1 = 47 Ω: I_LED = (5.0 V − 2.0 V) / 47 Ω ≈ 63.8 mA, tripping LED_OVERCURRENT (> 20 mA).',
      'Click R1 on the Breadboard, Schematic, or 3D Bench and select 220 Ω (or drag the slider ≥ 160 Ω) to extinguish the fault and illuminate LED1 safely at 13.6 mA.',
      'C_DECOUP (10 µF) filters brief supply transients across the LED anode node TP2.',
    ],
    faultHint:
      'Toggle Fault Injection to inject a secret reversed LED, open resistor, or shorted decoupling cap and practice DC fault isolation.',
    usesPsu: true,
    usesFuncGen: false,
    defaultPsu: { voltage: 5.0, currentLimit: 0.5, enabled: true },
    defaultFuncGen: {
      waveform: 'sine',
      frequency: 50,
      amplitudeVpp: 12.0,
      enabled: false,
    },
    defaultVoltsPerDiv: 2,
    defaultTimePerDiv: 0.005,
    ch1Probe: { label: 'PSU Rail (VCC)', posNode: 'vcc' },
    ch2Probe: { label: 'LED Anode (TP2)', posNode: 'led_a' },
    buildCircuit: (psu, _funcGen, faultInjected) => ({
      id: 'lab03-led-safety',
      name: 'Lab 03: LED Current Limiting Safety Lab',
      nodes: [
        { id: 'gnd', label: 'GND', isGround: true },
        { id: 'vcc', label: 'VCC (PSU+)' },
        { id: 'led_a', label: 'TP2 (LED Anode)' },
      ],
      components: [
        { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
        {
          id: 'V_PSU',
          type: 'dc_source',
          label: 'Bench PSU',
          terminals: { pos: 'vcc', neg: 'gnd' },
          voltage: psu.voltage,
          currentLimit: psu.currentLimit,
          enabled: psu.enabled,
        },
        {
          id: 'R1',
          type: 'resistor',
          label: faultInjected ? 'R1 (100MΩ)' : 'R1 (47Ω)',
          terminals: { a: 'vcc', b: 'led_a' },
          resistance: faultInjected ? 1e8 : 47,
          ratedPower: 0.25,
        },
        {
          id: 'LED1',
          type: 'led',
          label: 'LED1 (Red)',
          terminals: { anode: 'led_a', cathode: 'gnd' },
          vf: 2.0,
          maxCurrent: 0.02,
          color: 'red',
        },
        {
          id: 'C_DECOUP',
          type: 'capacitor',
          label: 'C_DECOUP (10µF)',
          terminals: { a: 'led_a', b: 'gnd' },
          capacitance: 10e-6,
          initialVoltage: 0,
        },
      ],
    }),
  },

  // ==========================================================================
  // LAB 04: FULL-WAVE BRIDGE RECTIFIER WITH TOGGLEABLE SMOOTHING CAPACITOR
  // ==========================================================================
  {
    id: 'lab04-bridge-rectifier',
    code: 'Lab 04',
    name: 'Lab 04: Full-Wave Bridge Rectifier with RC Filter',
    shortName: 'Lab 04: Full-Wave Bridge Rectifier',
    description:
      'Four 1N4007 diodes rectify an AC sinusoid into pulsing DC while a toggleable 100 µF electrolytic capacitor filters ripple across a 1 kΩ load.',
    objectives: [
      'Trace alternating diode pair conduction (D1/D4 on positive half-cycle, D2/D3 on negative half-cycle) in Hybrid or Schematic view.',
      'Click C1 and toggle it BYPASSED vs. IN CIRCUIT to compare raw 100 Hz full-wave humps against filtered DC ripple.',
      'Measure DC peak loss 2·Vf ≈ 1.4 V and verify ripple scaling Vr ≈ I_load / (2·f·C1).',
    ],
    formulas: [
      { label: 'Peak DC Output', expression: 'V_dc(peak) = V_peak − 2·Vf ≈ 6.0 − 1.4 = 4.6 V' },
      { label: 'Ripple Frequency', expression: 'f_ripple = 2 × f_AC = 100 Hz (at 50 Hz input)' },
      { label: 'Peak-to-Peak Ripple', expression: 'Vr ≈ I_load / (2 · f_AC · C1)' },
    ],
    vivaQuestions: [
      {
        question: 'Why is the output peak ~1.4 V lower than the AC source peak?',
        answer:
          'During every half-cycle, current flows through two silicon diodes in series (each dropping Vf ≈ 0.7 V), producing a total drop of 2·Vf ≈ 1.4 V.',
      },
      {
        question: 'What happens on the DSO when smoothing capacitor C1 fails open-circuit?',
        answer:
          'Without C1 holding charge between peaks, Vout falls all the way to 0 V twice per AC cycle, producing large 100 Hz pulsating humps and lower average DC voltage.',
      },
    ],
    theoryBullets: [
      'Positive half-cycle: D1 & D4 conduct; negative half-cycle: D2 & D3 conduct, steering current in one direction through R1.',
      'Peak DC output reaches Vpeak − 2·Vf (≈ 6.0 V − 1.4 V = 4.6 V at 12 Vpp input).',
      'Click C1 (100 µF) to toggle it IN CIRCUIT vs. BYPASSED and compare smooth ~0.4 Vpp ripple against unfiltered pulsating DC.',
      'Adjust Function Generator Amplitude & Frequency knobs to watch DC output and ripple respond live on the DSO.',
    ],
    faultHint:
      'Toggle Fault Injection to diagnose a randomly injected reversed diode, open/shorted C1, or overloaded R1.',
    usesPsu: false,
    usesFuncGen: true,
    defaultPsu: { voltage: 5.0, currentLimit: 1.0, enabled: true },
    defaultFuncGen: {
      waveform: 'sine',
      frequency: 50,
      amplitudeVpp: 12.0,
      enabled: true,
    },
    defaultVoltsPerDiv: 2,
    defaultTimePerDiv: 0.005,
    ch1Probe: { label: 'AC Input (V_AC)', posNode: 'ac_a', negNode: 'ac_b' },
    ch2Probe: { label: 'Rectified DC (TP2)', posNode: 'v_out' },
    buildCircuit: (_psu, funcGen, faultInjected) => ({
      id: 'lab04-bridge-rectifier',
      name: 'Lab 04: Full-Wave Bridge Rectifier with RC Filter',
      nodes: [
        { id: 'gnd', label: 'GND', isGround: true },
        { id: 'ac_a', label: 'AC+' },
        { id: 'ac_b', label: 'AC−' },
        { id: 'v_out', label: 'TP2 (Vout)' },
      ],
      components: [
        { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
        {
          id: 'V_AC',
          type: 'ac_source',
          label: 'V_AC',
          terminals: { pos: 'ac_a', neg: 'ac_b' },
          waveform: funcGen.waveform,
          amplitude: funcGen.amplitudeVpp / 2,
          frequency: funcGen.frequency,
          enabled: funcGen.enabled,
        },
        {
          id: 'D1',
          type: 'diode',
          label: 'D1 (1N4007)',
          terminals: { anode: 'ac_a', cathode: 'v_out' },
          vf: 0.7,
        },
        {
          id: 'D2',
          type: 'diode',
          label: 'D2 (1N4007)',
          terminals: { anode: 'ac_b', cathode: 'v_out' },
          vf: 0.7,
        },
        {
          id: 'D3',
          type: 'diode',
          label: 'D3 (1N4007)',
          terminals: { anode: 'gnd', cathode: 'ac_a' },
          vf: 0.7,
        },
        {
          id: 'D4',
          type: 'diode',
          label: 'D4 (1N4007)',
          terminals: { anode: 'gnd', cathode: 'ac_b' },
          vf: 0.7,
        },
        {
          id: 'C1',
          type: 'capacitor',
          label: 'C1 (100µF)',
          terminals: { a: 'v_out', b: 'gnd' },
          capacitance: 100e-6,
          initialVoltage: 0,
        },
        {
          id: 'R1',
          type: 'resistor',
          label: faultInjected ? 'R1 (33Ω)' : 'R1 (1kΩ)',
          terminals: { a: 'v_out', b: 'gnd' },
          resistance: faultInjected ? 33 : 1000,
          ratedPower: 0.25,
        },
      ],
    }),
  },

  // ==========================================================================
  // LAB 05: INVERTING OP-AMP & RAIL CLIPPING LAB
  // ==========================================================================
  {
    id: 'lab05-opamp-clipper',
    code: 'Lab 05',
    name: 'Lab 05: Inverting Op-Amp Amplifier & Rail Clipping',
    shortName: 'Lab 05: Inverting Op-Amp & Clipping',
    description:
      'An LM741 inverting amplifier (Av = −Rf / Rin = −3.3) powered by ±Bench PSU supply rails, demonstrating virtual ground, 180° phase inversion, and rail saturation clipping.',
    objectives: [
      'Verify the closed-loop inverting gain Av = −Rf / Rin = −3.3 and 180° phase inversion between CH1 and CH2.',
      'Probe the inverting node (V−) to confirm virtual ground (~0.00 V) during linear operation.',
      'Lower Bench PSU voltage or raise Function Generator amplitude to drive U1 into symmetric ±Vsat RAIL_CLIPPING.',
    ],
    formulas: [
      { label: 'Closed-Loop Gain', expression: 'Av = Vout / Vin = −Rf / Rin = −3.3' },
      { label: 'Virtual Ground', expression: 'V− ≈ V+ = 0 V  (in linear region)' },
      { label: 'Clipping Threshold', expression: '|Vin(peak)| > V_PSU / |Av|  ⇒  RAIL_CLIPPING' },
    ],
    vivaQuestions: [
      {
        question: 'Why does the inverting terminal stay near 0 V even though it is not directly wired to ground?',
        answer:
          'Negative feedback through Rf drives Vout to cancel any difference between V+ and V−. With Aol = 10⁵ and V+ = 0 V, V− = −Vout / Aol ≈ 0 V ("virtual ground").',
      },
      {
        question: 'What breaks the virtual ground assumption during rail clipping?',
        answer:
          'Once Vout saturates at ±V_PSU, negative feedback can no longer supply additional opposing current through Rf, so V− pulls away from 0 V.',
      },
    ],
    theoryBullets: [
      'In linear mode, the inverting node sits at virtual ground (~0 V) and Vout = −(Rf / Rin)·Vin.',
      'The Bench Power Supply knob sets symmetric ±Vsat rails on the LM741 op-amp.',
      'Raise Function Generator Amplitude above 5.5 Vpp or lower Bench PSU Voltage below 6.6 V to observe RAIL_CLIPPING on both DSO and 3D IC.',
    ],
    faultHint:
      'Toggle Fault Injection to diagnose an open or 10× drifted Rin/Rf fault from the clipped or attenuated DSO waveform.',
    usesPsu: true,
    usesFuncGen: true,
    defaultPsu: { voltage: 9.0, currentLimit: 1.0, enabled: true },
    defaultFuncGen: {
      waveform: 'sine',
      frequency: 100,
      amplitudeVpp: 4.0,
      enabled: true,
    },
    defaultVoltsPerDiv: 5,
    defaultTimePerDiv: 0.002,
    ch1Probe: { label: 'Vin (Gen)', posNode: 'v_in' },
    ch2Probe: { label: 'Vout (LM741)', posNode: 'v_out' },
    buildCircuit: (psu, funcGen, faultInjected) => {
      const rail = psu.enabled ? Math.max(psu.voltage, 0.5) : 0.1;
      return {
        id: 'lab05-opamp-clipper',
        name: 'Lab 05: Inverting Op-Amp Amplifier (LM741)',
        nodes: [
          { id: 'gnd', label: 'GND', isGround: true },
          { id: 'v_in', label: 'TP1 (Vin)' },
          { id: 'v_inv', label: 'Virtual GND' },
          { id: 'v_out', label: 'TP2 (Vout)' },
          { id: 'v_rail', label: '+VCC Rail' },
        ],
        components: [
          { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
          {
            id: 'V_PSU',
            type: 'dc_source',
            label: 'Bench PSU',
            terminals: { pos: 'v_rail', neg: 'gnd' },
            voltage: psu.voltage,
            currentLimit: psu.currentLimit,
            enabled: psu.enabled,
          },
          {
            id: 'R_BIAS',
            type: 'resistor',
            label: 'R_bias (1kΩ)',
            terminals: { a: 'v_rail', b: 'gnd' },
            resistance: 1000,
            ratedPower: 1.0,
          },
          {
            id: 'V_AC',
            type: 'ac_source',
            label: 'V_AC',
            terminals: { pos: 'v_in', neg: 'gnd' },
            waveform: funcGen.waveform,
            amplitude: funcGen.amplitudeVpp / 2,
            frequency: funcGen.frequency,
            enabled: funcGen.enabled,
          },
          {
            id: 'Rin',
            type: 'resistor',
            label: 'Rin (1kΩ)',
            terminals: { a: 'v_in', b: 'v_inv' },
            resistance: 1000,
            ratedPower: 0.25,
          },
          {
            id: 'Rf',
            type: 'resistor',
            label: faultInjected ? 'Rf (10kΩ)' : 'Rf (3.3kΩ)',
            terminals: { a: 'v_inv', b: 'v_out' },
            resistance: faultInjected ? 10000 : 3300,
            ratedPower: 0.25,
          },
          {
            id: 'U1',
            type: 'opamp',
            label: 'U1 (LM741)',
            terminals: { nonInverting: 'gnd', inverting: 'v_inv', out: 'v_out' },
            openLoopGain: 1e5,
            vSatPos: rail,
            vSatNeg: -rail,
          },
          {
            id: 'RL',
            type: 'resistor',
            label: 'RL (2.2kΩ)',
            terminals: { a: 'v_out', b: 'gnd' },
            resistance: 2200,
            ratedPower: 0.25,
          },
        ],
      };
    },
  },

  // ==========================================================================
  // LAB 06: SINGLE-PHASE STEP-DOWN TRANSFORMER LAB
  // ==========================================================================
  {
    id: 'lab06-stepdown-transformer',
    code: 'Lab 06',
    name: 'Lab 06: Single-Phase Step-Down Transformer Lab',
    shortName: 'Lab 06: Step-Down Transformer',
    description:
      'A laminated E-I core single-phase transformer (2:1 step-down, n = Ns/Np = 0.5) wired to the Function Generator and a 220 Ω secondary load. Pairs directly with the 3D Transformer Cutaway to visualize AC magnetic flux alongside CH1 primary vs. CH2 secondary waveforms.',
    objectives: [
      'Verify ideal transformer voltage scaling Vs = n · Vp (16 Vpp primary -> 8 Vpp secondary at n = 0.5).',
      'Inspect reflected primary current Ip = n · Is and confirm power conservation Pp = Vp·Ip = Vs·Is = Ps.',
      'Switch to 3D Bench view (or click T1) to inspect the laminated E-I magnetic flux cutaway and experiment with 2:1, 1:1, and 1:2 turns ratios.',
    ],
    formulas: [
      { label: 'Voltage Ratio', expression: 'Vs / Vp = Ns / Np = n  (0.5 for 2:1 step-down)' },
      { label: 'Current Ratio', expression: 'Ip = n × Is  (step-down voltage steps UP current)' },
      { label: 'Reflected Impedance', expression: 'Z_pri = R_LOAD / n² = 220 / 0.25 = 880 Ω' },
    ],
    vivaQuestions: [
      {
        question: 'Why does a transformer core use thin insulated silicon-steel laminations instead of a solid iron block?',
        answer:
          'Thin laminations break up circulating eddy-current loops induced by alternating magnetic flux, drastically reducing I²R eddy-current heat loss.',
      },
      {
        question: 'What happens if you feed pure DC into a transformer primary?',
        answer:
          'Steady DC produces constant flux (dΦ/dt = 0), so Faraday’s Law induces zero voltage on the secondary while primary current is limited only by small winding resistance.',
      },
    ],
    theoryBullets: [
      'Function Generator drives 16 Vpp @ 50 Hz on Primary (CH1); the 2:1 step-down transformer couples exactly 8 Vpp on Secondary (CH2).',
      'Switch to 3D Bench to open the interactive 3D Transformer Cutaway with live oscillating magnetic flux loops synced to the MNA solver.',
      'Click T1 on any view to toggle between 2:1 Step-Down (n=0.5), 1:1 Isolation (n=1.0), and 1:2 Step-Up (n=2.0).',
    ],
    faultHint:
      'Toggle Fault Injection to test shorted secondary turns in T1 or open/overloaded R_LOAD.',
    usesPsu: false,
    usesFuncGen: true,
    defaultPsu: { voltage: 5.0, currentLimit: 1.0, enabled: false },
    defaultFuncGen: {
      waveform: 'sine',
      frequency: 50,
      amplitudeVpp: 16.0,
      enabled: true,
    },
    defaultVoltsPerDiv: 5,
    defaultTimePerDiv: 0.005,
    ch1Probe: { label: 'Primary Vp (CH1)', posNode: 'v_pri' },
    ch2Probe: { label: 'Secondary Vs (CH2)', posNode: 'v_sec' },
    pairedCutawayDevice: 'transformer',
    buildCircuit: (_psu, funcGen, faultInjected) => ({
      id: 'lab06-stepdown-transformer',
      name: 'Lab 06: Single-Phase Step-Down Transformer Lab',
      nodes: [
        { id: 'gnd', label: 'GND', isGround: true },
        { id: 'v_pri', label: 'TP1 (Primary Vp)' },
        { id: 'v_sec', label: 'TP2 (Secondary Vs)' },
      ],
      components: [
        { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
        {
          id: 'V_AC',
          type: 'ac_source',
          label: 'V_AC',
          terminals: { pos: 'v_pri', neg: 'gnd' },
          waveform: funcGen.waveform,
          amplitude: funcGen.amplitudeVpp / 2,
          frequency: funcGen.frequency,
          enabled: funcGen.enabled,
        },
        {
          id: 'T1',
          type: 'transformer',
          label: 'T1 (2:1 Step-Down)',
          terminals: { p1: 'v_pri', p2: 'gnd', s1: 'v_sec', s2: 'gnd' },
          turnsRatio: faultInjected ? 0.12 : 0.5,
        },
        {
          id: 'R_LOAD',
          type: 'resistor',
          label: 'R_LOAD (220Ω)',
          terminals: { a: 'v_sec', b: 'gnd' },
          resistance: 220,
          ratedPower: 1.0,
        },
      ],
    }),
  },

  // ==========================================================================
  // LAB 07: RELAY-CONTROLLED DC MOTOR DRIVER
  // ==========================================================================
  {
    id: 'lab07-relay-motor',
    code: 'Lab 07',
    name: 'Lab 07: Relay-Controlled DC Motor Driver',
    shortName: 'Lab 07: Relay-Controlled DC Motor',
    description:
      'A Bench PSU drives an SPDT electromagnetic relay (K1, 100 Ω coil, 30 mA pull-in / 15 mA drop-out) via coil switch SW1 to switch a Brushed DC Motor (M1) with a flyback protection diode (D_FLY). Energizing K1 snaps the 3D armature to NO and spins up M1 with live RPM & Back-EMF.',
    objectives: [
      'Toggle Relay Coil Switch SW1 ON/OFF to observe K1 snapping between NC and NO and M1 accelerating/coasting.',
      'Sweep Bench PSU voltage slowly across 1.5 V (drop-out) and 3.0 V (pull-in) to demonstrate magnetic relay hysteresis.',
      'Inspect live DC motor Back-EMF Eb = Ke·ω and see why armature current Ia drops as RPM rises.',
    ],
    formulas: [
      { label: 'Relay Coil Current', expression: 'I_coil = V_PSU / R_coil  (Pull-in ≥ 30 mA, Drop-out ≤ 15 mA)' },
      { label: 'Motor Armature KVL', expression: 'V_motor = Ia · Ra + La·(dIa/dt) + Eb' },
      { label: 'Back-EMF & Speed', expression: 'Eb = Ke · ω,   RPM = ω × 60 / (2π)' },
    ],
    vivaQuestions: [
      {
        question: 'Why does a relay drop out at a lower current (15 mA) than its pull-in threshold (30 mA)?',
        answer:
          'Once the iron armature snaps closed, the magnetic air gap shrinks dramatically, lowering reluctance so less coil current is needed to hold the armature closed (hysteresis prevents contact chatter).',
      },
      {
        question: 'What is the purpose of flyback diode D_FLY across the DC motor?',
        answer:
          'When relay contacts open, motor armature inductance La generates a negative inductive voltage spike (L·dI/dt). D_FLY provides a safe recirculation path to prevent contact arcing.',
      },
    ],
    theoryBullets: [
      'At V_PSU = 6.0 V with SW1 CLOSED, K1 coil draws 60 mA (≥ 30 mA pull-in), snapping COM → NO and driving M1 up to ~1100 RPM (~5.8 V Back-EMF).',
      'Toggle SW1 OPEN (using the inline Relay Switch button or clicking SW1) to release K1 back to NC and watch M1 coast down.',
      'Switch to 3D Bench to see the animated SPDT relay armature and spinning motor shaft, or inspect the 3D Cutaway Lab for internal commutator & brush action.',
    ],
    faultHint:
      'Toggle Fault Injection to diagnose an open relay coil, stuck-open SW1, or reversed flyback diode D_FLY.',
    usesPsu: true,
    usesFuncGen: false,
    defaultPsu: { voltage: 6.0, currentLimit: 3.0, enabled: true },
    defaultFuncGen: {
      waveform: 'sine',
      frequency: 50,
      amplitudeVpp: 10.0,
      enabled: false,
    },
    defaultVoltsPerDiv: 2,
    defaultTimePerDiv: 0.005,
    ch1Probe: { label: 'Coil Drive (TP1)', posNode: 'v_coil' },
    ch2Probe: { label: 'Motor Terminal (TP2)', posNode: 'v_motor' },
    pairedCutawayDevice: 'dc_motor',
    hasRelaySwitchControl: true,
    buildCircuit: (psu, _funcGen, faultInjected) => ({
      id: 'lab07-relay-motor',
      name: 'Lab 07: Relay-Controlled DC Motor Driver',
      nodes: [
        { id: 'gnd', label: 'GND', isGround: true },
        { id: 'vcc', label: 'VCC (PSU+)' },
        { id: 'v_coil', label: 'TP1 (Relay Coil)' },
        { id: 'v_nc', label: 'NC Standby' },
        { id: 'v_motor', label: 'TP2 (Motor+)' },
      ],
      components: [
        { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
        {
          id: 'V_PSU',
          type: 'dc_source',
          label: 'Bench PSU',
          terminals: { pos: 'vcc', neg: 'gnd' },
          voltage: psu.voltage,
          currentLimit: psu.currentLimit,
          enabled: psu.enabled,
        },
        {
          id: 'SW1',
          type: 'switch',
          label: 'SW1 (Coil Switch)',
          terminals: { a: 'vcc', b: 'v_coil' },
          closed: !faultInjected,
        },
        {
          id: 'K1',
          type: 'relay',
          label: 'K1 (SPDT Relay)',
          terminals: {
            coilA: 'v_coil',
            coilB: 'gnd',
            common: 'vcc',
            nc: 'v_nc',
            no: 'v_motor',
          },
          coilResistance: DEFAULT_RELAY_COIL_RESISTANCE,
          pullInCurrent: DEFAULT_RELAY_PULL_IN_CURRENT,
          dropOutCurrent: DEFAULT_RELAY_DROP_OUT_CURRENT,
        },
        {
          id: 'R_NC',
          type: 'resistor',
          label: 'R_NC (470Ω)',
          terminals: { a: 'v_nc', b: 'gnd' },
          resistance: 470,
          ratedPower: 0.5,
        },
        {
          id: 'D_FLY',
          type: 'diode',
          label: 'D_FLY (1N4007)',
          terminals: { anode: 'gnd', cathode: 'v_motor' },
          vf: 0.7,
        },
        {
          id: 'M1',
          type: 'dc_motor',
          label: 'M1 (Brushed DC)',
          terminals: { pos: 'v_motor', neg: 'gnd' },
          ra: DEFAULT_MOTOR_RA,
          la: DEFAULT_MOTOR_LA,
          ke: DEFAULT_MOTOR_KE,
          kt: DEFAULT_MOTOR_KT,
          inertia: DEFAULT_MOTOR_INERTIA,
          damping: DEFAULT_MOTOR_DAMPING,
          loadTorque: 0,
        },
      ],
    }),
  },

  // ==========================================================================
  // LAB 08: SENSOR-TO-MCU SIGNAL CONDITIONING CHAIN
  // ==========================================================================
  {
    id: 'lab08-sensor-mcu',
    code: 'Lab 08',
    name: 'Lab 08: Sensor-to-MCU Signal Conditioning Chain',
    shortName: 'Lab 08: Sensor-to-MCU ADC Chain',
    description:
      'Complete instrumentation pipeline: Temperature-sensitive Wheatstone Bridge (R_SENS 1.0–1.4 kΩ) -> 10× Difference/Gain Op-Amp (U1) -> Anti-Aliasing RC Low-Pass Filter (R_LPF, C_LPF) -> 3.3 V Clamp Diode (D_CLAMP) -> Live Virtual 12-bit MCU ADC.',
    objectives: [
      'Sweep the inline Temperature Slider from 0°C to 100°C and observe bridge balance at 0°C (V_ADC = 0.00 V, count 0).',
      'Verify 12-bit ADC quantization Count = round((V_ADC / 3.3 V) × 4095) and inspect the live 12-bit binary word.',
      'Push temperature above ~82°C to engage D_CLAMP and verify the 3.3V CLAMP ACTIVE protection warning safeguarding the MCU pin.',
    ],
    formulas: [
      { label: 'Sensor Resistance', expression: 'R_SENS(T) = 1000 Ω + 4 Ω/°C × T' },
      { label: 'Bridge & Amp Gain', expression: 'V_amp ≈ (R_F1 / R_D1) × (V_sens − V_ref) ≈ 9.5 × ΔV' },
      { label: '12-Bit MCU ADC', expression: 'Count = round(clamp(V_ADC, 0..3.3 V) / 3.3 V × 4095)' },
    ],
    vivaQuestions: [
      {
        question: 'Why use a Wheatstone Bridge + Difference Amplifier instead of connecting R_SENS directly to the MCU ADC?',
        answer:
          'At 0°C a direct divider sits at 2.5 V, wasting half the ADC range. The Wheatstone Bridge nulls the 2.5 V offset to 0 V so the 10× difference amplifier stretches the small sensor change across the full 0–3.3 V ADC span.',
      },
      {
        question: 'How does D_CLAMP protect a 3.3 V microcontroller ADC pin from a 5 V-powered op-amp?',
        answer:
          'When V_amp exceeds 3.3 V, D_CLAMP forward-biases and shunts excess current through R_LPF (1 kΩ) into the clamp rail, capping V_ADC near 3.30 V so the MCU ESD structures are never damaged.',
      },
    ],
    theoryBullets: [
      'Drag the inline Temperature Slider (0–100°C) to adjust R_SENS from 1.00 kΩ (balanced bridge, 0.00 V) up to 1.40 kΩ.',
      'Difference amplifier U1 (R_F1/R_D1 = 100k/10k) amplifies (V_sens − V_ref) through anti-aliasing filter R_LPF (1 kΩ) & C_LPF (4.7 µF).',
      'Above ~82°C, V_amp exceeds 3.3 V and D_CLAMP conducts—capping V_ADC at 3.30 V (4095 / 1111 1111 1111) and raising the 3.3V CLAMP ACTIVE badge.',
    ],
    faultHint:
      'Toggle Fault Injection to diagnose a drifted gain resistor R_F1, open R_LPF, shorted C_LPF, open bridge leg, or reversed clamp diode.',
    usesPsu: true,
    usesFuncGen: false,
    defaultPsu: { voltage: 5.0, currentLimit: 0.5, enabled: true },
    defaultFuncGen: {
      waveform: 'sine',
      frequency: 50,
      amplitudeVpp: 5.0,
      enabled: false,
    },
    defaultVoltsPerDiv: 1,
    defaultTimePerDiv: 0.005,
    ch1Probe: { label: 'Bridge Sensor (V_sens)', posNode: 'v_sens' },
    ch2Probe: { label: 'MCU ADC Input (V_ADC)', posNode: 'v_adc' },
    hasSensorAdcHud: true,
    buildCircuit: (psu, _funcGen, faultInjected, options) => {
      const tempC = options?.lab08TempC ?? DEFAULT_LAB08_TEMP_C;
      const rSens = computeLab08SensorResistance(tempC);
      const railPos = psu.enabled ? Math.max(psu.voltage, 0.5) : 0.1;

      return {
        id: 'lab08-sensor-mcu',
        name: 'Lab 08: Sensor-to-MCU Signal Conditioning Chain',
        nodes: [
          { id: 'gnd', label: 'GND', isGround: true },
          { id: 'vcc', label: '+5V Excitation' },
          { id: 'v_ref', label: 'Bridge Ref (V_ref)' },
          { id: 'v_sens', label: 'TP1 (V_sens)' },
          { id: 'v_inv', label: 'Amp Inv (−)' },
          { id: 'v_noninv', label: 'Amp Non-Inv (+)' },
          { id: 'v_amp', label: 'Amp Output (V_amp)' },
          { id: 'v_adc', label: 'TP2 (V_ADC)' },
          { id: 'v_clamp_ref', label: 'Clamp Rail (2.6V)' },
        ],
        components: [
          { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
          {
            id: 'V_PSU',
            type: 'dc_source',
            label: 'Bench PSU',
            terminals: { pos: 'vcc', neg: 'gnd' },
            voltage: psu.voltage,
            currentLimit: psu.currentLimit,
            enabled: psu.enabled,
          },
          // Reference 2.6 V rail so 2.6 V + Vf(0.7 V) clamps V_ADC cleanly at 3.30 V
          {
            id: 'V_CLAMP_REF',
            type: 'dc_source',
            label: '3.3V Clamp Ref',
            terminals: { pos: 'v_clamp_ref', neg: 'gnd' },
            voltage: 2.6,
            enabled: true,
          },
          // Wheatstone Bridge
          {
            id: 'R_B1',
            type: 'resistor',
            label: 'R_B1 (1kΩ)',
            terminals: { a: 'vcc', b: 'v_ref' },
            resistance: 1000,
            ratedPower: 0.25,
          },
          {
            id: 'R_B2',
            type: 'resistor',
            label: 'R_B2 (1kΩ)',
            terminals: { a: 'v_ref', b: 'gnd' },
            resistance: 1000,
            ratedPower: 0.25,
          },
          {
            id: 'R_B3',
            type: 'resistor',
            label: 'R_B3 (1kΩ)',
            terminals: { a: 'vcc', b: 'v_sens' },
            resistance: 1000,
            ratedPower: 0.25,
          },
          {
            id: 'R_SENS',
            type: 'resistor',
            label: `R_SENS (${rSens}Ω)`,
            terminals: { a: 'v_sens', b: 'gnd' },
            resistance: rSens,
            ratedPower: 0.25,
          },
          // Difference / Gain Op-Amp (G = R_F1 / R_D1 = 10x)
          {
            id: 'R_D1',
            type: 'resistor',
            label: 'R_D1 (10kΩ)',
            terminals: { a: 'v_ref', b: 'v_inv' },
            resistance: 10000,
            ratedPower: 0.25,
          },
          {
            id: 'R_F1',
            type: 'resistor',
            label: faultInjected ? 'R_F1 (1MΩ)' : 'R_F1 (100kΩ)',
            terminals: { a: 'v_inv', b: 'v_amp' },
            resistance: faultInjected ? 1000000 : 100000,
            ratedPower: 0.25,
          },
          {
            id: 'R_D2',
            type: 'resistor',
            label: 'R_D2 (10kΩ)',
            terminals: { a: 'v_sens', b: 'v_noninv' },
            resistance: 10000,
            ratedPower: 0.25,
          },
          {
            id: 'R_G2',
            type: 'resistor',
            label: 'R_G2 (100kΩ)',
            terminals: { a: 'v_noninv', b: 'gnd' },
            resistance: 100000,
            ratedPower: 0.25,
          },
          {
            id: 'U1',
            type: 'opamp',
            label: 'U1 (INA/Diff Amp)',
            terminals: { nonInverting: 'v_noninv', inverting: 'v_inv', out: 'v_amp' },
            openLoopGain: 1e5,
            vSatPos: railPos,
            vSatNeg: 0,
          },
          // Anti-Aliasing RC Low-Pass Filter + 3.3 V Clamp Diode
          {
            id: 'R_LPF',
            type: 'resistor',
            label: 'R_LPF (1kΩ)',
            terminals: { a: 'v_amp', b: 'v_adc' },
            resistance: 1000,
            ratedPower: 0.25,
          },
          {
            id: 'C_LPF',
            type: 'capacitor',
            label: 'C_LPF (4.7µF)',
            terminals: { a: 'v_adc', b: 'gnd' },
            capacitance: 4.7e-6,
            initialVoltage: 0,
          },
          {
            id: 'D_CLAMP',
            type: 'diode',
            label: 'D_CLAMP (3.3V)',
            terminals: { anode: 'v_adc', cathode: 'v_clamp_ref' },
            vf: 0.7,
            ron: 0.1,
          },
        ],
      };
    },
  },

  // ==========================================================================
  // LAB 09: COMMON-EMITTER NPN BJT AMPLIFIER
  // ==========================================================================
  {
    id: 'lab09-bjt-ce-amp',
    code: 'Lab 09',
    name: 'Lab 09: Common-Emitter NPN BJT Amplifier',
    shortName: 'Lab 09: CE NPN BJT Amplifier',
    description:
      'A voltage-divider biased 2N2222 NPN Common-Emitter amplifier (V_CC = 12 V, R1 = 47 kΩ, R2 = 10 kΩ, R_C = 2.7 kΩ, R_E = 470 Ω, C_in = 0.22 µF) driven by the Function Generator. Demonstrates DC Q-point biasing, 180° inverted voltage gain, coupling capacitor roll-off, and output I_C–V_CE curves.',
    objectives: [
      'Verify the DC bias Q-point (V_B ≈ 2.1 V, V_BE ≈ 0.65–0.70 V, I_C ≈ 2.4–2.9 mA, V_CE ≈ 3–5 V) keeping Q1 in the forward-active region.',
      'Observe the inverted amplified sine wave on CH2 (Collector V_c) relative to CH1 (Input V_in) and compare measured |A_v| ≈ R_C / (R_E + 1/g_m).',
      'Open the DC tab to view the nested 4-curve I_C–V_CE family with the live Q-point crosshair, and open Bode to inspect midband gain and low-frequency C_in roll-off.',
    ],
    formulas: [
      { label: 'DC Bias Divider', expression: 'V_B ≈ V_CC · R2 / (R1 + R2),   I_C ≈ (V_B − 0.7 V) / R_E' },
      { label: 'CE Voltage Gain', expression: 'A_v ≈ −R_C / (R_E + 1/g_m)   (bypassed R_E: A_v ≈ −g_m · R_C)' },
      { label: 'Input Roll-Off', expression: 'f_L = 1 / (2π · C_in · R_in)   where R_in ≈ R1 ∥ R2 ∥ β(r_π/β + R_E)' },
    ],
    vivaQuestions: [
      {
        question: 'Why does the Collector output V_c invert 180° out of phase with the Base input V_in?',
        answer:
          'When V_in rises, V_BE and I_B rise, causing I_C to increase. A larger I_C drops more voltage across R_C (V_c = V_CC − I_C·R_C), pulling the Collector voltage downward.',
      },
      {
        question: 'What is the role of the emitter resistor R_E in a voltage-divider biased CE stage?',
        answer:
          'R_E provides DC negative feedback (emitter degeneration) that stabilizes the Q-point against β and temperature variations while trading some midband voltage gain for improved linearity and input impedance.',
      },
      {
        question: 'Why is an AC coupling capacitor C_in placed between the Function Generator and the Base?',
        answer:
          'C_in blocks DC so the Function Generator (0 V DC offset) cannot short out the voltage-divider bias voltage V_B, while passing AC signals above the low-frequency cutoff f_L.',
      },
    ],
    theoryBullets: [
      'Voltage divider R1 (47 kΩ) / R2 (10 kΩ) biases Q1 (2N2222) cleanly into the forward-active region with V_BE ≈ 0.68 V and I_C ≈ 2.6 mA.',
      'CH1 (V_in, 0.8 Vpp @ 1 kHz) produces an inverted, amplified sine wave on CH2 (V_c) centered around the DC collector bias voltage.',
      'Switch to DC tab for the 4-curve I_C vs V_CE family with live Q-point crosshair, or switch to Bode to observe midband gain and C_in low-frequency roll-off.',
    ],
    faultHint:
      'Toggle Fault Injection to diagnose an open bias resistor R1 (pushes Q1 into cutoff), open R2 (drives Q1 into saturation), shorted/low R_C, or open C_in.',
    usesPsu: true,
    usesFuncGen: true,
    defaultPsu: { voltage: 12.0, currentLimit: 0.5, enabled: true },
    defaultFuncGen: {
      waveform: 'sine',
      frequency: 1000,
      amplitudeVpp: 0.8,
      enabled: true,
    },
    defaultVoltsPerDiv: 5,
    defaultTimePerDiv: 0.0005,
    ch1Probe: { label: 'AC Input (Vin)', posNode: 'v_in' },
    ch2Probe: { label: 'Collector Output (Vc)', posNode: 'v_c' },
    buildCircuit: (psu, funcGen, faultInjected) => ({
      id: 'lab09-bjt-ce-amp',
      name: 'Lab 09: Common-Emitter NPN BJT Amplifier',
      nodes: [
        { id: 'gnd', label: 'GND', isGround: true },
        { id: 'vcc', label: '+12V Rail' },
        { id: 'v_in', label: 'TP1 (Vin)' },
        { id: 'v_b', label: 'Base (Vb)' },
        { id: 'v_c', label: 'TP2 (Vc)' },
        { id: 'v_e', label: 'Emitter (Ve)' },
      ],
      components: [
        { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
        {
          id: 'V_PSU',
          type: 'dc_source',
          label: 'Bench PSU',
          terminals: { pos: 'vcc', neg: 'gnd' },
          voltage: psu.voltage,
          currentLimit: psu.currentLimit,
          enabled: psu.enabled,
        },
        {
          id: 'V_AC',
          type: 'ac_source',
          label: 'V_AC',
          terminals: { pos: 'v_in', neg: 'gnd' },
          waveform: funcGen.waveform,
          amplitude: funcGen.amplitudeVpp / 2,
          frequency: funcGen.frequency,
          enabled: funcGen.enabled,
        },
        {
          id: 'C_in',
          type: 'capacitor',
          label: 'C_in (0.22µF)',
          terminals: { a: 'v_in', b: 'v_b' },
          capacitance: 0.22e-6,
          initialVoltage: 0,
        },
        {
          id: 'R1',
          type: 'resistor',
          label: faultInjected ? 'R1 (100MΩ)' : 'R1 (47kΩ)',
          terminals: { a: 'vcc', b: 'v_b' },
          resistance: faultInjected ? 1e8 : 47000,
          ratedPower: 0.25,
        },
        {
          id: 'R2',
          type: 'resistor',
          label: 'R2 (10kΩ)',
          terminals: { a: 'v_b', b: 'gnd' },
          resistance: 10000,
          ratedPower: 0.25,
        },
        {
          id: 'R_C',
          type: 'resistor',
          label: 'R_C (2.7kΩ)',
          terminals: { a: 'vcc', b: 'v_c' },
          resistance: 2700,
          ratedPower: 0.25,
        },
        {
          id: 'R_E',
          type: 'resistor',
          label: 'R_E (470Ω)',
          terminals: { a: 'v_e', b: 'gnd' },
          resistance: 470,
          ratedPower: 0.25,
        },
        {
          id: 'Q1',
          type: 'npn_bjt',
          label: 'Q1 (2N2222)',
          terminals: { collector: 'v_c', base: 'v_b', emitter: 'v_e' },
          beta: 100,
          betaR: 1,
          is: 1e-14,
          vt: 0.02585,
          vaf: 100,
          maxPower: 0.625,
        },
      ],
    }),
  },

  // ==========================================================================
  // LAB 10: N-MOSFET SWITCH & I–V CHARACTERISTICS
  // ==========================================================================
  {
    id: 'lab10-nmos-switch',
    code: 'Lab 10',
    name: 'Lab 10: N-MOSFET Switch & I–V Characteristics',
    shortName: 'Lab 10: N-MOSFET Switch & I–V',
    description:
      'An enhancement-mode 2N7000 N-MOSFET (V_TH = 2.0 V, K_n = 20 mA/V²) switching a 560 Ω load resistor and cyan indicator LED from a 12 V supply. Sweep the inline Gate Voltage V_GS slider (0.0–5.0 V) to drive live Cutoff → Saturation → Triode transitions while watching the moving Q-point on the DC I–V family.',
    objectives: [
      'Hold V_GS below V_TH (2.0 V) to verify Cutoff (I_D ≈ 0 mA, LED1 OFF, V_DS ≈ V_DD).',
      'Sweep V_GS past 2.0 V (e.g., 3.0 V) to enter Saturation and then toward 5.0 V to enter Triode (ohmic switch ON, low V_DS, LED1 bright).',
      'Switch to the DC tab and toggle Output I–V vs. Transfer (with vertical V_TH marker) while dragging V_GS to watch the live Q-point glide across the curves.',
    ],
    formulas: [
      { label: 'Cutoff (V_GS < V_TH)', expression: 'I_D = 0 A   (V_DS = V_DD, open switch)' },
      { label: 'Triode (V_DS < V_ov)', expression: 'I_D = K_n · [(V_GS − V_TH)·V_DS − ½·V_DS²] · (1 + λ·V_DS)' },
      { label: 'Saturation (V_DS ≥ V_ov)', expression: 'I_D = ½ · K_n · (V_GS − V_TH)² · (1 + λ·V_DS)' },
    ],
    vivaQuestions: [
      {
        question: 'Why does an N-MOSFET draw virtually zero steady-state DC gate current compared to an NPN BJT?',
        answer:
          'The MOSFET gate is electrically insulated from the channel by a thin silicon-dioxide (SiO₂) dielectric layer, forming a high-impedance capacitor instead of a forward-biased PN junction.',
      },
      {
        question: 'What condition separates the MOSFET Triode (ohmic) region from Saturation?',
        answer:
          'Let overdrive V_ov = V_GS − V_TH. When V_DS < V_ov the channel conducts continuously (Triode/linear region, ideal for switching ON); when V_DS ≥ V_ov the channel pinches off near the drain (Saturation, constant-current region).',
      },
      {
        question: 'Why is a small gate resistor R_G (100 Ω) typically placed in series with the MOSFET gate?',
        answer:
          'R_G limits peak inrush charging current into the gate capacitance C_gs and damps parasitic LC ringing during fast switching edges.',
      },
    ],
    theoryBullets: [
      'Drag the inline V_GS slider (0.0–5.0 V) to watch M1 (2N7000) transition live through Cutoff (< 2.0 V) → Saturation (≈ 3.0 V) → Triode (5.0 V).',
      'At V_GS = 5.0 V, the channel turns fully ON as a low-resistance switch, dropping V_DS well below 1 V and illuminating cyan LED1 safely (~17 mA).',
      'Open the DC tab to inspect the nested 4-curve I_D–V_DS family and the I_D–V_GS transfer curve with a vertical V_TH = 2.0 V marker and live Q-point.',
    ],
    faultHint:
      'Toggle Fault Injection to diagnose an open gate resistor R_G (stuck in cutoff), open drain resistor R_D, reversed LED1, or low/shorted R_D causing LED overcurrent.',
    usesPsu: true,
    usesFuncGen: false,
    hasMosfetGateControl: true,
    defaultPsu: { voltage: 12.0, currentLimit: 0.5, enabled: true },
    defaultFuncGen: {
      waveform: 'sine',
      frequency: 100,
      amplitudeVpp: 5.0,
      enabled: false,
    },
    defaultVoltsPerDiv: 2,
    defaultTimePerDiv: 0.005,
    ch1Probe: { label: 'Gate Drive (V_GS)', posNode: 'v_gate' },
    ch2Probe: { label: 'Drain Voltage (V_DS)', posNode: 'v_d' },
    buildCircuit: (psu, _funcGen, faultInjected, options) => {
      const vgs = options?.lab10Vgs ?? DEFAULT_LAB10_VGS;
      return {
        id: 'lab10-nmos-switch',
        name: 'Lab 10: N-MOSFET Switch & I–V Characteristics',
        nodes: [
          { id: 'gnd', label: 'GND', isGround: true },
          { id: 'vdd', label: '+VDD Rail' },
          { id: 'v_gate', label: 'TP1 (V_GS)' },
          { id: 'v_g', label: 'Gate (Vg)' },
          { id: 'v_led_a', label: 'R_D / LED' },
          { id: 'v_d', label: 'TP2 (V_DS)' },
        ],
        components: [
          { id: 'GND', type: 'ground', terminals: { gnd: 'gnd' } },
          {
            id: 'V_PSU',
            type: 'dc_source',
            label: 'Bench PSU',
            terminals: { pos: 'vdd', neg: 'gnd' },
            voltage: psu.voltage,
            currentLimit: psu.currentLimit,
            enabled: psu.enabled,
          },
          {
            id: 'V_GATE',
            type: 'dc_source',
            label: 'V_GS Gate Drive',
            terminals: { pos: 'v_gate', neg: 'gnd' },
            voltage: vgs,
            enabled: true,
          },
          {
            id: 'R_G',
            type: 'resistor',
            label: faultInjected ? 'R_G (100MΩ)' : 'R_G (100Ω)',
            terminals: { a: 'v_gate', b: 'v_g' },
            resistance: faultInjected ? 1e8 : 100,
            ratedPower: 0.25,
          },
          {
            id: 'R_D',
            type: 'resistor',
            label: 'R_D (560Ω)',
            terminals: { a: 'vdd', b: 'v_led_a' },
            resistance: 560,
            ratedPower: 0.5,
          },
          {
            id: 'LED1',
            type: 'led',
            label: 'LED1 (Load)',
            terminals: { anode: 'v_led_a', cathode: 'v_d' },
            vf: 2.0,
            maxCurrent: 0.02,
            color: 'cyan',
          },
          {
            id: 'M1',
            type: 'nmos',
            label: 'M1 (2N7000)',
            terminals: { drain: 'v_d', gate: 'v_g', source: 'gnd' },
            vth: 2.0,
            kp: 0.02,
            lambda: 0.02,
            maxPower: 1.0,
          },
        ],
      };
    },
  },
];

const LEGACY_PRESET_ALIASES: Record<string, string> = {
  'lab01-psu-led': 'lab03-led-safety',
};

export function getPresetById(id: string): LabPreset {
  const resolvedId = LEGACY_PRESET_ALIASES[id] ?? id;
  return STARTER_LAB_PRESETS.find((p) => p.id === resolvedId) ?? STARTER_LAB_PRESETS[0];
}
