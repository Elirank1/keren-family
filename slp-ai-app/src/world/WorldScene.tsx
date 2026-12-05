import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Sparkles } from '@react-three/drei';
import * as THREE from 'three';
import { useAdaptiveDpr } from '@/world/adaptive';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { layoutWorld } from './layout';
import { RENDERERS } from './renderers/registry';
import { MotionContext, useReducedMotion } from './renderers/common';
import type { PlacedNode, PlaceState, WorldManifest } from './types';
import type { TargetSound } from '@/lib/types';

export interface WorldSceneProps {
  manifest: WorldManifest;
  places: PlaceState[];
  selected?: TargetSound;
  onSelect: (sound: TargetSound) => void;
  reducedMotion: boolean;
}

// The host draws the world: environment, the paths between places, the
// camera. Renderers only draw their own place (p89: rooms never move the camera).
export default function WorldScene(props: WorldSceneProps) {
  const { manifest, reducedMotion } = props;
  const arena = manifest.theme === 'arena';
  const { dpr, monitor } = useAdaptiveDpr();
  return (
    <Canvas
      data-testid="world-canvas"
      dpr={dpr}
      camera={{ fov: 45, position: [0, 18, 24], near: 0.1, far: 200 }}
      gl={{ antialias: true, powerPreference: 'low-power' }}
      frameloop={reducedMotion ? 'demand' : 'always'}
    >
      {monitor}
      <MotionContext.Provider value={{ reduced: reducedMotion }}>
        <World {...props} />
      </MotionContext.Provider>
      {arena ? <ArenaEnvironment reduced={reducedMotion} /> : <GardenEnvironment />}
    </Canvas>
  );
}

function World({ manifest, places, selected, onSelect }: WorldSceneProps) {
  const nodes = useMemo(() => layoutWorld(manifest), [manifest]);
  const bySound = useMemo(() => new Map(places.map((p) => [p.sound, p])), [places]);
  const totalLevel = places.reduce((n, p) => n + (p.unlocked ? p.level : 0), 0);
  const focusNode = nodes.find((n) => n.sound && n.sound === selected);
  const arena = manifest.theme === 'arena';

  return (
    <>
      <CameraRig nodes={nodes} focus={focusNode} tall={arena} />
      {nodes.map((n) => {
        if (!n.connectsTo) return null;
        const parent = nodes.find((p) => p.id === n.connectsTo)!;
        const st = n.sound ? bySound.get(n.sound) : undefined;
        return arena ? (
          <Bridge key={`path-${n.id}`} from={parent} to={n} color={(n.config?.color as string) ?? '#6366f1'} on={!!st?.unlocked} />
        ) : (
          <Path key={`path-${n.id}`} from={parent} to={n} on={!!st?.unlocked} />
        );
      })}
      {nodes.map((n) => {
        const R = RENDERERS[n.renderer];
        if (!R) return null; // unknown renderer id: draw nothing rather than crash
        const st = n.sound ? bySound.get(n.sound) : undefined;
        return (
          <R
            key={n.id}
            node={n}
            state={st}
            totalLevel={totalLevel}
            selected={!!n.sound && n.sound === selected}
            onSelect={n.sound ? () => onSelect(n.sound!) : undefined}
          />
        );
      })}
    </>
  );
}

// Fit the whole world (a circle of radius `extent`) into the narrower of the two
// field-of-view axes, so a portrait phone still sees every place at once.
const ELEVATION = 0.95; // radians above the horizon: high enough to read the ring
export function fovFor(aspect: number) {
  return aspect < 1 ? 55 : 45;
}
function overviewFor(aspect: number, extent: number) {
  const v = THREE.MathUtils.degToRad(fovFor(aspect)) / 2;
  const h = Math.atan(Math.tan(v) * aspect);
  const half = Math.min(v, h);
  const d = (extent * 1.04) / Math.tan(half);
  return {
    pos: new THREE.Vector3(0, Math.sin(ELEVATION) * d, Math.cos(ELEVATION) * d),
    // aim a little towards the viewer: the dock covers the bottom of the screen
    target: new THREE.Vector3(0, 0, aspect < 1 ? 2.2 : 1),
  };
}

