import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import * as THREE from 'three';
import type {
  Circuit,
  CircuitComponent,
  SimulationResult,
} from '../../engine';
import type { ComponentOverride } from '../../hooks/useSimulation';
import { holePos } from '../Stage2D/breadboardGeometry';
import type { BreadboardComponentPlacement } from '../Stage2D/circuitLayouts';
import { computeResistorBands } from '../Stage2D/utils';
import { BB_TOP_Y, point2DToVec3 } from './coordUtils';

export interface ElectronicParts3DProps {
  circuit: Circuit;
  placements: BreadboardComponentPlacement[];
  componentOverrides: Record<string, ComponentOverride>;
  latestResultRef: RefObject<SimulationResult | null>;
  casingOpacity: number;
  selectedComponentId: string | null;
  onSelectComponent: (componentId: string, clientX: number, clientY: number) => void;
}

interface SharedPartProps {
  component: CircuitComponent;
  placement: BreadboardComponentPlacement;
  override?: ComponentOverride;
  latestResultRef: RefObject<SimulationResult | null>;
  casingOpacity: number;
  isSelected: boolean;
  onSelect: (e: ThreeEvent<MouseEvent>) => void;
}

function usePointerCursor(hovered: boolean) {
  useEffect(() => {
    if (!hovered) return;
    const prev = document.body.style.cursor;
    document.body.style.cursor = 'pointer';
    return () => {
      document.body.style.cursor = prev;
    };
  }, [hovered]);
}

/** Subtle glowing cyan selection / hover halo resting on the breadboard surface. */
function SelectionHalo({
  position,
  radiusX,
  radiusZ,
  visible,
  isSelected,
}: {
  position: [number, number, number];
  radiusX: number;
  radiusZ: number;
  visible: boolean;
  isSelected: boolean;
}) {
  if (!visible) return null;
  return (
    <mesh
      position={[position[0], BB_TOP_Y + 0.012, position[2]]}
      rotation={[-Math.PI / 2, 0, 0]}
      scale={[radiusX, radiusZ, 1]}
    >
      <ringGeometry args={[0.84, 1.0, 32]} />
      <meshBasicMaterial
        color={isSelected ? '#22d3ee' : '#94a3b8'}
        transparent
        opacity={isSelected ? 0.85 : 0.45}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

// ============================================================================
// 1. 4-BAND AXIAL RESISTOR (Live Color Bands + Pulsing Cherry-Red Overheat)
// ============================================================================

function Resistor3D({
  component,
  placement,
  latestResultRef,
  isSelected,
  onSelect,
}: SharedPartProps) {
  const [hovered, setHovered] = useState(false);
  usePointerCursor(hovered);

  const bodyMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const capLeftMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const capRightMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const haloMeshRef = useRef<THREE.Mesh>(null);
  const haloMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const heatLightRef = useRef<THREE.PointLight>(null);

  const resistance = component.type === 'resistor' ? component.resistance : 1000;
  const ratedPower = component.type === 'resistor' ? (component.ratedPower ?? 0.25) : 0.25;
  const bands = useMemo(() => computeResistorBands(resistance), [resistance]);

  const geom = useMemo(() => {
    const start = point2DToVec3(placement.p1, BB_TOP_Y);
    const end = point2DToVec3(placement.p2, BB_TOP_Y);
    const mid = start.clone().add(end).multiplyScalar(0.5);
    const delta = end.clone().sub(start);
    const span = delta.length();
    const angleY = Math.atan2(-delta.z, delta.x);
    const bodyY = BB_TOP_Y + 0.22;
    const bodyLen = Math.min(Math.max(span * 0.54, 0.46), 0.78);
    return { start, end, mid, span, angleY, bodyY, bodyLen };
  }, [placement.p1, placement.p2]);

  // 60fps direct solver read — ZERO React state updates
  useFrame((state) => {
    const res = latestResultRef.current;
    const readout = res?.components[component.id];
    const hasOverheatFault =
      readout?.overheated === true ||
      (readout !== undefined && readout.power > ratedPower * 1.02) ||
      res?.faults.some((f) => f.type === 'OVERHEAT' && f.componentId === component.id) === true;

    const powerRatio = readout ? Math.min(readout.power / Math.max(ratedPower, 0.05), 3) : 0;
    const t = state.clock.elapsedTime;

    let emissiveIntensity = 0;
    if (hasOverheatFault) {
      // Pulsing cherry-red thermal glow
      emissiveIntensity = 1.45 + Math.sin(t * 9.5) * 0.65;
    } else if (powerRatio > 0.65) {
      // Warm thermal stress hint before full overload
      emissiveIntensity = (powerRatio - 0.65) * 0.7;
    }

    const bodyMats = [bodyMatRef.current, capLeftMatRef.current, capRightMatRef.current];
    for (const mat of bodyMats) {
      if (!mat) continue;
      mat.emissive.set(hasOverheatFault ? '#ff1a1a' : '#ea580c');
      mat.emissiveIntensity = emissiveIntensity;
    }

    if (haloMeshRef.current && haloMatRef.current) {
      haloMeshRef.current.visible = hasOverheatFault;
      if (hasOverheatFault) {
        const pulse = 1 + Math.sin(t * 8.0) * 0.14;
        haloMeshRef.current.scale.set(pulse, pulse, pulse);
        haloMatRef.current.opacity = 0.22 + Math.sin(t * 9.5) * 0.1;
      }
    }

    if (heatLightRef.current) {
      heatLightRef.current.intensity = hasOverheatFault ? 1.8 + Math.sin(t * 9.5) * 0.6 : 0;
    }
  });

  const leadHalfSpan = geom.span / 2;
  const bandPositions = [-0.26, -0.09, 0.08, 0.26];

  return (
    <group name={`resistor-${component.id}`}>
      <SelectionHalo
        position={[geom.mid.x, BB_TOP_Y, geom.mid.z]}
        radiusX={geom.span * 0.56}
        radiusZ={0.28}
        visible={hovered || isSelected}
        isSelected={isSelected}
      />

      <group
        position={[geom.mid.x, geom.bodyY, geom.mid.z]}
        rotation={[0, geom.angleY, 0]}
        onClick={onSelect}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        {/* Horizontal axial wire through body */}
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.02, 0.02, geom.span, 10]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.2} />
        </mesh>

        {/* Left & Right vertical legs into breadboard holes */}
        <mesh position={[-leadHalfSpan, -0.14, 0]} castShadow>
          <cylinderGeometry args={[0.02, 0.02, 0.28, 10]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.2} />
        </mesh>
        <mesh position={[leadHalfSpan, -0.14, 0]} castShadow>
          <cylinderGeometry args={[0.02, 0.02, 0.28, 10]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.2} />
        </mesh>
        {/* Bent lead corners */}
        <mesh position={[-leadHalfSpan, 0, 0]}>
          <sphereGeometry args={[0.022, 8, 8]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.2} />
        </mesh>
        <mesh position={[leadHalfSpan, 0, 0]}>
          <sphereGeometry args={[0.022, 8, 8]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.2} />
        </mesh>

        {/* Ceramic body waist */}
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
          <cylinderGeometry args={[0.105, 0.105, geom.bodyLen * 0.72, 20]} />
          <meshStandardMaterial
            ref={bodyMatRef}
            color="#d8b27c"
            roughness={0.48}
            metalness={0.05}
          />
        </mesh>

        {/* Classic thicker ceramic end caps */}
        <mesh position={[-geom.bodyLen * 0.36, 0, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.122, 0.118, geom.bodyLen * 0.26, 20]} />
          <meshStandardMaterial
            ref={capLeftMatRef}
            color="#d4aa72"
            roughness={0.46}
            metalness={0.05}
          />
        </mesh>
        <mesh position={[geom.bodyLen * 0.36, 0, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.118, 0.122, geom.bodyLen * 0.26, 20]} />
          <meshStandardMaterial
            ref={capRightMatRef}
            color="#d4aa72"
            roughness={0.46}
            metalness={0.05}
          />
        </mesh>

        {/* 4 EIA Color Bands (Repainted live whenever resistance changes) */}
        {bands.map((band, idx) => (
          <mesh
            key={idx}
            position={[bandPositions[idx] * geom.bodyLen, 0, 0]}
            rotation={[0, 0, Math.PI / 2]}
          >
            <cylinderGeometry
              args={[
                idx === 0 || idx === 3 ? 0.124 : 0.108,
                idx === 0 || idx === 3 ? 0.124 : 0.108,
                geom.bodyLen * 0.088,
                20,
              ]}
            />
            <meshStandardMaterial
              color={band.hex}
              roughness={idx === 3 ? 0.28 : 0.42}
              metalness={idx === 3 ? 0.65 : 0.08}
            />
          </mesh>
        ))}

        {/* Pulsing Cherry-Red Thermal Overheat Halo & Point Light */}
        <mesh ref={haloMeshRef} visible={false} rotation={[0, 0, Math.PI / 2]}>
          <capsuleGeometry args={[0.19, geom.bodyLen * 0.72, 10, 18]} />
          <meshBasicMaterial
            ref={haloMatRef}
            color="#ff2424"
            transparent
            opacity={0.28}
            depthWrite={false}
          />
        </mesh>
        <pointLight
          ref={heatLightRef}
          color="#ff2d1a"
          intensity={0}
          distance={2.2}
          decay={2}
          position={[0, 0.12, 0]}
        />
      </group>
    </group>
  );
}

