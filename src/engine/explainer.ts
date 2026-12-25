import { getComponentLabel } from './models';
import type {
  Circuit,
  ComponentReadout,
  Fault,
  NodeReadout,
  SimulationMode,
  SimulationState,
} from './types';

function formatCurrent(amps: number): string {
  const abs = Math.abs(amps);
  if (abs >= 1) return `${amps.toFixed(2)} A`;
  if (abs >= 1e-3) return `${(amps * 1e3).toFixed(2)} mA`;
  if (abs >= 1e-6) return `${(amps * 1e6).toFixed(1)} uA`;
  return `${amps.toExponential(1)} A`;
}

function formatVoltage(volts: number): string {
  if (Math.abs(volts) >= 0.01 || volts === 0) {
    return `${volts.toFixed(2)} V`;
  }
  return `${(volts * 1e3).toFixed(2)} mV`;
}

function formatPower(watts: number): string {
  const abs = Math.abs(watts);
  if (abs >= 1) return `${watts.toFixed(2)} W`;
  if (abs >= 1e-3) return `${(watts * 1e3).toFixed(1)} mW`;
  return `${(watts * 1e6).toFixed(1)} uW`;
}

function formatOhms(ohms: number): string {
  if (ohms >= 1e6) return `${(ohms / 1e6).toFixed(2)} MΩ`;
  if (ohms >= 1e3) return `${(ohms / 1e3).toFixed(2)} kΩ`;
  return `${ohms.toFixed(ohms < 10 ? 1 : 0)} Ω`;
}

export interface ExplanationInput {
  mode: SimulationMode;
  time: number;
  converged: boolean;
  nodeVoltages: Record<string, number>;
  nodes: Record<string, NodeReadout>;
  components: Record<string, ComponentReadout>;
  faults: Fault[];
  state: SimulationState;
}

/**
 * Generates 3-4 concise plain-English bullet points narrating active current paths,
 * diode/op-amp/relay/transformer/motor states, and thermal/electrical safety status.
 */
