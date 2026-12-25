import {
  DEFAULT_BJT_BETA,
  DEFAULT_BJT_BETA_R,
  DEFAULT_BJT_IS,
  DEFAULT_BJT_VAF,
  DEFAULT_DIODE_VF,
  DEFAULT_LED_VF,
  DEFAULT_MOTOR_KE,
  DEFAULT_MOTOR_KT,
  DEFAULT_MOTOR_LA,
  DEFAULT_MOTOR_RA,
  DEFAULT_NMOS_KP,
  DEFAULT_NMOS_LAMBDA,
  DEFAULT_NMOS_VTH,
  DEFAULT_OPAMP_AOL,
  DEFAULT_OPAMP_VSAT_NEG,
  DEFAULT_OPAMP_VSAT_POS,
  DEFAULT_RELAY_COIL_RESISTANCE,
  DEFAULT_RELAY_DROP_OUT_CURRENT,
  DEFAULT_RELAY_PULL_IN_CURRENT,
  DEFAULT_ZENER_VZ,
  compileNetlist,
} from '../engine';
import type { Circuit, CircuitComponent } from '../engine';

export interface SpiceExportMeta {
  title?: string;
  presetCode?: string;
  timePerDiv?: number;
  simTime?: number;
  author?: string;
  generatedAt?: Date;
}

/**
 * Formats a positive engineering value using standard LTspice/ngspice/KiCad suffixes.
 * Never uses 'M' for mega (always uses 'MEG') to match strict SPICE syntax.
 */
export function formatSpiceValue(value: number): string {
  if (!Number.isFinite(value)) return '0';
  if (value === 0) return '0';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);

  const trim = (n: number) => Number(n.toPrecision(4)).toString();

  if (abs >= 1e9) return `${sign}${trim(abs / 1e9)}G`;
  if (abs >= 1e6) return `${sign}${trim(abs / 1e6)}MEG`;
  if (abs >= 1e3) return `${sign}${trim(abs / 1e3)}k`;
  if (abs >= 1) return `${sign}${trim(abs)}`;
  if (abs >= 1e-3) return `${sign}${trim(abs * 1e3)}m`;
  if (abs >= 1e-6) return `${sign}${trim(abs * 1e6)}u`;
  if (abs >= 1e-9) return `${sign}${trim(abs * 1e9)}n`;
  if (abs >= 1e-12) return `${sign}${trim(abs * 1e12)}p`;
  return `${sign}${abs.toExponential(3)}`;
}

function sanitizeSpiceIdentifier(raw: string, fallback: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9_]/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

function makeUniqueSpiceRef(prefix: string, rawId: string, used: Set<string>): string {
  const upperPrefix = prefix.toUpperCase();
  const baseCleaned = sanitizeSpiceIdentifier(rawId, `${upperPrefix}1`);
  let candidate =
    baseCleaned.toUpperCase().startsWith(upperPrefix) && baseCleaned.length > upperPrefix.length
      ? `${upperPrefix}${baseCleaned.slice(upperPrefix.length)}`
      : `${upperPrefix}_${baseCleaned}`;

  // Avoid double underscore after prefix if rawId started with prefix_
  candidate = candidate.replace(/^([A-Z])_+/, '$1_');

  if (!used.has(candidate.toUpperCase())) {
    used.add(candidate.toUpperCase());
    return candidate;
  }

  let idx = 2;
  while (used.has(`${candidate}_${idx}`.toUpperCase())) {
    idx += 1;
  }
  const unique = `${candidate}_${idx}`;
  used.add(unique.toUpperCase());
  return unique;
}

function makeZenerModelName(vz: number): string {
  const rounded = Math.round(vz * 10) / 10;
  const whole = Math.floor(rounded);
  const tenths = Math.round((rounded - whole) * 10);
  return tenths === 0 ? `DZ${whole}V` : `DZ${whole}V${tenths}`;
}