function CameraRig({ nodes, focus, tall }: { nodes: PlacedNode[]; focus?: PlacedNode; tall: boolean }) {
  const controls = useRef<OrbitControlsImpl>(null);
  const { camera, size, invalidate } = useThree();
  const flying = useRef(true);
  const goal = useRef({ pos: new THREE.Vector3(), target: new THREE.Vector3() });
  const reduced = useReducedMotion();

  const extent = useMemo(
    () => Math.max(...nodes.map((n) => Math.hypot(n.position[0], n.position[2]) + (n.radius ?? 2.5))),
    [nodes],
  );

  useEffect(() => {
    const aspect = size.width / Math.max(size.height, 1);
    const pc = camera as THREE.PerspectiveCamera;
    if (pc.fov !== fovFor(aspect)) {
      pc.fov = fovFor(aspect);
      pc.updateProjectionMatrix();
    }
    if (focus) {
      // Look at the place from outside, so the hub stays visible behind it.
      const p = new THREE.Vector3(...focus.position);
      const out = p.clone().setY(0).normalize();
      const r = focus.radius ?? 2.5;
      // Arena chambers are tall (orb + label above the pod); garden habitats are low.
      const dist = (aspect < 1 ? (tall ? 7 : 4.8) : tall ? 5 : 3.8) * r;
      // Aim between the place and the viewer so the place sits in the upper
      // half of the screen, clear of the start card.
      goal.current.target
        .copy(p)
        .addScaledVector(out, aspect < 1 ? r * 1.1 : r * 0.5)
        .add(new THREE.Vector3(0, tall ? 1.6 : 0.3, 0));
      goal.current.pos.copy(p).addScaledVector(out, dist).add(new THREE.Vector3(0, dist * 0.75, 0));
    } else {
      const o = overviewFor(aspect, extent);
      goal.current.pos.copy(o.pos);
      goal.current.target.copy(o.target);
    }
    flying.current = true;
    if (reduced) {
      camera.position.copy(goal.current.pos);
      controls.current?.target.copy(goal.current.target);
      controls.current?.update();
      flying.current = false;
    }
    invalidate();
  }, [focus, tall, size.width, size.height, extent, camera, reduced, invalidate]);

  useFrame((_, dt) => {
    const c = controls.current;
    if (!flying.current || !c) return;
    const k = 1 - Math.pow(0.02, dt); // frame-rate independent ease
    camera.position.lerp(goal.current.pos, k);
    c.target.lerp(goal.current.target, k);
    c.update();
    if (camera.position.distanceTo(goal.current.pos) < 0.05) flying.current = false;
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enablePan={false}
      enableDamping
      minDistance={6}
      maxDistance={90}
      minPolarAngle={0.35}
      maxPolarAngle={1.25}
      onStart={() => {
        flying.current = false; // the child's own swipe always wins
      }}
    />
  );
}


function Bridge({ from, to, color, on }: { from: PlacedNode; to: PlacedNode; color: string; on: boolean }) {
  const { mid, len, rot } = segment(from, to);
  return (
    <group position={mid} rotation={[0, rot, 0]}>
      <mesh position={[0, 0.18, 0]}>
        <boxGeometry args={[0.9, 0.12, len]} />
        <meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.25, 0]}>
        <boxGeometry args={[0.16, 0.02, len]} />
        <meshBasicMaterial color={on ? color : '#334155'} />
      </mesh>
    </group>
  );
}

