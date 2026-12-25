import type {
  AcSourceComponent,
  BjtRegion,
  CircuitComponent,
  ComponentReadout,
  DcMotorComponent,
  DcMotorState,
  DcSourceComponent,
  DiodeComponent,
  LedComponent,
  MosfetRegion,
  MosfetTerminalState,
  NmosComponent,
  NpnBjtComponent,
  OpAmpComponent,
  OpAmpRegion,
  PotentiometerComponent,
  RelayComponent,
  ResistorComponent,
  SimulationMode,
  SimulationState,
  SwitchComponent,
  ZenerComponent,
  ZenerState,
} from './types';

export const DEFAULT_RESISTOR_RATED_POWER = 0.25; // Watts (1/4 W)
export const DEFAULT_POTENTIOMETER_RATED_POWER = 0.5; // Watts (1/2 W)
export const DEFAULT_DIODE_VF = 0.7; // Volts
export const DEFAULT_ZENER_VF = 0.7; // Volts
export const DEFAULT_ZENER_VZ = 5.1; // Volts
export const DEFAULT_ZENER_RZ = 0.1; // Ohms
export const DEFAULT_LED_VF = 2.0; // Volts
export const DEFAULT_LED_MAX_CURRENT = 0.02; // Amps (20 mA)
export const DEFAULT_DIODE_RON = 0.1; // Ohms
export const DEFAULT_DIODE_ROFF = 1e12; // Ohms (Goff = 1e-12 S << Gmin = 1e-9 S)

export const DEFAULT_SWITCH_RON = 1e-3; // Ohms
export const DEFAULT_SWITCH_ROFF = 1e12; // Ohms

export const DEFAULT_OPAMP_AOL = 1e5;
export const DEFAULT_OPAMP_VSAT_POS = 12; // Volts
export const DEFAULT_OPAMP_VSAT_NEG = -12; // Volts

export const DEFAULT_RELAY_COIL_RESISTANCE = 100; // Ohms
export const DEFAULT_RELAY_PULL_IN_CURRENT = 0.03; // Amps (30 mA)
export const DEFAULT_RELAY_DROP_OUT_CURRENT = 0.015; // Amps (15 mA)
export const DEFAULT_RELAY_CONTACT_RON = 1e-2; // Ohms
export const DEFAULT_RELAY_CONTACT_ROFF = 1e12; // Ohms

export const DEFAULT_MOTOR_RA = 2.0; // Ohms
export const DEFAULT_MOTOR_LA = 0.005; // Henries (5 mH)
export const DEFAULT_MOTOR_KE = 0.05; // V / (rad/s)
export const DEFAULT_MOTOR_KT = 0.05; // N*m / A
export const DEFAULT_MOTOR_INERTIA = 1e-4; // kg*m^2
export const DEFAULT_MOTOR_DAMPING = 1e-4; // N*m*s / rad

export const DEFAULT_BJT_BETA = 100; // Forward common-emitter current gain beta_F
export const DEFAULT_BJT_BETA_R = 1; // Reverse current gain beta_R
export const DEFAULT_BJT_IS = 1e-14; // Saturation current I_S (A)
export const DEFAULT_BJT_VT = 0.02585; // Thermal voltage V_T (V) at 300 K
export const DEFAULT_BJT_VAF = 100; // Forward Early voltage V_A (V)
export const DEFAULT_BJT_MAX_POWER = 0.625; // TO-92 2N2222/BC547 class (W)

export const DEFAULT_NMOS_VTH = 2.0; // Threshold voltage V_TH (V)
export const DEFAULT_NMOS_KP = 0.02; // Transconductance parameter K_n (A/V^2)
export const DEFAULT_NMOS_LAMBDA = 0.02; // Channel-length modulation lambda (V^-1)
export const DEFAULT_NMOS_MAX_POWER = 1.0; // Max rated power dissipation (W)

export const TRANSISTOR_JUNCTION_GMIN = 1e-12; // Junction/gate shunt leakage conductance (S)

const MAX_EXP_ARG = 80;
const EXP_80 = Math.exp(MAX_EXP_ARG);

/** Tiny DC resistance for ideal inductors in DC operating point to prevent parallel-inductor singularity. */
const INDUCTOR_DC_RESISTANCE = 1e-6;

export interface StampContext {
  A: number[][];
  b: number[];
  mode: SimulationMode;
  time: number;
  dt: number;
  getNodeIndex: (nodeId: string) => number;
  getAuxIndex: (componentId: string) => number;
  state: SimulationState;
  /** Optional independent source scaling factor for homotopy source-stepping (default: 1). */
  sourceScale?: number;
}

export interface MotorCompanion {
  req: number;
  geq: number;
  veq: number;
  dMech: number;
  jOverDt: number;
  ke: number;
  kt: number;
  loadTorque: number;
}

export function getComponentLabel(comp: CircuitComponent): string {
  return comp.label ?? comp.id;
}

export function getComponentTerminalNodes(comp: CircuitComponent): string[] {
  switch (comp.type) {
    case 'ground':
      return [comp.terminals.gnd];
    case 'dc_source':
    case 'ac_source':
    case 'dc_motor':
      return [comp.terminals.pos, comp.terminals.neg];
    case 'resistor':
    case 'capacitor':
    case 'inductor':
    case 'switch':
      return [comp.terminals.a, comp.terminals.b];
    case 'potentiometer':
      return [comp.terminals.a, comp.terminals.wiper, comp.terminals.b];
    case 'diode':
    case 'zener':
    case 'led':
      return [comp.terminals.anode, comp.terminals.cathode];
    case 'opamp':
      return [
        comp.terminals.nonInverting,
        comp.terminals.inverting,
        comp.terminals.out,
      ];
    case 'transformer':
      return [
        comp.terminals.p1,
        comp.terminals.p2,
        comp.terminals.s1,
        comp.terminals.s2,
      ];
    case 'relay':
      return [
        comp.terminals.coilA,
        comp.terminals.coilB,
        comp.terminals.common,
        comp.terminals.nc,
        comp.terminals.no,
      ];
    case 'npn_bjt':
      return [
        comp.terminals.collector,
        comp.terminals.base,
        comp.terminals.emitter,
      ];
    case 'nmos':
      return [
        comp.terminals.drain,
        comp.terminals.gate,
        comp.terminals.source,
      ];
  }
}

export function needsAuxVariable(
  comp: CircuitComponent,
  mode: SimulationMode,
): boolean {
  switch (comp.type) {
    case 'dc_source':
    case 'ac_source':
    case 'opamp':
    case 'transformer':
      return true;
    case 'inductor':
      return mode === 'dc';
    default:
      return false;
  }
}

export function evaluateDcSource(source: DcSourceComponent): number {
  if (source.enabled === false) {
    return 0;
  }
  return source.voltage;
}

export function evaluateAcSource(
  source: AcSourceComponent,
  time: number,
  mode: SimulationMode = 'transient',
): number {
  if (source.enabled === false) {
    return 0;
  }
  const dcOffset = source.dcOffset ?? 0;
  if (mode === 'dc') {
    return dcOffset;
  }
  const phase = source.phase ?? 0;
  const theta = 2 * Math.PI * source.frequency * time + phase;
  // Normalized cycle position u in [0, 1)
  const rawCycles = theta / (2 * Math.PI);
  const u = ((rawCycles % 1) + 1) % 1;

  let normalized = 0;
  switch (source.waveform) {
    case 'sine':
      normalized = Math.sin(theta);
      break;
    case 'square':
      normalized = u < 0.5 ? 1 : -1;
      break;
    case 'triangle':
      if (u < 0.25) {
        normalized = 4 * u;
      } else if (u < 0.75) {
        normalized = 2 - 4 * u;
      } else {
        normalized = 4 * u - 4;
      }
      break;
  }
  return dcOffset + source.amplitude * normalized;
}

