import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import type { RefObject } from 'react';
import * as THREE from 'three';
import type { BenchPsuSettings, FunctionGenSettings } from '../../data/starterCircuits';
import type { SimulationResult } from '../../engine';
import {
  createCutawaySolver,
  resolveCutawayReadout,
  stepCutawaySolver,
} from './cutawayPhysics';
import type {
  CutawayDeviceParams,
  CutawayDeviceType,
  CutawaySolverInstance,
} from './cutawayPhysics';

export type UpdateCutawayHudFn = (
  primary: string,
  secondary: string,
  tertiary: string,
  status: string,
) => void;

export interface ElectricalCutaways3DProps {
  device: CutawayDeviceType;
  psu: BenchPsuSettings;
  funcGen: FunctionGenSettings;
  params: CutawayDeviceParams;
  casingOpacity: number;
  isRunning: boolean;
  speed: number;
  latestResultRef: RefObject<SimulationResult | null>;
  onUpdateHud: UpdateCutawayHudFn;
}

/** Formats turns ratio cleanly as Np:Ns (e.g. 2:1, 1:1, 1:2). */
function formatTurnsRatio(n: number): string {
  if (Math.abs(n - 0.5) < 0.02) return '2:1 (n=0.5)';
  if (Math.abs(n - 1.0) < 0.02) return '1:1 (n=1.0)';
  if (Math.abs(n - 2.0) < 0.02) return '1:2 (n=2.0)';
  return `1:${n.toFixed(2)}`;
}

/** Shared dark machined studio inspection pedestal under each electrical machine. */
function InspectionPedestal({ width = 5.4, depth = 3.6 }: { width?: number; depth?: number }) {
  return (
    <group position={[0, 0, 0]}>
      <mesh position={[0, 0.07, 0]} receiveShadow castShadow>
        <boxGeometry args={[width, 0.14, depth]} />
        <meshStandardMaterial color="#1f2731" metalness={0.68} roughness={0.38} />
      </mesh>
      <mesh position={[0, 0.145, 0]} receiveShadow>
        <boxGeometry args={[width - 0.16, 0.014, depth - 0.16]} />
        <meshStandardMaterial color="#2c3745" metalness={0.72} roughness={0.32} />
      </mesh>
      {/* Corner alignment bolts */}
      {[
        [-width / 2 + 0.22, -depth / 2 + 0.22],
        [width / 2 - 0.22, -depth / 2 + 0.22],
        [-width / 2 + 0.22, depth / 2 - 0.22],
        [width / 2 - 0.22, depth / 2 - 0.22],
      ].map(([x, z], i) => (
        <mesh key={i} position={[x, 0.16, z]} castShadow>
          <cylinderGeometry args={[0.065, 0.065, 0.03, 12]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.9} roughness={0.22} />
        </mesh>
      ))}
    </group>
  );
}

// ============================================================================
// 1. SINGLE-PHASE TRANSFORMER CUTAWAY (Laminated E-I Core + Copper Coils + Flux)
// ============================================================================