// ============================================================================
// 2. ELECTROLYTIC CAPACITOR (Brushed Al Can + Polarity Stripe + Bypass Ghost)
// ============================================================================

function Capacitor3D({
  component,
  placement,
  override,
  latestResultRef,
  isSelected,
  onSelect,
}: SharedPartProps) {
  const [hovered, setHovered] = useState(false);
  usePointerCursor(hovered);

  const chargeRingMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const isBypassed = override?.enabled === false;

  const geom = useMemo(() => {
    const pos = point2DToVec3(placement.p1, BB_TOP_Y);
    const neg = point2DToVec3(placement.p2, BB_TOP_Y);
    const mid = pos.clone().add(neg).multiplyScalar(0.5);
    const delta = neg.clone().sub(pos);
    // Point stripe toward negative terminal (cathode)
    const stripeAngle = Math.atan2(delta.x, delta.z);
    return { pos, neg, mid, stripeAngle };
  }, [placement.p1, placement.p2]);

  useFrame(() => {
    const mat = chargeRingMatRef.current;
    if (!mat) return;
    if (isBypassed) {
      mat.opacity = 0;
      return;
    }
    const readout = latestResultRef.current?.components[component.id];
    const v = Math.abs(readout?.voltageDrop ?? 0);
    mat.opacity = Math.min(v / 10, 0.65);
  });

  const liftY = isBypassed ? 0.24 : 0.0;
  const canHeight = 0.68;
  const canRadius = 0.21;
  const canBaseY = BB_TOP_Y + 0.14 + liftY;

  return (
    <group name={`capacitor-${component.id}`}>
      <SelectionHalo
        position={[geom.mid.x, BB_TOP_Y, geom.mid.z]}
        radiusX={0.34}
        radiusZ={0.55}
        visible={hovered || isSelected}
        isSelected={isSelected}
      />

      <group
        onClick={onSelect}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        {/* Two metallic leads descending from capacitor base into p1(+) and p2(-) */}
        {[geom.pos, geom.neg].map((pt, idx) => {
          const leadStart = new THREE.Vector3(
            geom.mid.x + (pt.x - geom.mid.x) * 0.25,
            canBaseY,
            geom.mid.z + (pt.z - geom.mid.z) * 0.25,
          );
          const leadMid = new THREE.Vector3(pt.x, BB_TOP_Y + 0.08 + liftY * 0.4, pt.z);
          const leadEnd = new THREE.Vector3(pt.x, BB_TOP_Y - 0.02 + liftY * 0.5, pt.z);
          const dx = leadMid.x - leadStart.x;
          const dy = leadMid.y - leadStart.y;
          const dz = leadMid.z - leadStart.z;
          const diagLen = Math.hypot(dx, dy, dz);
          return (
            <group key={idx}>
              <mesh
                position={[
                  (leadStart.x + leadMid.x) / 2,
                  (leadStart.y + leadMid.y) / 2,
                  (leadStart.z + leadMid.z) / 2,
                ]}
                quaternion={new THREE.Quaternion().setFromUnitVectors(
                  new THREE.Vector3(0, 1, 0),
                  new THREE.Vector3(dx, dy, dz).normalize(),
                )}
              >
                <cylinderGeometry args={[0.018, 0.018, diagLen, 8]} />
                <meshStandardMaterial
                  color="#cbd5e1"
                  metalness={0.9}
                  roughness={0.22}
                  transparent={isBypassed}
                  opacity={isBypassed ? 0.3 : 1}
                />
              </mesh>
              <mesh position={[leadEnd.x, (leadMid.y + leadEnd.y) / 2, leadEnd.z]}>
                <cylinderGeometry args={[0.018, 0.018, Math.abs(leadMid.y - leadEnd.y) + 0.02, 8]} />
                <meshStandardMaterial
                  color="#cbd5e1"
                  metalness={0.9}
                  roughness={0.22}
                  transparent={isBypassed}
                  opacity={isBypassed ? 0.3 : 1}
                />
              </mesh>
            </group>
          );
        })}

        {/* Main Electrolytic Cylinder Assembly */}
        <group position={[geom.mid.x, canBaseY + canHeight / 2, geom.mid.z]} rotation={[0, geom.stripeAngle, 0]}>
          {/* Insulated Navy Sleeve */}
          <mesh castShadow={!isBypassed} receiveShadow>
            <cylinderGeometry args={[canRadius, canRadius, canHeight, 28]} />
            <meshStandardMaterial
              color={isBypassed ? '#475569' : '#1b3b66'}
              roughness={0.38}
              metalness={0.24}
              transparent={isBypassed}
              opacity={isBypassed ? 0.28 : 1}
              depthWrite={!isBypassed}
            />
          </mesh>

          {/* Brushed Aluminum Top Cap */}
          <mesh position={[0, canHeight / 2 + 0.008, 0]} castShadow={!isBypassed}>
            <cylinderGeometry args={[canRadius * 0.92, canRadius * 0.98, 0.024, 28]} />
            <meshStandardMaterial
              color="#d4dce6"
              metalness={0.9}
              roughness={0.24}
              transparent={isBypassed}
              opacity={isBypassed ? 0.3 : 1}
            />
          </mesh>

          {/* Embossed Pressure Vent Cross on Aluminum Top */}
          <mesh position={[0, canHeight / 2 + 0.022, 0]}>
            <boxGeometry args={[canRadius * 1.15, 0.004, 0.014]} />
            <meshStandardMaterial color="#64748b" metalness={0.8} roughness={0.45} transparent={isBypassed} opacity={isBypassed ? 0.3 : 1} />
          </mesh>
          <mesh position={[0, canHeight / 2 + 0.022, 0]}>
            <boxGeometry args={[0.014, 0.004, canRadius * 1.15]} />
            <meshStandardMaterial color="#64748b" metalness={0.8} roughness={0.45} transparent={isBypassed} opacity={isBypassed ? 0.3 : 1} />
          </mesh>

          {/* Cathode (-) Silver Polarity Stripe curved around the +Z face */}
          <mesh position={[0, 0, 0]} rotation={[0, -0.34, 0]}>
            <cylinderGeometry
              args={[canRadius + 0.003, canRadius + 0.003, canHeight * 0.96, 12, 1, true, 0, 0.68]}
            />
            <meshStandardMaterial
              color={isBypassed ? '#94a3b8' : '#cbd5e1'}
              metalness={0.62}
              roughness={0.3}
              side={THREE.DoubleSide}
              transparent={isBypassed}
              opacity={isBypassed ? 0.32 : 0.95}
            />
          </mesh>

          {/* Minus (-) Polarity Tick Marks along Stripe */}
          {[-0.18, 0, 0.18].map((yOff, idx) => (
            <mesh key={idx} position={[0, yOff, canRadius + 0.006]}>
              <boxGeometry args={[0.018, 0.065, 0.004]} />
              <meshStandardMaterial
                color="#1e293b"
                transparent={isBypassed}
                opacity={isBypassed ? 0.25 : 0.9}
              />
            </mesh>
          ))}

          {/* Subtle Charge Halo Ring near Base */}
          <mesh position={[0, -canHeight / 2 - 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[canRadius * 0.95, canRadius * 1.18, 24]} />
            <meshBasicMaterial
              ref={chargeRingMatRef}
              color="#38bdf8"
              transparent
              opacity={0}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      </group>
    </group>
  );
}

// ============================================================================
// 3. 1N4007 AXIAL DIODE (Black Cylinder + Silver Cathode Ring + Conduction Glow)
// ============================================================================

function Diode3D({
  component,
  placement,
  latestResultRef,
  isSelected,
  onSelect,
}: SharedPartProps) {
  const [hovered, setHovered] = useState(false);
  usePointerCursor(hovered);

  const bodyMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const ringGlowMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const geom = useMemo(() => {
    const start = point2DToVec3(placement.p1, BB_TOP_Y); // Anode
    const end = point2DToVec3(placement.p2, BB_TOP_Y); // Cathode
    const mid = start.clone().add(end).multiplyScalar(0.5);
    const delta = end.clone().sub(start);
    const span = delta.length();
    const angleY = Math.atan2(-delta.z, delta.x);
    const bodyY = BB_TOP_Y + 0.21;
    const bodyLen = Math.min(Math.max(span * 0.48, 0.42), 0.68);
    return { mid, span, angleY, bodyY, bodyLen };
  }, [placement.p1, placement.p2]);

  useFrame(() => {
    const readout = latestResultRef.current?.components[component.id];
    const conducting = readout?.conducting === true && Math.abs(readout.current) > 1e-4;
    const mag = conducting ? Math.min(Math.abs(readout.current) / 0.03, 1) : 0;

    if (bodyMatRef.current) {
      bodyMatRef.current.emissive.set('#f59e0b');
      bodyMatRef.current.emissiveIntensity = conducting ? 0.35 + mag * 0.75 : 0;
    }
    if (ringGlowMatRef.current) {
      ringGlowMatRef.current.opacity = conducting ? 0.35 + mag * 0.45 : 0;
    }
  });

  const leadHalfSpan = geom.span / 2;

  return (
    <group name={`diode-${component.id}`}>
      <SelectionHalo
        position={[geom.mid.x, BB_TOP_Y, geom.mid.z]}
        radiusX={geom.span * 0.48}
        radiusZ={0.28}
        visible={hovered || isSelected}
        isSelected={isSelected}
      />

      <group
        position={[geom.mid.x, geom.bodyY, geom.mid.z]}
        rotation={[0, geom.angleY, 0]}
        onClick={onSelect}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        {/* Axial tinned wire lead */}
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.02, 0.02, geom.span, 10]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.2} />
        </mesh>
        {/* Vertical leads into breadboard holes */}
        <mesh position={[-leadHalfSpan, -0.135, 0]} castShadow>
          <cylinderGeometry args={[0.02, 0.02, 0.27, 10]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.2} />
        </mesh>
        <mesh position={[leadHalfSpan, -0.135, 0]} castShadow>
          <cylinderGeometry args={[0.02, 0.02, 0.27, 10]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.2} />
        </mesh>

        {/* Matte Black DO-41 Epoxy Package */}
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
          <cylinderGeometry args={[0.105, 0.105, geom.bodyLen, 20]} />
          <meshStandardMaterial
            ref={bodyMatRef}
            color="#1b2027"
            roughness={0.52}
            metalness={0.14}
          />
        </mesh>

        {/* Silver Cathode Ring (toward +X = p2 cathode) */}
        <mesh position={[geom.bodyLen * 0.3, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.108, 0.108, geom.bodyLen * 0.16, 20]} />
          <meshStandardMaterial color="#e2e8f0" metalness={0.78} roughness={0.24} />
        </mesh>

        {/* Subtle Warm Forward-Conduction Aura */}
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.142, 0.142, geom.bodyLen * 0.92, 18, 1, true]} />
          <meshBasicMaterial
            ref={ringGlowMatRef}
            color="#fbbf24"
            transparent
            opacity={0}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      </group>
    </group>
  );
}