function buildSpiceNodeMap(circuit: Circuit): (terminalNodeId: string) => string {
  const netlist = compileNetlist(circuit);
  const netToSpiceName = new Map<string, string>();
  const usedNames = new Set<string>(['0']);

  const explicitNodeIds = new Set((circuit.nodes ?? []).map((n) => n.id));

  for (const [canonicalNet, members] of netlist.netMembers.entries()) {
    const netIdx = netlist.netToIndex.get(canonicalNet);
    if (canonicalNet === 'GND' || netIdx === -1) {
      netToSpiceName.set(canonicalNet, '0');
      continue;
    }

    // Prefer a short clean explicit node id (e.g. vcc, v_out, ac_a) over component.pin names
    const preferredMember =
      members.find((m) => explicitNodeIds.has(m) && !m.includes('.')) ??
      members.find((m) => !m.startsWith('J_')) ??
      canonicalNet;

    let sanitized = sanitizeSpiceIdentifier(preferredMember, `N${netIdx ?? 1}`);
    if (/^[0-9]/.test(sanitized) || sanitized === '0') {
      sanitized = `N_${sanitized}`;
    }

    let unique = sanitized;
    let suffix = 2;
    while (usedNames.has(unique.toUpperCase())) {
      unique = `${sanitized}_${suffix}`;
      suffix += 1;
    }
    usedNames.add(unique.toUpperCase());
    netToSpiceName.set(canonicalNet, unique);
  }

  return (terminalNodeId: string): string => {
    const canonical = netlist.nodeToNet.get(terminalNodeId);
    if (canonical !== undefined) {
      return netToSpiceName.get(canonical) ?? '0';
    }
    const fallback = sanitizeSpiceIdentifier(terminalNodeId, 'N_UNCONN');
    return /^[0-9]/.test(fallback) ? `N_${fallback}` : fallback;
  };
}

