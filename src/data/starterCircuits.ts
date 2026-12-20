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

export interface LabPreset {
  id: string;
  code: string;
  name: string;
  shortName: string;
  description: string;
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
  buildCircuit: (
    psu: BenchPsuSettings,
    funcGen: FunctionGenSettings,
    faultInjected: boolean,
  ) => Circuit;
}

export const STARTER_LAB_PRESETS: readonly LabPreset[] = [
  {
    id: 'lab04-bridge-rectifier',
    code: 'Lab 04',
    name: 'Lab 04: Full-Wave Bridge Rectifier with RC Filter',
    shortName: 'Lab 04: Full-Wave Bridge Rectifier with RC Filter',
    description:
      'Four 1N4007 diodes rectify an AC sinusoid into pulsing DC while a 100 µF electrolytic capacitor filters ripple across a 1 kΩ load.',
    theoryBullets: [
      'Positive half-cycle: D1 & D4 conduct; negative half-cycle: D2 & D3 conduct, steering current in one direction through R1.',
      'Peak DC output reaches Vpeak − 2·Vf (≈ 6.0 V − 1.4 V = 4.6 V at 12 Vpp input).',
      'Smoothing capacitor C1 (100 µF) charges on peaks and discharges through R1 (1 kΩ, τ = 100 ms), reducing ripple to ~0.4 Vpp.',
      'Adjust Function Generator Amplitude & Frequency knobs to watch DC output and ripple respond live on the DSO.',
    ],
    faultHint:
      'Fault Injection degrades load resistor R1 from 1 kΩ down to 33 Ω (0.25 W rated), causing thermal OVERHEAT and heavy output ripple collapse.',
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
    defaultTimePerDiv: 0.005, // 5 ms/div -> 50 ms screen (2.5 cycles at 50 Hz)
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
          label: faultInjected ? 'R1 (33Ω FAULT)' : 'R1 (1kΩ)',
          terminals: { a: 'v_out', b: 'gnd' },
          resistance: faultInjected ? 33 : 1000,
          ratedPower: 0.25,
        },
      ],
    }),
  },
  {
    id: 'lab05-opamp-clipper',
    code: 'Lab 05',
    name: 'Lab 05: Inverting Op-Amp Amplifier & Rail Clipping',
    shortName: 'Lab 05: Inverting Op-Amp Amplifier (LM741)',
    description:
      'An LM741 inverting amplifier (gain Av = −Rf / Rin = −3.3) powered by ±Bench PSU supply rails, demonstrating linear gain and rail saturation clipping.',
    theoryBullets: [
      'In linear mode, the inverting node sits at virtual ground (~0 V) and Vout = −(Rf / Rin)·Vin.',
      'The Bench Power Supply knob sets symmetric ±Vsat rails on the LM741 op-amp.',
      'Raise Function Generator Amplitude or lower Bench PSU Voltage to drive the output into RAIL_CLIPPING.',
    ],
    faultHint:
      'Fault Injection swaps feedback resistor Rf from 3.3 kΩ to 10 kΩ (gain −10×), saturating the LM741 against its supply rails.',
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
            label: faultInjected ? 'Rf (10kΩ FAULT)' : 'Rf (3.3kΩ)',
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
  {
    id: 'lab01-psu-led',
    code: 'Lab 01',
    name: 'Lab 01: Bench Power Supply & LED Current Limiter',
    shortName: 'Lab 01: Bench PSU & LED Current Limiter',
    description:
      'Direct DC drive from the Bench Power Supply through a 220 Ω current-limiting resistor into a red LED (Vf = 2.0 V, Imax = 20 mA) with an RC filter tap.',
    theoryBullets: [
      'LED forward current follows I = (V_PSU − Vf) / R1 = (5.0 V − 2.0 V) / 220 Ω ≈ 13.6 mA (safe below 20 mA).',
      'Turn the Bench Power Supply Voltage knob above 6.4 V to observe real LED_OVERCURRENT burnout detection.',
      'Toggle the illuminated green PSU power switch to cut supply output to 0.00 V.',
    ],
    faultHint:
      'Fault Injection reduces R1 from 220 Ω to 47 Ω, driving >60 mA through LED1 and triggering LED_OVERCURRENT.',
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
      id: 'lab01-psu-led',
      name: 'Lab 01: Bench PSU & LED Current Limiter',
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
          label: faultInjected ? 'R1 (47Ω FAULT)' : 'R1 (220Ω)',
          terminals: { a: 'vcc', b: 'led_a' },
          resistance: faultInjected ? 47 : 220,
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
          label: 'C1 (10µF)',
          terminals: { a: 'led_a', b: 'gnd' },
          capacitance: 10e-6,
          initialVoltage: 0,
        },
      ],
    }),
  },
];

export function getPresetById(id: string): LabPreset {
  return STARTER_LAB_PRESETS.find((p) => p.id === id) ?? STARTER_LAB_PRESETS[0];
}
