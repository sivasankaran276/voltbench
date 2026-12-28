import type { AcBodeResult, Circuit, SimulationResult } from '../engine';
import type { ScopeMetrics } from '../hooks/useSimulation';

export const CAMPAIGN_STORAGE_KEY = 'voltbench.campaign.v1';

export const CAMPAIGN_LAB_IDS = [
  'lab01-voltage-divider',
  'lab02-rc-lowpass',
  'lab03-led-safety',
  'lab04-bridge-rectifier',
  'lab05-opamp-clipper',
  'lab06-stepdown-transformer',
  'lab07-relay-motor',
  'lab08-sensor-mcu',
  'lab09-bjt-ce-amp',
  'lab10-nmos-switch',
] as const;

export const TOTAL_CAMPAIGN_LABS = CAMPAIGN_LAB_IDS.length;

export interface LabGoalContext {
  circuit: Circuit;
  result: SimulationResult;
  bodeResult?: AcBodeResult | null;
  metrics?: ScopeMetrics | null;
}

export interface LabGoalDefinition {
  id: string;
  title: string;
  hint: string;
  evaluate: (ctx: LabGoalContext) => { met: boolean; reading: string };
}

export interface EvaluatedLabGoal {
  id: string;
  title: string;
  hint: string;
  met: boolean;
  reading: string;
}

export interface LabGoalEvaluation {
  presetId: string;
  goals: EvaluatedLabGoal[];
  liveMetCount: number;
  totalCount: number;
  allLiveMet: boolean;
}

export interface CampaignProgress {
  completedLabs: string[];
  completedGoals: Record<string, string[]>;
  updatedAt: string;
}

function findResistor(circuit: Circuit, id: string) {
  const comp = circuit.components.find((c) => c.id === id && c.type === 'resistor');
  return comp?.type === 'resistor' ? comp : undefined;
}

function findCapacitor(circuit: Circuit, id: string) {
  const comp = circuit.components.find((c) => c.id === id && c.type === 'capacitor');
  return comp?.type === 'capacitor' ? comp : undefined;
}

function findAcSource(circuit: Circuit, id = 'V_AC') {
  const comp =
    circuit.components.find((c) => c.id === id && c.type === 'ac_source') ??
    circuit.components.find((c) => c.type === 'ac_source');
  return comp?.type === 'ac_source' ? comp : undefined;
}