export function getResistorParams(comp: ResistorComponent): {
  resistance: number;
  ratedPower: number;
} {
  return {
    resistance: Math.max(comp.resistance, 1e-9),
    ratedPower: comp.ratedPower ?? DEFAULT_RESISTOR_RATED_POWER,
  };
}

export function getPotentiometerParams(comp: PotentiometerComponent): {
  totalResistance: number;
  position: number;
  r1: number;
  r2: number;
  ratedPower: number;
} {
  const totalResistance = Math.max(Number.isFinite(comp.resistance) ? comp.resistance : 10000, 1e-3);
  const rawPos = Number.isFinite(comp.position) ? comp.position : 0.5;
  const position = Math.min(Math.max(rawPos, 0), 1);
  const r1 = Math.max(1e-3, totalResistance * position);
  const r2 = Math.max(1e-3, totalResistance * (1 - position));
  return {
    totalResistance,
    position,
    r1,
    r2,
    ratedPower: comp.ratedPower ?? DEFAULT_POTENTIOMETER_RATED_POWER,
  };
}

export function getZenerParams(comp: ZenerComponent): {
  vf: number;
  vz: number;
  ron: number;
  rz: number;
  roff: number;
} {
  return {
    vf: comp.vf ?? DEFAULT_ZENER_VF,
    vz: Math.max(comp.vz ?? DEFAULT_ZENER_VZ, 0.1),
    ron: Math.max(comp.ron ?? DEFAULT_DIODE_RON, 1e-6),
    rz: Math.max(comp.rz ?? DEFAULT_ZENER_RZ, 1e-6),
    roff: Math.max(comp.roff ?? DEFAULT_DIODE_ROFF, 1),
  };
}

export function getDiodeParams(comp: DiodeComponent | LedComponent): {
  vf: number;
  ron: number;
  roff: number;
  maxCurrent: number | undefined;
} {
  if (comp.type === 'led') {
    return {
      vf: comp.vf ?? DEFAULT_LED_VF,
      ron: Math.max(comp.ron ?? DEFAULT_DIODE_RON, 1e-6),
      roff: Math.max(comp.roff ?? DEFAULT_DIODE_ROFF, 1),
      maxCurrent: comp.maxCurrent ?? DEFAULT_LED_MAX_CURRENT,
    };
  }
  return {
    vf: comp.vf ?? DEFAULT_DIODE_VF,
    ron: Math.max(comp.ron ?? DEFAULT_DIODE_RON, 1e-6),
    roff: Math.max(comp.roff ?? DEFAULT_DIODE_ROFF, 1),
    maxCurrent: undefined,
  };
}

export function getSwitchParams(comp: SwitchComponent): {
  ron: number;
  roff: number;
} {
  return {
    ron: Math.max(comp.ron ?? DEFAULT_SWITCH_RON, 1e-6),
    roff: Math.max(comp.roff ?? DEFAULT_SWITCH_ROFF, 1),
  };
}

export function getOpAmpParams(comp: OpAmpComponent): {
  openLoopGain: number;
  vSatPos: number;
  vSatNeg: number;
} {
  return {
    openLoopGain: comp.openLoopGain ?? DEFAULT_OPAMP_AOL,
    vSatPos: comp.vSatPos ?? DEFAULT_OPAMP_VSAT_POS,
    vSatNeg: comp.vSatNeg ?? DEFAULT_OPAMP_VSAT_NEG,
  };
}

export function getRelayParams(comp: RelayComponent): {
  coilResistance: number;
  pullInCurrent: number;
  dropOutCurrent: number;
  contactRon: number;
  contactRoff: number;
} {
  const pullIn = Math.max(comp.pullInCurrent ?? DEFAULT_RELAY_PULL_IN_CURRENT, 0);
  const dropOut = Math.min(
    Math.max(comp.dropOutCurrent ?? DEFAULT_RELAY_DROP_OUT_CURRENT, 0),
    pullIn,
  );
  return {
    coilResistance: Math.max(comp.coilResistance ?? DEFAULT_RELAY_COIL_RESISTANCE, 1e-6),
    pullInCurrent: pullIn,
    dropOutCurrent: dropOut,
    contactRon: Math.max(comp.contactRon ?? DEFAULT_RELAY_CONTACT_RON, 1e-6),
    contactRoff: Math.max(comp.contactRoff ?? DEFAULT_RELAY_CONTACT_ROFF, 1),
  };
}

export function getDcMotorParams(comp: DcMotorComponent): {
  ra: number;
  la: number;
  ke: number;
  kt: number;
  inertia: number;
  damping: number;
  loadTorque: number;
} {
  return {
    ra: Math.max(comp.ra ?? DEFAULT_MOTOR_RA, 1e-6),
    la: Math.max(comp.la ?? DEFAULT_MOTOR_LA, 0),
    ke: comp.ke ?? DEFAULT_MOTOR_KE,
    kt: comp.kt ?? DEFAULT_MOTOR_KT,
    inertia: Math.max(comp.inertia ?? DEFAULT_MOTOR_INERTIA, 1e-12),
    damping: Math.max(comp.damping ?? DEFAULT_MOTOR_DAMPING, 0),
    loadTorque: comp.loadTorque ?? 0,
  };
}

export function getNpnBjtParams(comp: NpnBjtComponent): {
  beta: number;
  betaR: number;
  is: number;
  vt: number;
  vaf: number;
  maxPower: number;
} {
  return {
    beta: Math.max(Number.isFinite(comp.beta) ? comp.beta! : DEFAULT_BJT_BETA, 1e-3),
    betaR: Math.max(Number.isFinite(comp.betaR) ? comp.betaR! : DEFAULT_BJT_BETA_R, 1e-3),
    is: Math.max(Number.isFinite(comp.is) ? comp.is! : DEFAULT_BJT_IS, 1e-20),
    vt: Math.max(Number.isFinite(comp.vt) ? comp.vt! : DEFAULT_BJT_VT, 1e-3),
    vaf: Math.max(Number.isFinite(comp.vaf) ? comp.vaf! : DEFAULT_BJT_VAF, 1),
    maxPower: Math.max(
      Number.isFinite(comp.maxPower) ? comp.maxPower! : DEFAULT_BJT_MAX_POWER,
      1e-6,
    ),
  };
}

export function getNmosParams(comp: NmosComponent): {
  vth: number;
  kp: number;
  lambda: number;
  maxPower: number;
} {
  return {
    vth: Number.isFinite(comp.vth) ? comp.vth! : DEFAULT_NMOS_VTH,
    kp: Math.max(Number.isFinite(comp.kp) ? comp.kp! : DEFAULT_NMOS_KP, 0),
    lambda: Math.max(Number.isFinite(comp.lambda) ? comp.lambda! : DEFAULT_NMOS_LAMBDA, 0),
    maxPower: Math.max(
      Number.isFinite(comp.maxPower) ? comp.maxPower! : DEFAULT_NMOS_MAX_POWER,
      1e-6,
    ),
  };
}