function emitComponentCard(
  comp: CircuitComponent,
  nodeOf: (id: string) => string,
  usedRefs: Set<string>,
  models: Map<string, string>,
  lines: string[],
): void {
  switch (comp.type) {
    case 'ground':
      // Ground reference is mapped directly to SPICE node 0
      return;

    case 'resistor': {
      const ref = makeUniqueSpiceRef('R', comp.id, usedRefs);
      const nA = nodeOf(comp.terminals.a);
      const nB = nodeOf(comp.terminals.b);
      const rVal = Math.max(comp.resistance, 1e-3);
      lines.push(`${ref} ${nA} ${nB} ${formatSpiceValue(rVal)}`);
      return;
    }

    case 'capacitor': {
      const ref = makeUniqueSpiceRef('C', comp.id, usedRefs);
      const nA = nodeOf(comp.terminals.a);
      const nB = nodeOf(comp.terminals.b);
      const cVal = Math.max(comp.capacitance, 1e-15);
      const ic =
        comp.initialVoltage !== undefined && Math.abs(comp.initialVoltage) > 1e-9
          ? ` IC=${formatSpiceValue(comp.initialVoltage)}`
          : '';
      lines.push(`${ref} ${nA} ${nB} ${formatSpiceValue(cVal)}${ic}`);
      return;
    }

    case 'inductor': {
      const ref = makeUniqueSpiceRef('L', comp.id, usedRefs);
      const nA = nodeOf(comp.terminals.a);
      const nB = nodeOf(comp.terminals.b);
      const lVal = Math.max(comp.inductance, 1e-12);
      const ic =
        comp.initialCurrent !== undefined && Math.abs(comp.initialCurrent) > 1e-9
          ? ` IC=${formatSpiceValue(comp.initialCurrent)}`
          : '';
      lines.push(`${ref} ${nA} ${nB} ${formatSpiceValue(lVal)}${ic}`);
      return;
    }

    case 'dc_source': {
      const ref = makeUniqueSpiceRef('V', comp.id, usedRefs);
      const nPos = nodeOf(comp.terminals.pos);
      const nNeg = nodeOf(comp.terminals.neg);
      const v = comp.enabled === false ? 0 : comp.voltage;
      if (comp.enabled === false) {
        lines.push(`* DC Source ${comp.id} disabled in VoltBench (set to 0V)`);
      }
      lines.push(`${ref} ${nPos} ${nNeg} DC ${formatSpiceValue(v)}`);
      return;
    }

    case 'ac_source': {
      const ref = makeUniqueSpiceRef('V', comp.id, usedRefs);
      const nPos = nodeOf(comp.terminals.pos);
      const nNeg = nodeOf(comp.terminals.neg);
      if (comp.enabled === false) {
        lines.push(`* AC Source ${comp.id} disabled in VoltBench (set to 0V)`);
        lines.push(`${ref} ${nPos} ${nNeg} DC 0`);
        return;
      }

      const offset = comp.dcOffset ?? 0;
      const amp = Math.max(0, comp.amplitude);
      const freq = Math.max(0.01, comp.frequency);

      if (comp.waveform === 'sine') {
        const phaseDeg = ((comp.phase ?? 0) * 180) / Math.PI;
        if (Math.abs(phaseDeg) > 1e-3) {
          lines.push(
            `${ref} ${nPos} ${nNeg} SIN(${formatSpiceValue(offset)} ${formatSpiceValue(amp)} ${formatSpiceValue(freq)} 0 0 ${phaseDeg.toFixed(1)})`,
          );
        } else {
          lines.push(
            `${ref} ${nPos} ${nNeg} SIN(${formatSpiceValue(offset)} ${formatSpiceValue(amp)} ${formatSpiceValue(freq)})`,
          );
        }
      } else if (comp.waveform === 'square') {
        const per = 1 / freq;
        const edge = per * 0.001;
        const pw = per * 0.499;
        const vLow = offset - amp;
        const vHigh = offset + amp;
        lines.push(
          `${ref} ${nPos} ${nNeg} PULSE(${formatSpiceValue(vLow)} ${formatSpiceValue(vHigh)} 0 ${formatSpiceValue(edge)} ${formatSpiceValue(edge)} ${formatSpiceValue(pw)} ${formatSpiceValue(per)})`,
        );
      } else {
        // Triangle wave via symmetric PULSE rise/fall ramps
        const per = 1 / freq;
        const halfPer = per * 0.4999;
        const tinyPw = per * 0.0002;
        const vLow = offset - amp;
        const vHigh = offset + amp;
        lines.push(
          `${ref} ${nPos} ${nNeg} PULSE(${formatSpiceValue(vLow)} ${formatSpiceValue(vHigh)} 0 ${formatSpiceValue(halfPer)} ${formatSpiceValue(halfPer)} ${formatSpiceValue(tinyPw)} ${formatSpiceValue(per)})`,
        );
      }
      return;
    }

    case 'diode': {
      const ref = makeUniqueSpiceRef('D', comp.id, usedRefs);
      const nA = nodeOf(comp.terminals.anode);
      const nK = nodeOf(comp.terminals.cathode);
      const vf = comp.vf ?? DEFAULT_DIODE_VF;
      lines.push(`${ref} ${nA} ${nK} D1N4007`);
      if (!models.has('D1N4007')) {
        models.set(
          'D1N4007',
          `.model D1N4007 D(Is=7.02n Rs=0.034 N=1.80 Bv=1000 Ibv=5u) ; Vf~${vf.toFixed(2)}V`,
        );
      }
      return;
    }

    case 'zener': {
      const ref = makeUniqueSpiceRef('D', comp.id, usedRefs);
      const nA = nodeOf(comp.terminals.anode);
      const nK = nodeOf(comp.terminals.cathode);
      const vz = Math.max(comp.vz ?? DEFAULT_ZENER_VZ, 1.2);
      const modelName = makeZenerModelName(vz);
      lines.push(`${ref} ${nA} ${nK} ${modelName}`);
      if (!models.has(modelName)) {
        models.set(
          modelName,
          `.model ${modelName} D(Is=1e-14 Rs=0.1 N=1.0 Bv=${vz.toFixed(2)} Ibv=5m)`,
        );
      }
      return;
    }

    case 'led': {
      const ref = makeUniqueSpiceRef('D', comp.id, usedRefs);
      const nA = nodeOf(comp.terminals.anode);
      const nK = nodeOf(comp.terminals.cathode);
      const vf = comp.vf ?? DEFAULT_LED_VF;
      lines.push(`${ref} ${nA} ${nK} DLED`);
      if (!models.has('DLED')) {
        models.set(
          'DLED',
          `.model DLED D(Is=1e-22 Rs=1.0 N=2.0 Bv=5 Ibv=10u) ; LED Vf~${vf.toFixed(1)}V`,
        );
      }
      return;
    }

    case 'potentiometer': {
      const totalR = Math.max(comp.resistance, 1);
      const pos = Math.min(Math.max(comp.position, 0), 1);
      const rA = Math.max(totalR * pos, 1e-3);
      const rB = Math.max(totalR * (1 - pos), 1e-3);
      const refA = makeUniqueSpiceRef('R', `${comp.id}_a`, usedRefs);
      const refB = makeUniqueSpiceRef('R', `${comp.id}_b`, usedRefs);
      const nA = nodeOf(comp.terminals.a);
      const nW = nodeOf(comp.terminals.wiper);
      const nB = nodeOf(comp.terminals.b);
      lines.push(
        `* Potentiometer ${comp.id}: ${formatSpiceValue(totalR)} ohm total, wiper at ${Math.round(pos * 100)}%`,
      );
      lines.push(`${refA} ${nA} ${nW} ${formatSpiceValue(rA)}`);
      lines.push(`${refB} ${nW} ${nB} ${formatSpiceValue(rB)}`);
      return;
    }

    case 'switch': {
      const ref = makeUniqueSpiceRef('R', comp.id, usedRefs);
      const nA = nodeOf(comp.terminals.a);
      const nB = nodeOf(comp.terminals.b);
      const rEq = comp.closed ? (comp.ron ?? 1e-3) : (comp.roff ?? 1e9);
      lines.push(
        `* Switch ${comp.id}: ${comp.closed ? 'CLOSED' : 'OPEN'} (${formatSpiceValue(rEq)} ohm equivalent)`,
      );
      lines.push(`${ref} ${nA} ${nB} ${formatSpiceValue(rEq)}`);
      return;
    }

    case 'opamp': {
      const ref = makeUniqueSpiceRef('E', comp.id, usedRefs);
      const nNonInv = nodeOf(comp.terminals.nonInverting);
      const nInv = nodeOf(comp.terminals.inverting);
      const nOut = nodeOf(comp.terminals.out);
      const aol = comp.openLoopGain ?? DEFAULT_OPAMP_AOL;
      const vPos = comp.vSatPos ?? DEFAULT_OPAMP_VSAT_POS;
      const vNeg = comp.vSatNeg ?? DEFAULT_OPAMP_VSAT_NEG;
      lines.push(
        `* Op-Amp ${comp.id}: ideal VCVS block (Aol=${formatSpiceValue(aol)}, VoltBench rails +${vPos.toFixed(1)}V / ${vNeg.toFixed(1)}V)`,
      );
      lines.push(`${ref} ${nOut} 0 ${nNonInv} ${nInv} ${formatSpiceValue(aol)}`);
      return;
    }

    case 'transformer': {
      const n = Math.max(comp.turnsRatio, 0.01);
      const lp = 1; // 1 H reference primary magnetizing inductance
      const ls = lp * n * n;
      const refLp = makeUniqueSpiceRef('L', `${comp.id}_p`, usedRefs);
      const refLs = makeUniqueSpiceRef('L', `${comp.id}_s`, usedRefs);
      const refK = makeUniqueSpiceRef('K', comp.id, usedRefs);
      const nP1 = nodeOf(comp.terminals.p1);
      const nP2 = nodeOf(comp.terminals.p2);
      const nS1 = nodeOf(comp.terminals.s1);
      const nS2 = nodeOf(comp.terminals.s2);
      lines.push(
        `* Transformer ${comp.id}: turns ratio n = Ns/Np = ${n.toFixed(3)} (Ls = Lp * n^2)`,
      );
      lines.push(`${refLp} ${nP1} ${nP2} ${formatSpiceValue(lp)}`);
      lines.push(`${refLs} ${nS1} ${nS2} ${formatSpiceValue(ls)}`);
      lines.push(`${refK} ${refLp} ${refLs} 0.9999`);
      return;
    }

    case 'relay': {
      const rCoil = comp.coilResistance ?? DEFAULT_RELAY_COIL_RESISTANCE;
      const pullIn = (comp.pullInCurrent ?? DEFAULT_RELAY_PULL_IN_CURRENT) * 1e3;
      const dropOut = (comp.dropOutCurrent ?? DEFAULT_RELAY_DROP_OUT_CURRENT) * 1e3;
      const nCA = nodeOf(comp.terminals.coilA);
      const nCB = nodeOf(comp.terminals.coilB);
      const nCom = nodeOf(comp.terminals.common);
      const nNc = nodeOf(comp.terminals.nc);
      const nNo = nodeOf(comp.terminals.no);
      lines.push(
        `* Electromechanical SPDT Relay ${comp.id} (commented for portable SPICE compatibility):`,
      );
      lines.push(
        `*   Coil(${nCA}, ${nCB}): Rcoil=${formatSpiceValue(rCoil)} ohm, pull-in=${pullIn.toFixed(1)}mA, drop-out=${dropOut.toFixed(1)}mA`,
      );
      lines.push(`*   Contacts: COM=${nCom}, NC=${nNc}, NO=${nNo}`);
      return;
    }

    case 'dc_motor': {
      const ra = comp.ra ?? DEFAULT_MOTOR_RA;
      const la = comp.la ?? DEFAULT_MOTOR_LA;
      const ke = comp.ke ?? DEFAULT_MOTOR_KE;
      const kt = comp.kt ?? DEFAULT_MOTOR_KT;
      const nPos = nodeOf(comp.terminals.pos);
      const nNeg = nodeOf(comp.terminals.neg);
      lines.push(
        `* Electromechanical Brushed DC Motor ${comp.id} (commented for portable SPICE compatibility):`,
      );
      lines.push(
        `*   Terminals(${nPos}, ${nNeg}): Ra=${formatSpiceValue(ra)} ohm, La=${formatSpiceValue(la)}H, Ke=${ke} V/(rad/s), Kt=${kt} N*m/A`,
      );
      return;
    }

    case 'npn_bjt': {
      const ref = makeUniqueSpiceRef('Q', comp.id, usedRefs);
      const nC = nodeOf(comp.terminals.collector);
      const nB = nodeOf(comp.terminals.base);
      const nE = nodeOf(comp.terminals.emitter);
      const isVal = (comp.is ?? DEFAULT_BJT_IS).toExponential(2);
      const bf = formatSpiceValue(comp.beta ?? DEFAULT_BJT_BETA);
      const br = formatSpiceValue(comp.betaR ?? DEFAULT_BJT_BETA_R);
      const vaf = formatSpiceValue(comp.vaf ?? DEFAULT_BJT_VAF);
      const spec = `NPN(Is=${isVal} Bf=${bf} Br=${br} Vaf=${vaf})`;
      let modelName = 'Q2N2222';
      const existing = models.get(modelName);
      if (existing && !existing.endsWith(spec)) {
        modelName = `Q2N2222_${sanitizeSpiceIdentifier(comp.id, 'Q')}`;
      }
      lines.push(`${ref} ${nC} ${nB} ${nE} ${modelName}`);
      if (!models.has(modelName)) {
        models.set(modelName, `.model ${modelName} ${spec}`);
      }
      return;
    }

    case 'nmos': {
      const ref = makeUniqueSpiceRef('M', comp.id, usedRefs);
      const nD = nodeOf(comp.terminals.drain);
      const nG = nodeOf(comp.terminals.gate);
      const nS = nodeOf(comp.terminals.source);
      const vto = formatSpiceValue(comp.vth ?? DEFAULT_NMOS_VTH);
      const kp = formatSpiceValue(comp.kp ?? DEFAULT_NMOS_KP);
      const lambda = formatSpiceValue(comp.lambda ?? DEFAULT_NMOS_LAMBDA);
      const spec = `NMOS(Level=1 Vto=${vto} Kp=${kp} Lambda=${lambda})`;
      let modelName = 'M2N7000';
      const existing = models.get(modelName);
      if (existing && !existing.endsWith(spec)) {
        modelName = `M2N7000_${sanitizeSpiceIdentifier(comp.id, 'M')}`;
      }
      lines.push(`${ref} ${nD} ${nG} ${nS} ${nS} ${modelName}`);
      if (!models.has(modelName)) {
        models.set(modelName, `.model ${modelName} ${spec}`);
      }
      return;
    }
  }
}