function TransformerCutaway({
  solverRef,
  psuRef,
  funcGenRef,
  paramsRef,
  turnsRatio,
  latestResultRef,
  onUpdateHud,
  casingOpacity,
  isRunning,
  speed,
}: {
  solverRef: RefObject<CutawaySolverInstance>;
  psuRef: RefObject<BenchPsuSettings>;
  funcGenRef: RefObject<FunctionGenSettings>;
  paramsRef: RefObject<CutawayDeviceParams>;
  turnsRatio: number;
  latestResultRef: RefObject<SimulationResult | null>;
  onUpdateHud: UpdateCutawayHudFn;
  casingOpacity: number;
  isRunning: boolean;
  speed: number;
}) {
  const fluxTubeLeftMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const fluxTubeRightMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const beadsLeftRef = useRef<THREE.InstancedMesh>(null);
  const beadsRightRef = useRef<THREE.InstancedMesh>(null);
  const beadsMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const primGlowMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const secGlowMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const fluxPhaseRef = useRef<number>(0);
  const lastHudTsRef = useRef<number>(0);

  const BEAD_COUNT = 10;

  // Build E-I core laminated plate offsets + helical copper coils + closed magnetic flux loops
  const geom = useMemo(() => {
    // 14 stacked thin silicon-steel E-I laminations along Z axis
    const plateCount = 14;
    const stackDepth = 1.26;
    const plateZOffsets: number[] = [];
    for (let i = 0; i < plateCount; i++) {
      plateZOffsets.push(-stackDepth / 2 + (i + 0.5) * (stackDepth / plateCount));
    }

    // Closed magnetic flux loops through the left and right E-I core windows
    const leftLoopCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(0, 0.72, 0),
        new THREE.Vector3(0, 1.48, 0),
        new THREE.Vector3(0, 2.24, 0),
        new THREE.Vector3(-0.78, 2.24, 0),
        new THREE.Vector3(-1.38, 2.24, 0),
        new THREE.Vector3(-1.38, 1.48, 0),
        new THREE.Vector3(-1.38, 0.72, 0),
        new THREE.Vector3(-0.78, 0.72, 0),
      ],
      true,
      'catmullrom',
      0.25,
    );

    const rightLoopCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(0, 0.72, 0),
        new THREE.Vector3(0, 1.48, 0),
        new THREE.Vector3(0, 2.24, 0),
        new THREE.Vector3(0.78, 2.24, 0),
        new THREE.Vector3(1.38, 2.24, 0),
        new THREE.Vector3(1.38, 1.48, 0),
        new THREE.Vector3(1.38, 0.72, 0),
        new THREE.Vector3(0.78, 0.72, 0),
      ],
      true,
      'catmullrom',
      0.25,
    );

    const leftLoopGeom = new THREE.TubeGeometry(leftLoopCurve, 64, 0.036, 8, true);
    const rightLoopGeom = new THREE.TubeGeometry(rightLoopCurve, 64, 0.036, 8, true);

    return {
      plateCount,
      plateThickness: (stackDepth / plateCount) * 0.84,
      plateZOffsets,
      leftLoopCurve,
      rightLoopCurve,
      leftLoopGeom,
      rightLoopGeom,
    };
  }, []);

  useEffect(() => {
    return () => {
      geom.leftLoopGeom.dispose();
      geom.rightLoopGeom.dispose();
    };
  }, [geom]);

  const dummyObj = useMemo(() => new THREE.Object3D(), []);
  const tmpPt = useMemo(() => new THREE.Vector3(), []);

  useFrame((state, delta) => {
    if (isRunning) {
      stepCutawaySolver(
        solverRef.current,
        psuRef.current,
        funcGenRef.current,
        paramsRef.current,
        delta,
        speed,
      );
    }

    const readout = resolveCutawayReadout(
      'transformer',
      latestResultRef.current,
      solverRef.current.lastResult,
    );
    const vp = readout?.primaryVoltage ?? 0;
    const vs = readout?.secondaryVoltage ?? 0;
    const fg = funcGenRef.current;
    const turns = paramsRef.current.turnsRatio;
    const peakVp = fg.enabled ? fg.amplitudeVpp / 2 : 0;
    const normFlux = peakVp > 0.05 ? Math.min(Math.abs(vp) / Math.max(peakVp, 1), 1.2) : 0;
    const dir = vp >= 0 ? 1 : -1;

    // Advance magnetic flux loop phase proportional to AC frequency & instantaneous polarity
    if (isRunning && fg.enabled && peakVp > 0.05) {
      const freqFactor = 0.25 + Math.log10(Math.max(fg.frequency, 1)) * 0.28;
      fluxPhaseRef.current += delta * freqFactor * (0.4 + normFlux * 1.4) * dir * (0.5 + speed);
    }

    const fluxColor = dir >= 0 ? '#38bdf8' : '#f59e0b';
    if (fluxTubeLeftMatRef.current) {
      fluxTubeLeftMatRef.current.color.set(fluxColor);
      fluxTubeLeftMatRef.current.opacity = fg.enabled ? 0.2 + normFlux * 0.65 : 0.06;
    }
    if (fluxTubeRightMatRef.current) {
      fluxTubeRightMatRef.current.color.set(fluxColor);
      fluxTubeRightMatRef.current.opacity = fg.enabled ? 0.2 + normFlux * 0.65 : 0.06;
    }
    if (beadsMatRef.current) {
      beadsMatRef.current.color.set(dir >= 0 ? '#7dd3fc' : '#fde047');
      beadsMatRef.current.opacity = fg.enabled && peakVp > 0.05 ? 0.45 + normFlux * 0.55 : 0.08;
    }

    // Update animated magnetic flux beads along both left & right E-I core loops
    const basePhase = ((fluxPhaseRef.current % 1) + 1) % 1;
    const updateBeads = (mesh: THREE.InstancedMesh | null, curve: THREE.CatmullRomCurve3, zOffset: number) => {
      if (!mesh) return;
      for (let i = 0; i < BEAD_COUNT; i++) {
        const u = (basePhase + i / BEAD_COUNT) % 1;
        curve.getPointAt(u, tmpPt);
        dummyObj.position.set(tmpPt.x, tmpPt.y, zOffset);
        const s = fg.enabled ? 0.85 + normFlux * 0.55 : 0.4;
        dummyObj.scale.set(s, s, s);
        dummyObj.updateMatrix();
        mesh.setMatrixAt(i, dummyObj.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    };
    updateBeads(beadsLeftRef.current, geom.leftLoopCurve, 0.72);
    updateBeads(beadsRightRef.current, geom.rightLoopCurve, 0.72);

    // Subtle warm copper coil excitation sheen
    if (primGlowMatRef.current) {
      primGlowMatRef.current.emissive.set('#ea580c');
      primGlowMatRef.current.emissiveIntensity = normFlux * 0.45;
    }
    if (secGlowMatRef.current) {
      secGlowMatRef.current.emissive.set('#0284c7');
      secGlowMatRef.current.emissiveIntensity = normFlux * 0.45;
    }

    // Throttled direct-DOM HUD update (~15 Hz, zero React re-renders)
    const now = state.clock.elapsedTime;
    if (now - lastHudTsRef.current >= 0.065) {
      lastHudTsRef.current = now;
      onUpdateHud(
        `${vp >= 0 ? '+' : ''}${vp.toFixed(2)} V`,
        `${vs >= 0 ? '+' : ''}${vs.toFixed(2)} V`,
        formatTurnsRatio(turns),
        fg.enabled
          ? `AC ${fg.frequency >= 1000 ? `${(fg.frequency / 1000).toFixed(1)} kHz` : `${Math.round(fg.frequency)} Hz`} · Φ ${dir >= 0 ? '+FLUX' : '−FLUX'}`
          : 'FUNC GEN OFF',
      );
    }
  });

  // Winding coil stack layers for visual helical realism
  const primaryRings = [0.95, 1.09, 1.23, 1.37, 1.51, 1.65, 1.79, 1.93];
  const secondaryCount = turnsRatio >= 1.5 ? 10 : turnsRatio <= 0.6 ? 5 : 8;
  const secondaryRings = Array.from(
    { length: secondaryCount },
    (_, i) => 0.98 + (i / Math.max(secondaryCount - 1, 1)) * 0.94,
  );

  const shroudOpacity = Math.min(Math.max(casingOpacity, 0), 1);
  const showShroud = shroudOpacity > 0.04;

  return (
    <group name="transformer-cutaway">
      <InspectionPedestal width={5.2} depth={3.4} />

      {/* Laminated E-I Silicon-Steel Core (14 discrete plates) */}
      <group position={[0, 0.15, 0]}>
        {geom.plateZOffsets.map((z, idx) => {
          const tint = idx % 2 === 0 ? '#556272' : '#455160';
          return (
            <group key={idx} position={[0, 0, z]}>
              {/* Bottom yoke of E-lamination */}
              <mesh position={[0, 0.56, 0]} castShadow receiveShadow>
                <boxGeometry args={[3.3, 0.44, geom.plateThickness]} />
                <meshStandardMaterial color={tint} metalness={0.84} roughness={0.34} />
              </mesh>
              {/* Left outer limb */}
              <mesh position={[-1.4, 1.34, 0]} castShadow receiveShadow>
                <boxGeometry args={[0.5, 1.16, geom.plateThickness]} />
                <meshStandardMaterial color={tint} metalness={0.84} roughness={0.34} />
              </mesh>
              {/* Center shared limb */}
              <mesh position={[0, 1.34, 0]} castShadow receiveShadow>
                <boxGeometry args={[0.64, 1.16, geom.plateThickness]} />
                <meshStandardMaterial color={tint} metalness={0.84} roughness={0.34} />
              </mesh>
              {/* Right outer limb */}
              <mesh position={[1.4, 1.34, 0]} castShadow receiveShadow>
                <boxGeometry args={[0.5, 1.16, geom.plateThickness]} />
                <meshStandardMaterial color={tint} metalness={0.84} roughness={0.34} />
              </mesh>
              {/* Top I-bar lamination (with subtle magnetic air-gap seam) */}
              <mesh position={[0, 2.16, 0]} castShadow receiveShadow>
                <boxGeometry args={[3.3, 0.44, geom.plateThickness]} />
                <meshStandardMaterial color={tint} metalness={0.86} roughness={0.3} />
              </mesh>
            </group>
          );
        })}

        {/* Steel Core Clamp Tie-Bolts at 4 corners */}
        {[
          [-1.46, 0.52],
          [1.46, 0.52],
          [-1.46, 2.2],
          [1.46, 2.2],
        ].map(([bx, by], i) => (
          <mesh key={i} position={[bx, by, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.075, 0.075, 1.44, 12]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.22} />
          </mesh>
        ))}

        {/* Primary Copper Winding Bobbin (Left Side of Core — Driven by Vp) */}
        <group position={[-1.4, 0, 0]}>
          {/* Insulating Bakelite Bobbin Flanges */}
          <mesh position={[0, 0.85, 0]}>
            <boxGeometry args={[0.88, 0.06, 1.54]} />
            <meshStandardMaterial color="#3b2618" roughness={0.6} />
          </mesh>
          <mesh position={[0, 2.02, 0]}>
            <boxGeometry args={[0.88, 0.06, 1.54]} />
            <meshStandardMaterial color="#3b2618" roughness={0.6} />
          </mesh>
          {/* Stacked Enameled Copper Turns */}
          {primaryRings.map((ry, i) => (
            <mesh key={i} position={[0, ry - 0.1, 0]} castShadow>
              <boxGeometry args={[0.82, 0.11, 1.48]} />
              <meshStandardMaterial
                ref={i === 0 ? primGlowMatRef : undefined}
                color="#c86b32"
                metalness={0.86}
                roughness={0.26}
              />
            </mesh>
          ))}
        </group>

        {/* Secondary Copper Winding Bobbin (Right Side of Core — Induced Vs) */}
        <group position={[1.4, 0, 0]}>
          <mesh position={[0, 0.85, 0]}>
            <boxGeometry args={[0.88, 0.06, 1.54]} />
            <meshStandardMaterial color="#1f2d3d" roughness={0.6} />
          </mesh>
          <mesh position={[0, 2.02, 0]}>
            <boxGeometry args={[0.88, 0.06, 1.54]} />
            <meshStandardMaterial color="#1f2d3d" roughness={0.6} />
          </mesh>
          {secondaryRings.map((ry, i) => (
            <mesh key={i} position={[0, ry - 0.1, 0]} castShadow>
              <boxGeometry args={[0.82, 0.11, 1.48]} />
              <meshStandardMaterial
                ref={i === 0 ? secGlowMatRef : undefined}
                color="#d97a3a"
                metalness={0.86}
                roughness={0.24}
              />
            </mesh>
          ))}
        </group>

        {/* Animated Glowing Magnetic Flux Loops circulating through both E-I windows */}
        <group position={[0, 0, 0.68]}>
          <mesh geometry={geom.leftLoopGeom}>
            <meshBasicMaterial
              ref={fluxTubeLeftMatRef}
              color="#38bdf8"
              transparent
              opacity={0.55}
              depthWrite={false}
            />
          </mesh>
          <mesh geometry={geom.rightLoopGeom}>
            <meshBasicMaterial
              ref={fluxTubeRightMatRef}
              color="#38bdf8"
              transparent
              opacity={0.55}
              depthWrite={false}
            />
          </mesh>
        </group>

        {/* Luminous Flux Direction Beads on Left & Right Loops */}
        <instancedMesh ref={beadsLeftRef} args={[undefined, undefined, BEAD_COUNT]}>
          <sphereGeometry args={[0.068, 12, 12]} />
          <meshBasicMaterial ref={beadsMatRef} color="#7dd3fc" transparent opacity={0.9} />
        </instancedMesh>
        <instancedMesh ref={beadsRightRef} args={[undefined, undefined, BEAD_COUNT]}>
          <sphereGeometry args={[0.068, 12, 12]} />
          <meshBasicMaterial color="#7dd3fc" transparent opacity={0.85} />
        </instancedMesh>

        {/* Brass Primary & Secondary Terminal Lugs */}
        {[
          { x: -2.15, z: -0.45, label: 'P1', color: '#f59e0b' },
          { x: -2.15, z: 0.45, label: 'P2', color: '#94a3b8' },
          { x: 2.15, z: -0.45, label: 'S1', color: '#38bdf8' },
          { x: 2.15, z: 0.45, label: 'S2', color: '#94a3b8' },
        ].map((term) => (
          <group key={term.label} position={[term.x, 0.14, term.z]}>
            <mesh castShadow>
              <cylinderGeometry args={[0.09, 0.11, 0.28, 14]} />
              <meshStandardMaterial color="#d4a74a" metalness={0.9} roughness={0.22} />
            </mesh>
            <Html position={[0, 0.34, 0]} center distanceFactor={9} style={{ pointerEvents: 'none' }}>
              <span
                className="px-1 py-0.5 rounded bg-[#0d131a]/85 border border-slate-700/70 text-[9px] font-bold vb-mono"
                style={{ color: term.color }}
              >
                {term.label}
              </span>
            </Html>
          </group>
        ))}

        {/* Optional Outer Protective Transformer Shroud (Controlled by X-Ray Casing Slider) */}
        {showShroud && (
          <mesh position={[0, 1.38, 0]}>
            <boxGeometry args={[3.95, 2.38, 1.88]} />
            <meshPhysicalMaterial
              color="#25303d"
              metalness={0.55}
              roughness={0.35}
              transparent={shroudOpacity < 0.96}
              opacity={shroudOpacity * 0.72}
              depthWrite={shroudOpacity >= 0.95}
            />
          </mesh>
        )}
      </group>
    </group>
  );
}

// ============================================================================
// 2. SPDT ELECTROMAGNETIC RELAY CUTAWAY (Acrylic Housing + Coil + Hinged Armature)
// ============================================================================

function RelayCutaway({
  solverRef,
  psuRef,
  funcGenRef,
  paramsRef,
  latestResultRef,
  onUpdateHud,
  casingOpacity,
  isRunning,
  speed,
}: {
  solverRef: RefObject<CutawaySolverInstance>;
  psuRef: RefObject<BenchPsuSettings>;
  funcGenRef: RefObject<FunctionGenSettings>;
  paramsRef: RefObject<CutawayDeviceParams>;
  latestResultRef: RefObject<SimulationResult | null>;
  onUpdateHud: UpdateCutawayHudFn;
  casingOpacity: number;
  isRunning: boolean;
  speed: number;
}) {
  const armaturePivotRef = useRef<THREE.Group>(null);
  const coilMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const fluxHaloMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const ncLedMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const noLedMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const snapPosRef = useRef<number>(0); // 0 = released (NC), 1 = pulled-in (NO)
  const lastHudTsRef = useRef<number>(0);

  const housingEdgesGeom = useMemo(() => {
    const box = new THREE.BoxGeometry(3.45, 2.37, 2.09);
    const edges = new THREE.EdgesGeometry(box);
    box.dispose();
    return edges;
  }, []);

  useEffect(() => {
    return () => {
      housingEdgesGeom.dispose();
    };
  }, [housingEdgesGeom]);

  useFrame((state, delta) => {
    if (isRunning) {
      stepCutawaySolver(
        solverRef.current,
        psuRef.current,
        funcGenRef.current,
        paramsRef.current,
        delta,
        speed,
      );
    }

    const readout = resolveCutawayReadout(
      'relay',
      latestResultRef.current,
      solverRef.current.lastResult,
    );
    const coilI = Math.abs(readout?.coilCurrent ?? 0);
    const energized = readout?.energized === true;
    const activeContact = readout?.activeContact ?? (energized ? 'NO' : 'NC');

    // Crisp physical snap animation between NC (0) and NO (1)
    const targetSnap = energized ? 1 : 0;
    const lerpRate = Math.min(delta * 26, 1);
    snapPosRef.current += (targetSnap - snapPosRef.current) * lerpRate;

    if (armaturePivotRef.current) {
      // Pivots downward toward solenoid pole face when energized
      armaturePivotRef.current.rotation.z = THREE.MathUtils.lerp(0.14, -0.14, snapPosRef.current);
    }

    // Copper solenoid coil glows warmly when energized (proportional to coil current)
    const coilNorm = Math.min(coilI / 0.05, 1.4);
    if (coilMatRef.current) {
      coilMatRef.current.emissive.set('#f97316');
      coilMatRef.current.emissiveIntensity = energized
        ? 0.65 + coilNorm * 0.85
        : coilNorm * 0.22;
    }
    if (fluxHaloMatRef.current) {
      fluxHaloMatRef.current.opacity = energized
        ? 0.32 + Math.sin(state.clock.elapsedTime * 8) * 0.1
        : 0;
    }

    // Contact indicator beacons
    if (ncLedMatRef.current) {
      const ncActive = activeContact === 'NC';
      ncLedMatRef.current.emissive.set('#f59e0b');
      ncLedMatRef.current.emissiveIntensity = ncActive ? 2.2 : 0.05;
    }
    if (noLedMatRef.current) {
      const noActive = activeContact === 'NO';
      noLedMatRef.current.emissive.set('#10b981');
      noLedMatRef.current.emissiveIntensity = noActive ? 2.4 : 0.05;
    }

    const now = state.clock.elapsedTime;
    if (now - lastHudTsRef.current >= 0.065) {
      lastHudTsRef.current = now;
      onUpdateHud(
        `${(coilI * 1000).toFixed(1)} mA`,
        activeContact,
        '30 / 15 mA',
        energized ? 'ENERGIZED · COM → NO' : 'RELEASED · COM → NC',
      );
    }
  });

  const acrylicOpacity = Math.min(Math.max(casingOpacity, 0.03), 1);
  const coilLayers = Array.from({ length: 12 }, (_, i) => 0.52 + i * 0.105);

  return (
    <group name="relay-cutaway">
      <InspectionPedestal width={4.8} depth={3.2} />

      <group position={[0, 0.15, 0]}>
        {/* Dark Molded Phenolic Relay Base + 5 Protruding PCB Pins */}
        <mesh position={[0, 0.18, 0]} castShadow receiveShadow>
          <boxGeometry args={[3.4, 0.28, 2.05]} />
          <meshStandardMaterial color="#181e27" roughness={0.62} metalness={0.18} />
        </mesh>

        {/* Left Side: Copper Solenoid Coil & Soft Iron Core + L-Yoke */}
        <group position={[-0.78, 0.32, 0]}>
          {/* Iron Solenoid Core */}
          <mesh position={[0, 0.85, 0]} castShadow>
            <cylinderGeometry args={[0.24, 0.24, 1.52, 24]} />
            <meshStandardMaterial color="#7a8899" metalness={0.88} roughness={0.26} />
          </mesh>
          {/* Pole Face Cap */}
          <mesh position={[0, 1.63, 0]} castShadow>
            <cylinderGeometry args={[0.31, 0.26, 0.09, 24]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.92} roughness={0.2} />
          </mesh>

          {/* Bobbin Flanges */}
          <mesh position={[0, 0.16, 0]}>
            <cylinderGeometry args={[0.62, 0.62, 0.07, 28]} />
            <meshStandardMaterial color="#273240" roughness={0.55} />
          </mesh>
          <mesh position={[0, 1.48, 0]}>
            <cylinderGeometry args={[0.62, 0.62, 0.07, 28]} />
            <meshStandardMaterial color="#273240" roughness={0.55} />
          </mesh>

          {/* Wound Copper Solenoid Turns */}
          {coilLayers.map((y, idx) => (
            <mesh key={idx} position={[0, y - 0.26, 0]} castShadow>
              <cylinderGeometry args={[0.56, 0.56, 0.088, 28]} />
              <meshStandardMaterial
                ref={idx === 0 ? coilMatRef : undefined}
                color="#c86b32"
                metalness={0.86}
                roughness={0.25}
              />
            </mesh>
          ))}

          {/* Electromagnetic Pull Field Ring above Pole Face */}
          <mesh position={[0, 1.72, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.18, 0.52, 28]} />
            <meshBasicMaterial
              ref={fluxHaloMatRef}
              color="#fb923c"
              transparent
              opacity={0}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>

          {/* L-Shaped Iron Magnetic Return Yoke rising up right side of coil to Hinge */}
          <mesh position={[0.42, 0.08, 0]} castShadow>
            <boxGeometry args={[0.92, 0.14, 0.58]} />
            <meshStandardMaterial color="#64748b" metalness={0.85} roughness={0.3} />
          </mesh>
          <mesh position={[0.84, 0.88, 0]} castShadow>
            <boxGeometry args={[0.14, 1.74, 0.58]} />
            <meshStandardMaterial color="#64748b" metalness={0.85} roughness={0.3} />
          </mesh>
        </group>

        {/* Animated Hinged Metallic Armature + Common Contact Blade (Pivots at Hinge x=0.08, y=2.04) */}
        <group ref={armaturePivotRef} position={[0.08, 2.04, 0]}>
          {/* Steel Armature Clapper Plate reaching over Solenoid Pole Face */}
          <mesh position={[-0.48, 0.06, 0]} castShadow>
            <boxGeometry args={[1.08, 0.11, 0.54]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.22} />
          </mesh>
          {/* Flexible Copper Moving Contact Blade extending right toward NC / NO posts */}
          <mesh position={[0.56, -0.14, 0]} rotation={[0, 0, -0.22]} castShadow>
            <boxGeometry args={[1.12, 0.055, 0.34]} />
            <meshStandardMaterial color="#d97736" metalness={0.88} roughness={0.24} />
          </mesh>
          {/* Silver Double-Sided Moving Contact Rivet at blade tip */}
          <mesh position={[1.06, -0.26, 0]}>
            <cylinderGeometry args={[0.085, 0.085, 0.14, 16]} />
            <meshStandardMaterial color="#f1f5f9" metalness={0.96} roughness={0.14} />
          </mesh>
        </group>

        {/* Return Tension Spring behind Hinge */}
        <mesh position={[0.18, 1.38, -0.36]} rotation={[0, 0, -0.15]}>
          <cylinderGeometry args={[0.045, 0.045, 0.95, 10]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.88} roughness={0.28} wireframe />
        </mesh>

        {/* Fixed Contact Tower: Upper NC (Normally Closed) & Lower NO (Normally Open) */}
        <group position={[1.15, 0.32, 0]}>
          {/* Upper NC Brass Contact Post */}
          <mesh position={[0.16, 0.92, -0.18]} castShadow>
            <boxGeometry args={[0.14, 1.82, 0.18]} />
            <meshStandardMaterial color="#d4a74a" metalness={0.88} roughness={0.25} />
          </mesh>
          <mesh position={[0, 1.76, 0]} castShadow>
            <boxGeometry args={[0.36, 0.08, 0.42]} />
            <meshStandardMaterial color="#d4a74a" metalness={0.88} roughness={0.25} />
          </mesh>
          {/* NC Indicator LED Bead */}
          <mesh position={[0.25, 1.76, 0.24]}>
            <sphereGeometry args={[0.075, 14, 14]} />
            <meshStandardMaterial ref={ncLedMatRef} color="#f59e0b" emissive="#f59e0b" emissiveIntensity={1.6} />
          </mesh>

          {/* Lower NO Brass Contact Post */}
          <mesh position={[0.16, 0.56, 0.18]} castShadow>
            <boxGeometry args={[0.14, 1.12, 0.18]} />
            <meshStandardMaterial color="#d4a74a" metalness={0.88} roughness={0.25} />
          </mesh>
          <mesh position={[0, 1.08, 0]} castShadow>
            <boxGeometry args={[0.36, 0.08, 0.42]} />
            <meshStandardMaterial color="#d4a74a" metalness={0.88} roughness={0.25} />
          </mesh>
          {/* NO Indicator LED Bead */}
          <mesh position={[0.25, 1.08, 0.24]}>
            <sphereGeometry args={[0.075, 14, 14]} />
            <meshStandardMaterial ref={noLedMatRef} color="#10b981" emissive="#10b981" emissiveIntensity={0.05} />
          </mesh>

          {/* Labels for NC / NO / COM */}
          <Html position={[0.52, 1.82, 0]} center distanceFactor={9} style={{ pointerEvents: 'none' }}>
            <span className="px-1.5 py-0.5 rounded bg-[#0d131a]/88 border border-amber-500/50 text-[9px] font-bold vb-mono text-amber-300">
              NC
            </span>
          </Html>
          <Html position={[0.52, 1.04, 0]} center distanceFactor={9} style={{ pointerEvents: 'none' }}>
            <span className="px-1.5 py-0.5 rounded bg-[#0d131a]/88 border border-emerald-500/50 text-[9px] font-bold vb-mono text-emerald-300">
              NO
            </span>
          </Html>
        </group>

        {/* Common Terminal Post */}
        <Html position={[0.08, 2.38, 0]} center distanceFactor={9} style={{ pointerEvents: 'none' }}>
          <span className="px-1.5 py-0.5 rounded bg-[#0d131a]/85 border border-slate-600/60 text-[8.5px] font-bold vb-mono text-slate-200">
            ARMATURE (COM)
          </span>
        </Html>

        {/* Translucent Acrylic Dust Housing (Controlled directly by X-Ray Casing Slider) */}
        <mesh position={[0, 1.46, 0]}>
          <boxGeometry args={[3.44, 2.36, 2.08]} />
          <meshPhysicalMaterial
            color="#38bdf8"
            roughness={0.12}
            metalness={0.05}
            transparent
            opacity={acrylicOpacity * 0.48}
            depthWrite={false}
          />
        </mesh>
        {/* Crisp Translucent Edge Outline of Acrylic Case */}
        <lineSegments position={[0, 1.46, 0]} geometry={housingEdgesGeom}>
          <lineBasicMaterial
            color="#7dd3fc"
            transparent
            opacity={Math.max(acrylicOpacity * 0.55, 0.12)}
          />
        </lineSegments>
      </group>
    </group>
  );
}

// ============================================================================
// 3. BRUSHED DC MOTOR CUTAWAY (N/S Stator + Commutator + Brushes + Spinning Rotor)
// ============================================================================

function DcMotorCutaway({
  solverRef,
  psuRef,
  funcGenRef,
  paramsRef,
  latestResultRef,
  onUpdateHud,
  casingOpacity,
  isRunning,
  speed,
}: {
  solverRef: RefObject<CutawaySolverInstance>;
  psuRef: RefObject<BenchPsuSettings>;
  funcGenRef: RefObject<FunctionGenSettings>;
  paramsRef: RefObject<CutawayDeviceParams>;
  latestResultRef: RefObject<SimulationResult | null>;
  onUpdateHud: UpdateCutawayHudFn;
  casingOpacity: number;
  isRunning: boolean;
  speed: number;
}) {
  const rotorGroupRef = useRef<THREE.Group>(null);
  const sparkLeftRef = useRef<THREE.Mesh>(null);
  const sparkRightRef = useRef<THREE.Mesh>(null);
  const lastHudTsRef = useRef<number>(0);

  // Curved permanent magnet stator geometries (Red N-Pole + Blue S-Pole)
  const statorGeoms = useMemo(() => {
    const outerR = 1.24;
    const innerR = 0.96;
    const arcLen = Math.PI * 0.62;

    const makeArcPole = (startAngle: number) => {
      const shape = new THREE.Shape();
      shape.absarc(0, 0, outerR, startAngle, startAngle + arcLen, false);
      shape.absarc(0, 0, innerR, startAngle + arcLen, startAngle, true);
      shape.closePath();
      const geom = new THREE.ExtrudeGeometry(shape, {
        depth: 1.56,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.02,
        bevelSegments: 2,
      });
      geom.translate(0, 0, -0.78);
      // Rotate so extrusion axis runs along X (motor shaft axis)
      geom.rotateY(Math.PI / 2);
      return geom;
    };

    const northGeom = makeArcPole(-arcLen / 2); // +Z side (back-right)
    const southGeom = makeArcPole(Math.PI - arcLen / 2); // -Z side (front-left)
    return { northGeom, southGeom };
  }, []);

  useEffect(() => {
    return () => {
      statorGeoms.northGeom.dispose();
      statorGeoms.southGeom.dispose();
    };
  }, [statorGeoms]);

  useFrame((state, delta) => {
    if (isRunning) {
      stepCutawaySolver(
        solverRef.current,
        psuRef.current,
        funcGenRef.current,
        paramsRef.current,
        delta,
        speed,
      );
    }

    const readout = resolveCutawayReadout(
      'dc_motor',
      latestResultRef.current,
      solverRef.current.lastResult,
    );

    const omega = readout?.omega ?? 0; // rad/s
    const rpm = readout?.rpm ?? (omega * 60) / (2 * Math.PI);
    const ia = readout?.current ?? 0;
    const backEmf = readout?.backEmf ?? 0;

    // Spin rotor & commutator smoothly matching live solver omega sign & speed
    if (rotorGroupRef.current && isRunning) {
      // Visual angular speed tracks omega linearly at low speed, smoothly compressed above 22 rad/s to avoid 60Hz aliasing
      const absOmega = Math.abs(omega);
      const visualOmega =
        absOmega <= 22
          ? omega
          : Math.sign(omega) * (22 + Math.log1p(absOmega - 22) * 5.2);
      rotorGroupRef.current.rotation.x += visualOmega * delta;
    }

    // Subtle commutation spark shimmer on carbon brushes when spinning under current
    const sparkActive = isRunning && Math.abs(omega) > 2 && Math.abs(ia) > 0.08;
    const t = state.clock.elapsedTime;
    if (sparkLeftRef.current) {
      sparkLeftRef.current.visible = sparkActive && Math.sin(t * 47) > 0.35;
    }
    if (sparkRightRef.current) {
      sparkRightRef.current.visible = sparkActive && Math.cos(t * 53) > 0.35;
    }

    const now = state.clock.elapsedTime;
    if (now - lastHudTsRef.current >= 0.065) {
      lastHudTsRef.current = now;
      const dirLabel = Math.abs(omega) < 0.2 ? 'STOPPED' : omega > 0 ? 'CW (+ω)' : 'CCW (−ω)';
      onUpdateHud(
        `${Math.round(rpm)} RPM`,
        `${ia.toFixed(2)} A`,
        `${backEmf.toFixed(2)} V`,
        `${dirLabel} · ω=${omega.toFixed(1)} rad/s`,
      );
    }
  });

  const rotorPoles = [0, 1, 2, 3, 4, 5];
  const commSegments = [0, 1, 2, 3, 4, 5, 6, 7];
  const shellOpacity = Math.min(Math.max(casingOpacity, 0.03), 1);
  const motorCenterY = 1.52;

  return (
    <group name="dc-motor-cutaway">
      <InspectionPedestal width={5.8} depth={3.4} />

      {/* Machined Aluminum Motor Mounting Cradle */}
      <group position={[0, 0.15, 0]}>
        {[-1.1, 0.6].map((cx, i) => (
          <mesh key={i} position={[cx, 0.44, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.26, 0.88, 1.55]} />
            <meshStandardMaterial color="#475569" metalness={0.8} roughness={0.34} />
          </mesh>
        ))}

        {/* Motor Assembly Centered at y = motorCenterY */}
        <group position={[0, motorCenterY, 0]}>
          {/* Permanent-Magnet Stator: Red North Pole & Blue South Pole */}
          <group position={[-0.25, 0, 0]}>
            <mesh geometry={statorGeoms.northGeom} castShadow receiveShadow>
              <meshStandardMaterial color="#dc2626" metalness={0.35} roughness={0.38} />
            </mesh>
            <mesh geometry={statorGeoms.southGeom} castShadow receiveShadow>
              <meshStandardMaterial color="#2563eb" metalness={0.35} roughness={0.38} />
            </mesh>
            <Html position={[0, 0, 1.38]} center distanceFactor={9} style={{ pointerEvents: 'none' }}>
              <span className="px-1.5 py-0.5 rounded bg-red-950/90 border border-red-400/60 text-[10px] font-bold vb-mono text-red-200">
                N
              </span>
            </Html>
            <Html position={[0, 0, -1.38]} center distanceFactor={9} style={{ pointerEvents: 'none' }}>
              <span className="px-1.5 py-0.5 rounded bg-blue-950/90 border border-blue-400/60 text-[10px] font-bold vb-mono text-blue-200">
                S
              </span>
            </Html>
          </group>

          {/* SPINNING LAMINATED ROTOR + COPPER SEGMENTED COMMUTATOR + DRIVE SHAFT */}
          <group ref={rotorGroupRef} name="motor-rotor-shaft">
            {/* Polished Steel Drive Shaft running along X axis */}
            <mesh position={[0.45, 0, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[0.14, 0.14, 4.35, 24]} />
              <meshStandardMaterial color="#d8e0ea" metalness={0.94} roughness={0.18} />
            </mesh>

            {/* High-Contrast Rotation Indicator Keyway Collar on Front Shaft */}
            <group position={[2.25, 0, 0]}>
              <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
                <cylinderGeometry args={[0.26, 0.26, 0.34, 24]} />
                <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.32} />
              </mesh>
              {/* Cyan & Amber Visual Orientation Bars so rotation direction is unmistakable */}
              <mesh position={[0, 0.25, 0]}>
                <boxGeometry args={[0.36, 0.08, 0.09]} />
                <meshStandardMaterial color="#38bdf8" emissive="#0284c7" emissiveIntensity={0.65} />
              </mesh>
              <mesh position={[0, -0.25, 0]}>
                <boxGeometry args={[0.36, 0.08, 0.09]} />
                <meshStandardMaterial color="#facc15" emissive="#ca8a04" emissiveIntensity={0.55} />
              </mesh>
            </group>

            {/* Laminated Armature Core Stack (centered at x = -0.25) */}
            <group position={[-0.25, 0, 0]}>
              {Array.from({ length: 10 }, (_, idx) => (
                <mesh
                  key={idx}
                  position={[-0.63 + idx * 0.14, 0, 0]}
                  rotation={[0, 0, Math.PI / 2]}
                  castShadow
                >
                  <cylinderGeometry args={[0.62, 0.62, 0.11, 18]} />
                  <meshStandardMaterial
                    color={idx % 2 === 0 ? '#64748b' : '#475569'}
                    metalness={0.84}
                    roughness={0.32}
                  />
                </mesh>
              ))}

              {/* 6 Radial Slotted Armature Teeth + Copper Rotor Windings */}
              {rotorPoles.map((idx) => {
                const angle = (idx / rotorPoles.length) * Math.PI * 2;
                return (
                  <group key={idx} rotation={[angle, 0, 0]}>
                    {/* Laminated Pole Shoe */}
                    <mesh position={[0, 0.72, 0]} castShadow>
                      <boxGeometry args={[1.38, 0.18, 0.34]} />
                      <meshStandardMaterial color="#738294" metalness={0.86} roughness={0.28} />
                    </mesh>
                    {/* Copper Rotor Winding Bundle */}
                    <mesh position={[0, 0.56, 0]} castShadow>
                      <boxGeometry args={[1.48, 0.22, 0.26]} />
                      <meshStandardMaterial color="#cf6e32" metalness={0.88} roughness={0.24} />
                    </mesh>
                  </group>
                );
              })}
            </group>

            {/* Copper Segmented Commutator (x = +1.02) */}
            <group position={[1.02, 0, 0]}>
              {/* Dark Mica Insulation Hub */}
              <mesh rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.36, 0.36, 0.58, 24]} />
                <meshStandardMaterial color="#181b20" roughness={0.75} />
              </mesh>
              {/* 8 Copper Commutator Bars with Mica Gap Slots */}
              {commSegments.map((idx) => {
                const angle = (idx / commSegments.length) * Math.PI * 2;
                return (
                  <group key={idx} rotation={[angle, 0, 0]}>
                    <mesh position={[0, 0.37, 0]} castShadow>
                      <boxGeometry args={[0.56, 0.06, 0.21]} />
                      <meshStandardMaterial color="#e08444" metalness={0.92} roughness={0.2} />
                    </mesh>
                  </group>
                );
              })}
            </group>
          </group>

          {/* Stationary Carbon Brushes + Brass Brush Holders pressing on Commutator (x = +1.02) */}
          {[
            { side: 1, leadColor: '#dc2626', sparkRef: sparkLeftRef },
            { side: -1, leadColor: '#1e293b', sparkRef: sparkRightRef },
          ].map(({ side, leadColor, sparkRef }) => (
            <group key={side} position={[1.02, 0, side * 0.64]}>
              {/* Dark Graphite Carbon Brush block */}
              <mesh position={[0, 0, -side * 0.11]} castShadow>
                <boxGeometry args={[0.26, 0.18, 0.28]} />
                <meshStandardMaterial color="#1d2229" roughness={0.82} metalness={0.22} />
              </mesh>
              {/* Brass Brush Holder Cage */}
              <mesh position={[0, 0, side * 0.12]} castShadow>
                <boxGeometry args={[0.32, 0.24, 0.3]} />
                <meshStandardMaterial color="#d4a74a" metalness={0.9} roughness={0.24} />
              </mesh>
              {/* Brush Terminal Lead */}
              <mesh position={[0, -0.35, side * 0.24]}>
                <cylinderGeometry args={[0.032, 0.032, 0.72, 10]} />
                <meshStandardMaterial color={leadColor} roughness={0.45} />
              </mesh>
              {/* Commutation Micro-Spark Glow */}
              <mesh ref={sparkRef} visible={false} position={[0, 0, -side * 0.24]}>
                <sphereGeometry args={[0.075, 10, 10]} />
                <meshBasicMaterial color="#7dd3fc" />
              </mesh>
            </group>
          ))}

          {/* Cutaway Cylindrical Steel Motor Housing (Controlled by X-Ray Casing Slider) */}
          <group position={[0.18, 0, 0]}>
            <mesh rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry
                args={[1.38, 1.38, 2.95, 36, 1, true, Math.PI * 0.15, Math.PI * 1.45]}
              />
              <meshPhysicalMaterial
                color="#334155"
                metalness={0.75}
                roughness={0.32}
                side={THREE.DoubleSide}
                transparent={shellOpacity < 0.96}
                opacity={shellOpacity}
                depthWrite={shellOpacity >= 0.94}
              />
            </mesh>
            {/* Front & Rear End-Bell Rings */}
            {[-1.48, 1.48].map((ex, i) => (
              <mesh key={i} position={[ex, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
                <ringGeometry args={[0.24, 1.38, 32]} />
                <meshStandardMaterial
                  color="#475569"
                  metalness={0.82}
                  roughness={0.3}
                  side={THREE.DoubleSide}
                  transparent={shellOpacity < 0.96}
                  opacity={Math.max(shellOpacity * 0.85, 0.15)}
                  depthWrite={shellOpacity >= 0.94}
                />
              </mesh>
            ))}
          </group>
        </group>
      </group>
    </group>
  );
}

// ============================================================================
// ORCHESTRATOR FOR THE 3-DEVICE CUTAWAY LAB
// ============================================================================

export function ElectricalCutaways3D({
  device,
  psu,
  funcGen,
  params,
  casingOpacity,
  isRunning,
  speed,
  latestResultRef,
  onUpdateHud,
}: ElectricalCutaways3DProps) {
  const psuRef = useRef<BenchPsuSettings>(psu);
  const funcGenRef = useRef<FunctionGenSettings>(funcGen);
  const paramsRef = useRef<CutawayDeviceParams>(params);

  useEffect(() => {
    psuRef.current = psu;
    funcGenRef.current = funcGen;
    paramsRef.current = params;
  }, [psu, funcGen, params]);

  // Persistent MNA solver instance per active cutaway device (re-created cleanly when device switches)
  const solverRef = useRef<CutawaySolverInstance>(
    createCutawaySolver(device, psu, funcGen, params),
  );

  useEffect(() => {
    if (solverRef.current.device !== device) {
      solverRef.current = createCutawaySolver(device, psuRef.current, funcGenRef.current, paramsRef.current);
    }
  }, [device]);

  return (
    <group name="electrical-cutaways-3d">
      {device === 'transformer' && (
        <TransformerCutaway
          solverRef={solverRef}
          psuRef={psuRef}
          funcGenRef={funcGenRef}
          paramsRef={paramsRef}
          turnsRatio={params.turnsRatio}
          latestResultRef={latestResultRef}
          onUpdateHud={onUpdateHud}
          casingOpacity={casingOpacity}
          isRunning={isRunning}
          speed={speed}
        />
      )}
      {device === 'relay' && (
        <RelayCutaway
          solverRef={solverRef}
          psuRef={psuRef}
          funcGenRef={funcGenRef}
          paramsRef={paramsRef}
          latestResultRef={latestResultRef}
          onUpdateHud={onUpdateHud}
          casingOpacity={casingOpacity}
          isRunning={isRunning}
          speed={speed}
        />
      )}
      {device === 'dc_motor' && (
        <DcMotorCutaway
          solverRef={solverRef}
          psuRef={psuRef}
          funcGenRef={funcGenRef}
          paramsRef={paramsRef}
          latestResultRef={latestResultRef}
          onUpdateHud={onUpdateHud}
          casingOpacity={casingOpacity}
          isRunning={isRunning}
          speed={speed}
        />
      )}
    </group>
  );
}