export function generateExplanation(
  circuit: Circuit,
  result: ExplanationInput,
): string[] {
  const bullets: string[] = [];

  // 1. Active source & primary current path summary
  const sources = circuit.components.filter(
    (c) => c.type === 'dc_source' || c.type === 'ac_source',
  );
  if (!result.converged) {
    bullets.push(
      'Simulation halted safely with zeroed outputs because the circuit contains an invalid or singular topology.',
    );
  } else if (sources.length > 0) {
    const primary = sources[0];
    const sr = result.components[primary.id];
    const label = getComponentLabel(primary);
    const modeDesc =
      primary.type === 'ac_source'
        ? `${primary.waveform} AC source ${label} (${primary.frequency} Hz, currently ${formatVoltage(sr?.voltageDrop ?? 0)})`
        : `DC source ${label} (${formatVoltage(sr?.voltageDrop ?? 0)})`;
    const cur = sr?.current ?? 0;
    if (Math.abs(cur) > 1e-7) {
      bullets.push(
        `${modeDesc} supplies ${formatCurrent(cur)} (${formatPower(sr?.power ?? 0)}) into the circuit.`,
      );
    } else {
      bullets.push(
        `${modeDesc} is energized with near-zero current flow (open or high-impedance path).`,
      );
    }
  } else {
    bullets.push(
      'No active voltage sources are driving the circuit; all passive nodes rest near 0.00 V.',
    );
  }

  // 2. Specialized device states (diode/LED, op-amp, relay, transformer, DC motor, reactive elements)
  const deviceBullets: string[] = [];

  for (const comp of circuit.components) {
    const r = result.components[comp.id];
    if (!r) continue;
    const label = getComponentLabel(comp);

    if (comp.type === 'dc_motor') {
      const omega = r.omega ?? 0;
      const rpm = r.rpm ?? 0;
      const eb = r.backEmf ?? 0;
      deviceBullets.push(
        `DC motor ${label} draws ${formatCurrent(r.current)} and spins at ${omega.toFixed(1)} rad/s (${rpm.toFixed(0)} RPM), generating ${formatVoltage(eb)} Back-EMF.`,
      );
    } else if (comp.type === 'relay') {
      const energized = r.energized ?? false;
      const contact = r.activeContact ?? (energized ? 'NO' : 'NC');
      deviceBullets.push(
        `Relay ${label} coil carries ${formatCurrent(r.coilCurrent ?? 0)} and is ${energized ? 'energized' : 'de-energized'}, routing common to the ${contact} contact.`,
      );
    } else if (comp.type === 'transformer') {
      const vp = r.primaryVoltage ?? 0;
      const vs = r.secondaryVoltage ?? 0;
      const kind =
        comp.turnsRatio < 1
          ? 'step-down'
          : comp.turnsRatio > 1
            ? 'step-up'
            : '1:1 isolation';
      deviceBullets.push(
        `Transformer ${label} (${kind}, n = ${comp.turnsRatio}) couples ${formatVoltage(vp)} primary to ${formatVoltage(vs)} secondary.`,
      );
    } else if (comp.type === 'opamp') {
      const region = r.opAmpRegion ?? 'linear';
      if (region === 'linear') {
        deviceBullets.push(
          `Op-amp ${label} is in linear amplification mode with output at ${formatVoltage(r.voltageDrop)}.`,
        );
      } else {
        const railName = region === 'sat_pos' ? 'positive' : 'negative';
        deviceBullets.push(
          `Op-amp ${label} is saturated against its ${railName} supply rail, clamping output at ${formatVoltage(r.voltageDrop)}.`,
        );
      }
    } else if (comp.type === 'led') {
      if (r.conducting) {
        const status = r.burnedOut ? 'overdriven (burnout risk)' : 'illuminated';
        deviceBullets.push(
          `LED ${label} is forward-biased and ${status} at ${formatCurrent(r.current)} (${formatVoltage(r.voltageDrop)} drop).`,
        );
      } else {
        deviceBullets.push(
          `LED ${label} is off (below forward threshold with ${formatVoltage(r.voltageDrop)} across terminals).`,
        );
      }
    } else if (comp.type === 'zener') {
      const zState = r.zenerState ?? 'blocking';
      const vz = r.breakdownVoltage ?? comp.vz ?? 5.1;
      if (zState === 'breakdown') {
        deviceBullets.push(
          `Zener diode ${label} is in reverse breakdown regulation at ${formatVoltage(-r.voltageDrop)} (Vz = ${vz.toFixed(1)} V), shunting ${formatCurrent(Math.abs(r.current))}.`,
        );
      } else if (zState === 'forward') {
        deviceBullets.push(
          `Zener diode ${label} is forward-biased and conducting ${formatCurrent(r.current)} with a ${formatVoltage(r.voltageDrop)} drop.`,
        );
      } else {
        deviceBullets.push(
          `Zener diode ${label} is blocking below its ${vz.toFixed(1)} V breakdown threshold (${formatVoltage(-r.voltageDrop)} reverse bias).`,
        );
      }
    } else if (comp.type === 'potentiometer') {
      const posPct = Math.round((r.wiperPosition ?? comp.position) * 100);
      const r1 = r.r1 ?? Math.max(1e-3, comp.resistance * comp.position);
      const r2 = r.r2 ?? Math.max(1e-3, comp.resistance * (1 - comp.position));
      const vWiper = r.wiperVoltage ?? result.nodeVoltages[comp.terminals.wiper] ?? 0;
      deviceBullets.push(
        `Potentiometer ${label} wiper is at ${posPct}% (${formatOhms(r1)} / ${formatOhms(r2)}), setting wiper node to ${formatVoltage(vWiper)}.`,
      );
    } else if (comp.type === 'diode') {
      if (r.conducting) {
        deviceBullets.push(
          `Diode ${label} is forward-biased and conducting ${formatCurrent(r.current)} with a ${formatVoltage(r.voltageDrop)} drop.`,
        );
      } else {
        deviceBullets.push(
          `Diode ${label} is reverse-biased / blocking current (${formatVoltage(r.voltageDrop)} across anode-cathode).`,
        );
      }
    } else if (comp.type === 'capacitor') {
      const action =
        Math.abs(r.current) < 1e-6
          ? 'at steady voltage'
          : r.current > 0
            ? `charging at ${formatCurrent(r.current)}`
            : `discharging at ${formatCurrent(Math.abs(r.current))}`;
      deviceBullets.push(
        `Capacitor ${label} holds ${formatVoltage(r.voltageDrop)} and is ${action}.`,
      );
    } else if (comp.type === 'inductor') {
      deviceBullets.push(
        `Inductor ${label} carries ${formatCurrent(r.current)} with ${formatVoltage(r.voltageDrop)} across its terminals.`,
      );
    } else if (comp.type === 'switch') {
      deviceBullets.push(
        `Switch ${label} is ${comp.closed ? 'closed' : 'open'}, passing ${formatCurrent(r.current)}.`,
      );
    } else if (comp.type === 'npn_bjt') {
      const region = r.bjtRegion ?? 'cutoff';
      const regionText =
        region === 'reverse_active' ? 'reverse active' : region;
      deviceBullets.push(
        `NPN BJT ${label} is in ${regionText} mode (V_BE = ${formatVoltage(r.vbe ?? 0)}, V_CE = ${formatVoltage(r.vce ?? 0)}, I_C = ${formatCurrent(r.ic ?? r.current)}).`,
      );
    } else if (comp.type === 'nmos') {
      const region = r.mosfetRegion ?? 'cutoff';
      deviceBullets.push(
        `N-MOSFET ${label} is in ${region} mode (V_GS = ${formatVoltage(r.vgs ?? 0)}, V_DS = ${formatVoltage(r.vds ?? 0)}, I_D = ${formatCurrent(r.id ?? r.current)}).`,
      );
    }
  }

  // Add up to 2 device state bullets (leaving room for safety bullet so total stays 3-4)
  for (const b of deviceBullets.slice(0, 2)) {
    bullets.push(b);
  }

  // If no specialized device bullets were added (e.g., resistive divider), summarize resistive network & key node voltages
  if (bullets.length < 3) {
    const resistors = circuit.components.filter((c) => c.type === 'resistor');
    if (resistors.length > 0) {
      let totalPower = 0;
      let peakResistor = resistors[0];
      let peakPower = -1;
      for (const res of resistors) {
        const p = result.components[res.id]?.power ?? 0;
        totalPower += p;
        if (p > peakPower) {
          peakPower = p;
          peakResistor = res;
        }
      }
      const peakLabel = getComponentLabel(peakResistor);
      const peakCurrent = result.components[peakResistor.id]?.current ?? 0;
      bullets.push(
        `Resistive network dissipates ${formatPower(totalPower)} total; ${peakLabel} carries ${formatCurrent(peakCurrent)} (${formatPower(peakPower)}).`,
      );
    }
  }

  // If still fewer than 2 bullets before safety line, add a node voltage summary
  if (bullets.length < 2) {
    const nonGroundNodes = Object.values(result.nodes).filter((n) => !n.isGround);
    if (nonGroundNodes.length > 0) {
      const top = nonGroundNodes.reduce((a, b) =>
        Math.abs(b.voltage) > Math.abs(a.voltage) ? b : a,
      );
      bullets.push(
        `Highest active node potential is ${formatVoltage(top.voltage)} at "${top.label ?? top.nodeId}".`,
      );
    } else {
      bullets.push(
        `Solver completed ${result.mode.toUpperCase()} analysis at t = ${(result.time * 1000).toFixed(2)} ms.`,
      );
    }
  }

  // 3. Safety & fault diagnostic bullet (always included)
  if (result.faults.length > 0) {
    const primaryFault = result.faults[0];
    const extra =
      result.faults.length > 1
        ? ` (+${result.faults.length - 1} additional ${result.faults.length - 1 === 1 ? 'alert' : 'alerts'}).`
        : '';
    bullets.push(`Safety alert [${primaryFault.type}]: ${primaryFault.message}${extra}`);
  } else {
    bullets.push(
      'Safety check passed: all components are operating within rated voltage, current, and thermal limits.',
    );
  }

  // Ensure strictly 3 to 4 concise bullets
  if (bullets.length < 3) {
    const nonGroundNodes = Object.values(result.nodes).filter((n) => !n.isGround);
    if (nonGroundNodes.length > 0) {
      const summary = nonGroundNodes
        .slice(0, 3)
        .map((n) => `${n.label ?? n.nodeId}=${formatVoltage(n.voltage)}`)
        .join(', ');
      bullets.splice(bullets.length - 1, 0, `Key node potentials: ${summary}.`);
    } else {
      bullets.splice(
        bullets.length - 1,
        0,
        `Analysis mode: ${result.mode.toUpperCase()} at t = ${(result.time * 1000).toFixed(2)} ms.`,
      );
    }
  }

  return bullets.slice(0, 4);
}