/**
 * Overflow-safe exponential with C1-continuous linear continuation above MAX_EXP_ARG = 80.
 */
function safeExp(x: number): { val: number; dVal: number } {
  if (!Number.isFinite(x)) {
    return x > 0 ? { val: EXP_80, dVal: EXP_80 } : { val: 0, dVal: 0 };
  }
  if (x <= MAX_EXP_ARG) {
    const e = Math.exp(x);
    return { val: e, dVal: e };
  }
  return {
    val: EXP_80 * (1 + (x - MAX_EXP_ARG)),
    dVal: EXP_80,
  };
}

/**
 * Critical junction voltage Vcrit for SPICE pnjlim logarithmic damping.
 */
export function computeBjtVcrit(vt: number, is: number): number {
  const safeVt = Math.max(vt, 1e-3);
  const safeIs = Math.max(is, 1e-20);
  return Math.max(safeVt * Math.log(safeVt / (Math.SQRT2 * safeIs)), 2 * safeVt);
}

/**
 * SPICE3f5 logarithmic junction voltage limiter (pnjlim) preventing exponential overflow
 * between Newton-Raphson iterations.
 */
export function pnjlim(
  vnew: number,
  vold: number,
  vt: number,
  vcrit: number,
): number {
  if (!Number.isFinite(vnew)) {
    return vold;
  }
  const safeVt = Math.max(vt, 1e-3);
  if (vnew > vcrit && Math.abs(vnew - vold) > 2 * safeVt) {
    if (vold > 0) {
      const arg = 1 + (vnew - vold) / safeVt;
      if (arg > 0) {
        return vold + safeVt * Math.log(arg);
      }
      return vcrit;
    }
    return safeVt * Math.log(vnew / safeVt);
  }
  if (vnew < vold - 10) {
    return vold - 10;
  }
  return vnew;
}

/**
 * SPICE fetlim-style step clamping across the MOSFET threshold boundary V_TH
 * and V_DS = 0 reversal point to prevent Newton oscillation.
 */
export function limitMosfetVoltages(
  vgsNew: number,
  vdsNew: number,
  vgsOld: number,
  vdsOld: number,
  vth: number,
): MosfetTerminalState {
  if (!Number.isFinite(vgsNew) || !Number.isFinite(vdsNew)) {
    return { vgs: vgsOld, vds: vdsOld };
  }

  let vgs = vgsNew;
  if (vgsOld >= vth) {
    if (vgsNew < vth - 0.5) {
      vgs =
        vgsOld < vth + 3.5
          ? vth - 0.25
          : Math.max(vth + 0.5, (vgsOld + vth) * 0.5);
    } else if (vgsNew > vgsOld + 2.5) {
      vgs = vgsOld + 2.5;
    } else if (vgsNew < vgsOld - 2.5) {
      vgs = vgsOld - 2.5;
    }
  } else {
    if (vgsNew > vth + 0.5) {
      vgs = vth + 0.25;
    } else if (vgsNew > vgsOld + 4.0) {
      vgs = vgsOld + 4.0;
    } else if (vgsNew < vgsOld - 4.0) {
      vgs = vgsOld - 4.0;
    }
  }

  let vds = vdsNew;
  if (vdsOld >= 0 && vdsNew < -0.5) {
    vds = -0.1;
  } else if (vdsOld < 0 && vdsNew > 0.5) {
    vds = 0.1;
  } else if (vdsNew > vdsOld + 5.0) {
    vds = vdsOld + 5.0;
  } else if (vdsNew < vdsOld - 5.0) {
    vds = vdsOld - 5.0;
  }

  return { vgs, vds };
}

export interface BjtEvaluation {
  region: BjtRegion;
  vbe: number;
  vbc: number;
  vce: number;
  ib: number;
  ic: number;
  ie: number;
  gpi: number;
  gmu: number;
  go: number;
  gm: number;
  iBeq: number;
  iCeq: number;
}

/**
 * Evaluates the Ebers-Moll NPN BJT model with smooth Early modulation and Gmin leakage,
 * returning exact terminal currents, Jacobian conductances, and companion RHS currents.
 */
export function evaluateNpnBjt(
  comp: NpnBjtComponent,
  vbe: number,
  vbc: number,
): BjtEvaluation {
  const { beta, betaR, is, vt, vaf } = getNpnBjtParams(comp);
  const vce = vbe - vbc;

  const ef = safeExp(vbe / vt);
  const iF = is * (ef.val - 1);
  const gF = (is / vt) * ef.dVal;

  const er = safeExp(vbc / vt);
  const iR = is * (er.val - 1);
  const gR = (is / vt) * er.dVal;

  // C1-smooth strictly positive Early modulation factor
  let fEarly: number;
  let dfEarly: number;
  if (vbc <= 0) {
    fEarly = 1 - vbc / vaf;
    dfEarly = -1 / vaf;
  } else {
    const denom = 1 + vbc / vaf;
    fEarly = 1 / denom;
    dfEarly = -1 / (vaf * denom * denom);
  }

  const gmin = TRANSISTOR_JUNCTION_GMIN;
  const ib = iF / beta + iR / betaR + gmin * vbe + gmin * vbc;
  const ic = (iF - iR) * fEarly - iR / betaR - gmin * vbc + gmin * vce;
  const ie = ib + ic;

  const gpi = gF / beta + gmin;
  const gmu = gR / betaR + gmin;
  const go = gR * fEarly - (iF - iR) * dfEarly + gmin;
  const gm = (gF - gR) * fEarly + (iF - iR) * dfEarly;

  const iBeq = ib - gpi * vbe - gmu * vbc;
  const iCeq = ic - gm * vbe - go * vce + gmu * vbc;

  const vOn = 0.45;
  const vSatBc = 0.40;
  let region: BjtRegion;
  if (vbe >= vOn && vbc >= vSatBc) {
    region = 'saturation';
  } else if (vbe >= vOn && vbc < vSatBc) {
    region = 'active';
  } else if (vbe < vOn && vbc >= vOn) {
    region = 'reverse_active';
  } else {
    region = 'cutoff';
  }

  return {
    region,
    vbe,
    vbc,
    vce,
    ib,
    ic,
    ie,
    gpi,
    gmu,
    go,
    gm,
    iBeq,
    iCeq,
  };
}

export interface MosfetEvaluation {
  region: MosfetRegion;
  vgs: number;
  vds: number;
  idChannel: number;
  id: number;
  gm: number;
  gds: number;
  iDeq: number;
  reversed: boolean;
}

/**
 * Evaluates the Shichman-Hodges Level-1 N-Channel enhancement MOSFET model with symmetric
 * source/drain reversal when V_DS < 0, exact Jacobian (g_m, g_ds), and Gmin leakage.
 */