const LAB_GOAL_REGISTRY: Record<string, readonly LabGoalDefinition[]> = {
  // Lab 01: Voltage Divider & Thermal Overload
  'lab01-voltage-divider': [
    {
      id: 'l1-baseline-safe',
      title: 'Verify safe divider bias (0 overheat faults)',
      hint: 'Keep R1 and R2 below 0.25 W while V_PSU is enabled.',
      evaluate: ({ result }) => {
        const vDiv = result.nodeVoltages['v_div'] ?? 0;
        const overheat = result.faults.some((f) => f.type === 'OVERHEAT');
        return {
          met: vDiv > 1.0 && !overheat,
          reading: `TP2 = ${vDiv.toFixed(2)} V · ${overheat ? 'OVERHEAT' : 'Cool'}`,
        };
      },
    },
    {
      id: 'l1-tune-6v',
      title: 'Tune divider output TP2 to 6.0 V ± 0.5 V',
      hint: 'Adjust V_PSU or click R1/R2 to land TP2 between 5.5 V and 6.5 V safely.',
      evaluate: ({ result }) => {
        const vDiv = result.nodeVoltages['v_div'] ?? 0;
        const overheat = result.faults.some((f) => f.type === 'OVERHEAT');
        const met = vDiv >= 5.5 && vDiv <= 6.5 && !overheat;
        return {
          met,
          reading: `TP2 = ${vDiv.toFixed(2)} V (target 5.5–6.5 V)`,
        };
      },
    },
    {
      id: 'l1-observe-overload',
      title: 'Trigger thermal OVERHEAT warning (> 0.25 W)',
      hint: 'Lower R2 (e.g. ≤ 220 Ω) or raise V_PSU to push resistor power past 0.25 W.',
      evaluate: ({ result }) => {
        const p1 = result.components['R1']?.power ?? 0;
        const p2 = result.components['R2']?.power ?? 0;
        const peakP = Math.max(p1, p2);
        const overheat = result.faults.some((f) => f.type === 'OVERHEAT') || peakP > 0.25;
        return {
          met: overheat,
          reading: `Peak P = ${(peakP * 1000).toFixed(0)} mW / 250 mW`,
        };
      },
    },
  ],

  // Lab 02: RC Low-Pass Filter
  'lab02-rc-lowpass': [
    {
      id: 'l2-cutoff-3db',
      title: 'Verify −3 dB cutoff fc near 159 Hz (140–180 Hz)',
      hint: 'Open Bode tab to measure fc, or drive V_AC at 140–180 Hz with R1=1kΩ, C1=1µF.',
      evaluate: ({ circuit, bodeResult }) => {
        const r1 = findResistor(circuit, 'R1');
        const c1 = findCapacitor(circuit, 'C1');
        const ac = findAcSource(circuit);
        const analyticalFc =
          r1 && c1 ? 1 / (2 * Math.PI * r1.resistance * c1.capacitance) : 0;
        const measuredFc = bodeResult?.cutoffHz ?? null;

        if (measuredFc !== null && Number.isFinite(measuredFc)) {
          const met = measuredFc >= 140 && measuredFc <= 180;
          return {
            met,
            reading: `Bode fc = ${measuredFc.toFixed(1)} Hz`,
          };
        }

        const fDrive = ac?.enabled !== false ? (ac?.frequency ?? 0) : 0;
        const met =
          analyticalFc >= 140 &&
          analyticalFc <= 180 &&
          fDrive >= 140 &&
          fDrive <= 180;
        return {
          met,
          reading: `fc = ${analyticalFc.toFixed(1)} Hz · f_gen = ${fDrive.toFixed(0)} Hz`,
        };
      },
    },
    {
      id: 'l2-stopband',
      title: 'Observe stopband attenuation (f ≥ 800 Hz or −12 dB)',
      hint: 'Sweep Function Gen ≥ 800 Hz or inspect high-frequency roll-off on Bode plot.',
      evaluate: ({ circuit, bodeResult, metrics }) => {
        const ac = findAcSource(circuit);
        const fDrive = ac?.enabled !== false ? (ac?.frequency ?? 0) : 0;
        const bodeStopband =
          bodeResult?.points.some(
            (pt) => pt.frequencyHz >= 800 && pt.magnitudeDb <= -12,
          ) ?? false;
        const ratio =
          metrics && metrics.ch1Vpp > 0.5 ? metrics.ch2Vpp / metrics.ch1Vpp : null;
        const met = bodeStopband || fDrive >= 800;
        return {
          met,
          reading: bodeStopband
            ? 'Bode ≤ −12 dB @ ≥800 Hz'
            : ratio !== null
              ? `f = ${fDrive.toFixed(0)} Hz · |H| = ${(ratio * 100).toFixed(0)}%`
              : `f_gen = ${fDrive.toFixed(0)} Hz`,
        };
      },
    },
    {
      id: 'l2-retune-cutoff',
      title: 'Re-tune R1 or C1 to shift cutoff fc ≥ 300 Hz',
      hint: 'Click R1 (e.g. 470 Ω) or C1 (e.g. 0.47 µF) to raise fc above 300 Hz.',
      evaluate: ({ circuit, bodeResult }) => {
        const r1 = findResistor(circuit, 'R1');
        const c1 = findCapacitor(circuit, 'C1');
        const fc =
          bodeResult?.cutoffHz ??
          (r1 && c1 ? 1 / (2 * Math.PI * r1.resistance * c1.capacitance) : 0);
        return {
          met: fc >= 300 && Number.isFinite(fc),
          reading: `fc = ${fc.toFixed(1)} Hz (target ≥ 300 Hz)`,
        };
      },
    },
  ],

  // Lab 03: LED Current Limiting Safety Lab
  'lab03-led-safety': [
    {
      id: 'l3-clear-fault',
      title: 'Clear LED_OVERCURRENT fault',
      hint: 'Click R1 and increase resistance from 47 Ω to at least 150 Ω.',
      evaluate: ({ result }) => {
        const hasFault = result.faults.some((f) => f.type === 'LED_OVERCURRENT');
        const iMa = (result.components['LED1']?.current ?? 0) * 1000;
        return {
          met: !hasFault && iMa <= 20.05,
          reading: `I_LED = ${iMa.toFixed(1)} mA (max 20 mA)`,
        };
      },
    },
    {
      id: 'l3-safe-glow',
      title: 'Bias LED1 into safe bright zone (5–18 mA)',
      hint: 'Use R1 = 220 Ω or 330 Ω at 5.0 V for crisp, safe illumination.',
      evaluate: ({ result }) => {
        const led = result.components['LED1'];
        const iMa = (led?.current ?? 0) * 1000;
        const met = Boolean(led?.conducting) && iMa >= 5 && iMa <= 18;
        return {
          met,
          reading: `I_LED = ${iMa.toFixed(1)} mA (target 5–18 mA)`,
        };
      },
    },
    {
      id: 'l3-resistor-cool',
      title: 'Keep R1 dissipation under 50% (< 125 mW)',
      hint: 'Confirm P_R1 stays cool while LED1 is glowing.',
      evaluate: ({ result }) => {
        const pMw = (result.components['R1']?.power ?? 0) * 1000;
        const ledOn = Boolean(result.components['LED1']?.conducting);
        const ledSafe = !result.faults.some((f) => f.type === 'LED_OVERCURRENT');
        return {
          met: ledOn && ledSafe && pMw < 125,
          reading: `P_R1 = ${pMw.toFixed(1)} mW / 250 mW`,
        };
      },
    },
  ],

  // Lab 04: Full-Wave Bridge Rectifier
  'lab04-bridge-rectifier': [
    {
      id: 'l4-rectified-dc',
      title: 'Generate ≥ 3.5 V rectified DC output on TP2',
      hint: 'Keep V_AC enabled (12 Vpp) with bridge diodes D1–D4 conducting.',
      evaluate: ({ result, metrics }) => {
        const vDc = metrics && metrics.ch2Vdc > 0.1 ? metrics.ch2Vdc : (result.nodeVoltages['v_out'] ?? 0);
        return {
          met: vDc >= 3.5,
          reading: `V_DC = ${vDc.toFixed(2)} V (target ≥ 3.5 V)`,
        };
      },
    },
    {
      id: 'l4-low-ripple',
      title: 'Reduce DC output ripple below 0.30 Vpp',
      hint: 'Click C1 and increase smoothing capacitance (e.g. ≥ 220 µF) or raise R1.',
      evaluate: ({ circuit, result, metrics }) => {
        const c1 = findCapacitor(circuit, 'C1');
        const r1 = findResistor(circuit, 'R1');
        const ac = findAcSource(circuit);
        if (!c1) {
          return { met: false, reading: 'C1 bypassed (unfiltered)' };
        }
        const vPeak = Math.max(0, (ac?.amplitude ?? 6) - 1.4);
        const freq = Math.max(1, ac?.frequency ?? 50);
        const analyticalRipple =
          r1 && c1.capacitance > 0
            ? vPeak / (2 * freq * r1.resistance * c1.capacitance)
            : 9.9;
        const ripple =
          metrics && metrics.ch2Ripple > 0.005 ? metrics.ch2Ripple : analyticalRipple;
        const vOut = metrics && metrics.ch2Vdc > 0.1 ? metrics.ch2Vdc : (result.nodeVoltages['v_out'] ?? 0);
        return {
          met: vOut >= 2.5 && ripple < 0.3,
          reading: `Ripple = ${ripple.toFixed(2)} Vpp (target < 0.30 Vpp)`,
        };
      },
    },
    {
      id: 'l4-unfiltered',
      title: 'Compare unfiltered humps (bypass C1)',
      hint: 'Click C1 and toggle it OFF (Bypassed) to see raw 100 Hz full-wave humps.',
      evaluate: ({ circuit, metrics }) => {
        const c1 = findCapacitor(circuit, 'C1');
        const bypassed = !c1;
        const highRipple = Boolean(metrics && metrics.ch2Ripple >= 2.5);
        return {
          met: bypassed || highRipple,
          reading: bypassed ? 'C1 BYPASSED (raw full-wave)' : 'C1 in circuit',
        };
      },
    },
  ],

  // Lab 05: Inverting Op-Amp Amplifier & Clipping
  'lab05-opamp-clipper': [
    {
      id: 'l5-linear-amp',
      title: 'Operate U1 in linear region (no clipping)',
      hint: 'Keep ±V_PSU rails high enough for Vin × 3.3 without rail saturation.',
      evaluate: ({ result }) => {
        const u1 = result.components['U1'];
        const clipping =
          result.faults.some((f) => f.type === 'RAIL_CLIPPING') || u1?.clipping === true;
        return {
          met: u1?.opAmpRegion === 'linear' && !clipping,
          reading: `U1 = ${(u1?.opAmpRegion ?? 'linear').toUpperCase()}`,
        };
      },
    },
    {
      id: 'l5-virtual-gnd',
      title: 'Confirm virtual ground |V−| < 50 mV',
      hint: 'In linear negative feedback, V_inv stays tightly locked near 0.00 V.',
      evaluate: ({ result }) => {
        const vInv = Math.abs(result.nodeVoltages['v_inv'] ?? 0);
        const linear = result.components['U1']?.opAmpRegion === 'linear';
        return {
          met: linear && vInv < 0.05,
          reading: `|V−| = ${(vInv * 1000).toFixed(2)} mV`,
        };
      },
    },
    {
      id: 'l5-clip-rails',
      title: 'Drive U1 into RAIL_CLIPPING saturation',
      hint: 'Raise Function Gen amplitude (e.g. ≥ 8 Vpp) or lower Bench PSU below 5 V.',
      evaluate: ({ result, metrics }) => {
        const u1 = result.components['U1'];
        const clipping =
          result.faults.some((f) => f.type === 'RAIL_CLIPPING') ||
          u1?.clipping === true ||
          u1?.opAmpRegion === 'sat_pos' ||
          u1?.opAmpRegion === 'sat_neg' ||
          metrics?.clipReason === 'RAIL CLIPPING';
        return {
          met: clipping,
          reading: clipping ? 'RAIL CLIPPING detected' : 'Linear (not clipped)',
        };
      },
    },
  ],

  // Lab 06: Single-Phase Step-Down Transformer
  'lab06-stepdown-transformer': [
    {
      id: 'l6-stepdown',
      title: 'Verify 2:1 step-down ratio (n = 0.50)',
      hint: 'Confirm T1 steps 16 Vpp primary down to 8 Vpp secondary.',
      evaluate: ({ circuit, result }) => {
        const t1 = circuit.components.find((c) => c.id === 'T1' && c.type === 'transformer');
        const n = t1?.type === 'transformer' ? t1.turnsRatio : 0;
        const ro = result.components['T1'];
        const vp = ro?.primaryVoltage ?? 0;
        const vs = ro?.secondaryVoltage ?? 0;
        const met = n >= 0.45 && n <= 0.55;
        return {
          met,
          reading: `n = ${n.toFixed(2)} · Vp=${vp.toFixed(1)}V, Vs=${vs.toFixed(1)}V`,
        };
      },
    },
    {
      id: 'l6-stepup',
      title: 'Reconfigure T1 to step-up mode (n ≥ 1.5)',
      hint: 'Click T1 on the stage and select 1:2 Step-Up (n = 2.0).',
      evaluate: ({ circuit }) => {
        const t1 = circuit.components.find((c) => c.id === 'T1' && c.type === 'transformer');
        const n = t1?.type === 'transformer' ? t1.turnsRatio : 0;
        return {
          met: n >= 1.5,
          reading: `n = ${n.toFixed(2)} (target ≥ 1.50)`,
        };
      },
    },
    {
      id: 'l6-safe-load',
      title: 'Keep R_LOAD within 1.0 W thermal limit',
      hint: 'Check secondary load dissipation stays safely below rated wattage.',
      evaluate: ({ result }) => {
        const pLoad = result.components['R_LOAD']?.power ?? 0;
        const overheat = result.faults.some((f) => f.type === 'OVERHEAT');
        return {
          met: !overheat && pLoad <= 1.0,
          reading: `P_LOAD = ${(pLoad * 1000).toFixed(0)} mW / 1000 mW`,
        };
      },
    },
  ],

  // Lab 07: Relay-Controlled DC Motor Driver
  'lab07-relay-motor': [
    {
      id: 'l7-energize',
      title: 'Energize SPDT relay K1 (COM → NO)',
      hint: 'Keep SW1 closed with V_PSU ≥ 3.0 V so coil current exceeds 30 mA.',
      evaluate: ({ result }) => {
        const k1 = result.components['K1'];
        const iMa = Math.abs(k1?.coilCurrent ?? 0) * 1000;
        const met = k1?.energized === true;
        return {
          met,
          reading: `K1 ${met ? 'ENERGIZED (NO)' : 'IDLE (NC)'} · ${iMa.toFixed(0)} mA`,
        };
      },
    },
    {
      id: 'l7-motor-spin',
      title: 'Spin DC motor M1 above 500 RPM',
      hint: 'With K1 energized, watch M1 accelerate and build Back-EMF.',
      evaluate: ({ result }) => {
        const m1 = result.components['M1'];
        const rpm = Math.abs(m1?.rpm ?? 0);
        const eb = Math.abs(m1?.backEmf ?? 0);
        return {
          met: rpm >= 500,
          reading: `${Math.round(rpm)} RPM · Eb = ${eb.toFixed(2)} V`,
        };
      },
    },
    {
      id: 'l7-release',
      title: 'De-energize K1 back to NC standby',
      hint: 'Click SW1 Coil Switch OPEN (or lower V_PSU below 1.5 V drop-out).',
      evaluate: ({ result }) => {
        const k1 = result.components['K1'];
        const met = k1?.energized === false;
        return {
          met,
          reading: `K1 ${met ? 'RELEASED (NC)' : 'ENERGIZED (NO)'}`,
        };
      },
    },
  ],

  // Lab 08: Sensor-to-MCU Signal Conditioning Chain
  'lab08-sensor-mcu': [
    {
      id: 'l8-bridge-null',
      title: 'Null Wheatstone bridge near 0°C (V_ADC < 0.35 V)',
      hint: 'Slide Sensor Temp down to 0–5°C so R_SENS ≈ 1.00 kΩ balances the bridge.',
      evaluate: ({ result }) => {
        const vAdc = result.nodeVoltages['v_adc'] ?? 0;
        return {
          met: vAdc < 0.35,
          reading: `V_ADC = ${vAdc.toFixed(2)} V (target < 0.35 V)`,
        };
      },
    },
    {
      id: 'l8-midscale',
      title: 'Measure linear mid-scale ADC band (1.0–2.8 V)',
      hint: 'Set Sensor Temp around 35–65°C while D_CLAMP stays off.',
      evaluate: ({ result }) => {
        const vAdc = result.nodeVoltages['v_adc'] ?? 0;
        const clamped = result.components['D_CLAMP']?.conducting === true;
        return {
          met: vAdc >= 1.0 && vAdc <= 2.8 && !clamped,
          reading: `V_ADC = ${vAdc.toFixed(2)} V · ${clamped ? 'CLAMPED' : 'Linear'}`,
        };
      },
    },
    {
      id: 'l8-clamp-engage',
      title: 'Engage 3.3 V MCU clamp diode D_CLAMP',
      hint: 'Push Sensor Temp above ~85°C to trigger D_CLAMP protection at 3.30 V.',
      evaluate: ({ result }) => {
        const vAdc = result.nodeVoltages['v_adc'] ?? 0;
        const clamped = result.components['D_CLAMP']?.conducting === true || vAdc >= 3.28;
        return {
          met: clamped,
          reading: `V_ADC = ${vAdc.toFixed(2)} V · ${clamped ? '3.3V CLAMP ON' : 'Clamp off'}`,
        };
      },
    },
  ],

  // Lab 09: Common-Emitter NPN BJT Amplifier
  'lab09-bjt-ce-amp': [
    {
      id: 'l9-active-bias',
      title: 'Verify Q1 Forward-Active CE bias (V_CE 1.5–9 V)',
      hint: 'Keep R1/R2 divider biasing Q1 with V_BE ≈ 0.68 V and V_CE cleanly centered.',
      evaluate: ({ result }) => {
        const q1 = result.components['Q1'];
        const region = q1?.bjtRegion ?? 'cutoff';
        const vbe = q1?.vbe ?? 0;
        const vce = q1?.vce ?? 0;
        const met = region === 'active' && vbe >= 0.55 && vbe <= 0.85 && vce >= 1.5 && vce <= 9.0;
        return {
          met,
          reading: `${region.toUpperCase()} · V_BE=${vbe.toFixed(2)}V, V_CE=${vce.toFixed(2)}V`,
        };
      },
    },
    {
      id: 'l9-collector-current',
      title: 'Confirm quiescent I_C in 1.5–4.0 mA target window',
      hint: 'Check Q1 collector current stays centered for maximum linear swing.',
      evaluate: ({ result }) => {
        const icMa = (result.components['Q1']?.ic ?? 0) * 1000;
        return {
          met: icMa >= 1.5 && icMa <= 4.0,
          reading: `I_C = ${icMa.toFixed(2)} mA (target 1.5–4.0 mA)`,
        };
      },
    },
    {
      id: 'l9-ac-gain',
      title: 'Confirm voltage amplification (> 6 dB or > 2× gain)',
      hint: 'Keep V_AC active (1 kHz) or open the Bode tab to verify midband CE gain.',
      evaluate: ({ bodeResult, metrics, result }) => {
        const maxBodeDb =
          bodeResult && bodeResult.points.length > 0
            ? Math.max(...bodeResult.points.map((p) => p.magnitudeDb))
            : null;
        if (maxBodeDb !== null && Number.isFinite(maxBodeDb)) {
          return {
            met: maxBodeDb >= 6.0,
            reading: `Bode midband = ${maxBodeDb.toFixed(1)} dB`,
          };
        }
        const gain =
          metrics && metrics.ch1Vpp > 0.05 ? metrics.ch2Vpp / metrics.ch1Vpp : 0;
        const active = result.components['Q1']?.bjtRegion === 'active';
        return {
          met: active && gain >= 2.0,
          reading: gain > 0 ? `|Av| = ${gain.toFixed(2)}×` : 'Open Bode or run AC input',
        };
      },
    },
  ],

  // Lab 10: N-MOSFET Switch & I-V Characteristics
  'lab10-nmos-switch': [
    {
      id: 'l10-cutoff',
      title: 'Turn MOSFET OFF in Cutoff (V_GS < 2.0 V)',
      hint: 'Slide Gate V_GS below V_TH (e.g. 0.0 V) so I_D drops to 0 mA.',
      evaluate: ({ result }) => {
        const m1 = result.components['M1'];
        const region = m1?.mosfetRegion ?? 'cutoff';
        const vgs = m1?.vgs ?? 0;
        const idMa = (m1?.id ?? 0) * 1000;
        return {
          met: region === 'cutoff' && vgs < 2.0 && idMa < 0.1,
          reading: `${region.toUpperCase()} · V_GS=${vgs.toFixed(1)}V, I_D=${idMa.toFixed(2)} mA`,
        };
      },
    },
    {
      id: 'l10-saturation',
      title: 'Bias MOSFET into Saturation (V_GS ≈ 3.0 V)',
      hint: 'Set Gate V_GS around 2.5–3.2 V so M1 operates in constant-current saturation.',
      evaluate: ({ result }) => {
        const m1 = result.components['M1'];
        const region = m1?.mosfetRegion ?? 'cutoff';
        const vds = m1?.vds ?? 0;
        const idMa = (m1?.id ?? 0) * 1000;
        return {
          met: region === 'saturation' && idMa > 0.5,
          reading: `${region.toUpperCase()} · V_DS=${vds.toFixed(2)}V, I_D=${idMa.toFixed(1)} mA`,
        };
      },
    },
    {
      id: 'l10-triode',
      title: 'Drive MOSFET fully ON in Triode (V_GS ≥ 4.5 V)',
      hint: 'Slide Gate V_GS to 5.0 V for low V_DS ohmic switching and bright cyan LED1.',
      evaluate: ({ result }) => {
        const m1 = result.components['M1'];
        const region = m1?.mosfetRegion ?? 'cutoff';
        const vds = m1?.vds ?? 0;
        const idMa = (m1?.id ?? 0) * 1000;
        const safeLed = !result.faults.some((f) => f.type === 'LED_OVERCURRENT');
        return {
          met: region === 'triode' && safeLed && idMa >= 5,
          reading: `${region.toUpperCase()} · V_DS=${vds.toFixed(2)}V, I_D=${idMa.toFixed(1)} mA`,
        };
      },
    },
  ],
};