/**
 * Translates any VoltBench Lab or custom DIY Circuit into a clean, LTspice/ngspice/KiCad-compatible
 * SPICE `.cir` netlist string.
 */
export function generateSpiceNetlist(circuit: Circuit, meta: SpiceExportMeta = {}): string {
  const title = (meta.title || circuit.name || circuit.id || 'VoltBench Circuit')
    .replace(/[\r\n]+/g, ' ')
    .trim();
  const generatedAt = meta.generatedAt ?? new Date();
  const timePerDiv =
    meta.timePerDiv !== undefined && Number.isFinite(meta.timePerDiv) && meta.timePerDiv > 0
      ? meta.timePerDiv
      : 0.005;
  const tStop = timePerDiv * 10;
  const tStep = tStop / 500;

  const lines: string[] = [
    `* VoltBench SPICE Netlist - ${title}`,
    `* Compatible with LTspice, ngspice, and KiCad SPICE Simulator`,
    `* Generated: ${generatedAt.toISOString()}`,
  ];

  if (meta.presetCode) {
    lines.push(`* Lab Preset: ${meta.presetCode}`);
  }
  if (meta.author && meta.author.trim()) {
    lines.push(`* Author: ${meta.author.trim()}`);
  }

  lines.push('');

  const nodeOf = buildSpiceNodeMap(circuit);
  const usedRefs = new Set<string>();
  const models = new Map<string, string>();

  for (const comp of circuit.components) {
    emitComponentCard(comp, nodeOf, usedRefs, models, lines);
  }

  if (models.size > 0) {
    lines.push('');
    lines.push('* Semiconductor Models');
    for (const modelCard of models.values()) {
      lines.push(modelCard);
    }
  }

  lines.push('');
  lines.push('* Transient Analysis (matches 10 horizontal scope divisions)');
  lines.push(`.tran ${formatSpiceValue(tStep)} ${formatSpiceValue(tStop)}`);
  lines.push('.end');
  lines.push('');

  return lines.join('\n');
}

function makeSpiceSlug(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'circuit'
  );
}

/**
 * Triggers a browser file download of the SPICE `.cir` netlist for the active circuit.
 */
export function downloadSpiceNetlist(circuit: Circuit, meta: SpiceExportMeta = {}): string {
  const netlist = generateSpiceNetlist(circuit, meta);
  const slug = makeSpiceSlug(meta.presetCode || circuit.id || circuit.name || 'circuit');
  const filename = `voltbench-${slug}.cir`;
  const blob = new Blob([netlist], { type: 'text/plain;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  return netlist;
}
