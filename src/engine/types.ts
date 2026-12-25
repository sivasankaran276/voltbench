export type ComponentType =
  | 'ground'
  | 'dc_source'
  | 'ac_source'
  | 'resistor'
  | 'potentiometer'
  | 'capacitor'
  | 'inductor'
  | 'diode'
  | 'zener'
  | 'led'
  | 'switch'
  | 'opamp'
  | 'transformer'
  | 'relay'
  | 'dc_motor'
  | 'npn_bjt'
  | 'nmos';

export type AcWaveform = 'sine' | 'square' | 'triangle';

export type OpAmpRegion = 'linear' | 'sat_pos' | 'sat_neg';

export type ZenerState = 'blocking' | 'forward' | 'breakdown';

export type BjtRegion = 'cutoff' | 'active' | 'saturation' | 'reverse_active';

export type MosfetRegion = 'cutoff' | 'triode' | 'saturation';

export interface BjtJunctionState {
  vbe: number;
  vbc: number;
}

export interface MosfetTerminalState {
  vgs: number;
  vds: number;
}

export type SimulationMode = 'dc' | 'transient';

export interface BaseComponent {
  id: string;
  type: ComponentType;
  label?: string;
}

export interface GroundComponent extends BaseComponent {
  type: 'ground';
  terminals: {
    gnd: string;
  };
}

export interface DcSourceComponent extends BaseComponent {
  type: 'dc_source';
  terminals: {
    pos: string;
    neg: string;
  };
  /** Output voltage in Volts (V). */
  voltage: number;
  /** Optional current limit in Amps (A) for bench supply modeling. */
  currentLimit?: number;
  /** Output enable toggle (default: true). When false, outputs 0 V. */
  enabled?: boolean;
}

export interface AcSourceComponent extends BaseComponent {
  type: 'ac_source';
  terminals: {
    pos: string;
    neg: string;
  };
  waveform: AcWaveform;
  /** Peak amplitude in Volts (V). Peak-to-peak is 2 * amplitude. */
  amplitude: number;
  /** Frequency in Hertz (Hz). */
  frequency: number;
  /** Optional DC offset in Volts (V), default 0. */
  dcOffset?: number;
  /** Optional initial phase in radians, default 0. */
  phase?: number;
  /** Output enable toggle (default: true). When false, outputs 0 V. */
  enabled?: boolean;
}

export interface ResistorComponent extends BaseComponent {
  type: 'resistor';
  terminals: {
    a: string;
    b: string;
  };
  /** Resistance in Ohms. */
  resistance: number;
  /** Rated maximum power dissipation in Watts (default: 0.25 W). */
  ratedPower?: number;
}

export interface PotentiometerComponent extends BaseComponent {
  type: 'potentiometer';
  terminals: {
    a: string;
    wiper: string;
    b: string;
  };
  /** Total end-to-end resistance between a and b in Ohms. */
  resistance: number;
  /** Live wiper position from 0.0 (at terminal a) to 1.0 (at terminal b). */
  position: number;
  /** Rated maximum power dissipation in Watts (default: 0.5 W). */
  ratedPower?: number;
}

export interface CapacitorComponent extends BaseComponent {
  type: 'capacitor';
  terminals: {
    a: string;
    b: string;
  };
  /** Capacitance in Farads (F). */
  capacitance: number;
  /** Optional initial voltage across (a - b) in Volts (default: 0 V). */
  initialVoltage?: number;
}

export interface InductorComponent extends BaseComponent {
  type: 'inductor';
  terminals: {
    a: string;
    b: string;
  };
  /** Inductance in Henries (H). */
  inductance: number;
  /** Optional initial current from a -> b in Amps (default: 0 A). */
  initialCurrent?: number;
}

export interface DiodeComponent extends BaseComponent {
  type: 'diode';
  terminals: {
    anode: string;
    cathode: string;
  };
  /** Forward voltage threshold in Volts (default: 0.7 V). */
  vf?: number;
  /** Conducting on-resistance in Ohms (default: 0.1 Ohm). */
  ron?: number;
  /** Blocking off-resistance in Ohms (default: 1e8 Ohm). */
  roff?: number;
}

