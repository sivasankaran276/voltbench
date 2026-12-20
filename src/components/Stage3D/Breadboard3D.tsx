import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RAIL_Y } from '../Stage2D/breadboardGeometry';
import type { BreadboardLayout, BreadboardWireDef } from '../Stage2D/circuitLayouts';
import {
  BB_BODY_3D,
  BB_BODY_HEIGHT,
  BB_CENTER_2D_Y,
  BB_PLATE_3D,
  BB_PLATE_HEIGHT,
  BB_SCALE,
  BB_TOP_Y,
  WIRE_COLOR_HEX,
  buildJumperCurve3D,
  computeBreadboardHolePositions3D,
  point2DToVec3,
} from './coordUtils';

export interface Breadboard3DProps {
  layout: BreadboardLayout;
  onBackgroundClick?: () => void;
}

interface WireMeshEntry {
  id: string;
  colorHex: string;
  geometry: THREE.TubeGeometry;
  isBenchLead: boolean;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
}

const RAIL_STRIP_WIDTH = BB_BODY_3D.width - 0.85;

/** Single procedural 3D solderless breadboard + brushed aluminum base + arched jumper wires. */
export function Breadboard3D({ layout, onBackgroundClick }: Breadboard3DProps) {
  const holesMeshRef = useRef<THREE.InstancedMesh>(null);
  const holePositions = useMemo(() => computeBreadboardHolePositions3D(), []);

  // Populate all 800 breadboard tie-point holes in 1 draw call
  useEffect(() => {
    const mesh = holesMeshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < holePositions.length; i++) {
      const [x, y, z] = holePositions[i];
      dummy.position.set(x, y, z);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [holePositions]);

  // Build arched 3D TubeGeometry jumper wires synced to the active starter circuit
  const wireEntries = useMemo<WireMeshEntry[]>(() => {
    return layout.wires.map((wire: BreadboardWireDef, index: number) => {
      const isBenchLead = wire.isBenchLead === true;
      const curve = buildJumperCurve3D(
        wire.segment.p0,
        wire.segment.p1,
        wire.segment.p2,
        wire.segment.p3,
        isBenchLead,
        index,
      );
      const radius = isBenchLead ? 0.044 : 0.026;
      const geometry = new THREE.TubeGeometry(curve, isBenchLead ? 36 : 28, radius, 10, false);
      const startPos = point2DToVec3(wire.segment.p0, BB_TOP_Y);
      const endPos = point2DToVec3(wire.segment.p3, BB_TOP_Y);
      return {
        id: wire.id,
        colorHex: WIRE_COLOR_HEX[wire.color] ?? '#94a3b8',
        geometry,
        isBenchLead,
        startPos,
        endPos,
      };
    });
  }, [layout.wires]);

  // Dispose procedural TubeGeometries on preset change / unmount
  useEffect(() => {
    return () => {
      for (const entry of wireEntries) {
        entry.geometry.dispose();
      }
    };
  }, [wireEntries]);

  // Z coordinates of the red (+) and blue (-) power rail stripes
  const railZ = useMemo(() => {
    const toZ = (y2d: number) => (y2d - BB_CENTER_2D_Y) * BB_SCALE;
    return {
      topRed: toZ(RAIL_Y.top_pos - 10),
      topBlue: toZ(RAIL_Y.top_neg + 10),
      botRed: toZ(RAIL_Y.bot_pos - 10),
      botBlue: toZ(RAIL_Y.bot_neg + 10),
    };
  }, []);

  // Split ABS breadboard body into upper & lower halves around a recessed DIP-IC trench
  const trenchWidth = 0.24;
  const halfBodyDepth = (BB_BODY_3D.depth - trenchWidth) / 2;
  const halfBodyZOffset = trenchWidth / 2 + halfBodyDepth / 2;

  // Four corner screw positions on the aluminum mounting plate
  const screwOffsets = useMemo<Array<[number, number]>>(() => {
    const sx = BB_PLATE_3D.width / 2 - 0.22;
    const sz = BB_PLATE_3D.depth / 2 - 0.22;
    return [
      [-sx, -sz],
      [sx, -sz],
      [-sx, sz],
      [sx, sz],
    ];
  }, []);

  return (
    <group
      name="breadboard-assembly"
      onClick={(e) => {
        if (onBackgroundClick) {
          e.stopPropagation();
          onBackgroundClick();
        }
      }}
    >
      {/* Brushed Aluminum Base Plate */}
      <mesh
        position={[0, BB_PLATE_HEIGHT / 2, 0]}
        receiveShadow
        castShadow
      >
        <boxGeometry args={[BB_PLATE_3D.width, BB_PLATE_HEIGHT, BB_PLATE_3D.depth]} />
        <meshStandardMaterial
          color="#64748b"
          metalness={0.82}
          roughness={0.32}
        />
      </mesh>

      {/* Subtle chamfered dark gunmetal trim under-bezel */}
      <mesh position={[0, 0.015, 0]} receiveShadow>
        <boxGeometry args={[BB_PLATE_3D.width + 0.08, 0.03, BB_PLATE_3D.depth + 0.08]} />
        <meshStandardMaterial color="#1e252e" metalness={0.55} roughness={0.65} />
      </mesh>

      {/* Four rubber bench feet + stainless corner mounting screws */}
      {screwOffsets.map(([sx, sz], idx) => (
        <group key={idx} position={[sx, 0, sz]}>
          {/* Rubber foot */}
          <mesh position={[0, -0.025, 0]}>
            <cylinderGeometry args={[0.14, 0.16, 0.05, 16]} />
            <meshStandardMaterial color="#0f1318" roughness={0.9} metalness={0.05} />
          </mesh>
          {/* Corner screw head */}
          <mesh position={[0, BB_PLATE_HEIGHT + 0.016, 0]} castShadow>
            <cylinderGeometry args={[0.075, 0.075, 0.032, 16]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.22} />
          </mesh>
          {/* Hex socket recess */}
          <mesh position={[0, BB_PLATE_HEIGHT + 0.033, 0]}>
            <cylinderGeometry args={[0.032, 0.032, 0.008, 6]} />
            <meshStandardMaterial color="#1e293b" metalness={0.4} roughness={0.8} />
          </mesh>
        </group>
      ))}

      {/* Left-Edge Instrument Binding Posts (Red +, Yellow Signal, Black GND) */}
      {[
        { z: -1.1, capColor: '#dc2626' },
        { z: 0.0, capColor: '#eab308' },
        { z: 1.1, capColor: '#1e293b' },
      ].map((post, idx) => (
        <group
          key={idx}
          position={[-BB_PLATE_3D.width / 2 + 0.22, BB_PLATE_HEIGHT, post.z]}
        >
          {/* Insulator collar */}
          <mesh position={[0, 0.04, 0]} castShadow>
            <cylinderGeometry args={[0.11, 0.12, 0.08, 16]} />
            <meshStandardMaterial color="#0f172a" roughness={0.6} />
          </mesh>
          {/* Brass threaded shaft */}
          <mesh position={[0, 0.16, 0]} castShadow>
            <cylinderGeometry args={[0.045, 0.045, 0.2, 14]} />
            <meshStandardMaterial color="#d4a74a" metalness={0.88} roughness={0.28} />
          </mesh>
          {/* Knurled colored thumb nut */}
          <mesh position={[0, 0.26, 0]} castShadow>
            <cylinderGeometry args={[0.095, 0.095, 0.12, 18]} />
            <meshStandardMaterial color={post.capColor} roughness={0.42} metalness={0.12} />
          </mesh>
        </group>
      ))}

      {/* Ivory ABS Solderless Breadboard Body — Upper Bank (Rows F-J + Top Rails) */}
      <mesh
        position={[0, BB_PLATE_HEIGHT + BB_BODY_HEIGHT / 2, -halfBodyZOffset]}
        receiveShadow
        castShadow
      >
        <boxGeometry args={[BB_BODY_3D.width, BB_BODY_HEIGHT, halfBodyDepth]} />
        <meshStandardMaterial color="#e5e0d5" roughness={0.55} metalness={0.04} />
      </mesh>

      {/* Ivory ABS Solderless Breadboard Body — Lower Bank (Rows A-E + Bottom Rails) */}
      <mesh
        position={[0, BB_PLATE_HEIGHT + BB_BODY_HEIGHT / 2, halfBodyZOffset]}
        receiveShadow
        castShadow
      >
        <boxGeometry args={[BB_BODY_3D.width, BB_BODY_HEIGHT, halfBodyDepth]} />
        <meshStandardMaterial color="#e5e0d5" roughness={0.55} metalness={0.04} />
      </mesh>

      {/* Recessed Central DIP-IC Trench Floor */}
      <mesh
        position={[0, BB_PLATE_HEIGHT + BB_BODY_HEIGHT * 0.34, 0]}
        receiveShadow
      >
        <boxGeometry args={[BB_BODY_3D.width - 0.02, BB_BODY_HEIGHT * 0.68, trenchWidth + 0.02]} />
        <meshStandardMaterial color="#cbc5b8" roughness={0.72} metalness={0.04} />
      </mesh>

      {/* Top & Bottom Power Rail Red (+) and Blue (-) Stripes */}
      <mesh position={[0, BB_TOP_Y + 0.002, railZ.topRed]} receiveShadow>
        <boxGeometry args={[RAIL_STRIP_WIDTH, 0.004, 0.042]} />
        <meshStandardMaterial color="#dc2626" roughness={0.45} />
      </mesh>
      <mesh position={[0, BB_TOP_Y + 0.002, railZ.topBlue]} receiveShadow>
        <boxGeometry args={[RAIL_STRIP_WIDTH, 0.004, 0.042]} />
        <meshStandardMaterial color="#2563eb" roughness={0.45} />
      </mesh>
      <mesh position={[0, BB_TOP_Y + 0.002, railZ.botRed]} receiveShadow>
        <boxGeometry args={[RAIL_STRIP_WIDTH, 0.004, 0.042]} />
        <meshStandardMaterial color="#dc2626" roughness={0.45} />
      </mesh>
      <mesh position={[0, BB_TOP_Y + 0.002, railZ.botBlue]} receiveShadow>
        <boxGeometry args={[RAIL_STRIP_WIDTH, 0.004, 0.042]} />
        <meshStandardMaterial color="#2563eb" roughness={0.45} />
      </mesh>

      {/* Subtle Groove Separators between Power Rails and Main Terminal Strips */}
      {[-1.53, 1.53].map((gz, i) => (
        <mesh key={i} position={[0, BB_TOP_Y - 0.006, gz]}>
          <boxGeometry args={[BB_BODY_3D.width - 0.16, 0.014, 0.045]} />
          <meshStandardMaterial color="#bfb8aa" roughness={0.78} />
        </mesh>
      ))}

      {/* InstancedMesh: All 800 Tie-Point Sockets (1 draw call) */}
      <instancedMesh
        ref={holesMeshRef}
        args={[undefined, undefined, holePositions.length]}
        receiveShadow
      >
        <boxGeometry args={[0.072, 0.012, 0.072]} />
        <meshStandardMaterial color="#181c22" roughness={0.85} metalness={0.35} />
      </instancedMesh>

      {/* 3D Procedural Arched Jumper Wires & Bench Leads */}
      <group name="jumper-wires">
        {wireEntries.map((entry) => (
          <group key={entry.id}>
            <mesh geometry={entry.geometry} castShadow receiveShadow>
              <meshStandardMaterial
                color={entry.colorHex}
                roughness={entry.isBenchLead ? 0.48 : 0.36}
                metalness={0.08}
              />
            </mesh>
            {/* Metallic pin collar at breadboard target hole */}
            <mesh position={[entry.endPos.x, BB_TOP_Y + 0.025, entry.endPos.z]}>
              <cylinderGeometry args={[0.028, 0.022, 0.055, 8]} />
              <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.22} />
            </mesh>
            {!entry.isBenchLead && (
              <mesh position={[entry.startPos.x, BB_TOP_Y + 0.025, entry.startPos.z]}>
                <cylinderGeometry args={[0.028, 0.022, 0.055, 8]} />
                <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.22} />
              </mesh>
            )}
          </group>
        ))}
      </group>
    </group>
  );
}