export function evaluateNmos(
  comp: NmosComponent,
  vgs: number,
  vds: number,
): MosfetEvaluation {
  const { vth, kp, lambda } = getNmosParams(comp);

  const reversed = vds < 0;
  const vgsEff = reversed ? vgs - vds : vgs;
  const vdsEff = reversed ? -vds : vds;

  let region: MosfetRegion = 'cutoff';
  let iCh = 0;
  let gmEff = 0;
  let gdsEff = 0;

  if (vgsEff > vth) {
    const vov = vgsEff - vth;
    const mod = 1 + lambda * vdsEff;
    if (vdsEff < vov) {
      region = 'triode';
      const base = vov * vdsEff - 0.5 * vdsEff * vdsEff;
      iCh = kp * base * mod;
      gmEff = kp * vdsEff * mod;
      gdsEff = kp * (vov - vdsEff) * mod + kp * lambda * base;
    } else {
      region = 'saturation';
      const halfKpVov2 = 0.5 * kp * vov * vov;
      iCh = halfKpVov2 * mod;
      gmEff = kp * vov * mod;
      gdsEff = halfKpVov2 * lambda;
    }
  }

  let idChannel: number;
  let gm: number;
  let gds: number;
  if (!reversed) {
    idChannel = iCh;
    gm = gmEff;
    gds = gdsEff;
  } else {
    idChannel = -iCh;
    gm = -gmEff;
    gds = gdsEff + gmEff;
  }

  const iDeq = idChannel - gm * vgs - gds * vds;
  const gmin = TRANSISTOR_JUNCTION_GMIN;
  const id = idChannel + gmin * vds + gmin * (vds - vgs);

  return {
    region,
    vgs,
    vds,
    idChannel,
    id,
    gm,
    gds,
    iDeq,
    reversed,
  };
}

export function createInitialMotorState(): DcMotorState {
  return {
    omega: 0,
    armatureCurrent: 0,
    backEmf: 0,
    torque: 0,
    angle: 0,
  };
}

/**
 * Computes the coupled Backward Euler electromechanical companion model for a brushed DC motor:
 *   Electrical: Va = Ra*Ia + La*(Ia - Ia_prev)/dt + Ke*omega
 *   Mechanical: J*(omega - omega_prev)/dt + B*omega = Kt*Ia - T_load
 *
 * Eliminating omega yields an exact Thévenin equivalent:
 *   Va = Req * Ia + Veq
 * which is unconditionally stable for any timestep dt > 0 and reduces smoothly to DC steady state.
 */
export function computeMotorCompanion(
  comp: DcMotorComponent,
  prev: DcMotorState,
  mode: SimulationMode,
  dt: number,
): MotorCompanion {
  const { ra, la, ke, kt, inertia, damping, loadTorque } = getDcMotorParams(comp);

  if (mode === 'dc' || dt <= 0) {
    const safeDamping = Math.max(damping, 1e-9);
    const req = ra + (ke * kt) / safeDamping;
    const veq = -(ke * loadTorque) / safeDamping;
    return {
      req,
      geq: 1 / req,
      veq,
      dMech: safeDamping,
      jOverDt: 0,
      ke,
      kt,
      loadTorque,
    };
  }

  const jOverDt = inertia / dt;
  const dMech = Math.max(jOverDt + damping, 1e-12);
  const laOverDt = la / dt;

  const req = ra + laOverDt + (ke * kt) / dMech;
  const veq = (ke * (jOverDt * prev.omega - loadTorque)) / dMech - laOverDt * prev.armatureCurrent;

  return {
    req,
    geq: 1 / req,
    veq,
    dMech,
    jOverDt,
    ke,
    kt,
    loadTorque,
  };
}

// --- Low-level MNA matrix stamping primitives ---

export function stampConductance(
  A: number[][],
  n1: number,
  n2: number,
  g: number,
): void {
  if (n1 >= 0) {
    A[n1][n1] += g;
  }
  if (n2 >= 0) {
    A[n2][n2] += g;
  }
  if (n1 >= 0 && n2 >= 0) {
    A[n1][n2] -= g;
    A[n2][n1] -= g;
  }
}

/**
 * Stamps an independent current source driving `current` Amps from `fromNode` -> `toNode`
 * (leaving `fromNode`, entering `toNode`).
 */
export function stampCurrentSource(
  b: number[],
  fromNode: number,
  toNode: number,
  current: number,
): void {
  if (fromNode >= 0) {
    b[fromNode] -= current;
  }
  if (toNode >= 0) {
    b[toNode] += current;
  }
}

/**
 * Stamps a voltage-controlled current source driving `gm * (V(ctrlPos) - V(ctrlNeg))`
 * leaving `outPos` and entering `outNeg`.
 */
export function stampVccs(
  A: number[][],
  outPos: number,
  outNeg: number,
  ctrlPos: number,
  ctrlNeg: number,
  gm: number,
): void {
  if (outPos >= 0 && ctrlPos >= 0) {
    A[outPos][ctrlPos] += gm;
  }
  if (outPos >= 0 && ctrlNeg >= 0) {
    A[outPos][ctrlNeg] -= gm;
  }
  if (outNeg >= 0 && ctrlPos >= 0) {
    A[outNeg][ctrlPos] -= gm;
  }
  if (outNeg >= 0 && ctrlNeg >= 0) {
    A[outNeg][ctrlNeg] += gm;
  }
}

/**
 * Stamps an independent voltage source `v(pos) - v(neg) = voltage`.
 * Auxiliary variable `auxIdx` represents current leaving node `pos` into the source
 * (entering `pos` of source, leaving `neg` of source).
 */
export function stampVoltageSource(
  A: number[][],
  b: number[],
  pos: number,
  neg: number,
  auxIdx: number,
  voltage: number,
): void {
  if (pos >= 0) {
    A[pos][auxIdx] += 1;
    A[auxIdx][pos] += 1;
  }
  if (neg >= 0) {
    A[neg][auxIdx] -= 1;
    A[auxIdx][neg] -= 1;
  }
  b[auxIdx] += voltage;
}

/**
 * Stamps an ideal inductor in DC steady state: `v(a) - v(b) - R_dc * I_L = 0`.
 */
export function stampInductorDc(
  A: number[][],
  a: number,
  bNode: number,
  auxIdx: number,
): void {
  if (a >= 0) {
    A[a][auxIdx] += 1;
    A[auxIdx][a] += 1;
  }
  if (bNode >= 0) {
    A[bNode][auxIdx] -= 1;
    A[auxIdx][bNode] -= 1;
  }
  A[auxIdx][auxIdx] -= INDUCTOR_DC_RESISTANCE;
}

/**
 * Stamps a rail-clamped Op-Amp with auxiliary output current variable `auxIdx`.
 */
export function stampOpAmp(
  A: number[][],
  b: number[],
  nonInv: number,
  inv: number,
  out: number,
  auxIdx: number,
  region: OpAmpRegion,
  openLoopGain: number,
  vSatPos: number,
  vSatNeg: number,
): void {
  if (out >= 0) {
    A[out][auxIdx] += 1;
    A[auxIdx][out] += 1;
  }
  if (region === 'linear') {
    if (nonInv >= 0) {
      A[auxIdx][nonInv] -= openLoopGain;
    }
    if (inv >= 0) {
      A[auxIdx][inv] += openLoopGain;
    }
  } else if (region === 'sat_pos') {
    b[auxIdx] += vSatPos;
  } else {
    b[auxIdx] += vSatNeg;
  }
}

/**
 * Stamps an ideal transformer obeying:
 *   Vs = n * Vp   =>  (v_s1 - v_s2) - n * (v_p1 - v_p2) = 0
 *   Ip = -n * Is
 * where auxiliary variable `auxIdx` is secondary current `Is` entering `s1`.
 */
