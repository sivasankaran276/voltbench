import type { Circuit, CircuitComponent } from '../engine';

export type InjectedFaultKind =
  | 'open_resistor'
  | 'drift_resistor_10x'
  | 'drift_resistor_low'
  | 'reversed_diode'
  | 'reversed_led'
  | 'open_capacitor'
  | 'shorted_capacitor'
  | 'open_switch'
  | 'open_relay_coil'
  | 'shorted_transformer_winding';

export interface FaultScenario {
  id: string;
  presetId: string;
  componentId: string;
  kind: InjectedFaultKind;
  title: string;
  /** Plain-English explanation revealed once the student solves or reveals the quiz. */
  explanation: string;
}

export interface FaultQuizState {
  active: boolean;
  scenario: FaultScenario | null;
  pickingMode: boolean;
  status: 'idle' | 'active' | 'solved' | 'revealed';
  attempts: number;
  solvedCount: number;
  totalQuestions: number;
  lastWrongComponentId: string | null;
}

export const INITIAL_FAULT_QUIZ_STATE: FaultQuizState = {
  active: false,
  scenario: null,
  pickingMode: false,
  status: 'idle',
  attempts: 0,
  solvedCount: 0,
  totalQuestions: 0,
  lastWrongComponentId: null,
};

function formatOhmsShort(ohms: number): string {
  if (ohms >= 1e6) return `${Number((ohms / 1e6).toFixed(1))} MΩ`;
  if (ohms >= 1e3) return `${Number((ohms / 1e3).toFixed(1))} kΩ`;
  return `${Math.round(ohms)} Ω`;
}

/**
 * Generates realistic, physically distinct fault scenarios for any VoltBench lab circuit.
 * Faults are applied silently to the MNA solver without mutating visual component labels.
 */
