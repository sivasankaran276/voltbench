import { describe, expect, it } from 'vitest';
import { screenToSvg } from '../../components/Stage2D/utils';
import { buildDiyBreadboardLayout } from '../../components/Stage3D/diyBenchAdapter';
import { runTransient, solveDC } from '../../engine';
import {
  addDiyWireToState,
  compileDiyCircuit,
  compileDiyNetlist,
  createDiyComponent,
  deleteDiyComponentFromState,
  deleteDiyWireFromState,
  getDiyComponentPins,
  getDiyStarterState,
  getPinWorldPosition,
  inferDiyAutoProbes,
  resolveDiyEndpointPoint,
  splitDiyWireAndConnectInState,
} from '../diyCircuits';
import type { DiyCircuitState, DiyPlacedComponent, DiyRotation } from '../diyCircuits';

function makeComp(
  id: string,
  type: DiyPlacedComponent['type'],
  x: number,
  y: number,
  rotation: DiyRotation,
): DiyPlacedComponent {
  return { id, type, x, y, rotation, params: {} };
}

describe('DIY Sandbox Wiring: Single-Source Pin Positions (0°/90°/180°/270°)', () => {
  it('computes exact world coordinates & outward directions for 2-pin parts across all 4 rotations', () => {
    const expectedByRot: Record<
      DiyRotation,
      { a: [number, number, number, number]; b: [number, number, number, number] }
    > = {
      0: { a: [160, 300, -1, 0], b: [240, 300, 1, 0] },
      90: { a: [200, 260, 0, -1], b: [200, 340, 0, 1] },
      180: { a: [240, 300, 1, 0], b: [160, 300, -1, 0] },
      270: { a: [200, 340, 0, 1], b: [200, 260, 0, -1] },
    };

    for (const rot of [0, 90, 180, 270] as const) {
      const r1 = makeComp('R1', 'resistor', 200, 300, rot);
      const pinA = getPinWorldPosition(r1, 'a');
      const pinB = getPinWorldPosition(r1, 'b');
      expect(pinA).not.toBeNull();
      expect(pinB).not.toBeNull();

      expect([pinA!.x, pinA!.y, pinA!.dirX, pinA!.dirY]).toEqual(expectedByRot[rot].a);
      expect([pinB!.x, pinB!.y, pinB!.dirX, pinB!.dirY]).toEqual(expectedByRot[rot].b);

      // Verify zero -0 artifacts and full lockstep with getDiyComponentPins & resolveDiyEndpointPoint
      expect(Object.is(pinA!.dirX, -0)).toBe(false);
      expect(Object.is(pinA!.dirY, -0)).toBe(false);
      const resolved = resolveDiyEndpointPoint(
        { kind: 'pin', componentId: 'R1', pinId: 'b' },
        [r1],
        [],
      );
      expect(resolved?.pos).toEqual({ x: pinB!.x, y: pinB!.y });
      expect(resolved?.dirX).toBe(pinB!.dirX);
      expect(resolved?.dirY).toBe(pinB!.dirY);
    }

    // Returns null for unknown pinId
    expect(getPinWorldPosition(makeComp('R1', 'resistor', 200, 300, 0), 'missing')).toBeNull();
  });

  it('computes exact world coordinates for 3-pin potentiometer across 0°, 90°, 180°, 270°', () => {
    // Local pins: a=(-40, 0), b=(40, 0), wiper=(0, -40)
    const cases: Array<{
      rot: DiyRotation;
      a: [number, number];
      b: [number, number];
      wiper: [number, number];
    }> = [
      { rot: 0, a: [360, 200], b: [440, 200], wiper: [400, 160] },
      { rot: 90, a: [400, 160], b: [400, 240], wiper: [440, 200] },
      { rot: 180, a: [440, 200], b: [360, 200], wiper: [400, 240] },
      { rot: 270, a: [400, 240], b: [400, 160], wiper: [360, 200] },
    ];

    for (const tc of cases) {
      const pot = makeComp('POT1', 'potentiometer', 400, 200, tc.rot);
      const pa = getPinWorldPosition(pot, 'a')!;
      const pb = getPinWorldPosition(pot, 'b')!;
      const pw = getPinWorldPosition(pot, 'wiper')!;
      expect([pa.x, pa.y]).toEqual(tc.a);
      expect([pb.x, pb.y]).toEqual(tc.b);
      expect([pw.x, pw.y]).toEqual(tc.wiper);

      // Verify getDiyComponentPins delegates to exact same coordinates
      const all = getDiyComponentPins(pot);
      expect(all).toHaveLength(3);
      expect(all.find((p) => p.pinId === 'wiper')).toMatchObject({ x: pw.x, y: pw.y });
    }
  });

  it('computes exact world coordinates for multi-pin opamp, relay, and transformer across 0°/90°/180°/270°', () => {
    const cx = 500;
    const cy = 260;

    // Op-Amp: inverting(-40,-20), nonInverting(-40,20), out(40,0)
    const opExpected: Record<
      DiyRotation,
      Record<'inverting' | 'nonInverting' | 'out', [number, number]>
    > = {
      0: { inverting: [460, 240], nonInverting: [460, 280], out: [540, 260] },
      90: { inverting: [520, 220], nonInverting: [480, 220], out: [500, 300] },
      180: { inverting: [540, 280], nonInverting: [540, 240], out: [460, 260] },
      270: { inverting: [480, 300], nonInverting: [520, 300], out: [500, 220] },
    };
    for (const rot of [0, 90, 180, 270] as const) {
      const u1 = makeComp('U1', 'opamp', cx, cy, rot);
      for (const pinId of ['inverting', 'nonInverting', 'out'] as const) {
        const pos = getPinWorldPosition(u1, pinId)!;
        expect([pos.x, pos.y]).toEqual(opExpected[rot][pinId]);
      }
    }

    // Transformer: p1(-40,-20), p2(-40,20), s1(40,-20), s2(40,20)
    const xfmrExpected: Record<
      DiyRotation,
      Record<'p1' | 'p2' | 's1' | 's2', [number, number]>
    > = {
      0: { p1: [460, 240], p2: [460, 280], s1: [540, 240], s2: [540, 280] },
      90: { p1: [520, 220], p2: [480, 220], s1: [520, 300], s2: [480, 300] },
      180: { p1: [540, 280], p2: [540, 240], s1: [460, 280], s2: [460, 240] },
      270: { p1: [480, 300], p2: [520, 300], s1: [480, 220], s2: [520, 220] },
    };
    for (const rot of [0, 90, 180, 270] as const) {
      const t1 = makeComp('T1', 'transformer', cx, cy, rot);
      for (const pinId of ['p1', 'p2', 's1', 's2'] as const) {
        const pos = getPinWorldPosition(t1, pinId)!;
        expect([pos.x, pos.y]).toEqual(xfmrExpected[rot][pinId]);
      }
    }

    // Relay: coilA(-40,-20), coilB(-40,20), no(40,-20), common(40,0), nc(40,20)
    const relayExpected: Record<
      DiyRotation,
      Record<'coilA' | 'coilB' | 'no' | 'common' | 'nc', [number, number]>
    > = {
      0: {
        coilA: [460, 240],
        coilB: [460, 280],
        no: [540, 240],
        common: [540, 260],
        nc: [540, 280],
      },
      90: {
        coilA: [520, 220],
        coilB: [480, 220],
        no: [520, 300],
        common: [500, 300],
        nc: [480, 300],
      },
      180: {
        coilA: [540, 280],
        coilB: [540, 240],
        no: [460, 280],
        common: [460, 260],
        nc: [460, 240],
      },
      270: {
        coilA: [480, 300],
        coilB: [520, 300],
        no: [480, 220],
        common: [500, 220],
        nc: [520, 220],
      },
    };
    for (const rot of [0, 90, 180, 270] as const) {
      const k1 = makeComp('K1', 'relay', cx, cy, rot);
      for (const pinId of ['coilA', 'coilB', 'no', 'common', 'nc'] as const) {
        const pos = getPinWorldPosition(k1, pinId)!;
        expect([pos.x, pos.y]).toEqual(relayExpected[rot][pinId]);
      }
    }
  });

  it('keeps 3D bench mapping aligned with rotated component pins', () => {
    const base = getDiyStarterState('led-5v');
    const rotated: DiyCircuitState = {
      ...base,
      components: base.components.map((c) => (c.id === 'R1' ? { ...c, rotation: 90 } : c)),
    };
    const layout = buildDiyBreadboardLayout(rotated);
    const r1Placement = layout.components.find((c) => c.componentId === 'R1');
    expect(r1Placement).toBeDefined();
    // At 90°, R1 pin 'a' is above center and pin 'b' is below center (same X, different Y)
    expect(r1Placement!.p1.x).toBeCloseTo(r1Placement!.p2.x, 4);
    expect(r1Placement!.p2.y).toBeGreaterThan(r1Placement!.p1.y);
  });
});