// ============================================================================
// 4. 5MM DOMED LED (Live PointLight + Emissive + Charred Flicker Overcurrent)
// ============================================================================

const LED_PALETTE: Record<string, { base: string; emissive: string }> = {
  red: { base: '#dc2626', emissive: '#ff2b2b' },
  green: { base: '#16a34a', emissive: '#22ff66' },
  amber: { base: '#d97706', emissive: '#ffaa00' },
  cyan: { base: '#0284c7', emissive: '#38bdf8' },
};

function Led3D({
  component,
  placement,
  latestResultRef,
  isSelected,
  onSelect,
}: SharedPartProps) {
  const [hovered, setHovered] = useState(false);
  usePointerCursor(hovered);

  const domeMatRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const dieMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const ledLightRef = useRef<THREE.PointLight>(null);
  const sparkMeshRef = useRef<THREE.Mesh>(null);
  const warnBadgeRef = useRef<THREE.Group>(null);

  const ledColorKey = component.type === 'led' ? (component.color ?? 'red') : 'red';
  const palette = LED_PALETTE[ledColorKey] ?? LED_PALETTE.red;
  const maxCurrent = component.type === 'led' ? (component.maxCurrent ?? 0.02) : 0.02;

  const geom = useMemo(() => {
    const anode = point2DToVec3(placement.p1, BB_TOP_Y);
    const cathode = point2DToVec3(placement.p2, BB_TOP_Y);
    const mid = anode.clone().add(cathode).multiplyScalar(0.5);
    return { anode, cathode, mid };
  }, [placement.p1, placement.p2]);

  useFrame((state) => {
    const res = latestResultRef.current;
    const readout = res?.components[component.id];
    const burnedOut =
      readout?.burnedOut === true ||
      res?.faults.some((f) => f.type === 'LED_OVERCURRENT' && f.componentId === component.id) === true;
    const conducting = readout?.conducting === true && Math.abs(readout.current) > 1e-4;
    const currentRatio = readout ? Math.min(Math.abs(readout.current) / maxCurrent, 1.3) : 0;
    const t = state.clock.elapsedTime;

    if (domeMatRef.current) {
      if (burnedOut) {
        // Charred dark smoky dome with erratic flickering orange/red failure glow
        const flicker = Math.sin(t * 43) * Math.sin(t * 17) > 0.25 ? 1.4 : 0.12;
        domeMatRef.current.color.set('#1f1717');
        domeMatRef.current.emissive.set('#ff3b0a');
        domeMatRef.current.emissiveIntensity = flicker;
        domeMatRef.current.opacity = 0.88;
      } else if (conducting) {
        domeMatRef.current.color.set(palette.base);
        domeMatRef.current.emissive.set(palette.emissive);
        domeMatRef.current.emissiveIntensity = 0.35 + currentRatio * 2.4;
        domeMatRef.current.opacity = 0.82;
      } else {
        domeMatRef.current.color.set(palette.base);
        domeMatRef.current.emissive.set(palette.emissive);
        domeMatRef.current.emissiveIntensity = 0.03;
        domeMatRef.current.opacity = 0.65;
      }
    }

    if (dieMatRef.current) {
      if (burnedOut) {
        const flicker = Math.sin(t * 53) > 0.3 ? 2.6 : 0.1;
        dieMatRef.current.emissive.set('#ff5500');
        dieMatRef.current.emissiveIntensity = flicker;
      } else {
        dieMatRef.current.emissive.set(palette.emissive);
        dieMatRef.current.emissiveIntensity = conducting ? 1.2 + currentRatio * 3.5 : 0;
      }
    }

    if (ledLightRef.current) {
      if (burnedOut) {
        ledLightRef.current.color.set('#ff4500');
        ledLightRef.current.intensity = Math.sin(t * 43) * Math.sin(t * 19) > 0.2 ? 1.5 : 0.05;
      } else if (conducting) {
        ledLightRef.current.color.set(palette.emissive);
        ledLightRef.current.intensity = 0.4 + currentRatio * 2.2;
      } else {
        ledLightRef.current.intensity = 0;
      }
    }

    if (sparkMeshRef.current) {
      sparkMeshRef.current.visible = burnedOut;
      if (burnedOut) {
        const s = 0.9 + Math.abs(Math.sin(t * 28)) * 0.45;
        sparkMeshRef.current.scale.set(s, s, s);
      }
    }

    if (warnBadgeRef.current) {
      warnBadgeRef.current.visible = burnedOut;
    }
  });

  const baseY = BB_TOP_Y + 0.22;

  return (
    <group name={`led-${component.id}`}>
      <SelectionHalo
        position={[geom.mid.x, BB_TOP_Y, geom.mid.z]}
        radiusX={0.3}
        radiusZ={0.5}
        visible={hovered || isSelected}
        isSelected={isSelected}
      />

      <group
        onClick={onSelect}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        {/* Anode & Cathode Legs descending into breadboard holes */}
        {[geom.anode, geom.cathode].map((pt, idx) => {
          const topX = geom.mid.x + (pt.x - geom.mid.x) * 0.18;
          const topZ = geom.mid.z + (pt.z - geom.mid.z) * 0.18;
          const dx = pt.x - topX;
          const dy = -0.14;
          const dz = pt.z - topZ;
          const len = Math.hypot(dx, dy, dz);
          return (
            <group key={idx}>
              <mesh
                position={[(topX + pt.x) / 2, baseY - 0.07, (topZ + pt.z) / 2]}
                quaternion={new THREE.Quaternion().setFromUnitVectors(
                  new THREE.Vector3(0, 1, 0),
                  new THREE.Vector3(dx, dy, dz).normalize(),
                )}
              >
                <cylinderGeometry args={[0.017, 0.017, len, 8]} />
                <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.18} />
              </mesh>
              <mesh position={[pt.x, BB_TOP_Y + 0.04, pt.z]}>
                <cylinderGeometry args={[0.017, 0.017, 0.12, 8]} />
                <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.18} />
              </mesh>
            </group>
          );
        })}

        {/* 5mm LED Package Body */}
        <group position={[geom.mid.x, baseY, geom.mid.z]}>
          {/* Bottom Epoxy Rim Flange */}
          <mesh position={[0, 0.025, 0]} castShadow>
            <cylinderGeometry args={[0.165, 0.165, 0.05, 24]} />
            <meshStandardMaterial color={palette.base} roughness={0.25} transparent opacity={0.78} />
          </mesh>

          {/* Translucent Cylindrical Barrel + Hemispherical Dome */}
          <mesh position={[0, 0.18, 0]} castShadow>
            <cylinderGeometry args={[0.142, 0.142, 0.28, 24]} />
            <meshPhysicalMaterial
              ref={domeMatRef}
              color={palette.base}
              emissive={palette.emissive}
              emissiveIntensity={0.05}
              roughness={0.14}
              metalness={0.05}
              transmission={0.25}
              transparent
              opacity={0.75}
            />
          </mesh>
          <mesh position={[0, 0.32, 0]}>
            <sphereGeometry args={[0.142, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshPhysicalMaterial
              color={palette.base}
              emissive={palette.emissive}
              emissiveIntensity={0.35}
              roughness={0.14}
              transparent
              opacity={0.72}
            />
          </mesh>

          {/* Internal Metallic Anvil Cup + Glowing Semiconductor Die */}
          <mesh position={[0, 0.14, 0.03]}>
            <boxGeometry args={[0.055, 0.14, 0.025]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
          </mesh>
          <mesh position={[0, 0.13, -0.035]}>
            <boxGeometry args={[0.032, 0.13, 0.02]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
          </mesh>
          <mesh position={[0, 0.21, 0.02]}>
            <boxGeometry args={[0.045, 0.045, 0.045]} />
            <meshStandardMaterial
              ref={dieMatRef}
              color="#ffffff"
              emissive={palette.emissive}
              emissiveIntensity={0}
            />
          </mesh>

          {/* Overload Char/Flicker Halo */}
          <mesh ref={sparkMeshRef} visible={false} position={[0, 0.24, 0]}>
            <sphereGeometry args={[0.21, 16, 16]} />
            <meshBasicMaterial color="#ff3b0a" transparent opacity={0.26} depthWrite={false} />
          </mesh>

          {/* Dynamic LED Point Light illuminating the breadboard */}
          <pointLight
            ref={ledLightRef}
            color={palette.emissive}
            intensity={0}
            distance={2.6}
            decay={2}
            position={[0, 0.38, 0]}
          />

          {/* Floating Burnout Warning Beacon */}
          <group ref={warnBadgeRef} visible={false} position={[0, 0.64, 0]}>
            <Html center distanceFactor={8} style={{ pointerEvents: 'none' }}>
              <div className="px-1.5 py-0.5 rounded bg-red-950/90 border border-red-500/80 text-[9px] font-bold vb-mono text-red-200 whitespace-nowrap shadow-lg">
                OVERCURRENT!
              </div>
            </Html>
          </group>
        </group>
      </group>
    </group>
  );
}

// ============================================================================
// 5. DIP-8 IC (LM741 — X-Ray Casing Reveals Silicon Die + Gold Bond Wires + Clipping)
// ============================================================================

function Dip8Ic3D({
  component,
  placement,
  latestResultRef,
  casingOpacity,
  isSelected,
  onSelect,
}: SharedPartProps) {
  const [hovered, setHovered] = useState(false);
  usePointerCursor(hovered);

  const clipBeaconRef = useRef<THREE.Group>(null);
  const clipRingMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const startCol = placement.dipStartCol;

  const icGeom = useMemo(() => {
    const topPins: THREE.Vector3[] = [];
    const botPins: THREE.Vector3[] = [];
    if (startCol !== undefined) {
      for (let i = 0; i < 4; i++) {
        topPins.push(point2DToVec3(holePos('F', startCol + i), BB_TOP_Y));
        botPins.push(point2DToVec3(holePos('E', startCol + i), BB_TOP_Y));
      }
    } else {
      // DIY placement centered directly at normalized 3D coordinates
      const c = point2DToVec3(placement.center, BB_TOP_Y);
      const pinSpacingX = 0.24;
      const halfDepthZ = 0.26;
      for (let i = 0; i < 4; i++) {
        const px = c.x + (i - 1.5) * pinSpacingX;
        topPins.push(new THREE.Vector3(px, BB_TOP_Y, c.z - halfDepthZ));
        botPins.push(new THREE.Vector3(px, BB_TOP_Y, c.z + halfDepthZ));
      }
    }
    const centerX = (topPins[0].x + topPins[3].x) / 2;
    const centerZ = (topPins[0].z + botPins[0].z) / 2;
    const width = Math.abs(topPins[3].x - topPins[0].x) + 0.24;
    const depth = Math.abs(botPins[0].z - topPins[0].z) - 0.04;

    // 8 delicate gold bond wire TubeGeometries connecting silicon die pads to leadframe fingers
    const bondWireGeoms: THREE.TubeGeometry[] = [];
    const dieHalfX = 0.085;
    const dieHalfZ = 0.075;
    for (let i = 0; i < 4; i++) {
      const localX = topPins[i].x - centerX;
      const diePadX = ((i - 1.5) / 1.5) * dieHalfX;
      // Top side bond wire
      const topCurve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(diePadX, 0.025, -dieHalfZ),
        new THREE.Vector3((diePadX + localX) * 0.5, 0.072, -(dieHalfZ + depth * 0.36) * 0.5),
        new THREE.Vector3(localX, 0.015, -depth * 0.36),
      );
      bondWireGeoms.push(new THREE.TubeGeometry(topCurve, 12, 0.005, 6, false));

      // Bottom side bond wire
      const botCurve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(diePadX, 0.025, dieHalfZ),
        new THREE.Vector3((diePadX + localX) * 0.5, 0.072, (dieHalfZ + depth * 0.36) * 0.5),
        new THREE.Vector3(localX, 0.015, depth * 0.36),
      );
      bondWireGeoms.push(new THREE.TubeGeometry(botCurve, 12, 0.005, 6, false));
    }

    return { topPins, botPins, centerX, centerZ, width, depth, bondWireGeoms };
  }, [placement.center, startCol]);

  useEffect(() => {
    return () => {
      for (const g of icGeom.bondWireGeoms) {
        g.dispose();
      }
    };
  }, [icGeom.bondWireGeoms]);

  useFrame((state) => {
    const res = latestResultRef.current;
    const readout = res?.components[component.id];
    const isClipping =
      readout?.clipping === true ||
      res?.faults.some((f) => f.type === 'RAIL_CLIPPING' && f.componentId === component.id) === true;

    if (clipBeaconRef.current) {
      clipBeaconRef.current.visible = isClipping;
      if (isClipping) {
        const t = state.clock.elapsedTime;
        clipBeaconRef.current.position.y = 0.36 + Math.sin(t * 5.0) * 0.035;
      }
    }
    if (clipRingMatRef.current) {
      if (isClipping) {
        clipRingMatRef.current.opacity = 0.55 + Math.sin(state.clock.elapsedTime * 10) * 0.35;
      } else {
        clipRingMatRef.current.opacity = 0;
      }
    }
  });

  const bodyY = BB_TOP_Y + 0.16;
  const bodyH = 0.18;
  const clampedOpacity = Math.min(Math.max(casingOpacity, 0.04), 1);
  const isXRay = clampedOpacity < 0.96;

  return (
    <group name={`dip8-${component.id}`}>
      <SelectionHalo
        position={[icGeom.centerX, BB_TOP_Y, icGeom.centerZ]}
        radiusX={icGeom.width * 0.72}
        radiusZ={icGeom.depth * 0.85}
        visible={hovered || isSelected}
        isSelected={isSelected}
      />

      <group
        position={[icGeom.centerX, bodyY, icGeom.centerZ]}
        onClick={onSelect}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        {/* 8 Metallic Gull-Wing DIP-8 Pins plunging into Rows F & E */}
        {[...icGeom.topPins, ...icGeom.botPins].map((pinPos, idx) => {
          const lx = pinPos.x - icGeom.centerX;
          const lz = pinPos.z - icGeom.centerZ;
          const signZ = lz < 0 ? -1 : 1;
          return (
            <group key={idx}>
              {/* Horizontal shoulder exiting IC body */}
              <mesh position={[lx, -0.01, lz - signZ * 0.045]} castShadow>
                <boxGeometry args={[0.044, 0.022, 0.1]} />
                <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.2} />
              </mesh>
              {/* Vertical leg descending into breadboard hole */}
              <mesh position={[lx, -0.1, lz]} castShadow>
                <boxGeometry args={[0.032, 0.18, 0.02]} />
                <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.2} />
              </mesh>
            </group>
          );
        })}

        {/* INTERNAL STRUCTURE (Revealed when X-Ray Casing opacity is reduced) */}
        <group name="ic-internal-die">
          {/* Central Copper/Silver Die Paddle */}
          <mesh position={[0, -0.015, 0]}>
            <boxGeometry args={[0.26, 0.014, 0.22]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.88} roughness={0.25} />
          </mesh>

          {/* Iridescent Silicon Die Wafer */}
          <mesh position={[0, 0.004, 0]}>
            <boxGeometry args={[0.19, 0.024, 0.16]} />
            <meshStandardMaterial
              color="#1e40af"
              emissive="#0284c7"
              emissiveIntensity={0.42}
              metalness={0.78}
              roughness={0.18}
            />
          </mesh>

          {/* Micro-circuit Lithography Grid Highlight on Silicon Die */}
          <mesh position={[0, 0.018, 0]}>
            <boxGeometry args={[0.14, 0.003, 0.11]} />
            <meshStandardMaterial
              color="#38bdf8"
              emissive="#38bdf8"
              emissiveIntensity={0.55}
              metalness={0.6}
              roughness={0.2}
            />
          </mesh>

          {/* Internal Leadframe Fingers */}
          {icGeom.topPins.map((pinPos, idx) => {
            const lx = pinPos.x - icGeom.centerX;
            return (
              <group key={idx}>
                <mesh position={[lx, -0.005, -icGeom.depth * 0.34]}>
                  <boxGeometry args={[0.032, 0.012, icGeom.depth * 0.28]} />
                  <meshStandardMaterial color="#b8c4d4" metalness={0.9} roughness={0.22} />
                </mesh>
                <mesh position={[lx, -0.005, icGeom.depth * 0.34]}>
                  <boxGeometry args={[0.032, 0.012, icGeom.depth * 0.28]} />
                  <meshStandardMaterial color="#b8c4d4" metalness={0.9} roughness={0.22} />
                </mesh>
              </group>
            );
          })}

          {/* 8 Gold Bond Wires arching from Silicon Die to Leadframe */}
          {icGeom.bondWireGeoms.map((g, idx) => (
            <mesh key={idx} geometry={g}>
              <meshStandardMaterial
                color="#facc15"
                emissive="#ca8a04"
                emissiveIntensity={0.35}
                metalness={0.95}
                roughness={0.15}
              />
            </mesh>
          ))}
        </group>

        {/* Outer Matte Epoxy DIP-8 Package (Controlled by X-Ray Casing Slider) */}
        <mesh castShadow={!isXRay} receiveShadow>
          <boxGeometry args={[icGeom.width, bodyH, icGeom.depth]} />
          <meshStandardMaterial
            color="#1b2028"
            roughness={0.58}
            metalness={0.12}
            transparent={isXRay}
            opacity={clampedOpacity}
            depthWrite={!isXRay}
          />
        </mesh>

        {/* Pin-1 Semicircular Notch & Dimple */}
        <mesh position={[-icGeom.width / 2 + 0.04, bodyH / 2 + 0.002, 0]}>
          <cylinderGeometry args={[0.055, 0.055, 0.008, 16]} />
          <meshStandardMaterial
            color="#0f141a"
            transparent={isXRay}
            opacity={clampedOpacity}
          />
        </mesh>
        <mesh position={[-icGeom.width / 2 + 0.12, bodyH / 2 + 0.003, icGeom.depth * 0.26]}>
          <cylinderGeometry args={[0.025, 0.025, 0.006, 12]} />
          <meshStandardMaterial
            color="#64748b"
            transparent={isXRay}
            opacity={clampedOpacity}
          />
        </mesh>

        {/* Pulsing Red Clipping Halo around Package */}
        <mesh position={[0, bodyH / 2 + 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[icGeom.width * 0.56, icGeom.width * 0.68, 32]} />
          <meshBasicMaterial
            ref={clipRingMatRef}
            color="#ef4444"
            transparent
            opacity={0}
            side={THREE.DoubleSide}
          />
        </mesh>

        {/* Floating Red Clipping Indicator Badge on RAIL_CLIPPING */}
        <group ref={clipBeaconRef} visible={false} position={[0, 0.38, 0]}>
          <Html center distanceFactor={8} style={{ pointerEvents: 'none' }}>
            <div className="px-2 py-0.5 rounded bg-red-950/92 border border-red-500/80 text-[9.5px] font-bold vb-mono text-red-200 whitespace-nowrap shadow-[0_0_14px_rgba(239,68,68,0.6)]">
              RAIL CLIPPING
            </div>
          </Html>
        </group>
      </group>
    </group>
  );
}