export function getFaultCandidatesForPreset(
  presetId: string,
  baseCircuit: Circuit,
): FaultScenario[] {
  const candidates: FaultScenario[] = [];
  const compMap = new Map<string, CircuitComponent>(
    baseCircuit.components.map((c) => [c.id, c]),
  );

  // Curated per-lab faults with crisp educational explanations
  if (presetId === 'lab01-voltage-divider') {
    if (compMap.has('R1')) {
      candidates.push(
        {
          id: `${presetId}:R1:open`,
          presetId,
          componentId: 'R1',
          kind: 'open_resistor',
          title: 'Open Series Resistor (R1)',
          explanation:
            'R1 failed open (~100 MΩ), breaking the path from +VCC so the divider tap TP2 collapses to 0.00 V with zero current.',
        },
        {
          id: `${presetId}:R1:drift10x`,
          presetId,
          componentId: 'R1',
          kind: 'drift_resistor_10x',
          title: '10× High-Drifted Resistor (R1)',
          explanation:
            'R1 drifted 10× higher than nominal (1.2 kΩ), dropping most of the supply voltage across R1 and pulling TP2 far below its expected ~9.6 V.',
        },
      );
    }
    if (compMap.has('R2')) {
      candidates.push(
        {
          id: `${presetId}:R2:open`,
          presetId,
          componentId: 'R2',
          kind: 'open_resistor',
          title: 'Open Lower Resistor (R2)',
          explanation:
            'R2 failed open (~100 MΩ), removing the ground return path so TP2 floats all the way up to the full +VCC rail voltage.',
        },
        {
          id: `${presetId}:R2:driftlow`,
          presetId,
          componentId: 'R2',
          kind: 'drift_resistor_low',
          title: 'Low-Resistance Fault (R2)',
          explanation:
            'R2 dropped to 1/10th its nominal value (~47 Ω), pulling TP2 down sharply and forcing excessive current that thermally overloads R1.',
        },
      );
    }
    return candidates;
  }

  if (presetId === 'lab02-rc-lowpass') {
    if (compMap.has('R1')) {
      candidates.push(
        {
          id: `${presetId}:R1:open`,
          presetId,
          componentId: 'R1',
          kind: 'open_resistor',
          title: 'Open Filter Resistor (R1)',
          explanation:
            'R1 failed open (~100 MΩ), disconnecting the AC source from C1 so Vout (CH2) drops to a flat 0 V line.',
        },
        {
          id: `${presetId}:R1:drift10x`,
          presetId,
          componentId: 'R1',
          kind: 'drift_resistor_10x',
          title: '10× Drifted Filter Resistor (R1)',
          explanation:
            'R1 drifted from 1 kΩ to 10 kΩ, shifting cutoff frequency fc down by 10× (to ~15.9 Hz) and heavily attenuating CH2 at 160 Hz.',
        },
      );
    }
    if (compMap.has('C1')) {
      candidates.push(
        {
          id: `${presetId}:C1:open`,
          presetId,
          componentId: 'C1',
          kind: 'open_capacitor',
          title: 'Open Filter Capacitor (C1)',
          explanation:
            'C1 failed open-circuit, removing all low-pass filtering so CH2 tracks CH1 with zero attenuation and zero phase shift.',
        },
        {
          id: `${presetId}:C1:short`,
          presetId,
          componentId: 'C1',
          kind: 'shorted_capacitor',
          title: 'Shorted Filter Capacitor (C1)',
          explanation:
            'C1 suffered a dielectric short (~2 Ω to GND), clamping Vout (CH2) near 0 V across all frequencies.',
        },
      );
    }
    return candidates;
  }

  if (presetId === 'lab03-led-safety') {
    if (compMap.has('R1')) {
      candidates.push(
        {
          id: `${presetId}:R1:open`,
          presetId,
          componentId: 'R1',
          kind: 'open_resistor',
          title: 'Open Current-Limiting Resistor (R1)',
          explanation:
            'R1 failed open (~100 MΩ), cutting current to LED1 so the LED stays dark and TP2 falls to 0 V.',
        },
        {
          id: `${presetId}:R1:drift10x`,
          presetId,
          componentId: 'R1',
          kind: 'drift_resistor_10x',
          title: '10× High-Drifted Resistor (R1)',
          explanation:
            'R1 drifted 10× higher, starving LED1 to a few milliamps even though the schematic shows a low-ohm part.',
        },
      );
    }
    if (compMap.has('LED1')) {
      candidates.push({
        id: `${presetId}:LED1:reversed`,
        presetId,
        componentId: 'LED1',
        kind: 'reversed_led',
        title: 'Reversed Polarity LED (LED1)',
        explanation:
          'LED1 was inserted backwards (cathode to R1), reverse-biasing the junction so zero current flows and TP2 rises to full +VCC (5.0 V).',
      });
    }
    if (compMap.has('C_DECOUP')) {
      candidates.push({
        id: `${presetId}:C_DECOUP:short`,
        presetId,
        componentId: 'C_DECOUP',
        kind: 'shorted_capacitor',
        title: 'Shorted Decoupling Capacitor (C_DECOUP)',
        explanation:
          'C_DECOUP shorted internally (~2 Ω to GND), shunting all current away from LED1 and pulling TP2 near 0 V.',
      });
    }
    return candidates;
  }

  if (presetId === 'lab04-bridge-rectifier') {
    if (compMap.has('D1')) {
      candidates.push({
        id: `${presetId}:D1:reversed`,
        presetId,
        componentId: 'D1',
        kind: 'reversed_diode',
        title: 'Reversed Bridge Diode (D1)',
        explanation:
          'D1 is reversed, breaking normal positive half-cycle rectification and causing asymmetric half-wave distortion / collapse on Vout.',
      });
    }
    if (compMap.has('C1')) {
      candidates.push(
        {
          id: `${presetId}:C1:open`,
          presetId,
          componentId: 'C1',
          kind: 'open_capacitor',
          title: 'Open Smoothing Capacitor (C1)',
          explanation:
            'C1 dried out / failed open-circuit, eliminating DC filtering so TP2 drops into raw pulsating full-wave humps with huge ripple.',
        },
        {
          id: `${presetId}:C1:short`,
          presetId,
          componentId: 'C1',
          kind: 'shorted_capacitor',
          title: 'Shorted Smoothing Capacitor (C1)',
          explanation:
            'C1 shorted internally (~2 Ω), collapsing the rectified DC bus TP2 down toward 0 V.',
        },
      );
    }
    if (compMap.has('R1')) {
      candidates.push(
        {
          id: `${presetId}:R1:driftlow`,
          presetId,
          componentId: 'R1',
          kind: 'drift_resistor_low',
          title: 'Overloaded / Low-Drifted Load Resistor (R1)',
          explanation:
            'R1 dropped 10× below nominal (~100 Ω -> high load current), causing severe output ripple sag and thermal stress on R1.',
        },
        {
          id: `${presetId}:R1:open`,
          presetId,
          componentId: 'R1',
          kind: 'open_resistor',
          title: 'Open Load Resistor (R1)',
          explanation:
            'R1 failed open (~100 MΩ), leaving C1 with no discharge path so Vout stays pegged flat at Vpeak − 2·Vf with near-zero ripple.',
        },
      );
    }
    return candidates;
  }

  if (presetId === 'lab05-opamp-clipper') {
    if (compMap.has('Rf')) {
      candidates.push(
        {
          id: `${presetId}:Rf:drift10x`,
          presetId,
          componentId: 'Rf',
          kind: 'drift_resistor_10x',
          title: '10× Drifted Feedback Resistor (Rf)',
          explanation:
            'Rf drifted 10× higher (~33 kΩ), multiplying inverting gain to −33× and driving U1 hard into ±VCC rail clipping.',
        },
        {
          id: `${presetId}:Rf:open`,
          presetId,
          componentId: 'Rf',
          kind: 'open_resistor',
          title: 'Open Feedback Resistor (Rf)',
          explanation:
            'Rf failed open, breaking negative feedback so U1 operates open-loop like a comparator slamming between +VCC and −VCC.',
        },
      );
    }
    if (compMap.has('Rin')) {
      candidates.push(
        {
          id: `${presetId}:Rin:open`,
          presetId,
          componentId: 'Rin',
          kind: 'open_resistor',
          title: 'Open Input Resistor (Rin)',
          explanation:
            'Rin failed open (~100 MΩ), isolating the AC input signal so Vout collapses to 0 V DC.',
        },
        {
          id: `${presetId}:Rin:drift10x`,
          presetId,
          componentId: 'Rin',
          kind: 'drift_resistor_10x',
          title: '10× Drifted Input Resistor (Rin)',
          explanation:
            'Rin drifted 10× higher (10 kΩ), cutting inverting gain |Av| = Rf/Rin down to −0.33× so Vout shrinks dramatically.',
        },
      );
    }
    return candidates;
  }

  if (presetId === 'lab06-stepdown-transformer') {
    if (compMap.has('T1')) {
      candidates.push({
        id: `${presetId}:T1:shorted`,
        presetId,
        componentId: 'T1',
        kind: 'shorted_transformer_winding',
        title: 'Shorted Secondary Turns Fault (T1)',
        explanation:
          'Turn-to-turn insulation failed inside T1, collapsing the effective turns ratio to n ≈ 0.12 so secondary voltage Vs is far lower than 0.5·Vp.',
      });
    }
    if (compMap.has('R_LOAD')) {
      candidates.push(
        {
          id: `${presetId}:R_LOAD:open`,
          presetId,
          componentId: 'R_LOAD',
          kind: 'open_resistor',
          title: 'Open Secondary Load (R_LOAD)',
          explanation:
            'R_LOAD failed open (~100 MΩ): secondary voltage remains intact, but secondary and reflected primary current drop to ~0 mA.',
        },
        {
          id: `${presetId}:R_LOAD:driftlow`,
          presetId,
          componentId: 'R_LOAD',
          kind: 'drift_resistor_low',
          title: 'Overloaded Secondary Load (R_LOAD)',
          explanation:
            'R_LOAD dropped 10× below nominal (~22 Ω), drawing excessive secondary current and triggering thermal OVERHEAT.',
        },
      );
    }
    return candidates;
  }

  if (presetId === 'lab07-relay-motor') {
    if (compMap.has('K1')) {
      candidates.push({
        id: `${presetId}:K1:open_coil`,
        presetId,
        componentId: 'K1',
        kind: 'open_relay_coil',
        title: 'Open Relay Solenoid Coil (K1)',
        explanation:
          'The coil winding inside K1 burned open, preventing coil current from reaching 30 mA so the relay stays released on NC and the motor never spins.',
      });
    }
    if (compMap.has('SW1')) {
      candidates.push({
        id: `${presetId}:SW1:stuck_open`,
        presetId,
        componentId: 'SW1',
        kind: 'open_switch',
        title: 'Stuck-Open Coil Switch (SW1)',
        explanation:
          'SW1 contacts failed open, blocking +VCC from reaching the relay coil (TP1 = 0 V) so K1 never energizes.',
      });
    }
    if (compMap.has('D_FLY')) {
      candidates.push({
        id: `${presetId}:D_FLY:reversed`,
        presetId,
        componentId: 'D_FLY',
        kind: 'reversed_diode',
        title: 'Reversed Flyback Diode (D_FLY)',
        explanation:
          'D_FLY was installed backwards (anode to motor+), clamping the motor rail down to ~0.7 V and robbing M1 of torque and speed.',
      });
    }
    if (compMap.has('R_NC')) {
      candidates.push({
        id: `${presetId}:R_NC:open`,
        presetId,
        componentId: 'R_NC',
        kind: 'open_resistor',
        title: 'Open Standby Load Resistor (R_NC)',
        explanation:
          'R_NC failed open (~100 MΩ), eliminating current through the normally-closed standby indicator branch when K1 is released.',
      });
    }
    return candidates;
  }

  if (presetId === 'lab08-sensor-mcu') {
    if (compMap.has('R_F1')) {
      candidates.push({
        id: `${presetId}:R_F1:drift10x`,
        presetId,
        componentId: 'R_F1',
        kind: 'drift_resistor_10x',
        title: '10× Drifted Gain Resistor (R_F1)',
        explanation:
          'R_F1 drifted 10× high (1 MΩ), boosting amplifier gain so even moderate temperatures slam V_ADC into the 3.3 V clamp diode.',
      });
    }
    if (compMap.has('R_LPF')) {
      candidates.push({
        id: `${presetId}:R_LPF:open`,
        presetId,
        componentId: 'R_LPF',
        kind: 'open_resistor',
        title: 'Open Anti-Aliasing Resistor (R_LPF)',
        explanation:
          'R_LPF failed open (~100 MΩ), disconnecting the op-amp output from the MCU ADC pin so V_ADC reads 0.00 V (count 0) regardless of temperature.',
      });
    }
    if (compMap.has('C_LPF')) {
      candidates.push({
        id: `${presetId}:C_LPF:short`,
        presetId,
        componentId: 'C_LPF',
        kind: 'shorted_capacitor',
        title: 'Shorted Filter Capacitor (C_LPF)',
        explanation:
          'C_LPF shorted to GND (~2 Ω), clamping the ADC input V_ADC near 0 V across the entire 0–100°C temperature sweep.',
      });
    }
    if (compMap.has('R_B1')) {
      candidates.push({
        id: `${presetId}:R_B1:open`,
        presetId,
        componentId: 'R_B1',
        kind: 'open_resistor',
        title: 'Open Bridge Reference Resistor (R_B1)',
        explanation:
          'R_B1 failed open, collapsing the Wheatstone reference node V_ref to 0 V and driving the difference amplifier into saturation / 3.3 V clamp.',
      });
    }
    if (compMap.has('D_CLAMP')) {
      candidates.push({
        id: `${presetId}:D_CLAMP:reversed`,
        presetId,
        componentId: 'D_CLAMP',
        kind: 'reversed_diode',
        title: 'Reversed Protection Diode (D_CLAMP)',
        explanation:
          'D_CLAMP is reversed, allowing the 2.6 V reference rail to back-feed V_ADC so V_ADC gets stuck near ~1.9 V even at 0°C.',
      });
    }
    return candidates;
  }

  if (presetId === 'lab09-bjt-ce-amp') {
    if (compMap.has('R1')) {
      candidates.push({
        id: `${presetId}:R1:open`,
        presetId,
        componentId: 'R1',
        kind: 'open_resistor',
        title: 'Open Upper Bias Resistor (R1)',
        explanation:
          'R1 failed open (~100 MΩ), pulling base voltage V_B down to 0 V so Q1 enters cutoff and Collector output V_c pegs near +12 V with zero AC gain.',
      });
    }
    if (compMap.has('R2')) {
      candidates.push({
        id: `${presetId}:R2:open`,
        presetId,
        componentId: 'R2',
        kind: 'open_resistor',
        title: 'Open Lower Bias Resistor (R2)',
        explanation:
          'R2 failed open (~100 MΩ), allowing R1 to flood the base with excessive current and driving Q1 into saturation with clipped, collapsed output swing.',
      });
    }
    if (compMap.has('R_C')) {
      candidates.push({
        id: `${presetId}:R_C:driftlow`,
        presetId,
        componentId: 'R_C',
        kind: 'drift_resistor_low',
        title: 'Low / Shorted Collector Resistor (R_C)',
        explanation:
          'R_C dropped 10× below nominal (~270 Ω), collapsing AC voltage gain |A_v| ≈ R_C / (R_E + 1/g_m) and lifting DC V_c close to +12 V.',
      });
    }
    if (compMap.has('C_in')) {
      candidates.push({
        id: `${presetId}:C_in:open`,
        presetId,
        componentId: 'C_in',
        kind: 'open_capacitor',
        title: 'Open Coupling Capacitor (C_in)',
        explanation:
          'C_in failed open-circuit: DC bias Q-point remains healthy, but AC input signal cannot reach the base so CH2 stays completely flat.',
      });
    }
    return candidates;
  }

  if (presetId === 'lab10-nmos-switch') {
    if (compMap.has('R_G')) {
      candidates.push({
        id: `${presetId}:R_G:open`,
        presetId,
        componentId: 'R_G',
        kind: 'open_resistor',
        title: 'Open Gate Resistor (R_G)',
        explanation:
          'R_G failed open (~100 MΩ), isolating the MOSFET gate from V_GS so M1 stays stuck in Cutoff with LED1 dark regardless of the V_GS slider.',
      });
    }
    if (compMap.has('R_D')) {
      candidates.push(
        {
          id: `${presetId}:R_D:open`,
          presetId,
          componentId: 'R_D',
          kind: 'open_resistor',
          title: 'Open Drain Load Resistor (R_D)',
          explanation:
            'R_D failed open (~100 MΩ), breaking the supply path to LED1 and the drain so I_D drops to ~0 mA and V_DS falls to 0 V.',
        },
        {
          id: `${presetId}:R_D:driftlow`,
          presetId,
          componentId: 'R_D',
          kind: 'drift_resistor_low',
          title: 'Low-Drifted Load Resistor (R_D)',
          explanation:
            'R_D dropped 10× below nominal (~56 Ω), allowing excessive drain current that trips LED_OVERCURRENT when M1 turns ON.',
        },
      );
    }
    if (compMap.has('LED1')) {
      candidates.push({
        id: `${presetId}:LED1:reversed`,
        presetId,
        componentId: 'LED1',
        kind: 'reversed_led',
        title: 'Reversed Load LED (LED1)',
        explanation:
          'LED1 was installed backwards in the drain branch, blocking load current so I_D collapses to ~0 mA even when V_GS > V_TH.',
      });
    }
    return candidates;
  }

  // Generic fallback for any custom circuit
  for (const comp of baseCircuit.components) {
    if (comp.type === 'resistor') {
      candidates.push({
        id: `${presetId}:${comp.id}:open`,
        presetId,
        componentId: comp.id,
        kind: 'open_resistor',
        title: `Open Resistor (${comp.id})`,
        explanation: `${comp.id} failed open (~100 MΩ instead of ${formatOhmsShort(comp.resistance)}), breaking current flow in its branch.`,
      });
    } else if (comp.type === 'diode') {
      candidates.push({
        id: `${presetId}:${comp.id}:reversed`,
        presetId,
        componentId: comp.id,
        kind: 'reversed_diode',
        title: `Reversed Diode (${comp.id})`,
        explanation: `${comp.id} was reversed in polarity, inverting its conduction direction.`,
      });
    } else if (comp.type === 'capacitor') {
      candidates.push({
        id: `${presetId}:${comp.id}:open`,
        presetId,
        componentId: comp.id,
        kind: 'open_capacitor',
        title: `Open Capacitor (${comp.id})`,
        explanation: `${comp.id} failed open-circuit, removing its reactive storage/filtering action.`,
      });
    }
  }

  return candidates;
}