function Path({ from, to, on }: { from: PlacedNode; to: PlacedNode; on: boolean }) {
  const { mid, len, rot } = segment(from, to);
  const stones = Math.max(3, Math.floor(len / 0.9));
  return (
    <group position={mid} rotation={[0, rot, 0]}>
      {Array.from({ length: stones }, (_, i) => (
        <mesh key={i} position={[(i % 2 ? 0.15 : -0.15), 0.08, -len / 2 + (i + 0.5) * (len / stones)]} rotation={[-Math.PI / 2, 0, i]}>
          <circleGeometry args={[0.32, 7]} />
          <meshStandardMaterial color={on ? '#f5e1b8' : '#d6d3d1'} roughness={1} />
        </mesh>
      ))}
    </group>
  );
}

function segment(from: PlacedNode, to: PlacedNode) {
  const a = new THREE.Vector3(...from.position);
  const b = new THREE.Vector3(...to.position);
  const dir = b.clone().sub(a);
  const full = dir.length();
  const start = (from.radius ?? 2.5) * 0.9;
  const end = (to.radius ?? 2.5) * 0.9;
  const len = Math.max(0.1, full - start - end);
  const unit = dir.clone().normalize();
  const mid = a.clone().addScaledVector(unit, start + len / 2);
  return { mid: mid.toArray() as [number, number, number], len, rot: Math.atan2(dir.x, dir.z) };
}

function ArenaEnvironment({ reduced }: { reduced: boolean }) {
  return (
    <>
      <color attach="background" args={['#070b1a']} />
      <fog attach="fog" args={['#070b1a', 28, 75]} />
      <hemisphereLight args={['#818cf8', '#0f172a', 0.7]} />
      <directionalLight position={[8, 14, 6]} intensity={1.1} color="#c7d2fe" />
      <pointLight position={[0, 4, 0]} intensity={18} distance={20} color="#6366f1" />
      <gridHelper args={[80, 40, '#1e3a8a', '#111c3a']} position={[0, -0.01, 0]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
        <circleGeometry args={[60, 48]} />
        <meshBasicMaterial color="#060a18" transparent opacity={0.6} />
      </mesh>
      {!reduced && <Sparkles count={70} scale={[30, 10, 30]} position={[0, 5, 0]} size={3} speed={0.3} color="#67e8f9" />}
    </>
  );
}

function GardenEnvironment() {
  return (
    <>
      <color attach="background" args={['#bfe9ff']} />
      <fog attach="fog" args={['#dff4ff', 30, 80]} />
      <hemisphereLight args={['#fff7e6', '#7cc46a', 1.1]} />
      <directionalLight position={[-6, 12, 8]} intensity={1.3} color="#fff1d6" />
      {/* the island */}
      <mesh position={[0, -0.5, 0]}>
        <cylinderGeometry args={[17, 15.5, 1, 48]} />
        <meshStandardMaterial color="#7ccc63" roughness={1} />
      </mesh>
      <mesh position={[0, -1.4, 0]}>
        <cylinderGeometry args={[15.5, 11, 1.2, 48]} />
        <meshStandardMaterial color="#b98552" roughness={1} flatShading />
      </mesh>
      <Clouds />
    </>
  );
}

function Clouds() {
  const ref = useRef<THREE.Group>(null);
  const reduced = useReducedMotion();
  useFrame((_, dt) => {
    if (!reduced && ref.current) ref.current.rotation.y += dt * 0.015;
  });
  const clouds = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const a = (i / 7) * Math.PI * 2;
        return { pos: [Math.cos(a) * 22, 7 + (i % 3) * 1.5, Math.sin(a) * 22] as [number, number, number], s: 1 + (i % 3) * 0.3 };
      }),
    [],
  );
  return (
    <group ref={ref}>
      {clouds.map((c, i) => (
        <group key={i} position={c.pos} scale={c.s}>
          {[[0, 0, 0, 1.2], [1.1, -0.2, 0, 0.9], [-1.1, -0.25, 0, 0.85], [0.4, 0.5, 0, 0.8]].map(([x, y, z, r], j) => (
            <mesh key={j} position={[x!, y!, z!]}>
              <sphereGeometry args={[r!, 14, 10]} />
              <meshStandardMaterial color="#ffffff" roughness={1} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}