// ============================================================================
// 6. TACTILE SPST SLIDE SWITCH (Lab 07 Relay Coil Switch)
// ============================================================================

function Switch3D({
  component,
  placement,
  isSelected,
  onSelect,
}: SharedPartProps) {
  const [hovered, setHovered] = useState(false);
  usePointerCursor(hovered);

  const closed = component.type === 'switch' ? component.closed : true;
  const geom = useMemo(() => {
    const start = point2DToVec3(placement.p1, BB_TOP_Y);
    const end = point2DToVec3(placement.p2, BB_TOP_Y);
    const mid = start.clone().add(end).multiplyScalar(0.5);
    const span = Math.max(start.distanceTo(end), 0.5);
    return { mid, span };
  }, [placement.p1, placement.p2]);

  return (
    <group name={`switch-${component.id}`}>
      <SelectionHalo
        position={[geom.mid.x, BB_TOP_Y, geom.mid.z]}
        radiusX={0.48}
        radiusZ={0.32}
        visible={hovered || isSelected}
        isSelected={isSelected}
      />
      <group
        position={[geom.mid.x, BB_TOP_Y + 0.14, geom.mid.z]}
        onClick={onSelect}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        <mesh castShadow receiveShadow>
          <boxGeometry args={[Math.min(geom.span, 0.72), 0.22, 0.34]} />
          <meshStandardMaterial color="#1f2937" roughness={0.45} metalness={0.25} />
        </mesh>
        {/* Sliding metallic actuator knob */}
        <mesh position={[closed ? 0.12 : -0.12, 0.17, 0]} castShadow>
          <boxGeometry args={[0.16, 0.16, 0.18]} />
          <meshStandardMaterial
            color={closed ? '#10b981' : '#94a3b8'}
            emissive={closed ? '#10b981' : '#000000'}
            emissiveIntensity={closed ? 0.45 : 0}
            roughness={0.3}
            metalness={0.5}
          />
        </mesh>
      </group>
    </group>
  );
}