export interface ZenerComponent extends BaseComponent {
  type: 'zener';
  terminals: {
    anode: string;
    cathode: string;
  };
  /** Forward voltage threshold in Volts (default: 0.7 V). */
  vf?: number;
  /** Reverse Zener breakdown voltage Vz in Volts (default: 5.1 V). */
  vz?: number;
  /** Forward conducting on-resistance in Ohms (default: 0.1 Ohm). */
  ron?: number;
  /** Reverse breakdown dynamic impedance Rz in Ohms (default: 0.1 Ohm). */
  rz?: number;
  /** Blocking off-resistance in Ohms (default: 1e12 Ohm). */
  roff?: number;
}

export interface LedComponent extends BaseComponent {
  type: 'led';
  terminals: {
    anode: string;
    cathode: string;
  };
  /** Forward voltage threshold in Volts (default: 2.0 V). */
  vf?: number;
  /** Maximum safe forward current in Amps (default: 0.02 A = 20 mA). */
  maxCurrent?: number;
  /** Optional display color (e.g. 'red', 'green', 'amber', 'cyan'). */
  color?: string;
  /** Conducting on-resistance in Ohms (default: 0.1 Ohm). */
  ron?: number;
  /** Blocking off-resistance in Ohms (default: 1e8 Ohm). */
  roff?: number;
}

export interface SwitchComponent extends BaseComponent {
  type: 'switch';
  terminals: {
    a: string;
    b: string;
  };
  /** Whether the SPST switch is closed (conducting). */
  closed: boolean;
  /** Closed contact resistance in Ohms (default: 1e-3 Ohm). */
  ron?: number;
  /** Open contact resistance in Ohms (default: 1e9 Ohm). */
  roff?: number;
}

export interface OpAmpComponent extends BaseComponent {
  type: 'opamp';
  terminals: {
    nonInverting: string;
    inverting: string;
    out: string;
  };
  /** Open-loop voltage gain Aol (default: 1e5). */
  openLoopGain?: number;
  /** Positive saturation rail Vsat+ in Volts (default: +12 V). */
  vSatPos?: number;
  /** Negative saturation rail Vsat- in Volts (default: -12 V). */
  vSatNeg?: number;
}

export interface TransformerComponent extends BaseComponent {
  type: 'transformer';
  terminals: {
    p1: string;
    p2: string;
    s1: string;
    s2: string;
  };
  /**
   * Turns ratio n = Ns / Np such that:
   *   Vs = n * Vp
   *   Ip = -n * Is
   * Example: a 2:1 step-down transformer has turnsRatio = 0.5.
   */
  turnsRatio: number;
}

export interface RelayComponent extends BaseComponent {
  type: 'relay';
  terminals: {
    coilA: string;
    coilB: string;
    common: string;
    nc: string;
    no: string;
  };
  /** Coil DC resistance in Ohms (default: 100 Ohm). */
  coilResistance?: number;
  /** Minimum coil current magnitude to energize relay in Amps (default: 0.03 A). */
  pullInCurrent?: number;
  /** Coil current magnitude below which relay de-energizes in Amps (default: 0.015 A). */
  dropOutCurrent?: number;
  /** Closed contact resistance in Ohms (default: 1e-2 Ohm). */
  contactRon?: number;
  /** Open contact resistance in Ohms (default: 1e9 Ohm). */
  contactRoff?: number;
}

export interface DcMotorComponent extends BaseComponent {
  type: 'dc_motor';
  terminals: {
    pos: string;
    neg: string;
  };
  /** Armature resistance Ra in Ohms (default: 2.0 Ohm). */
  ra?: number;
  /** Armature inductance La in Henries (default: 0.005 H). */
  la?: number;
  /** Back-EMF constant Ke in V/(rad/s) (default: 0.05). */
  ke?: number;
  /** Torque constant Kt in N*m/A (default: 0.05). */
  kt?: number;
  /** Rotor moment of inertia J in kg*m^2 (default: 1e-4). */
  inertia?: number;
  /** Viscous damping coefficient B in N*m*s/rad (default: 1e-4). */
  damping?: number;
  /** External mechanical load torque in N*m (default: 0). */
  loadTorque?: number;
}

