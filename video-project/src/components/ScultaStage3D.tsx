import React, { useMemo } from 'react';
import { ThreeCanvas } from '@remotion/three';
import { useGLTF, useTexture } from '@react-three/drei';
import { spring, staticFile } from 'remotion';
import * as THREE from 'three';
import { FPS, bassAt, beatPulse, clamp01, easeOutCubic } from '../theme';

const MODEL_URL = staticFile('models/verse-stage-rig.glb');
const SCREEN_TEX_URL = staticFile('screenshots/lyrics_branches.jpg');
useGLTF.preload(MODEL_URL);

export type ScultaRigMode = 'hero' | 'exploded' | 'outro';

interface RigInnerProps {
  globalFrame: number;
  localFrame: number;
  mode: ScultaRigMode;
  detachStartFrame?: number;
}

const VerseStageRigMesh: React.FC<RigInnerProps> = ({
  globalFrame,
  localFrame,
  mode,
  detachStartFrame = 120,
}) => {
  const gltf = useGLTF(MODEL_URL);
  const screenTex = useTexture(SCREEN_TEX_URL);
  screenTex.colorSpace = THREE.SRGBColorSpace;

  const cloned = useMemo(() => {
    const root = gltf.scene.clone(true);
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (mesh.material) {
          mesh.material = Array.isArray(mesh.material)
            ? mesh.material.map((m) => m.clone())
            : mesh.material.clone();
        }
      }
    });
    return root;
  }, [gltf.scene]);

  const basePositions = useMemo(() => {
    const map = new Map<string, THREE.Vector3>();
    cloned.traverse((obj) => {
      if (obj.name) {
        map.set(obj.name, obj.position.clone());
      }
    });
    return map;
  }, [cloned]);

  const t = localFrame / FPS;
  const bass = bassAt(globalFrame);
  const pulse = beatPulse(globalFrame);

  const detachSpr =
    mode === 'hero'
      ? spring({
          frame: Math.max(0, localFrame - detachStartFrame),
          fps: FPS,
          config: { damping: 16, stiffness: 150, mass: 0.9 },
        })
      : 0;

  const explodeSpr =
    mode === 'exploded'
      ? spring({
          frame: Math.max(0, localFrame - 14),
          fps: FPS,
          config: { damping: 18, stiffness: 115, mass: 1.0 },
        })
      : 0;

  const enterSpr = spring({
    frame: localFrame,
    fps: FPS,
    config: { damping: 17, stiffness: 120, mass: 1.0 },
  });

  // Apply strictly deterministic per-part transforms (NEVER scale off-origin meshes!)
  cloned.traverse((obj) => {
    const base = basePositions.get(obj.name);
    if (!base) return;
    obj.position.copy(base);
    obj.rotation.set(0, 0, 0);
    obj.scale.set(1, 1, 1);

    if (obj.name === 'dynamic_notch' || obj.name === 'notch_eq_bars') {
      if (mode === 'hero') {
        obj.position.z += detachSpr * 0.44;
        obj.position.y += detachSpr * 0.10 + Math.sin(t * 2.6) * 0.01 * detachSpr;
      } else if (mode === 'exploded') {
        obj.position.z += explodeSpr * 0.92;
        obj.position.y += explodeSpr * 0.24;
      }
    }

    if (obj.name === 'notch_eq_bars') {
      // Keep EQ bars locked cleanly onto dynamic_notch; pulse emissive glow with bass!
      const mesh = obj as THREE.Mesh;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (mat && 'emissiveIntensity' in mat) {
        mat.emissiveIntensity = 1.9 + bass * 2.8 + pulse * 1.1;
      }
    }

    if (obj.name === 'edge_glow_rim') {
      if (mode === 'exploded') {
        obj.position.z += explodeSpr * 0.48;
      }
      const mesh = obj as THREE.Mesh;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (mat && 'emissiveIntensity' in mat) {
        mat.emissiveIntensity = 1.5 + bass * 2.4 + pulse * 0.9;
      }
    }

    if (obj.name === 'display_glass' && mode === 'exploded') {
      obj.position.z += explodeSpr * 0.18;
    }

    if (obj.name === 'display_chassis' && mode === 'exploded') {
      obj.position.z -= explodeSpr * 0.18;
    }

    if (obj.name === 'stand_neck' && mode === 'exploded') {
      obj.position.z -= explodeSpr * 0.62;
      obj.position.y -= explodeSpr * 0.08;
    }

    if (obj.name === 'plinth_base' && mode === 'exploded') {
      obj.position.y -= explodeSpr * 0.36;
    }

    if (obj.name === 'vinyl_disc' || obj.name === 'vinyl_label') {
      if (mode === 'exploded') {
        obj.position.y -= explodeSpr * 0.14;
        obj.position.x += explodeSpr * 0.28;
      }
    }

    if (obj.name === 'tonearm' && mode === 'exploded') {
      obj.position.y += explodeSpr * 0.16;
      obj.position.x += explodeSpr * 0.36;
    }
  });

  // Camera/rig group transforms strictly driven by frame
  let rotY = 0;
  let rotX = 0;
  let posY = -1.24;
  let scale = 1.0;

  if (mode === 'hero') {
    const sweep = easeOutCubic(clamp01(localFrame / 300));
    rotY = -0.46 + sweep * 0.72 + Math.sin(t * 1.1) * 0.04;
    rotX = 0.15 - sweep * 0.05;
    posY = -1.26 + (1 - enterSpr) * -0.35 + Math.sin(t * 1.6) * 0.025;
    scale = 0.84 + enterSpr * 0.14;
  } else if (mode === 'exploded') {
    rotY = -0.84 + (localFrame / 480) * 0.62;
    rotX = 0.26;
    posY = -1.24;
    scale = 0.86;
  } else {
    rotY = -0.36 + (localFrame / 540) * 0.72;
    rotX = 0.10;
    posY = -1.22 + Math.sin(t * 1.2) * 0.03;
    scale = 0.96 + bass * 0.02;
  }

  // Live Verse display texture plane aligned flush onto display_glass front face (-Y in Sculta -> +Z in glTF)
  const screenZ = mode === 'exploded' ? -0.028 + explodeSpr * 0.18 : -0.028;

  return (
    <group position={[0, posY, 0]} rotation={[rotX, rotY, 0]} scale={scale}>
      <primitive object={cloned} />
      {mode !== 'outro' && (
        <mesh position={[0, 1.52, screenZ]}>
          <planeGeometry args={[3.04, 1.66]} />
          <meshBasicMaterial map={screenTex} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
};

export const ScultaStage3D: React.FC<{
  width: number;
  height: number;
  globalFrame: number;
  localFrame: number;
  mode: ScultaRigMode;
  detachStartFrame?: number;
  cameraZ?: number;
}> = ({
  width,
  height,
  globalFrame,
  localFrame,
  mode,
  detachStartFrame = 120,
  cameraZ = 5.65,
}) => {
  const bass = bassAt(globalFrame);
  return (
    <ThreeCanvas
      width={width}
      height={height}
      camera={{ position: [0, 0.28, cameraZ], fov: 35, near: 0.1, far: 50 }}
      gl={{ antialias: true, alpha: true, toneMapping: THREE.ACESFilmicToneMapping }}
      style={{ width, height, background: 'transparent' }}
    >
      <ambientLight intensity={0.85} color="#dbe7ff" />
      <directionalLight position={[4.5, 6.0, 5.5]} intensity={2.2} color="#ffffff" />
      <directionalLight position={[-4.5, 3.0, 2.5]} intensity={1.15} color="#a5b4fc" />
      <pointLight
        position={[-3.2, 1.8, 2.8]}
        intensity={4.2 + bass * 4.5}
        distance={12}
        color="#FF5500"
      />
      <pointLight
        position={[3.2, 2.0, 2.8]}
        intensity={3.6 + bass * 3.8}
        distance={12}
        color="#00F0FF"
      />
      <pointLight position={[0, 3.5, -2.5]} intensity={2.2} distance={10} color="#7B2CBF" />

      <VerseStageRigMesh
        globalFrame={globalFrame}
        localFrame={localFrame}
        mode={mode}
        detachStartFrame={detachStartFrame}
      />
    </ThreeCanvas>
  );
};