// ============================================================================
// 7. MINIATURE BENCH E-I TRANSFORMER (Lab 06 Breadboard Bench)
// ============================================================================

function Transformer3D({
  component,
  placement,
  latestResultRef,
  isSelected,
  onSelect,
}: SharedPartProps) {
  const [hovered, setHovered] = useState(false);
  usePointerCursor(hovered);

  const priMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const secMatRef = useRef<THREE.MeshStandardMaterial>(null);

  const center = useMemo(
    () => point2DToVec3(placement.center, BB_TOP_Y),
    [placement.center],
  );

  useFrame(() => {
    const readout = latestResultRef.current?.components[component.id];
    const mag = Math.min(Math.abs(readout?.primaryVoltage ?? 0) / 8, 1);
    if (priMatRef.current) {
      priMatRef.current.emissive.set('#ea580c');
      priMatRef.current.emissiveIntensity = mag * 0.45;
    }
    if (secMatRef.current) {
      secMatRef.current.emissive.set('#0284c7');
      secMatRef.current.emissiveIntensity = mag * 0.45;
    }
  });

  return (
    <group name={`transformer-${component.id}`}>
      <SelectionHalo
        position={[center.x, BB_TOP_Y, center.z]}
        radiusX={0.85}
        radiusZ={0.62}
        visible={hovered || isSelected}
        isSelected={isSelected}
      />
      <group
        position={[center.x, BB_TOP_Y + 0.36, center.z]}
        onClick={onSelect}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        {/* Laminated silicon steel E-I core */}
        <mesh castShadow receiveShadow>
          <boxGeometry args={[1.28, 0.7, 0.62]} />
          <meshStandardMaterial color="#475569" metalness={0.78} roughness={0.34} />
        </mesh>
        {/* Primary copper coil */}
        <mesh position={[-0.36, 0.02, 0]} castShadow>
          <boxGeometry args={[0.38, 0.56, 0.72]} />
          <meshStandardMaterial ref={priMatRef} color="#c2642a" metalness={0.82} roughness={0.28} />
        </mesh>
        {/* Secondary copper coil */}
        <mesh position={[0.36, 0.02, 0]} castShadow>
          <boxGeometry args={[0.38, 0.56, 0.72]} />
          <meshStandardMaterial ref={secMatRef} color="#b45309" metalness={0.82} roughness={0.28} />
        </mesh>
      </group>
    </group>
  );
}

// ============================================================================
// 8. TRANSLUCENT SPDT RELAY WITH SNAPPING 3D ARMATURE (Lab 07)
// ============================================================================

