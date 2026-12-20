import { ContactShadows, OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import type { RefObject } from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { BenchPsuSettings, FunctionGenSettings } from '../../data/starterCircuits';
import type { Circuit, SimulationResult } from '../../engine';
import type { ComponentOverride } from '../../hooks/useSimulation';
import type { BreadboardLayout } from '../Stage2D/circuitLayouts';
import { Breadboard3D } from './Breadboard3D';
import { BB_TOP_Y, point2DToVec3 } from './coordUtils';
import type { CutawayDeviceParams, CutawayDeviceType } from './cutawayPhysics';
import { ElectricalCutaways3D } from './ElectricalCutaways3D';
import type { UpdateCutawayHudFn } from './ElectricalCutaways3D';
import { ElectronicParts3D } from './ElectronicParts3D';

export type Stage3DMode = 'bench' | 'cutaway';
export type CameraPresetId = 'top' | 'isometric' | 'focus';

export interface CameraPresetRequest {
  preset: CameraPresetId;
  nonce: number;
}

export interface StudioSceneProps {
  stageMode: Stage3DMode;
  cutawayDevice: CutawayDeviceType;
  cutawayParams: CutawayDeviceParams;
  cameraRequest: CameraPresetRequest;
  casingOpacity: number;
  presetId: string;
  layout: BreadboardLayout;
  displayCircuit: Circuit;
  componentOverrides: Record<string, ComponentOverride>;
  latestResultRef: RefObject<SimulationResult | null>;
  psu: BenchPsuSettings;
  funcGen: FunctionGenSettings;
  isRunning: boolean;
  speed: number;
  selectedComponentId: string | null;
  onSelectComponent: (componentId: string, clientX: number, clientY: number) => void;
  onClearSelection: () => void;
  onUpdateHud: UpdateCutawayHudFn;
}

interface CameraGoal {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

function computeCameraGoal(
  preset: CameraPresetId,
  stageMode: Stage3DMode,
  cutawayDevice: CutawayDeviceType,
  layout: BreadboardLayout,
  selectedComponentId: string | null,
): CameraGoal {
  if (stageMode === 'cutaway') {
    if (preset === 'top') {
      return {
        position: new THREE.Vector3(0, 6.9, 0.35),
        target: new THREE.Vector3(0, 1.15, 0),
      };
    }
    if (preset === 'focus') {
      if (cutawayDevice === 'transformer') {
        return {
          position: new THREE.Vector3(0.45, 1.85, 3.05),
          target: new THREE.Vector3(0, 1.45, 0.1),
        };
      }
      if (cutawayDevice === 'relay') {
        return {
          position: new THREE.Vector3(1.15, 2.05, 2.55),
          target: new THREE.Vector3(0.35, 1.5, 0),
        };
      }
      // dc_motor commutator & brushes macro angle
      return {
        position: new THREE.Vector3(2.15, 1.95, 2.65),
        target: new THREE.Vector3(0.55, 1.6, 0),
      };
    }
    // Isometric Cutaway default
    return {
      position: new THREE.Vector3(3.6, 3.1, 4.9),
      target: new THREE.Vector3(0, 1.3, 0),
    };
  }

  // Breadboard Bench Mode
  if (preset === 'top') {
    return {
      position: new THREE.Vector3(0, 9.6, 0.45),
      target: new THREE.Vector3(0, 0.35, 0),
    };
  }

  if (preset === 'focus') {
    const placement =
      (selectedComponentId
        ? layout.components.find((c) => c.componentId === selectedComponentId)
        : undefined) ??
      layout.components.find((c) => c.kind === 'dip8' || c.kind === 'led') ??
      layout.components[layout.components.length - 1];

    if (placement) {
      const center = point2DToVec3(placement.center, BB_TOP_Y + 0.25);
      return {
        position: new THREE.Vector3(center.x + 0.95, 2.25, center.z + 2.35),
        target: new THREE.Vector3(center.x, BB_TOP_Y + 0.18, center.z),
      };
    }
  }

  // Isometric Bench default
  return {
    position: new THREE.Vector3(0.85, 5.25, 7.35),
    target: new THREE.Vector3(0, 0.32, 0.12),
  };
}

/** Smoothly lerps camera + OrbitControls target when a preset button or mode switch triggers. */
function CameraRig({
  cameraRequest,
  stageMode,
  cutawayDevice,
  layout,
  selectedComponentId,
}: {
  cameraRequest: CameraPresetRequest;
  stageMode: Stage3DMode;
  cutawayDevice: CutawayDeviceType;
  layout: BreadboardLayout;
  selectedComponentId: string | null;
}) {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const goalRef = useRef<CameraGoal | null>(null);
  const isAnimatingRef = useRef<boolean>(false);

  const computedGoal = useMemo(
    () =>
      computeCameraGoal(
        cameraRequest.preset,
        stageMode,
        cutawayDevice,
        layout,
        selectedComponentId,
      ),
    [cameraRequest.preset, cutawayDevice, layout, selectedComponentId, stageMode],
  );

  // Trigger smooth camera move when user clicks a preset or switches bench/cutaway mode
  useEffect(() => {
    goalRef.current = computedGoal;
    isAnimatingRef.current = true;
  }, [cameraRequest.nonce, cameraRequest.preset, stageMode, cutawayDevice, computedGoal]);

  useFrame((_, delta) => {
    if (!isAnimatingRef.current || !goalRef.current || !controlsRef.current) return;
    const alpha = Math.min(delta * 5.8, 1);
    camera.position.lerp(goalRef.current.position, alpha);
    controlsRef.current.target.lerp(goalRef.current.target, alpha);
    controlsRef.current.update();

    if (
      camera.position.distanceTo(goalRef.current.position) < 0.025 &&
      controlsRef.current.target.distanceTo(goalRef.current.target) < 0.025
    ) {
      camera.position.copy(goalRef.current.position);
      controlsRef.current.target.copy(goalRef.current.target);
      controlsRef.current.update();
      isAnimatingRef.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      rotateSpeed={0.75}
      zoomSpeed={0.9}
      panSpeed={0.75}
      minDistance={1.9}
      maxDistance={20}
      maxPolarAngle={Math.PI * 0.485}
      onStart={() => {
        // Yield immediately when user grabs the camera manually
        isAnimatingRef.current = false;
      }}
    />
  );
}

/** Matte Dark-Studio 3D Stage (#11161C) with soft key + cool rim lighting and contact shadows. */
export function StudioScene({
  stageMode,
  cutawayDevice,
  cutawayParams,
  cameraRequest,
  casingOpacity,
  presetId,
  layout,
  displayCircuit,
  componentOverrides,
  latestResultRef,
  psu,
  funcGen,
  isRunning,
  speed,
  selectedComponentId,
  onSelectComponent,
  onClearSelection,
  onUpdateHud,
}: StudioSceneProps) {
  return (
    <>
      {/* Matte Dark Studio Backdrop & Atmospheric Depth */}
      <color attach="background" args={['#11161C']} />
      <fog attach="fog" args={['#11161C', 17, 38]} />

      {/* Studio Three-Point Lighting: Soft Warm Key + Cool Rim + Subtle Ambient Fill */}
      <hemisphereLight args={['#a5c4df', '#10151c', 0.62]} />

      {/* Soft Key Light (Front-Top-Right) */}
      <directionalLight
        position={[6.5, 11, 7.5]}
        intensity={1.85}
        color="#fff6eb"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-near={1}
        shadow-camera-far={28}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={6}
        shadow-camera-bottom={-6}
        shadow-bias={-0.0004}
      />

      {/* Cool Studio Rim Light (Back-Left) for brushed aluminum & copper edge highlights */}
      <directionalLight
        position={[-7.5, 6.2, -6.5]}
        intensity={1.15}
        color="#67c8ff"
      />

      {/* Gentle Front-Low Fill */}
      <pointLight position={[-4, 3.2, 5.5]} intensity={0.45} color="#cbd5e1" />

      {/* Matte Studio Bench Floor Plane + Subtle Engineering Grid */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.055, 0]}
        receiveShadow
        onClick={() => onClearSelection()}
      >
        <planeGeometry args={[48, 48]} />
        <meshStandardMaterial color="#11161C" roughness={0.92} metalness={0.08} />
      </mesh>

      <gridHelper
        args={[24, 24, '#24303e', '#171f29']}
        position={[0, -0.05, 0]}
      />

      {/* Baked Contact Shadows (frames={1} re-baked only on mode/device/preset change for 60fps speed) */}
      <ContactShadows
        key={`${stageMode}-${presetId}-${cutawayDevice}`}
        position={[0, -0.042, 0]}
        opacity={0.58}
        scale={16}
        blur={2.1}
        far={4.5}
        frames={1}
        color="#04070a"
      />

      {/* Camera Rig + Smooth OrbitControls */}
      <CameraRig
        cameraRequest={cameraRequest}
        stageMode={stageMode}
        cutawayDevice={cutawayDevice}
        layout={layout}
        selectedComponentId={selectedComponentId}
      />

      {/* Active 3D Workspace Mode */}
      {stageMode === 'bench' ? (
        <group name="bench-mode-root">
          <Breadboard3D layout={layout} onBackgroundClick={onClearSelection} />
          <ElectronicParts3D
            circuit={displayCircuit}
            placements={layout.components}
            componentOverrides={componentOverrides}
            latestResultRef={latestResultRef}
            casingOpacity={casingOpacity}
            selectedComponentId={selectedComponentId}
            onSelectComponent={onSelectComponent}
          />
        </group>
      ) : (
        <ElectricalCutaways3D
          device={cutawayDevice}
          psu={psu}
          funcGen={funcGen}
          params={cutawayParams}
          casingOpacity={casingOpacity}
          isRunning={isRunning}
          speed={speed}
          latestResultRef={latestResultRef}
          onUpdateHud={onUpdateHud}
        />
      )}
    </>
  );
}