describe('DIY Sandbox Wiring: Blank Canvas End-to-End Compilation & MNA Solve', () => {
  it('wires DC -> Resistor -> LED -> GND from Blank Canvas and immediately lights the LED with exact forward current', () => {
    let state = getDiyStarterState('blank');

    // Place V1 (5 V), R1 (220 Ω), LED1 (Vf = 2.0 V), GND1 on a blank canvas
    const v1 = createDiyComponent('dc_source', 240, 260, state.components);
    state = { ...state, components: [...state.components, v1] };

    const r1 = {
      ...createDiyComponent('resistor', 440, 180, state.components),
      params: { resistance: 220, ratedPower: 0.25 },
    };
    state = { ...state, components: [...state.components, r1] };

    const led1 = createDiyComponent('led', 640, 260, state.components, 90);
    state = { ...state, components: [...state.components, led1] };

    const gnd1 = createDiyComponent('ground', 440, 400, state.components);
    state = { ...state, components: [...state.components, gnd1] };

    // Wire V1.pos -> R1.a -> R1.b -> LED1.anode -> LED1.cathode -> V1.neg, then T-tap GND1.gnd onto return wire
    const w1 = addDiyWireToState(
      state,
      { kind: 'pin', componentId: v1.id, pinId: 'pos' },
      { kind: 'pin', componentId: r1.id, pinId: 'a' },
    );
    expect(w1.added).toBe(true);
    state = w1.state;

    const w2 = addDiyWireToState(
      state,
      { kind: 'pin', componentId: r1.id, pinId: 'b' },
      { kind: 'pin', componentId: led1.id, pinId: 'anode' },
    );
    expect(w2.added).toBe(true);
    state = w2.state;

    const w3 = addDiyWireToState(
      state,
      { kind: 'pin', componentId: led1.id, pinId: 'cathode' },
      { kind: 'pin', componentId: v1.id, pinId: 'neg' },
    );
    expect(w3.added).toBe(true);
    state = w3.state;

    // Split return wire W3 via T-junction to attach GND1
    const splitRes = splitDiyWireAndConnectInState(
      state,
      w3.wire!.id,
      440,
      340,
      { kind: 'pin', componentId: gnd1.id, pinId: 'gnd' },
    );
    expect(splitRes.added).toBe(true);
    expect(splitRes.junction).not.toBeNull();
    state = splitRes.state;

    // Verify deterministic Union-Find netlist merging
    const netlist = compileDiyNetlist(state);
    expect(netlist.hasGround).toBe(true);
    expect(netlist.nodeToNet.get('V1.pos')).toBe(netlist.nodeToNet.get('R1.a'));
    expect(netlist.nodeToNet.get('R1.b')).toBe(netlist.nodeToNet.get('LED1.anode'));
    expect(netlist.nodeToNet.get('LED1.cathode')).toBe('GND');
    expect(netlist.nodeToNet.get('V1.neg')).toBe('GND');
    expect(netlist.nodeToNet.get('GND1.gnd')).toBe('GND');
    expect(netlist.nodeToNet.get(`J_${splitRes.junction!.id}`)).toBe('GND');

    // Auto-probe inference moves Blank Canvas unassigned probes onto V1+ and LED1.A
    const probes = inferDiyAutoProbes(state, state.ch1Probe!, state.ch2Probe!);
    expect(probes.changed).toBe(true);
    expect(probes.ch1Probe.posNode).toBe('V1.pos');
    expect(probes.ch2Probe.posNode).toBe('LED1.anode');

    // Solve with MNA solver (both DC operating point and transient)
    const compiled = compileDiyCircuit(state);
    const dcRes = solveDC(compiled);
    expect(dcRes.converged).toBe(true);
    expect(dcRes.faults).toHaveLength(0);

    // Expected I_LED ≈ (5.0 - 2.0) / 220 Ω ≈ 13.636 mA (allowing tiny diode Ron drop)
    const ledReadout = dcRes.components['LED1'];
    expect(ledReadout.conducting).toBe(true);
    expect(ledReadout.burnedOut).toBe(false);
    expect(ledReadout.current).toBeGreaterThan(0.0125);
    expect(ledReadout.current).toBeLessThan(0.0145);
    expect(dcRes.nodeVoltages['V1.pos']).toBeCloseTo(5.0, 3);
    expect(dcRes.nodeVoltages['LED1.anode']).toBeGreaterThan(1.95);
    expect(dcRes.nodeVoltages['LED1.anode']).toBeLessThan(2.25);
    expect(dcRes.explanation.some((line) => line.includes('illuminated'))).toBe(true);

    // Transient settle matches DC steady state
    const transient = runTransient(compiled, 0.01, 0.00025);
    const last = transient[transient.length - 1];
    expect(last.converged).toBe(true);
    expect(last.components['LED1'].conducting).toBe(true);
    expect(last.components['LED1'].current).toBeCloseTo(ledReadout.current, 4);
  });
});