export function stampTransformer(
  A: number[][],
  p1: number,
  p2: number,
  s1: number,
  s2: number,
  auxIdx: number,
  turnsRatio: number,
): void {
  const n = turnsRatio;
  if (p1 >= 0) {
    A[p1][auxIdx] -= n;
    A[auxIdx][p1] -= n;
  }
  if (p2 >= 0) {
    A[p2][auxIdx] += n;
    A[auxIdx][p2] += n;
  }
  if (s1 >= 0) {
    A[s1][auxIdx] += 1;
    A[auxIdx][s1] += 1;
  }
  if (s2 >= 0) {
    A[s2][auxIdx] -= 1;
    A[auxIdx][s2] -= 1;
  }
}

/**
 * Stamps a single circuit component into the MNA system (A, b).
 */
export function stampComponent(
  comp: CircuitComponent,
  ctx: StampContext,
): void {
  const { A, b, mode, time, dt, getNodeIndex, getAuxIndex, state } = ctx;
  const sourceScale = ctx.sourceScale ?? 1;

  switch (comp.type) {
    case 'ground':
      return;

    case 'dc_source': {
      const pos = getNodeIndex(comp.terminals.pos);
      const neg = getNodeIndex(comp.terminals.neg);
      const aux = getAuxIndex(comp.id);
      stampVoltageSource(A, b, pos, neg, aux, evaluateDcSource(comp) * sourceScale);
      return;
    }

    case 'ac_source': {
      const pos = getNodeIndex(comp.terminals.pos);
      const neg = getNodeIndex(comp.terminals.neg);
      const aux = getAuxIndex(comp.id);
      stampVoltageSource(
        A,
        b,
        pos,
        neg,
        aux,
        evaluateAcSource(comp, time, mode) * sourceScale,
      );
      return;
    }

    case 'resistor': {
      const { resistance } = getResistorParams(comp);
      const a = getNodeIndex(comp.terminals.a);
      const bNode = getNodeIndex(comp.terminals.b);
      stampConductance(A, a, bNode, 1 / resistance);
      return;
    }

    case 'potentiometer': {
      const { r1, r2 } = getPotentiometerParams(comp);
      const a = getNodeIndex(comp.terminals.a);
      const wiper = getNodeIndex(comp.terminals.wiper);
      const bNode = getNodeIndex(comp.terminals.b);
      stampConductance(A, a, wiper, 1 / r1);
      stampConductance(A, wiper, bNode, 1 / r2);
      return;
    }

    case 'capacitor': {
      if (mode === 'dc' || dt <= 0) {
        // Open circuit in DC operating point (Gmin provides stability).
        return;
      }
      const c = Math.max(comp.capacitance, 0);
      if (c === 0) return;
      const geq = c / dt;
      const vPrev = state.capacitorVoltages[comp.id] ?? comp.initialVoltage ?? 0;
      const ieq = geq * vPrev;
      const a = getNodeIndex(comp.terminals.a);
      const bNode = getNodeIndex(comp.terminals.b);
      stampConductance(A, a, bNode, geq);
      // Ieq enters a and leaves b (from b -> a)
      stampCurrentSource(b, bNode, a, ieq);
      return;
    }

    case 'inductor': {
      const a = getNodeIndex(comp.terminals.a);
      const bNode = getNodeIndex(comp.terminals.b);
      if (mode === 'dc' || dt <= 0) {
        const aux = getAuxIndex(comp.id);
        stampInductorDc(A, a, bNode, aux);
        return;
      }
      const l = Math.max(comp.inductance, 1e-12);
      const geq = dt / l;
      const iPrev = state.inductorCurrents[comp.id] ?? comp.initialCurrent ?? 0;
      stampConductance(A, a, bNode, geq);
      // iPrev leaves a and enters b (from a -> b)
      stampCurrentSource(b, a, bNode, iPrev);
      return;
    }

    case 'diode':
    case 'led': {
      const { vf, ron, roff } = getDiodeParams(comp);
      const conducting = state.diodeStates[comp.id] ?? false;
      const anode = getNodeIndex(comp.terminals.anode);
      const cathode = getNodeIndex(comp.terminals.cathode);
      const gOff = 1 / roff;

      if (conducting) {
        const gOn = 1 / ron;
        // Continuous piecewise-linear I-V: I(vd) = gOff*Vf + gOn*(vd - Vf)
        const ieq = (gOn - gOff) * vf;
        stampConductance(A, anode, cathode, gOn);
        stampCurrentSource(b, cathode, anode, ieq);
      } else {
        stampConductance(A, anode, cathode, gOff);
      }
      return;
    }

    case 'zener': {
      const { vf, vz, ron, rz, roff } = getZenerParams(comp);
      const zState: ZenerState = state.zenerStates[comp.id] ?? 'blocking';
      const anode = getNodeIndex(comp.terminals.anode);
      const cathode = getNodeIndex(comp.terminals.cathode);
      const gOff = 1 / roff;

      if (zState === 'forward') {
        const gOn = 1 / ron;
        const ieq = (gOn - gOff) * vf;
        stampConductance(A, anode, cathode, gOn);
        stampCurrentSource(b, cathode, anode, ieq);
      } else if (zState === 'breakdown') {
        const gZ = 1 / rz;
        // Continuous reverse breakdown I(vd) = -gOff*Vz + gZ*(vd + Vz)
        const ieq = (gZ - gOff) * vz;
        stampConductance(A, anode, cathode, gZ);
        stampCurrentSource(b, anode, cathode, ieq);
      } else {
        stampConductance(A, anode, cathode, gOff);
      }
      return;
    }

    case 'switch': {
      const { ron, roff } = getSwitchParams(comp);
      const a = getNodeIndex(comp.terminals.a);
      const bNode = getNodeIndex(comp.terminals.b);
      const g = comp.closed ? 1 / ron : 1 / roff;
      stampConductance(A, a, bNode, g);
      return;
    }

    case 'opamp': {
      const { openLoopGain, vSatPos, vSatNeg } = getOpAmpParams(comp);
      const nonInv = getNodeIndex(comp.terminals.nonInverting);
      const inv = getNodeIndex(comp.terminals.inverting);
      const out = getNodeIndex(comp.terminals.out);
      const aux = getAuxIndex(comp.id);
      const region = state.opAmpRegions[comp.id] ?? 'linear';
      stampOpAmp(A, b, nonInv, inv, out, aux, region, openLoopGain, vSatPos, vSatNeg);
      return;
    }

    case 'transformer': {
      const p1 = getNodeIndex(comp.terminals.p1);
      const p2 = getNodeIndex(comp.terminals.p2);
      const s1 = getNodeIndex(comp.terminals.s1);
      const s2 = getNodeIndex(comp.terminals.s2);
      const aux = getAuxIndex(comp.id);
      stampTransformer(A, p1, p2, s1, s2, aux, comp.turnsRatio);
      return;
    }

    case 'relay': {
      const { coilResistance, contactRon, contactRoff } = getRelayParams(comp);
      const coilA = getNodeIndex(comp.terminals.coilA);
      const coilB = getNodeIndex(comp.terminals.coilB);
      const common = getNodeIndex(comp.terminals.common);
      const nc = getNodeIndex(comp.terminals.nc);
      const no = getNodeIndex(comp.terminals.no);
      const energized = state.relayStates[comp.id] ?? false;

      stampConductance(A, coilA, coilB, 1 / coilResistance);
      if (energized) {
        stampConductance(A, common, no, 1 / contactRon);
        stampConductance(A, common, nc, 1 / contactRoff);
      } else {
        stampConductance(A, common, nc, 1 / contactRon);
        stampConductance(A, common, no, 1 / contactRoff);
      }
      return;
    }

    case 'dc_motor': {
      const pos = getNodeIndex(comp.terminals.pos);
      const neg = getNodeIndex(comp.terminals.neg);
      const prev = state.motorStates[comp.id] ?? createInitialMotorState();
      const companion = computeMotorCompanion(comp, prev, mode, dt);
      // Ia = geq * (vPos - vNeg) - geq * veq
      stampConductance(A, pos, neg, companion.geq);
      stampCurrentSource(b, neg, pos, companion.geq * companion.veq);
      return;
    }

    case 'npn_bjt': {
      const nodeC = getNodeIndex(comp.terminals.collector);
      const nodeB = getNodeIndex(comp.terminals.base);
      const nodeE = getNodeIndex(comp.terminals.emitter);
      const { vbe, vbc } = state.bjtStates[comp.id] ?? { vbe: 0, vbc: 0 };
      const m = evaluateNpnBjt(comp, vbe, vbc);
      stampConductance(A, nodeB, nodeE, m.gpi);
      stampConductance(A, nodeB, nodeC, m.gmu);
      stampConductance(A, nodeC, nodeE, m.go);
      stampVccs(A, nodeC, nodeE, nodeB, nodeE, m.gm);
      stampCurrentSource(b, nodeB, nodeE, m.iBeq);
      stampCurrentSource(b, nodeC, nodeE, m.iCeq);
      return;
    }

    case 'nmos': {
      const nodeD = getNodeIndex(comp.terminals.drain);
      const nodeG = getNodeIndex(comp.terminals.gate);
      const nodeS = getNodeIndex(comp.terminals.source);
      const { vgs, vds } = state.mosfetStates[comp.id] ?? { vgs: 0, vds: 0 };
      const m = evaluateNmos(comp, vgs, vds);
      const gmin = TRANSISTOR_JUNCTION_GMIN;
      stampConductance(A, nodeG, nodeS, gmin);
      stampConductance(A, nodeG, nodeD, gmin);
      stampConductance(A, nodeD, nodeS, m.gds + gmin);
      stampVccs(A, nodeD, nodeS, nodeG, nodeS, m.gm);
      stampCurrentSource(b, nodeD, nodeS, m.iDeq);
      return;
    }
  }
}