export interface NpnBjtComponent extends BaseComponent {
  type: 'npn_bjt';
  terminals: {
    collector: string;
    base: string;
    emitter: string;
  };
  /** Forward common-emitter current gain beta_F (default: 100). */
  beta?: number;
  /** Reverse current gain beta_R (default: 1). */
  betaR?: number;
  /** Saturation current I_S in Amps (default: 1e-14 A). */
  is?: number;
  /** Thermal voltage V_T in Volts (default: 0.02585 V at 300 K). */
  vt?: number;
  /** Forward Early voltage V_A in Volts (default: 100 V). */
  vaf?: number;
  /** Maximum rated power dissipation in Watts (default: 0.625 W, TO-92 class). */
  maxPower?: number;
}

export interface NmosComponent extends BaseComponent {
  type: 'nmos';
  terminals: {
    drain: string;
    gate: string;
    source: string;
  };
  /** Threshold voltage V_TH in Volts (default: 2.0 V). */
  vth?: number;
  /** Transconductance parameter K_n = mu_n * C_ox * W/L in A/V^2 (default: 0.02 A/V^2). */
  kp?: number;
  /** Channel-length modulation parameter lambda in V^-1 (default: 0.02 V^-1). */
  lambda?: number;
  /** Maximum rated power dissipation in Watts (default: 1.0 W). */
  maxPower?: number;
}

export type CircuitComponent =
  | GroundComponent
  | DcSourceComponent
  | AcSourceComponent
  | ResistorComponent
  | PotentiometerComponent
  | CapacitorComponent
  | InductorComponent
  | DiodeComponent
  | ZenerComponent
  | LedComponent
  | SwitchComponent
  | OpAmpComponent
  | TransformerComponent
  | RelayComponent
  | DcMotorComponent
  | NpnBjtComponent
  | NmosComponent;

export interface CircuitNode {
  id: string;
  label?: string;
  isGround?: boolean;
}

export interface Wire {
  id: string;
  from: string;
  to: string;
  label?: string;
}

export interface Circuit {
  id?: string;
  name?: string;
  components: CircuitComponent[];
  nodes?: CircuitNode[];
  wires?: Wire[];
}

export interface DcMotorState {
  /** Angular velocity omega in rad/s. */
  omega: number;
  /** Armature current Ia in Amps. */
  armatureCurrent: number;
  /** Generated Back-EMF Eb = Ke * omega in Volts. */
  backEmf: number;
  /** Electromagnetic torque Kt * Ia in N*m. */
  torque: number;
  /** Cumulative rotor shaft angle in radians. */
  angle: number;
}

export interface SimulationState {
  /** Current simulation time in seconds. */
  time: number;
  /** Total transient timesteps taken. */
  stepCount: number;
  /** Previous capacitor voltages (v_a - v_b) keyed by component ID. */
  capacitorVoltages: Record<string, number>;
  /** Previous inductor currents (a -> b) keyed by component ID. */
  inductorCurrents: Record<string, number>;
  /** Piecewise-linear conduction states for diodes & LEDs keyed by component ID. */
  diodeStates: Record<string, boolean>;
  /** Piecewise-linear states for Zener diodes keyed by component ID. */
  zenerStates: Record<string, ZenerState>;
  /** Piecewise-linear operating regions for op-amps keyed by component ID. */
  opAmpRegions: Record<string, OpAmpRegion>;
  /** Energized states for SPDT relays keyed by component ID. */
  relayStates: Record<string, boolean>;
  /** Electromechanical states for brushed DC motors keyed by component ID. */
  motorStates: Record<string, DcMotorState>;
  /** Newton-Raphson junction voltages (V_BE, V_BC) for NPN BJTs keyed by component ID. */
  bjtStates: Record<string, BjtJunctionState>;
  /** Newton-Raphson terminal voltages (V_GS, V_DS) for N-MOSFETs keyed by component ID. */
  mosfetStates: Record<string, MosfetTerminalState>;
}