describe('DIY Sandbox Wiring: T-Junctions, Duplicate Rejection & Safe Deletion', () => {
  it('supports T-junction splitting and junction-to-junction bindings with deterministic net merging', () => {
    let state = getDiyStarterState('led-5v');

    // Add a second parallel 220 Ω resistor R2 tapped onto the V1.pos->R1.a wire (W1) and to J1
    const r2 = {
      ...createDiyComponent('resistor', 460, 100, state.components),
      params: { resistance: 220, ratedPower: 0.25 },
    };
    state = { ...state, components: [...state.components, r2] };

    // Split W1 (V1.pos <-> R1.a) to connect R2.a
    const split1 = splitDiyWireAndConnectInState(state, 'W1', 360, 180, {
      kind: 'pin',
      componentId: 'R2',
      pinId: 'a',
    });
    expect(split1.added).toBe(true);
    state = split1.state;
    const topJunctionId = split1.junction!.id;

    // Connect R2.b directly to existing ground junction J1 (pin <-> junction)
    const conn2 = addDiyWireToState(
      state,
      { kind: 'pin', componentId: 'R2', pinId: 'b' },
      { kind: 'junction', junctionId: 'J1' },
    );
    expect(conn2.added).toBe(true);
    state = conn2.state;

    // Also verify junction <-> junction direct wire merging across two separate junctions
    const stateWithJ2J: DiyCircuitState = {
      ...state,
      junctions: [...state.junctions, { id: 'J99', x: 560, y: 340 }],
      wires: [
        ...state.wires,
        {
          id: 'W_J2J',
          from: { kind: 'junction', junctionId: 'J1' },
          to: { kind: 'junction', junctionId: 'J99' },
        },
      ],
    };
    const netlistJ2J = compileDiyNetlist(stateWithJ2J);
    expect(netlistJ2J.nodeToNet.get('J_J1')).toBe('GND');
    expect(netlistJ2J.nodeToNet.get('J_J99')).toBe('GND');

    const netlist = compileDiyNetlist(state);
    expect(netlist.nodeToNet.get('V1.pos')).toBe(netlist.nodeToNet.get('R1.a'));
    expect(netlist.nodeToNet.get('V1.pos')).toBe(netlist.nodeToNet.get('R2.a'));
    expect(netlist.nodeToNet.get('V1.pos')).toBe(netlist.nodeToNet.get(`J_${topJunctionId}`));
    expect(netlist.nodeToNet.get('R2.b')).toBe('GND');

    // Solve with MNA: R2 carries 5V / 220Ω ≈ 22.73 mA, LED1 still conducts ~13.6 mA in parallel
    const res = solveDC(compileDiyCircuit(state));
    expect(res.converged).toBe(true);
    expect(res.faults).toHaveLength(0);
    expect(res.components['R2'].current).toBeCloseTo(5 / 220, 3);
    expect(res.components['LED1'].conducting).toBe(true);
  });

  it('rejects self-wires, duplicate identical wires (both directions), and degenerate T-splits', () => {
    const state = getDiyStarterState('led-5v');

    // Pin-to-same-pin rejected
    const selfPin = addDiyWireToState(
      state,
      { kind: 'pin', componentId: 'V1', pinId: 'pos' },
      { kind: 'pin', componentId: 'V1', pinId: 'pos' },
    );
    expect(selfPin.added).toBe(false);
    expect(selfPin.state).toBe(state);

    // Junction-to-same-junction rejected
    const selfJunction = addDiyWireToState(
      state,
      { kind: 'junction', junctionId: 'J1' },
      { kind: 'junction', junctionId: 'J1' },
    );
    expect(selfJunction.added).toBe(false);

    // Duplicate wire in same direction rejected (W1 is V1.pos -> R1.a)
    const dupForward = addDiyWireToState(
      state,
      { kind: 'pin', componentId: 'V1', pinId: 'pos' },
      { kind: 'pin', componentId: 'R1', pinId: 'a' },
    );
    expect(dupForward.added).toBe(false);

    // Duplicate wire in reversed direction rejected (R1.a -> V1.pos)
    const dupReverse = addDiyWireToState(
      state,
      { kind: 'pin', componentId: 'R1', pinId: 'a' },
      { kind: 'pin', componentId: 'V1', pinId: 'pos' },
    );
    expect(dupReverse.added).toBe(false);

    // Nonexistent pin rejected
    const invalidPin = addDiyWireToState(
      state,
      { kind: 'pin', componentId: 'NOPE', pinId: 'a' },
      { kind: 'pin', componentId: 'R1', pinId: 'a' },
    );
    expect(invalidPin.added).toBe(false);

    // T-splitting a wire directly from one of its own endpoints rejected
    const selfSplit = splitDiyWireAndConnectInState(state, 'W1', 360, 180, {
      kind: 'pin',
      componentId: 'V1',
      pinId: 'pos',
    });
    expect(selfSplit.added).toBe(false);
  });

  it('cleans up orphaned wires and dangling junctions when deleting components or wires without breaking remaining branches', () => {
    // Start with Zener Regulator Starter (has T-junctions J1 and J2 feeding parallel Z1 and R2)
    const zener = getDiyStarterState('zener-5v1');

    // Delete R2 (load resistor attached to J1 and J2)
    const withoutR2 = deleteDiyComponentFromState(zener, 'R2');

    // No wire should reference R2 anywhere
    expect(
      withoutR2.wires.some(
        (w) =>
          (w.from.kind === 'pin' && w.from.componentId === 'R2') ||
          (w.to.kind === 'pin' && w.to.componentId === 'R2'),
      ),
    ).toBe(false);

    // J1 previously had 3 wires (R1.b, Z1.cathode, R2.a) -> deleting R2 leaves degree-2 J1,
    // which cleanly collapses into an unbroken wire R1.b <-> Z1.cathode without leaving a dangling junction!
    expect(withoutR2.junctions.some((j) => j.id === 'J1')).toBe(false);
    // J2 still has 3 branches (Z1.anode, V1.neg, GND1.gnd) -> preserved intact!
    expect(withoutR2.junctions.some((j) => j.id === 'J2')).toBe(true);

    // Remaining Zener regulator branch STILL solves cleanly to ~5.1 V with zero faults!
    const res = solveDC(compileDiyCircuit(withoutR2));
    expect(res.converged).toBe(true);
    expect(res.faults).toHaveLength(0);
    expect(res.components['Z1'].zenerState).toBe('breakdown');
    expect(res.nodeVoltages['Z1.cathode']).toBeCloseTo(5.1, 1);

    // Now test deleting a wire on 5V LED Starter:
    // J1 has W3 (LED1.cathode->J1), W4 (V1.neg->J1), W5 (J1->GND1.gnd).
    // Deleting W3 leaves degree-2 J1 -> heals into direct wire V1.neg <-> GND1.gnd and removes J1.
    const led = getDiyStarterState('led-5v');
    const afterDeleteW3 = deleteDiyWireFromState(led, 'W3');
    expect(afterDeleteW3.junctions).toHaveLength(0);
    const netAfterW3 = compileDiyNetlist(afterDeleteW3);
    expect(netAfterW3.nodeToNet.get('V1.neg')).toBe('GND');

    // Deleting another component attached to a 2-branch junction leaves 0 dangling stubs
    const afterDeleteV1 = deleteDiyComponentFromState(led, 'V1');
    expect(
      afterDeleteV1.wires.some(
        (w) =>
          (w.from.kind === 'pin' && w.from.componentId === 'V1') ||
          (w.to.kind === 'pin' && w.to.componentId === 'V1'),
      ),
    ).toBe(false);
    // J1 had LED1.cathode + GND1.gnd left -> healed to direct wire LED1.cathode <-> GND1.gnd
    expect(afterDeleteV1.junctions).toHaveLength(0);
    expect(compileDiyNetlist(afterDeleteV1).nodeToNet.get('LED1.cathode')).toBe('GND');
  });

  it('converts screen coordinates accurately via DOMPoint + inverse Screen CTM', () => {
    // Simulate a zoomed + offset letterboxed SVG viewport:
    // screenX = 2 * svgX + 120, screenY = 2 * svgY + 40
    const mockMatrix = {
      inverse: () => ({
        a: 0.5,
        b: 0,
        c: 0,
        d: 0.5,
        e: -60,
        f: -20,
      }),
    };
    const mockSvg = {
      getScreenCTM: () => mockMatrix,
      createSVGPoint: () => ({
        x: 0,
        y: 0,
        matrixTransform(inv: { a: number; d: number; e: number; f: number }) {
          return { x: this.x * inv.a + inv.e, y: this.y * inv.d + inv.f };
        },
      }),
    } as unknown as SVGSVGElement;

    // Test with client (520, 360) -> SVG (200, 160)
    const pt = screenToSvg(mockSvg, 520, 360);
    expect(pt).toEqual({ x: 200, y: 160 });
    expect(screenToSvg(null, 100, 100)).toBeNull();
  });
});