/**
 * Selects one randomized fault scenario for the active preset, avoiding `excludeId`
 * whenever more than one candidate exists.
 */
export function pickRandomFault(
  presetId: string,
  baseCircuit: Circuit,
  excludeId?: string | null,
  rng: () => number = Math.random,
): FaultScenario | null {
  const all = getFaultCandidatesForPreset(presetId, baseCircuit);
  if (all.length === 0) return null;

  const pool =
    excludeId && all.length > 1
      ? all.filter((f) => f.id !== excludeId)
      : all;

  const idx = Math.min(Math.floor(rng() * pool.length), pool.length - 1);
  return pool[Math.max(0, idx)] ?? all[0];
}

/**
 * Applies a secret fault scenario to the MNA solver circuit WITHOUT altering display labels.
 */
export function applyFaultScenario(
  circuit: Circuit,
  scenario: FaultScenario | null,
): Circuit {
  if (!scenario) return circuit;

  const components: CircuitComponent[] = [];

  for (const comp of circuit.components) {
    if (comp.id !== scenario.componentId) {
      components.push(comp);
      continue;
    }

    switch (scenario.kind) {
      case 'open_resistor':
        if (comp.type === 'resistor') {
          components.push({ ...comp, resistance: 1e8 });
        } else {
          components.push(comp);
        }
        break;

      case 'drift_resistor_10x':
        if (comp.type === 'resistor') {
          components.push({ ...comp, resistance: comp.resistance * 10 });
        } else {
          components.push(comp);
        }
        break;

      case 'drift_resistor_low':
        if (comp.type === 'resistor') {
          components.push({
            ...comp,
            resistance: Math.max(10, Math.round(comp.resistance / 10)),
          });
        } else {
          components.push(comp);
        }
        break;

      case 'reversed_diode':
        if (comp.type === 'diode') {
          components.push({
            ...comp,
            terminals: {
              anode: comp.terminals.cathode,
              cathode: comp.terminals.anode,
            },
          });
        } else {
          components.push(comp);
        }
        break;

      case 'reversed_led':
        if (comp.type === 'led') {
          components.push({
            ...comp,
            terminals: {
              anode: comp.terminals.cathode,
              cathode: comp.terminals.anode,
            },
          });
        } else {
          components.push(comp);
        }
        break;

      case 'open_capacitor':
        if (comp.type === 'capacitor') {
          // Near-zero capacitance (1 pF) models an open-circuit dried capacitor cleanly without removing the ID from readouts
          components.push({ ...comp, capacitance: 1e-12 });
        } else {
          components.push(comp);
        }
        break;

      case 'shorted_capacitor':
        if (comp.type === 'capacitor') {
          // Model shorted electrolytic/ceramic dielectric as a 2 Ω resistor across the same terminals
          components.push({
            id: comp.id,
            type: 'resistor',
            label: comp.label,
            terminals: { a: comp.terminals.a, b: comp.terminals.b },
            resistance: 2,
            ratedPower: 10,
          });
        } else {
          components.push(comp);
        }
        break;

      case 'open_switch':
        if (comp.type === 'switch') {
          components.push({ ...comp, closed: false });
        } else {
          components.push(comp);
        }
        break;

      case 'open_relay_coil':
        if (comp.type === 'relay') {
          components.push({ ...comp, coilResistance: 1e7 });
        } else {
          components.push(comp);
        }
        break;

      case 'shorted_transformer_winding':
        if (comp.type === 'transformer') {
          components.push({ ...comp, turnsRatio: 0.12 });
        } else {
          components.push(comp);
        }
        break;

      default:
        components.push(comp);
        break;
    }
  }

  return { ...circuit, components };
}