/**
 * Evaluates piecewise-linear state transitions for diodes, LEDs, op-amps, and relays,
 * and Newton-Raphson junction updates (with SPICE pnjlim/fetlim limiting) for BJTs and MOSFETs.
 * Returns `true` if any nonlinear state changed and another Newton iteration is required.
 */
export function updateNonlinearStates(
  components: readonly CircuitComponent[],
  workingState: SimulationState,
  stepStartRelayStates: Readonly<Record<string, boolean>>,
  relaySwitchedThisStep: Set<string>,
  getVoltage: (nodeId: string) => number,
  dampingFactor = 1,
): boolean {
  let changed = false;

  for (const comp of components) {
    if (comp.type === 'diode' || comp.type === 'led') {
      const { vf, ron, roff } = getDiodeParams(comp);
      const vd = getVoltage(comp.terminals.anode) - getVoltage(comp.terminals.cathode);
      const wasConducting = workingState.diodeStates[comp.id] ?? false;
      const gOn = 1 / ron;
      const gOff = 1 / roff;

      if (!wasConducting && vd > vf + 1e-9) {
        workingState.diodeStates[comp.id] = true;
        changed = true;
      } else if (wasConducting) {
        const current = gOn * (vd - vf) + gOff * vf;
        if (vd < vf - 1e-9 || current < 0) {
          workingState.diodeStates[comp.id] = false;
          changed = true;
        }
      }
    } else if (comp.type === 'zener') {
      const { vf, vz, ron, rz, roff } = getZenerParams(comp);
      const vd = getVoltage(comp.terminals.anode) - getVoltage(comp.terminals.cathode);
      const prevState: ZenerState = workingState.zenerStates[comp.id] ?? 'blocking';
      const gOn = 1 / ron;
      const gZ = 1 / rz;
      const gOff = 1 / roff;

      let nextState: ZenerState = prevState;
      if (prevState === 'blocking') {
        if (vd > vf + 1e-9) {
          nextState = 'forward';
        } else if (vd < -vz - 1e-9) {
          nextState = 'breakdown';
        }
      } else if (prevState === 'forward') {
        const current = gOn * (vd - vf) + gOff * vf;
        if (vd < -vz - 1e-9) {
          nextState = 'breakdown';
        } else if (vd < vf - 1e-9 || current < 0) {
          nextState = 'blocking';
        }
      } else if (prevState === 'breakdown') {
        const current = gZ * (vd + vz) - gOff * vz;
        if (vd > vf + 1e-9) {
          nextState = 'forward';
        } else if (vd > -vz + 1e-9 || current > 0) {
          nextState = 'blocking';
        }
      }

      if (nextState !== prevState) {
        workingState.zenerStates[comp.id] = nextState;
        changed = true;
      }
    } else if (comp.type === 'opamp') {
      const { openLoopGain, vSatPos, vSatNeg } = getOpAmpParams(comp);
      const vPlus = getVoltage(comp.terminals.nonInverting);
      const vMinus = getVoltage(comp.terminals.inverting);
      const vOut = getVoltage(comp.terminals.out);
      const prevRegion = workingState.opAmpRegions[comp.id] ?? 'linear';
      const vIdeal = openLoopGain * (vPlus - vMinus);

      let nextRegion: OpAmpRegion = prevRegion;
      if (prevRegion === 'linear') {
        if (vOut > vSatPos + 1e-9) {
          nextRegion = 'sat_pos';
        } else if (vOut < vSatNeg - 1e-9) {
          nextRegion = 'sat_neg';
        }
      } else if (prevRegion === 'sat_pos') {
        if (vIdeal < vSatPos - 1e-9) {
          nextRegion = 'linear';
        }
      } else if (prevRegion === 'sat_neg') {
        if (vIdeal > vSatNeg + 1e-9) {
          nextRegion = 'linear';
        }
      }

      if (nextRegion !== prevRegion) {
        workingState.opAmpRegions[comp.id] = nextRegion;
        changed = true;
      }
    } else if (comp.type === 'relay') {
      const { coilResistance, pullInCurrent, dropOutCurrent } = getRelayParams(comp);
      const vCoil = getVoltage(comp.terminals.coilA) - getVoltage(comp.terminals.coilB);
      const absICoil = Math.abs(vCoil / coilResistance);
      const baseEnergized = stepStartRelayStates[comp.id] ?? false;
      const currEnergized = workingState.relayStates[comp.id] ?? baseEnergized;

      let targetEnergized = currEnergized;
      if (!baseEnergized && absICoil >= pullInCurrent) {
        targetEnergized = true;
      } else if (baseEnergized && absICoil <= dropOutCurrent) {
        targetEnergized = false;
      }

      // Allow at most one contact toggle per timestep to avoid algebraic buzzer chatter.
      if (targetEnergized !== currEnergized && !relaySwitchedThisStep.has(comp.id)) {
        workingState.relayStates[comp.id] = targetEnergized;
        relaySwitchedThisStep.add(comp.id);
        changed = true;
      }
    } else if (comp.type === 'npn_bjt') {
      const { is, vt } = getNpnBjtParams(comp);
      const vcrit = computeBjtVcrit(vt, is);
      const vC = getVoltage(comp.terminals.collector);
      const vB = getVoltage(comp.terminals.base);
      const vE = getVoltage(comp.terminals.emitter);
      const vbeRaw = vB - vE;
      const vbcRaw = vB - vC;

      const prev = workingState.bjtStates[comp.id] ?? { vbe: 0, vbc: 0 };
      const prevEval = evaluateNpnBjt(comp, prev.vbe, prev.vbc);
      const rawEval = evaluateNpnBjt(comp, vbeRaw, vbcRaw);

      const ibLin = prevEval.gpi * vbeRaw + prevEval.gmu * vbcRaw + prevEval.iBeq;
      const icLin =
        prevEval.gm * vbeRaw +
        prevEval.go * (vbeRaw - vbcRaw) -
        prevEval.gmu * vbcRaw +
        prevEval.iCeq;

      const isConverged =
        Math.abs(vbeRaw - prev.vbe) <= 1e-6 &&
        Math.abs(vbcRaw - prev.vbc) <= 1e-6 &&
        Math.abs(rawEval.ic - icLin) <= 1e-4 * Math.abs(rawEval.ic) + 1e-11 &&
        Math.abs(rawEval.ib - ibLin) <= 1e-4 * Math.abs(rawEval.ib) + 1e-11;

      if (isConverged) {
        workingState.bjtStates[comp.id] = { vbe: vbeRaw, vbc: vbcRaw };
      } else {
        const vbeLim = pnjlim(vbeRaw, prev.vbe, vt, vcrit);
        const vbcLim = pnjlim(vbcRaw, prev.vbc, vt, vcrit);
        const vbeNext = prev.vbe + dampingFactor * (vbeLim - prev.vbe);
        const vbcNext = prev.vbc + dampingFactor * (vbcLim - prev.vbc);
        workingState.bjtStates[comp.id] = { vbe: vbeNext, vbc: vbcNext };
        changed = true;
      }
    } else if (comp.type === 'nmos') {
      const { vth } = getNmosParams(comp);
      const vD = getVoltage(comp.terminals.drain);
      const vG = getVoltage(comp.terminals.gate);
      const vS = getVoltage(comp.terminals.source);
      const vgsRaw = vG - vS;
      const vdsRaw = vD - vS;

      const prev = workingState.mosfetStates[comp.id] ?? { vgs: 0, vds: 0 };
      const prevEval = evaluateNmos(comp, prev.vgs, prev.vds);
      const rawEval = evaluateNmos(comp, vgsRaw, vdsRaw);

      const idLin = prevEval.gm * vgsRaw + prevEval.gds * vdsRaw + prevEval.iDeq;
      const isConverged =
        Math.abs(vgsRaw - prev.vgs) <= 1e-6 &&
        Math.abs(vdsRaw - prev.vds) <= 1e-6 &&
        Math.abs(rawEval.idChannel - idLin) <=
          1e-4 * Math.abs(rawEval.idChannel) + 1e-11;

      if (isConverged) {
        workingState.mosfetStates[comp.id] = { vgs: vgsRaw, vds: vdsRaw };
      } else {
        const lim = limitMosfetVoltages(vgsRaw, vdsRaw, prev.vgs, prev.vds, vth);
        const vgsNext = prev.vgs + dampingFactor * (lim.vgs - prev.vgs);
        const vdsNext = prev.vds + dampingFactor * (lim.vds - prev.vds);
        workingState.mosfetStates[comp.id] = { vgs: vgsNext, vds: vdsNext };
        changed = true;
      }
    }
  }

  return changed;
}