describe('DIY Sandbox Wiring: Transistor Pins (0°/90°/180°/270°), BJT Starter & NMOS Build', () => {
  it('computes exact world coordinates for npn_bjt (C/B/E) and nmos (D/G/S) across all 4 rotations', () => {
    const cx = 400;
    const cy = 260;
    // Local: base/gate (-40,0), collector/drain (20,-40), emitter/source (20,40)
    const expected: Record<
      DiyRotation,
      { p1: [number, number]; p2: [number, number]; p3: [number, number] }
    > = {
      0: { p1: [360, 260], p2: [420, 220], p3: [420, 300] },
      90: { p1: [400, 220], p2: [440, 280], p3: [360, 280] },
      180: { p1: [440, 260], p2: [380, 300], p3: [380, 220] },
      270: { p1: [400, 300], p2: [360, 240], p3: [440, 240] },
    };

    for (const rot of [0, 90, 180, 270] as const) {
      const q1 = makeComp('Q1', 'npn_bjt', cx, cy, rot);
      expect([getPinWorldPosition(q1, 'base')!.x, getPinWorldPosition(q1, 'base')!.y]).toEqual(expected[rot].p1);
      expect([getPinWorldPosition(q1, 'collector')!.x, getPinWorldPosition(q1, 'collector')!.y]).toEqual(expected[rot].p2);
      expect([getPinWorldPosition(q1, 'emitter')!.x, getPinWorldPosition(q1, 'emitter')!.y]).toEqual(expected[rot].p3);

      const m1 = makeComp('M1', 'nmos', cx, cy, rot);
      expect([getPinWorldPosition(m1, 'gate')!.x, getPinWorldPosition(m1, 'gate')!.y]).toEqual(expected[rot].p1);
      expect([getPinWorldPosition(m1, 'drain')!.x, getPinWorldPosition(m1, 'drain')!.y]).toEqual(expected[rot].p2);
      expect([getPinWorldPosition(m1, 'source')!.x, getPinWorldPosition(m1, 'source')!.y]).toEqual(expected[rot].p3);
    }
  });

  it('compiles and solves the BJT Switch Starter and a custom wired NMOS switch cleanly', () => {
    const bjtStarter = getDiyStarterState('bjt-switch');
    const bjtRes = solveDC(compileDiyCircuit(bjtStarter));
    expect(bjtRes.converged).toBe(true);
    expect(bjtRes.faults).toHaveLength(0);
    expect(bjtRes.components['Q1'].bjtRegion).toBe('saturation');
    expect(bjtRes.components['LED1'].conducting).toBe(true);

    // Custom wired NMOS switch: VDD(5V) -> R_D(560Ω) -> M1.drain, V_G(4V) -> M1.gate, M1.source -> GND
    let state = getDiyStarterState('blank');
    const vdd = { ...createDiyComponent('dc_source', 200, 260, state.components), params: { voltage: 5, enabled: true } };
    state = { ...state, components: [...state.components, vdd] };
    const vg = { ...createDiyComponent('dc_source', 320, 320, state.components), params: { voltage: 4, enabled: true } };
    state = { ...state, components: [...state.components, vg] };
    const rd = { ...createDiyComponent('resistor', 420, 160, state.components), params: { resistance: 560, ratedPower: 0.5 } };
    state = { ...state, components: [...state.components, rd] };
    const m1 = { ...createDiyComponent('nmos', 500, 260, state.components), params: { vth: 2.0, kp: 0.02, lambda: 0.02, maxPower: 1.0 } };
    state = { ...state, components: [...state.components, m1] };
    const gnd = createDiyComponent('ground', 320, 420, state.components);
    state = { ...state, components: [...state.components, gnd] };

    state = addDiyWireToState(state, { kind: 'pin', componentId: vdd.id, pinId: 'pos' }, { kind: 'pin', componentId: rd.id, pinId: 'a' }).state;
    state = addDiyWireToState(state, { kind: 'pin', componentId: rd.id, pinId: 'b' }, { kind: 'pin', componentId: m1.id, pinId: 'drain' }).state;
    state = addDiyWireToState(state, { kind: 'pin', componentId: vg.id, pinId: 'pos' }, { kind: 'pin', componentId: m1.id, pinId: 'gate' }).state;
    state = addDiyWireToState(state, { kind: 'pin', componentId: m1.id, pinId: 'source' }, { kind: 'pin', componentId: gnd.id, pinId: 'gnd' }).state;
    state = addDiyWireToState(state, { kind: 'pin', componentId: vdd.id, pinId: 'neg' }, { kind: 'pin', componentId: gnd.id, pinId: 'gnd' }).state;
    state = addDiyWireToState(state, { kind: 'pin', componentId: vg.id, pinId: 'neg' }, { kind: 'pin', componentId: gnd.id, pinId: 'gnd' }).state;

    const nmosRes = solveDC(compileDiyCircuit(state));
    expect(nmosRes.converged).toBe(true);
    expect(nmosRes.faults).toHaveLength(0);
    expect(nmosRes.components['M1'].mosfetRegion).toBe('triode');
    expect(nmosRes.components['M1'].id!).toBeGreaterThan(0.008);
  });
});