function Relay3D({
  component,
  placement,
  latestResultRef,
  casingOpacity,
  isSelected,
  onSelect,
}: SharedPartProps) {
  const [hovered, setHovered] = useState(false);
  usePointerCursor(hovered);

  const armatureRef = useRef<THREE.Group>(null);
  const coilMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const noLedMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const snapRef = useRef<number>(0);

  const center = useMemo(
    () => point2DToVec3(placement.center, BB_TOP_Y),
    [placement.center],
  );

  useFrame((_, delta) => {
    const readout = latestResultRef.current?.components[component.id];
    const energized = readout?.energized === true;
    const target = energized ? 1 : 0;
    snapRef.current += (target - snapRef.current) * Math.min(delta * 26, 1);

    if (armatureRef.current) {
      armatureRef.current.rotation.z = THREE.MathUtils.lerp(0.24, -0.24, snapRef.current);
    }
    if (coilMatRef.current) {
      coilMatRef.current.emissive.set('#f97316');
      coilMatRef.current.emissiveIntensity = energized ? 0.85 : 0.02;
    }
    if (noLedMatRef.current) {
      noLedMatRef.current.emissive.set(energized ? '#10b981' : '#f59e0b');
      noLedMatRef.current.emissiveIntensity = 1.6;
    }
  });

  const shellOpacity = Math.min(Math.max(casingOpacity * 0.55, 0.14), 0.72);

  return (
    <group name={`relay-${component.id}`}>
      <SelectionHalo
        position={[center.x, BB_TOP_Y, center.z]}
        radiusX={0.78}
        radiusZ={0.55}
        visible={hovered || isSelected}
        isSelected={isSelected}
      />
      <group
        position={[center.x, BB_TOP_Y + 0.3, center.z]}
        onClick={onSelect}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        {/* Base */}
        <mesh position={[0, -0.24, 0]} castShadow>
          <boxGeometry args={[1.05, 0.1, 0.66]} />
          <meshStandardMaterial color="#181e27" roughness={0.6} />
        </mesh>
        {/* Copper solenoid coil */}
        <mesh position={[-0.26, -0.02, 0]} castShadow>
          <cylinderGeometry args={[0.2, 0.2, 0.36, 20]} />
          <meshStandardMaterial ref={coilMatRef} color="#c86b32" metalness={0.84} roughness={0.28} />
        </mesh>
        {/* Animated hinged metallic armature */}
        <group ref={armatureRef} position={[0.04, 0.16, 0]}>
          <mesh position={[-0.14, 0.02, 0]}>
            <boxGeometry args={[0.34, 0.04, 0.22]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.92} roughness={0.2} />
          </mesh>
          <mesh position={[0.18, -0.06, 0]} rotation={[0, 0, -0.2]}>
            <boxGeometry args={[0.36, 0.025, 0.14]} />
            <meshStandardMaterial color="#f59e0b" metalness={0.88} roughness={0.24} />
          </mesh>
        </group>
        {/* Contact state LED */}
        <mesh position={[0.38, 0.2, 0.2]}>
          <sphereGeometry args={[0.045, 12, 12]} />
          <meshStandardMaterial ref={noLedMatRef} color="#10b981" emissive="#10b981" emissiveIntensity={1.2} />
        </mesh>
        {/* Translucent blue polycarbonate dust cover */}
        <mesh position={[0, 0.04, 0]}>
          <boxGeometry args={[1.06, 0.52, 0.68]} />
          <meshPhysicalMaterial
            color="#0284c7"
            roughness={0.15}
            transparent
            opacity={shellOpacity}
            depthWrite={false}
          />
        </mesh>
      </group>
    </group>
  );
}

// ============================================================================
// 9. BRUSHED DC MOTOR WITH LIVE SPINNING SHAFT & RPM/BACK-EMF BADGE (Lab 07)
// ============================================================================

function DcMotor3D({
  component,
  placement,
  latestResultRef,
  isSelected,
  onSelect,
}: SharedPartProps) {
  const [hovered, setHovered] = useState(false);
  usePointerCursor(hovered);

  const rotorRef = useRef<THREE.Group>(null);
  const telemetryRef = useRef<HTMLDivElement>(null);
  const lastHudTsRef = useRef<number>(0);

  const center = useMemo(
    () => point2DToVec3(placement.center, BB_TOP_Y),
    [placement.center],
  );

  useFrame((state, delta) => {
    const readout = latestResultRef.current?.components[component.id];
    const omega = readout?.omega ?? 0;
    const rpm = Math.round(readout?.rpm ?? 0);
    const eb = readout?.backEmf ?? 0;

    if (rotorRef.current) {
      rotorRef.current.rotation.y += omega * delta * 0.14;
    }

    const now = state.clock.elapsedTime;
    if (telemetryRef.current && now - lastHudTsRef.current >= 0.08) {
      lastHudTsRef.current = now;
      telemetryRef.current.textContent = `${rpm} RPM · Eb ${eb.toFixed(2)}V`;
    }
  });

  return (
    <group name={`dc-motor-${component.id}`}>
      <SelectionHalo
        position={[center.x, BB_TOP_Y, center.z]}
        radiusX={0.58}
        radiusZ={0.58}
        visible={hovered || isSelected}
        isSelected={isSelected}
      />
      <group
        position={[center.x, BB_TOP_Y + 0.34, center.z]}
        onClick={onSelect}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        {/* Brushed steel cylindrical stator casing */}
        <mesh castShadow receiveShadow>
          <cylinderGeometry args={[0.36, 0.36, 0.62, 28]} />
          <meshStandardMaterial color="#64748b" metalness={0.84} roughness={0.32} />
        </mesh>
        {/* Top bearing end-bell */}
        <mesh position={[0, 0.32, 0]} castShadow>
          <cylinderGeometry args={[0.34, 0.36, 0.06, 28]} />
          <meshStandardMaterial color="#1e293b" metalness={0.4} roughness={0.5} />
        </mesh>
        {/* Spinning shaft & propeller indicator */}
        <group ref={rotorRef} position={[0, 0.42, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.045, 0.045, 0.24, 14]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.94} roughness={0.18} />
          </mesh>
          <mesh position={[0, 0.08, 0]} castShadow>
            <boxGeometry args={[0.68, 0.028, 0.1]} />
            <meshStandardMaterial color="#38bdf8" emissive="#0284c7" emissiveIntensity={0.35} roughness={0.25} />
          </mesh>
          <mesh position={[0, 0.08, 0]} rotation={[0, Math.PI / 2, 0]} castShadow>
            <boxGeometry args={[0.68, 0.028, 0.1]} />
            <meshStandardMaterial color="#7dd3fc" emissive="#0284c7" emissiveIntensity={0.25} roughness={0.25} />
          </mesh>
        </group>

        <Html position={[0, 0.78, 0]} center distanceFactor={8} style={{ pointerEvents: 'none' }}>
          <div
            ref={telemetryRef}
            className="px-1.5 py-0.5 rounded bg-[#0b1416]/90 border border-cyan-500/50 text-[9px] font-bold vb-mono text-cyan-300 whitespace-nowrap shadow-md"
          >
            0 RPM · Eb 0.00V
          </div>
        </Html>
      </group>
    </group>
  );
}

// ============================================================================
// 10. ROTARY POTENTIOMETER (Blue Trimpot Housing + Live Rotating Wiper Dial)
// ============================================================================

function Potentiometer3D({
  component,
  placement,
  isSelected,
  onSelect,
}: SharedPartProps) {
  const [hovered, setHovered] = useState(false);
  usePointerCursor(hovered);

  const center = useMemo(() => point2DToVec3(placement.center, BB_TOP_Y), [placement.center]);
  const pos = component.type === 'potentiometer' ? component.position : 0.5;
  const knobAngle = (0.5 - pos) * Math.PI * 1.5;

  return (
    <group name={`potentiometer-${component.id}`}>
      <SelectionHalo
        position={[center.x, BB_TOP_Y, center.z]}
        radiusX={0.44}
        radiusZ={0.44}
        visible={hovered || isSelected}
        isSelected={isSelected}
      />
      <group
        position={[center.x, BB_TOP_Y + 0.22, center.z]}
        onClick={onSelect}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        {/* 3 metallic PCB leads */}
        {[-0.18, 0, 0.18].map((lx, idx) => (
          <mesh key={idx} position={[lx, -0.14, 0]} castShadow>
            <cylinderGeometry args={[0.02, 0.02, 0.24, 8]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.2} />
          </mesh>
        ))}
        {/* Blue trimpot body */}
        <mesh castShadow receiveShadow>
          <boxGeometry args={[0.56, 0.34, 0.56]} />
          <meshStandardMaterial color="#1d4ed8" roughness={0.42} metalness={0.14} />
        </mesh>
        {/* Rotating brass & cyan wiper dial */}
        <group position={[0, 0.22, 0]} rotation={[0, knobAngle, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.17, 0.19, 0.14, 24]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.85} roughness={0.24} />
          </mesh>
          <mesh position={[0, 0.08, -0.07]}>
            <boxGeometry args={[0.04, 0.025, 0.14]} />
            <meshStandardMaterial color="#22d3ee" emissive="#22d3ee" emissiveIntensity={0.65} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

// ============================================================================
// 11. GLASS DO-35 ZENER DIODE (Amber Glass + Black Cathode Band + Reg Halo)
// ============================================================================

function Zener3D({
  component,
  placement,
  latestResultRef,
  isSelected,
  onSelect,
}: SharedPartProps) {
  const [hovered, setHovered] = useState(false);
  usePointerCursor(hovered);

  const bodyMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const haloMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const geom = useMemo(() => {
    const start = point2DToVec3(placement.p1, BB_TOP_Y);
    const end = point2DToVec3(placement.p2, BB_TOP_Y);
    const mid = start.clone().add(end).multiplyScalar(0.5);
    const delta = end.clone().sub(start);
    const span = Math.max(delta.length(), 0.5);
    const angleY = Math.atan2(-delta.z, delta.x);
    const bodyLen = Math.min(Math.max(span * 0.48, 0.4), 0.66);
    return { mid, span, angleY, bodyLen };
  }, [placement.p1, placement.p2]);

  useFrame(() => {
    const readout = latestResultRef.current?.components[component.id];
    const zState = readout?.zenerState ?? 'blocking';
    if (bodyMatRef.current) {
      if (zState === 'breakdown') {
        bodyMatRef.current.emissive.set('#22d3ee');
        bodyMatRef.current.emissiveIntensity = 1.05;
      } else if (zState === 'forward') {
        bodyMatRef.current.emissive.set('#22c55e');
        bodyMatRef.current.emissiveIntensity = 0.7;
      } else {
        bodyMatRef.current.emissiveIntensity = 0.05;
      }
    }
    if (haloMatRef.current) {
      haloMatRef.current.opacity = zState === 'breakdown' ? 0.42 : 0;
    }
  });

  const leadHalf = geom.span / 2;

  return (
    <group name={`zener-${component.id}`}>
      <SelectionHalo
        position={[geom.mid.x, BB_TOP_Y, geom.mid.z]}
        radiusX={geom.span * 0.5}
        radiusZ={0.28}
        visible={hovered || isSelected}
        isSelected={isSelected}
      />
      <group
        position={[geom.mid.x, BB_TOP_Y + 0.21, geom.mid.z]}
        rotation={[0, geom.angleY, 0]}
        onClick={onSelect}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.019, 0.019, geom.span, 10]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.2} />
        </mesh>
        <mesh position={[-leadHalf, -0.135, 0]} castShadow>
          <cylinderGeometry args={[0.019, 0.019, 0.27, 10]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.2} />
        </mesh>
        <mesh position={[leadHalf, -0.135, 0]} castShadow>
          <cylinderGeometry args={[0.019, 0.019, 0.27, 10]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.2} />
        </mesh>
        {/* Amber DO-35 glass body */}
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.095, 0.095, geom.bodyLen, 20]} />
          <meshStandardMaterial
            ref={bodyMatRef}
            color="#ea580c"
            roughness={0.25}
            metalness={0.18}
          />
        </mesh>
        {/* Dark cathode band */}
        <mesh position={[geom.bodyLen * 0.3, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.099, 0.099, geom.bodyLen * 0.16, 20]} />
          <meshStandardMaterial color="#0f172a" roughness={0.4} metalness={0.2} />
        </mesh>
        {/* Breakdown cyan regulation halo */}
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.14, 0.14, geom.bodyLen * 0.94, 18, 1, true]} />
          <meshBasicMaterial
            ref={haloMatRef}
            color="#22d3ee"
            transparent
            opacity={0}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      </group>
    </group>
  );
}