/**
 * Extracts component readouts and advances dynamic storage states (C, L, DC Motor)
 * after the linear/nonlinear MNA solve has converged.
 */
export function extractComponentReadoutsAndAdvanceState(
  components: readonly CircuitComponent[],
  prevState: SimulationState,
  workingState: SimulationState,
  mode: SimulationMode,
  dt: number,
  getVoltage: (nodeId: string) => number,
  getAuxValue: (componentId: string) => number,
): Record<string, ComponentReadout> {
  const readouts: Record<string, ComponentReadout> = {};

  for (const comp of components) {
    const label = getComponentLabel(comp);

    switch (comp.type) {
      case 'ground': {
        readouts[comp.id] = {
          componentId: comp.id,
          type: comp.type,
          label,
          voltageDrop: 0,
          current: 0,
          power: 0,
        };
        break;
      }

      case 'dc_source':
      case 'ac_source': {
        const vDrop = getVoltage(comp.terminals.pos) - getVoltage(comp.terminals.neg);
        // MNA aux variable enters `pos`; delivered current out of `pos` is -aux.
        const currentDelivered = -getAuxValue(comp.id);
        readouts[comp.id] = {
          componentId: comp.id,
          type: comp.type,
          label,
          voltageDrop: vDrop,
          current: currentDelivered,
          power: vDrop * currentDelivered,
        };
        break;
      }

      case 'resistor': {
        const { resistance, ratedPower } = getResistorParams(comp);
        const vDrop = getVoltage(comp.terminals.a) - getVoltage(comp.terminals.b);
        const current = vDrop / resistance;
        const power = Math.abs(vDrop * current);
        readouts[comp.id] = {
          componentId: comp.id,
          type: comp.type,
          label,
          voltageDrop: vDrop,
          current,
          power,
          ratedPower,
          overheated: power > ratedPower,
        };
        break;
      }

      case 'potentiometer': {
        const { position, r1, r2, ratedPower } = getPotentiometerParams(comp);
        const vA = getVoltage(comp.terminals.a);
        const vW = getVoltage(comp.terminals.wiper);
        const vB = getVoltage(comp.terminals.b);
        const v1 = vA - vW;
        const v2 = vW - vB;
        const i1 = v1 / r1;
        const i2 = v2 / r2;
        const power = Math.abs(v1 * i1) + Math.abs(v2 * i2);
        readouts[comp.id] = {
          componentId: comp.id,
          type: comp.type,
          label,
          voltageDrop: vA - vB,
          current: i1,
          power,
          ratedPower,
          overheated: power > ratedPower,
          wiperPosition: position,
          wiperVoltage: vW,
          r1,
          r2,
        };
        break;
      }

      case 'capacitor': {
        const vDrop = getVoltage(comp.terminals.a) - getVoltage(comp.terminals.b);
        const vPrev = prevState.capacitorVoltages[comp.id] ?? comp.initialVoltage ?? 0;
        const current =
          mode === 'transient' && dt > 0
            ? (Math.max(comp.capacitance, 0) / dt) * (vDrop - vPrev)
            : 0;
        workingState.capacitorVoltages[comp.id] = vDrop;
        readouts[comp.id] = {
          componentId: comp.id,
          type: comp.type,
          label,
          voltageDrop: vDrop,
          current,
          power: vDrop * current,
        };
        break;
      }

      case 'inductor': {
        const vDrop = getVoltage(comp.terminals.a) - getVoltage(comp.terminals.b);
        const iPrev = prevState.inductorCurrents[comp.id] ?? comp.initialCurrent ?? 0;
        let current = 0;
        if (mode === 'dc' || dt <= 0) {
          current = getAuxValue(comp.id);
        } else {
          const l = Math.max(comp.inductance, 1e-12);
          current = (dt / l) * vDrop + iPrev;
        }
        workingState.inductorCurrents[comp.id] = current;
        readouts[comp.id] = {
          componentId: comp.id,
          type: comp.type,
          label,
          voltageDrop: vDrop,
          current,
          power: vDrop * current,
        };
        break;
      }

      case 'diode':
      case 'led': {
        const { vf, ron, roff, maxCurrent } = getDiodeParams(comp);
        const conducting = workingState.diodeStates[comp.id] ?? false;
        const vDrop = getVoltage(comp.terminals.anode) - getVoltage(comp.terminals.cathode);
        const gOff = 1 / roff;
        const current = conducting
          ? (1 / ron) * (vDrop - vf) + gOff * vf
          : gOff * vDrop;
        const burnedOut =
          comp.type === 'led' && maxCurrent !== undefined && current > maxCurrent;
        readouts[comp.id] = {
          componentId: comp.id,
          type: comp.type,
          label,
          voltageDrop: vDrop,
          current,
          power: Math.abs(vDrop * current),
          conducting,
          burnedOut: comp.type === 'led' ? burnedOut : undefined,
        };
        break;
      }

      case 'zener': {
        const { vf, vz, ron, rz, roff } = getZenerParams(comp);
        const zState: ZenerState = workingState.zenerStates[comp.id] ?? 'blocking';
        const vDrop = getVoltage(comp.terminals.anode) - getVoltage(comp.terminals.cathode);
        const gOff = 1 / roff;
        let current = gOff * vDrop;
        if (zState === 'forward') {
          current = (1 / ron) * (vDrop - vf) + gOff * vf;
        } else if (zState === 'breakdown') {
          current = (1 / rz) * (vDrop + vz) - gOff * vz;
        }
        readouts[comp.id] = {
          componentId: comp.id,
          type: comp.type,
          label,
          voltageDrop: vDrop,
          current,
          power: Math.abs(vDrop * current),
          conducting: zState !== 'blocking',
          zenerState: zState,
          breakdownVoltage: vz,
        };
        break;
      }

      case 'switch': {
        const { ron, roff } = getSwitchParams(comp);
        const vDrop = getVoltage(comp.terminals.a) - getVoltage(comp.terminals.b);
        const current = vDrop / (comp.closed ? ron : roff);
        readouts[comp.id] = {
          componentId: comp.id,
          type: comp.type,
          label,
          voltageDrop: vDrop,
          current,
          power: Math.abs(vDrop * current),
          conducting: comp.closed,
        };
        break;
      }

      case 'opamp': {
        const vOut = getVoltage(comp.terminals.out);
        const region = workingState.opAmpRegions[comp.id] ?? 'linear';
        // MNA aux variable enters `out`; delivered output current is -aux.
        const currentOut = -getAuxValue(comp.id);
        const clipping = region === 'sat_pos' || region === 'sat_neg';
        readouts[comp.id] = {
          componentId: comp.id,
          type: comp.type,
          label,
          voltageDrop: vOut,
          current: currentOut,
          power: Math.abs(vOut * currentOut),
          opAmpRegion: region,
          clipping,
        };
        break;
      }

      case 'transformer': {
        const vp = getVoltage(comp.terminals.p1) - getVoltage(comp.terminals.p2);
        const vs = getVoltage(comp.terminals.s1) - getVoltage(comp.terminals.s2);
        const isEntering = getAuxValue(comp.id);
        const ipEntering = -comp.turnsRatio * isEntering;
        readouts[comp.id] = {
          componentId: comp.id,
          type: comp.type,
          label,
          voltageDrop: vp,
          current: ipEntering,
          power: Math.abs(vp * ipEntering),
          primaryVoltage: vp,
          secondaryVoltage: vs,
          primaryCurrent: ipEntering,
          secondaryCurrent: isEntering,
        };
        break;
      }

      case 'relay': {
        const { coilResistance } = getRelayParams(comp);
        const vCoil = getVoltage(comp.terminals.coilA) - getVoltage(comp.terminals.coilB);
        const coilCurrent = vCoil / coilResistance;
        const energized = workingState.relayStates[comp.id] ?? false;
        readouts[comp.id] = {
          componentId: comp.id,
          type: comp.type,
          label,
          voltageDrop: vCoil,
          current: coilCurrent,
          power: Math.abs(vCoil * coilCurrent),
          coilCurrent,
          energized,
          activeContact: energized ? 'NO' : 'NC',
        };
        break;
      }

      case 'dc_motor': {
        const prevMotor = prevState.motorStates[comp.id] ?? createInitialMotorState();
        const companion = computeMotorCompanion(comp, prevMotor, mode, dt);
        const vArm = getVoltage(comp.terminals.pos) - getVoltage(comp.terminals.neg);
        const ia = companion.geq * (vArm - companion.veq);
        const omega =
          (companion.jOverDt * prevMotor.omega +
            companion.kt * ia -
            companion.loadTorque) /
          companion.dMech;
        const backEmf = companion.ke * omega;
        const torque = companion.kt * ia;
        const angle =
          mode === 'transient' && dt > 0
            ? prevMotor.angle + omega * dt
            : prevMotor.angle;

        workingState.motorStates[comp.id] = {
          omega,
          armatureCurrent: ia,
          backEmf,
          torque,
          angle,
        };

        readouts[comp.id] = {
          componentId: comp.id,
          type: comp.type,
          label,
          voltageDrop: vArm,
          current: ia,
          power: Math.abs(vArm * ia),
          omega,
          rpm: (omega * 60) / (2 * Math.PI),
          backEmf,
          torque,
          angle,
        };
        break;
      }

      case 'npn_bjt': {
        const { maxPower } = getNpnBjtParams(comp);
        const vC = getVoltage(comp.terminals.collector);
        const vB = getVoltage(comp.terminals.base);
        const vE = getVoltage(comp.terminals.emitter);
        const vbe = vB - vE;
        const vbc = vB - vC;
        const vce = vC - vE;
        const m = evaluateNpnBjt(comp, vbe, vbc);
        workingState.bjtStates[comp.id] = { vbe, vbc };
        const power = Math.max(0, vce * m.ic + vbe * m.ib);
        readouts[comp.id] = {
          componentId: comp.id,
          type: comp.type,
          label,
          voltageDrop: vce,
          current: m.ic,
          power,
          ratedPower: maxPower,
          overheated: power > maxPower,
          conducting: m.region !== 'cutoff',
          bjtRegion: m.region,
          vbe,
          vbc,
          vce,
          ib: m.ib,
          ic: m.ic,
          ie: m.ie,
          gm: m.gm,
          gpi: m.gpi,
          go: m.go,
          gmu: m.gmu,
        };
        break;
      }

      case 'nmos': {
        const { maxPower } = getNmosParams(comp);
        const vD = getVoltage(comp.terminals.drain);
        const vG = getVoltage(comp.terminals.gate);
        const vS = getVoltage(comp.terminals.source);
        const vgs = vG - vS;
        const vds = vD - vS;
        const m = evaluateNmos(comp, vgs, vds);
        workingState.mosfetStates[comp.id] = { vgs, vds };
        const power = Math.max(0, vds * m.id);
        readouts[comp.id] = {
          componentId: comp.id,
          type: comp.type,
          label,
          voltageDrop: vds,
          current: m.id,
          power,
          ratedPower: maxPower,
          overheated: power > maxPower,
          conducting: m.region !== 'cutoff',
          mosfetRegion: m.region,
          vgs,
          vds,
          id: m.id,
          gm: m.gm,
          gds: m.gds,
        };
        break;
      }
    }
  }

  return readouts;
}