export type FaultType =
  | 'FLOATING_NODE'
  | 'SHORTED_VOLTAGE_SOURCE'
  | 'OVERHEAT'
  | 'LED_OVERCURRENT'
  | 'RAIL_CLIPPING'
  | 'SINGULAR_MATRIX';

export type FaultSeverity = 'warning' | 'error';

export interface Fault {
  type: FaultType;
  severity: FaultSeverity;
  message: string;
  componentId?: string;
  nodeId?: string;
  measuredValue?: number;
  threshold?: number;
}

export interface NodeReadout {
  nodeId: string;
  netId: string;
  voltage: number;
  isGround: boolean;
  label?: string;
}

export interface ComponentReadout {
  componentId: string;
  type: ComponentType;
  label: string;
  /** Voltage across the primary terminals in Volts. */
  voltageDrop: number;
  /**
   * Branch current in Amps:
   * - For voltage sources: current delivered out of `pos` terminal.
   * - For passive / nonlinear / motor components: current from first terminal to second.
   * - For op-amps: output current delivered out of `out` terminal.
   * - For transformers: primary current entering `p1`.
   * - For relays: coil current from `coilA` to `coilB`.
   */
  current: number;
  /** Power in Watts (dissipated for loads, delivered for sources). */
  power: number;
  conducting?: boolean;
  burnedOut?: boolean;
  overheated?: boolean;
  ratedPower?: number;
  opAmpRegion?: OpAmpRegion;
  clipping?: boolean;
  primaryVoltage?: number;
  secondaryVoltage?: number;
  primaryCurrent?: number;
  secondaryCurrent?: number;
  coilCurrent?: number;
  energized?: boolean;
  activeContact?: 'NC' | 'NO';
  omega?: number;
  rpm?: number;
  backEmf?: number;
  torque?: number;
  angle?: number;
  wiperPosition?: number;
  wiperVoltage?: number;
  r1?: number;
  r2?: number;
  zenerState?: ZenerState;
  breakdownVoltage?: number;
  bjtRegion?: BjtRegion;
  vbe?: number;
  vbc?: number;
  vce?: number;
  ib?: number;
  ic?: number;
  ie?: number;
  mosfetRegion?: MosfetRegion;
  vgs?: number;
  vds?: number;
  id?: number;
  gm?: number;
  gpi?: number;
  go?: number;
  gmu?: number;
  gds?: number;
}

export interface SimulationResult {
  mode: SimulationMode;
  time: number;
  dt: number;
  converged: boolean;
  iterations: number;
  /** Voltage at every node/terminal ID in the circuit (always finite, never NaN). */
  nodeVoltages: Record<string, number>;
  /** Detailed readouts per node ID. */
  nodes: Record<string, NodeReadout>;
  /** Detailed readouts per component ID. */
  components: Record<string, ComponentReadout>;
  /** Pre-solve and post-solve electrical/thermal faults. */
  faults: Fault[];
  /** 3-4 concise plain-English bullet points narrating this timestep. */
  explanation: string[];
  /** Updated simulation state to pass into subsequent transient steps. */
  state: SimulationState;
}

export interface SolverOptions {
  /** Shunt conductance to ground at every non-ground node (default: 1e-9 S). */
  gmin?: number;
  /** Maximum piecewise-linear Newton iterations per solve (default: 20). */
  maxIterations?: number;
  /** Minimum pivot magnitude before declaring a matrix singular (default: 1e-12). */
  pivotTolerance?: number;
}

/** Compiled electrical netlist with merged wires and integer node indices. */
export interface CompiledNetlist {
  /** Maps any original terminal/node ID to its canonical net ID. */
  nodeToNet: Map<string, string>;
  /** Maps canonical net ID to MNA matrix row/col index (-1 for ground). */
  netToIndex: Map<string, number>;
  /** Reverse map from MNA matrix index (0..nodeCount-1) to canonical net ID. */
  indexToNet: string[];
  /** All original node/terminal IDs belonging to each canonical net. */
  netMembers: Map<string, string[]>;
  /** Whether the circuit has at least one explicit ground reference. */
  hasGround: boolean;
  /** Number of non-ground electrical nodes. */
  nodeCount: number;
}