// ============================================================================
// 12. COPPER-WOUND AXIAL INDUCTOR
// ============================================================================

function Inductor3D({
  component,
  placement,
  isSelected,
  onSelect,
}: SharedPartProps) {
  const [hovered, setHovered] = useState(false);
  usePointerCursor(hovered);

  const geom = useMemo(() => {
    const start = point2DToVec3(placement.p1, BB_TOP_Y);
    const end = point2DToVec3(placement.p2, BB_TOP_Y);
    const mid = start.clone().add(end).multiplyScalar(0.5);
    const delta = end.clone().sub(start);
    const span = Math.max(delta.length(), 0.5);
    const angleY = Math.atan2(-delta.z, delta.x);
    return { mid, span, angleY };
  }, [placement.p1, placement.p2]);

  const leadHalf = geom.span / 2;
  const turns = [-0.22, -0.13, -0.04, 0.05, 0.14, 0.23];

  return (
    <group name={`inductor-${component.id}`}>
      <SelectionHalo
        position={[geom.mid.x, BB_TOP_Y, geom.mid.z]}
        radiusX={geom.span * 0.52}
        radiusZ={0.3}
        visible={hovered || isSelected}
        isSelected={isSelected}
      />
      <group
        position={[geom.mid.x, BB_TOP_Y + 0.22, geom.mid.z]}
        rotation={[0, geom.angleY, 0]}
        onClick={onSelect}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.02, 0.02, geom.span, 10]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.2} />
        </mesh>
        <mesh position={[-leadHalf, -0.14, 0]} castShadow>
          <cylinderGeometry args={[0.02, 0.02, 0.28, 10]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.2} />
        </mesh>
        <mesh position={[leadHalf, -0.14, 0]} castShadow>
          <cylinderGeometry args={[0.02, 0.02, 0.28, 10]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.2} />
        </mesh>
        {/* Ferrite core */}
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.095, 0.095, 0.58, 18]} />
          <meshStandardMaterial color="#334155" roughness={0.55} metalness={0.35} />
        </mesh>
        {/* Enameled copper windings */}
        {turns.map((tx, idx) => (
          <mesh key={idx} position={[tx, 0, 0]} rotation={[0, Math.PI / 2, 0]} castShadow>
            <torusGeometry args={[0.115, 0.036, 12, 22]} />
            <meshStandardMaterial color="#d97736" metalness={0.86} roughness={0.25} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

// ============================================================================
// 13. TRANSISTOR 3D PACKAGES (TO-92 NPN BJT & TO-220/TO-92 N-MOSFET)
// ============================================================================

function Transistor3D({
  component,
  placement,
  latestResultRef,
  isSelected,
  onSelect,
}: SharedPartProps) {
  const [hovered, setHovered] = useState(false);
  usePointerCursor(hovered);

  const isMosfet = component.type === 'nmos';
  const bodyMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const heatLightRef = useRef<THREE.PointLight>(null);

  const maxPower =
    component.type === 'npn_bjt'
      ? (component.maxPower ?? 0.625)
      : component.type === 'nmos'
        ? (component.maxPower ?? 1.0)
        : 0.625;

  const center = useMemo(() => point2DToVec3(placement.center, BB_TOP_Y), [placement.center]);

  useFrame((state) => {
    const res = latestResultRef.current;
    const readout = res?.components[component.id];
    const power = readout?.power ?? 0;
    const overheated = readout?.overheated === true || power > maxPower * 1.02;
    const ratio = Math.min(power / Math.max(maxPower, 0.05), 3);
    const t = state.clock.elapsedTime;

    if (bodyMatRef.current) {
      if (overheated) {
        bodyMatRef.current.emissive.set('#ff1f1f');
        bodyMatRef.current.emissiveIntensity = 1.2 + Math.sin(t * 9.5) * 0.55;
      } else if (ratio > 0.55) {
        bodyMatRef.current.emissive.set('#ea580c');
        bodyMatRef.current.emissiveIntensity = (ratio - 0.55) * 0.65;
      } else {
        bodyMatRef.current.emissive.set('#000000');
        bodyMatRef.current.emissiveIntensity = 0;
      }
    }
    if (heatLightRef.current) {
      heatLightRef.current.intensity = overheated ? 1.5 + Math.sin(t * 9.5) * 0.5 : 0;
    }
  });

  const leadXs = isMosfet ? [-0.17, 0, 0.17] : [-0.12, 0, 0.12];
  const silkscreen = isMosfet ? '2N7000' : '2N2222';
  const pinLabel = isMosfet ? 'G  D  S' : 'E  B  C';

  return (
    <group name={`transistor-${component.id}`}>
      <SelectionHalo
        position={[center.x, BB_TOP_Y, center.z]}
        radiusX={isMosfet ? 0.42 : 0.34}
        radiusZ={0.34}
        visible={hovered || isSelected}
        isSelected={isSelected}
      />

      <group
        position={[center.x, BB_TOP_Y, center.z]}
        onClick={onSelect}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        {/* 3 Formed Metallic Leads */}
        {leadXs.map((lx, idx) => (
          <group key={idx}>
            <mesh position={[lx, 0.14, 0]} castShadow>
              <cylinderGeometry args={[0.02, 0.02, 0.28, 10]} />
              <meshStandardMaterial color="#d4dce6" metalness={0.92} roughness={0.2} />
            </mesh>
            {/* Solder fillet / tie-point pin cap */}
            <mesh position={[lx, 0.015, 0]}>
              <cylinderGeometry args={[0.032, 0.028, 0.03, 10]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.28} />
            </mesh>
          </group>
        ))}

        {isMosfet ? (
          /* TO-220 Power N-MOSFET Package with Brushed Aluminum Heatsink Tab */
          <group position={[0, 0.56, 0]}>
            {/* Matte Dark Epoxy Molded Body */}
            <mesh castShadow receiveShadow>
              <boxGeometry args={[0.56, 0.52, 0.22]} />
              <meshStandardMaterial
                ref={bodyMatRef}
                color="#181c22"
                roughness={0.44}
                metalness={0.18}
              />
            </mesh>
            {/* Top Beveled Flat Face Accent */}
            <mesh position={[0, 0.22, 0.095]}>
              <boxGeometry args={[0.54, 0.08, 0.04]} />
              <meshStandardMaterial color="#252c36" roughness={0.38} metalness={0.25} />
            </mesh>
            {/* Brushed Aluminum Heatsink Backplate & Top Tab */}
            <mesh position={[0, 0.18, -0.125]} castShadow>
              <boxGeometry args={[0.56, 0.88, 0.045]} />
              <meshStandardMaterial color="#cbd5e1" metalness={0.88} roughness={0.26} />
            </mesh>
            {/* Mounting Hole Ring on Tab */}
            <mesh position={[0, 0.44, -0.102]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.085, 0.085, 0.06, 20]} />
              <meshStandardMaterial color="#1e293b" metalness={0.4} roughness={0.6} />
            </mesh>
            <Html position={[0, 0.02, 0.14]} center distanceFactor={6.2} style={{ pointerEvents: 'none' }}>
              <div className="px-1 py-0.5 rounded bg-black/40 text-center leading-tight">
                <div className="text-[7px] font-bold vb-mono text-slate-200 tracking-wider">{silkscreen}</div>
                <div className="text-[5.5px] vb-mono text-violet-300">{component.id} · {pinLabel}</div>
              </div>
            </Html>
          </group>
        ) : (
          /* TO-92 Dark-Epoxy D-Profile NPN BJT Package */
          <group position={[0, 0.48, 0]}>
            {/* Rounded Back Half-Cylinder */}
            <mesh castShadow receiveShadow>
              <cylinderGeometry args={[0.21, 0.21, 0.42, 22, 1, false, Math.PI / 2, Math.PI]} />
              <meshStandardMaterial
                ref={bodyMatRef}
                color="#171b21"
                roughness={0.42}
                metalness={0.16}
              />
            </mesh>
            {/* Flat Front Face (D-Profile) */}
            <mesh position={[0, 0, 0.025]} castShadow>
              <boxGeometry args={[0.42, 0.42, 0.06]} />
              <meshStandardMaterial color="#1d232b" roughness={0.36} metalness={0.2} />
            </mesh>
            {/* Subtle Chamfered Top Crown */}
            <mesh position={[0, 0.21, -0.04]} castShadow>
              <boxGeometry args={[0.38, 0.03, 0.18]} />
              <meshStandardMaterial color="#2a323e" roughness={0.38} metalness={0.24} />
            </mesh>
            <Html position={[0, 0.02, 0.08]} center distanceFactor={5.8} style={{ pointerEvents: 'none' }}>
              <div className="px-1 py-0.5 rounded bg-black/45 text-center leading-tight">
                <div className="text-[7px] font-bold vb-mono text-slate-200 tracking-wider">{silkscreen}</div>
                <div className="text-[5.5px] vb-mono text-emerald-300">{component.id} · {pinLabel}</div>
              </div>
            </Html>
          </group>
        )}

        <pointLight
          ref={heatLightRef}
          color="#ff2d1a"
          intensity={0}
          distance={2.0}
          decay={2}
          position={[0, 0.52, 0.2]}
        />
      </group>
    </group>
  );
}

// ============================================================================
// 14. DIY SOURCE & GROUND TERMINAL MODULES (DC Source, AC Function Gen, Ground)
// ============================================================================

function BenchSource3D({
  component,
  placement,
  isSelected,
  onSelect,
}: SharedPartProps) {
  const [hovered, setHovered] = useState(false);
  usePointerCursor(hovered);

  const center = useMemo(() => point2DToVec3(placement.center, BB_TOP_Y), [placement.center]);
  const isAc = component.type === 'ac_source';
  const accent = isAc ? '#facc15' : '#39ff9c';
  const badgeText =
    component.type === 'dc_source'
      ? `${component.voltage.toFixed(1)}V DC`
      : component.type === 'ac_source'
        ? `${(component.amplitude * 2).toFixed(0)}Vpp ${Math.round(component.frequency)}Hz`
        : component.id;

  return (
    <group name={`source-${component.id}`}>
      <SelectionHalo
        position={[center.x, BB_TOP_Y, center.z]}
        radiusX={0.52}
        radiusZ={0.44}
        visible={hovered || isSelected}
        isSelected={isSelected}
      />
      <group
        position={[center.x, BB_TOP_Y + 0.24, center.z]}
        onClick={onSelect}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        <mesh castShadow receiveShadow>
          <boxGeometry args={[0.72, 0.44, 0.56]} />
          <meshStandardMaterial color="#1f2731" metalness={0.55} roughness={0.38} />
        </mesh>
        <mesh position={[0, 0.225, 0]}>
          <boxGeometry args={[0.64, 0.02, 0.48]} />
          <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.35} roughness={0.35} />
        </mesh>
        {/* Red (+) and Black (-) binding posts */}
        <mesh position={[-0.18, 0.3, 0]} castShadow>
          <cylinderGeometry args={[0.075, 0.075, 0.14, 16]} />
          <meshStandardMaterial color={isAc ? '#eab308' : '#dc2626'} roughness={0.38} />
        </mesh>
        <mesh position={[0.18, 0.3, 0]} castShadow>
          <cylinderGeometry args={[0.075, 0.075, 0.14, 16]} />
          <meshStandardMaterial color="#0f172a" roughness={0.45} />
        </mesh>
        <Html position={[0, 0.62, 0]} center distanceFactor={8.5} style={{ pointerEvents: 'none' }}>
          <div className="px-1.5 py-0.5 rounded bg-[#0b1416]/90 border border-slate-600/70 text-[8.5px] font-bold vb-mono text-slate-100 whitespace-nowrap shadow">
            {component.id} · {badgeText}
          </div>
        </Html>
      </group>
    </group>
  );
}

function GroundLug3D({
  component,
  placement,
  isSelected,
  onSelect,
}: SharedPartProps) {
  const [hovered, setHovered] = useState(false);
  usePointerCursor(hovered);
  const center = useMemo(() => point2DToVec3(placement.center, BB_TOP_Y), [placement.center]);

  return (
    <group name={`ground-${component.id}`}>
      <SelectionHalo
        position={[center.x, BB_TOP_Y, center.z]}
        radiusX={0.34}
        radiusZ={0.34}
        visible={hovered || isSelected}
        isSelected={isSelected}
      />
      <group
        position={[center.x, BB_TOP_Y + 0.12, center.z]}
        onClick={onSelect}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        <mesh castShadow>
          <cylinderGeometry args={[0.16, 0.2, 0.1, 18]} />
          <meshStandardMaterial color="#16a34a" emissive="#15803d" emissiveIntensity={0.3} roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.14, 0]} castShadow>
          <cylinderGeometry args={[0.055, 0.055, 0.22, 14]} />
          <meshStandardMaterial color="#d4a74a" metalness={0.9} roughness={0.22} />
        </mesh>
        <Html position={[0, 0.42, 0]} center distanceFactor={9} style={{ pointerEvents: 'none' }}>
          <span className="px-1 py-0.5 rounded bg-[#0b1416]/90 border border-emerald-500/50 text-[8px] font-bold vb-mono text-emerald-300">
            GND
          </span>
        </Html>
      </group>
    </group>
  );
}