export function getLabGoalsForPreset(presetId: string): readonly LabGoalDefinition[] {
  return LAB_GOAL_REGISTRY[presetId] ?? [];
}

/**
 * Evaluates all guided objectives for a starter lab live against SimulationResult, Bode, and Metrics.
 */
export function evaluateLabGoals(
  presetId: string,
  circuit: Circuit,
  result: SimulationResult,
  bodeResult?: AcBodeResult | null,
  metrics?: ScopeMetrics | null,
): LabGoalEvaluation {
  const defs = getLabGoalsForPreset(presetId);
  const goals: EvaluatedLabGoal[] = defs.map((def) => {
    const outcome = def.evaluate({ circuit, result, bodeResult, metrics });
    return {
      id: def.id,
      title: def.title,
      hint: def.hint,
      met: outcome.met,
      reading: outcome.reading,
    };
  });

  const liveMetCount = goals.filter((g) => g.met).length;
  return {
    presetId,
    goals,
    liveMetCount,
    totalCount: goals.length,
    allLiveMet: goals.length > 0 && liveMetCount === goals.length,
  };
}

function getDefaultStorage(override?: Storage): Storage | null {
  if (override) return override;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export function createEmptyCampaignProgress(): CampaignProgress {
  return {
    completedLabs: [],
    completedGoals: {},
    updatedAt: new Date().toISOString(),
  };
}

export function loadCampaignProgress(storageOverride?: Storage): CampaignProgress {
  const store = getDefaultStorage(storageOverride);
  if (!store) return createEmptyCampaignProgress();
  try {
    const raw = store.getItem(CAMPAIGN_STORAGE_KEY);
    if (!raw) return createEmptyCampaignProgress();
    const parsed = JSON.parse(raw) as Partial<CampaignProgress>;
    const validLabSet = new Set<string>(CAMPAIGN_LAB_IDS);
    const completedLabs = Array.isArray(parsed.completedLabs)
      ? Array.from(
          new Set(
            parsed.completedLabs.filter(
              (id): id is string => typeof id === 'string' && validLabSet.has(id),
            ),
          ),
        )
      : [];
    const completedGoals: Record<string, string[]> = {};
    if (parsed.completedGoals && typeof parsed.completedGoals === 'object') {
      for (const [labId, list] of Object.entries(parsed.completedGoals)) {
        if (!validLabSet.has(labId) || !Array.isArray(list)) continue;
        completedGoals[labId] = Array.from(
          new Set(list.filter((g): g is string => typeof g === 'string')),
        );
      }
    }
    return {
      completedLabs,
      completedGoals,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return createEmptyCampaignProgress();
  }
}

export function saveCampaignProgress(
  progress: CampaignProgress,
  storageOverride?: Storage,
): void {
  const store = getDefaultStorage(storageOverride);
  if (!store) return;
  try {
    store.setItem(CAMPAIGN_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}

/**
 * Pure helper that merges newly met live goals into a CampaignProgress snapshot without I/O.
 */
export function mergeLabGoalProgress(
  prev: CampaignProgress,
  presetId: string,
  evaluation: LabGoalEvaluation,
): { progress: CampaignProgress; changed: boolean } {
  if (evaluation.totalCount === 0) {
    return { progress: prev, changed: false };
  }

  const prevGoals = prev.completedGoals[presetId] ?? [];
  const goalSet = new Set<string>(prevGoals);
  let changed = false;

  for (const goal of evaluation.goals) {
    if (goal.met && !goalSet.has(goal.id)) {
      goalSet.add(goal.id);
      changed = true;
    }
  }

  const allGoalIds = evaluation.goals.map((g) => g.id);
  const labComplete = allGoalIds.length > 0 && allGoalIds.every((id) => goalSet.has(id));
  const labSet = new Set<string>(prev.completedLabs);
  if (labComplete && !labSet.has(presetId)) {
    labSet.add(presetId);
    changed = true;
  }

  if (!changed) {
    return { progress: prev, changed: false };
  }

  return {
    progress: {
      completedLabs: Array.from(labSet),
      completedGoals: {
        ...prev.completedGoals,
        [presetId]: Array.from(goalSet),
      },
      updatedAt: new Date().toISOString(),
    },
    changed: true,
  };
}

/**
 * Latches newly met live goals into the student's persisted campaign progress.
 * When every goal defined for a lab has been met, marks that lab as Mastered.
 */
export function recordLabGoalProgress(
  prev: CampaignProgress,
  presetId: string,
  evaluation: LabGoalEvaluation,
  storageOverride?: Storage,
): { progress: CampaignProgress; changed: boolean } {
  const outcome = mergeLabGoalProgress(prev, presetId, evaluation);
  if (outcome.changed) {
    saveCampaignProgress(outcome.progress, storageOverride);
  }
  return outcome;
}

export function resetLabCampaignProgress(storageOverride?: Storage): CampaignProgress {
  const empty = createEmptyCampaignProgress();
  saveCampaignProgress(empty, storageOverride);
  return empty;
}

export function getMasteredCount(progress: CampaignProgress): number {
  return progress.completedLabs.length;
}

// Lightweight external store so React components can subscribe via useSyncExternalStore
// while synchronizing newly achieved live lab goals to localStorage without setState-in-effect.
let cachedCampaignSnapshot: CampaignProgress | null = null;
const campaignListeners = new Set<() => void>();

function notifyCampaignListeners(): void {
  for (const listener of campaignListeners) {
    listener();
  }
}

export function subscribeCampaignProgress(listener: () => void): () => void {
  campaignListeners.add(listener);
  return () => {
    campaignListeners.delete(listener);
  };
}

export function getCampaignProgressSnapshot(): CampaignProgress {
  if (!cachedCampaignSnapshot) {
    cachedCampaignSnapshot = loadCampaignProgress();
  }
  return cachedCampaignSnapshot;
}

export function syncCampaignProgressGoal(
  presetId: string,
  evaluation: LabGoalEvaluation,
): boolean {
  const current = getCampaignProgressSnapshot();
  const outcome = recordLabGoalProgress(current, presetId, evaluation);
  if (outcome.changed) {
    cachedCampaignSnapshot = outcome.progress;
    notifyCampaignListeners();
    return true;
  }
  return false;
}

export function clearCampaignProgressStore(): CampaignProgress {
  cachedCampaignSnapshot = resetLabCampaignProgress();
  notifyCampaignListeners();
  return cachedCampaignSnapshot;
}