// ============================================================================
// ORCHESTRATOR FOR ALL ACTIVE BREADBOARD COMPONENTS
// ============================================================================

export function ElectronicParts3D({
  circuit,
  placements,
  componentOverrides,
  latestResultRef,
  casingOpacity,
  selectedComponentId,
  onSelectComponent,
}: ElectronicParts3DProps) {
  const componentMap = useMemo(() => {
    const map = new Map<string, CircuitComponent>();
    for (const comp of circuit.components) {
      map.set(comp.id, comp);
    }
    return map;
  }, [circuit.components]);

  return (
    <group name="electronic-parts-3d">
      {placements.map((placement) => {
        const comp = componentMap.get(placement.componentId);
        if (!comp) return null;

        const handleSelect = (e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          onSelectComponent(comp.id, e.clientX, e.clientY);
        };

        const shared: SharedPartProps = {
          component: comp,
          placement,
          override: componentOverrides[comp.id],
          latestResultRef,
          casingOpacity,
          isSelected: selectedComponentId === comp.id,
          onSelect: handleSelect,
        };

        switch (placement.kind) {
          case 'resistor':
            return <Resistor3D key={comp.id} {...shared} />;
          case 'potentiometer':
            return <Potentiometer3D key={comp.id} {...shared} />;
          case 'capacitor':
            return <Capacitor3D key={comp.id} {...shared} />;
          case 'inductor':
            return <Inductor3D key={comp.id} {...shared} />;
          case 'diode':
            return <Diode3D key={comp.id} {...shared} />;
          case 'zener':
            return <Zener3D key={comp.id} {...shared} />;
          case 'led':
            return <Led3D key={comp.id} {...shared} />;
          case 'dip8':
            return <Dip8Ic3D key={comp.id} {...shared} />;
          case 'npn_bjt':
          case 'nmos':
            return <Transistor3D key={comp.id} {...shared} />;
          case 'switch':
            return <Switch3D key={comp.id} {...shared} />;
          case 'transformer':
            return <Transformer3D key={comp.id} {...shared} />;
          case 'relay':
            return <Relay3D key={comp.id} {...shared} />;
          case 'dc_motor':
            return <DcMotor3D key={comp.id} {...shared} />;
          case 'dc_source':
          case 'ac_source':
            return <BenchSource3D key={comp.id} {...shared} />;
          case 'ground':
            return <GroundLug3D key={comp.id} {...shared} />;
          default:
            return null;
        }
      })}
    </group>
  );
}
