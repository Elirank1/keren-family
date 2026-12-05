import { useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Sparkles } from '@react-three/drei';
import * as THREE from 'three';
import { useAdaptiveDpr } from '@/world/adaptive';
import { Turtle } from '@/world/renderers/animals';
import { MotionContext, useClock } from '@/world/renderers/common';

// The home page: a little floating island at dusk. The lion stands on his
// arena platform, the turtle in his garden, a bridge between them (siblings).
// Tapping a character chooses him. Built from primitives: offline, tiny.
export default function HomeScene({
  onLavi,
  onNiv,
  reducedMotion,
}: {
  onLavi: () => void;
  onNiv: () => void;
  reducedMotion: boolean;
}) {
  const { dpr, monitor } = useAdaptiveDpr();
  return (
    <Canvas
      data-testid="home-canvas"
      dpr={dpr}
      camera={{ fov: 38, position: [0, 4.2, 10.5], near: 0.1, far: 100 }}
      gl={{ antialias: true, powerPreference: 'low-power', alpha: true }}
      frameloop={reducedMotion ? 'demand' : 'always'}
    >
      {monitor}
      <MotionContext.Provider value={{ reduced: reducedMotion }}>
        <ambientLight intensity={0.55} />
        <hemisphereLight args={['#c7d2fe', '#14532d', 0.6]} />
        <directionalLight position={[4, 8, 6]} intensity={1.3} color="#fff7ed" />
        <pointLight position={[3.2, 2, 1.5]} intensity={6} distance={7} color="#22d3ee" />
        <pointLight position={[-3.2, 2, 1.5]} intensity={4} distance={7} color="#fde68a" />
        <Rig>
          <Island />
          <Platform x={2.3} color="#4f46e5" rim="#22d3ee" arena onPick={onLavi}>
            <Lion />
          </Platform>
          <Platform x={-2.3} color="#65a30d" rim="#fde047" onPick={onNiv}>
            <group scale={1.25}>
              <Turtle happy={0.8} awake />
            </group>
            <Flowers />
          </Platform>
          <Bridge />
        </Rig>
        {!reducedMotion && <Sparkles count={60} scale={[12, 6, 6]} position={[0, 3, -1]} size={3} speed={0.35} color="#a5f3fc" />}
      </MotionContext.Provider>
    </Canvas>
  );
}

// Gentle sway of the whole island (and a little parallax toward the pointer).
function Rig({ children }: { children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame((s) => {
    if (!ref.current) return;
    const t = s.clock.elapsedTime;
    ref.current.rotation.y = THREE.MathUtils.lerp(ref.current.rotation.y, Math.sin(t * 0.25) * 0.12 + s.pointer.x * 0.12, 0.05);
    ref.current.rotation.x = THREE.MathUtils.lerp(ref.current.rotation.x, -s.pointer.y * 0.05, 0.05);
    ref.current.position.y = Math.sin(t * 0.6) * 0.08;
  });
  return <group ref={ref}>{children}</group>;
}

function Island() {
  return (
    <group position={[0, -0.6, 0]}>
      {/* grassy top */}
      <mesh position={[0, 0, 0]}>
        <cylinderGeometry args={[4.9, 4.6, 0.5, 40]} />
        <meshStandardMaterial color="#4d7c0f" roughness={0.9} flatShading />
      </mesh>
      {/* rocky underside */}
      <mesh position={[0, -1.3, 0]} rotation={[Math.PI, 0, 0]}>
        <coneGeometry args={[4.6, 2.4, 9, 1]} />
        <meshStandardMaterial color="#78716c" roughness={1} flatShading />
      </mesh>
      {[[-3.6, 0.35, 1.6], [3.8, 0.3, -1.2], [-1, 0.3, -2.8]].map((p, i) => (
        <mesh key={i} position={p as [number, number, number]}>
          <dodecahedronGeometry args={[0.35 + i * 0.08, 0]} />
          <meshStandardMaterial color="#a8a29e" flatShading />
        </mesh>
      ))}
      {/* two little trees at the back */}
      {[[-3.9, -1.6], [3.6, 1.9]].map(([x, z], i) => (
        <group key={i} position={[x, 0.25, z]}>
          <mesh position={[0, 0.4, 0]}>
            <cylinderGeometry args={[0.08, 0.12, 0.8, 6]} />
            <meshStandardMaterial color="#713f12" />
          </mesh>
          <mesh position={[0, 1.05, 0]}>
            <coneGeometry args={[0.5, 1.1, 7]} />
            <meshStandardMaterial color="#166534" flatShading />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function Platform({
  x,
  color,
  rim,
  arena = false,
  onPick,
  children,
}: {
  x: number;
  color: string;
  rim: string;
  arena?: boolean;
  onPick: () => void;
  children: React.ReactNode;
}) {
  const [hover, setHover] = useState(false);
  const ring = useRef<THREE.Mesh>(null);
  const actor = useRef<THREE.Group>(null);
  useClock((t) => {
    if (ring.current) ring.current.rotation.z = t * (arena ? 0.8 : 0.3);
    if (actor.current) actor.current.scale.setScalar(THREE.MathUtils.lerp(actor.current.scale.x, hover ? 1.12 : 1, 0.15));
  });
  return (
    <group
      position={[x, -0.3, 0.4]}
      onClick={(e) => {
        e.stopPropagation();
        onPick();
      }}
      onPointerOver={() => {
        setHover(true);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        setHover(false);
        document.body.style.cursor = '';
      }}
    >
      <mesh>
        <cylinderGeometry args={[1.45, 1.6, 0.35, 32]} />
        <meshStandardMaterial color={color} roughness={0.5} metalness={arena ? 0.3 : 0} />
      </mesh>
      <mesh ref={ring} position={[0, 0.19, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.25, 1.42, 6 + (arena ? 0 : 18), 1]} />
        <meshBasicMaterial color={rim} transparent opacity={hover ? 1 : 0.75} side={THREE.DoubleSide} />
      </mesh>
      <group ref={actor} position={[0, 0.18, 0]}>
        {children}
      </group>
    </group>
  );
}

// A friendly low-poly lion: mane of soft balls around a round face.
function Lion() {
  const ref = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  useClock((t) => {
    if (ref.current) ref.current.position.y = Math.abs(Math.sin(t * 2)) * 0.08;
    if (head.current) head.current.rotation.z = Math.sin(t * 1.3) * 0.08;
  });
  const mane = Array.from({ length: 14 }, (_, i) => (i / 14) * Math.PI * 2);
  return (
    <group ref={ref}>
      {/* body */}
      <mesh position={[0, 0.45, -0.1]} scale={[1, 0.85, 1.2]}>
        <sphereGeometry args={[0.45, 18, 14]} />
        <meshStandardMaterial color="#f59e0b" roughness={0.6} />
      </mesh>
      {[[0.22, 0.15, 0.25], [-0.22, 0.15, 0.25], [0.22, 0.15, -0.4], [-0.22, 0.15, -0.4]].map((p, i) => (
        <mesh key={i} position={p as [number, number, number]}>
          <cylinderGeometry args={[0.1, 0.12, 0.32, 8]} />
          <meshStandardMaterial color="#f59e0b" />
        </mesh>
      ))}
      <group ref={head} position={[0, 1.05, 0.25]}>
        {mane.map((a, i) => (
          <mesh key={i} position={[Math.cos(a) * 0.42, Math.sin(a) * 0.42, -0.08]}>
            <sphereGeometry args={[0.19, 10, 8]} />
            <meshStandardMaterial color={i % 2 ? '#c2410c' : '#ea580c'} roughness={0.8} />
          </mesh>
        ))}
        <mesh>
          <sphereGeometry args={[0.38, 20, 16]} />
          <meshStandardMaterial color="#fbbf24" roughness={0.6} />
        </mesh>
        {[0.25, -0.25].map((x) => (
          <mesh key={x} position={[x, 0.3, -0.02]}>
            <sphereGeometry args={[0.09, 10, 8]} />
            <meshStandardMaterial color="#f59e0b" />
          </mesh>
        ))}
        {[0.13, -0.13].map((x) => (
          <group key={x} position={[x, 0.08, 0.33]}>
            <mesh>
              <sphereGeometry args={[0.06, 12, 12]} />
              <meshStandardMaterial color="#111827" roughness={0.2} />
            </mesh>
            <mesh position={[0.018, 0.022, 0.045]}>
              <sphereGeometry args={[0.018, 8, 8]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
          </group>
        ))}
        <mesh position={[0, -0.1, 0.3]} scale={[1.2, 0.8, 0.8]}>
          <sphereGeometry args={[0.14, 14, 12]} />
          <meshStandardMaterial color="#fef3c7" />
        </mesh>
        <mesh position={[0, -0.03, 0.42]}>
          <sphereGeometry args={[0.045, 10, 8]} />
          <meshStandardMaterial color="#7c2d12" />
        </mesh>
        {[0.2, -0.2].map((x) => (
          <mesh key={x} position={[x, -0.08, 0.28]}>
            <sphereGeometry args={[0.05, 10, 8]} />
            <meshBasicMaterial color="#fb7185" transparent opacity={0.6} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

function Flowers() {
  const spots: [number, number, string][] = [
    [0.9, 0.6, '#f472b6'],
    [-0.95, 0.5, '#fde047'],
    [0.7, -0.85, '#fb923c'],
    [-0.6, -0.9, '#a78bfa'],
  ];
  return (
    <>
      {spots.map(([x, z, c], i) => (
        <group key={i} position={[x, 0.18, z]}>
          <mesh position={[0, 0.12, 0]}>
            <cylinderGeometry args={[0.015, 0.015, 0.24, 4]} />
            <meshStandardMaterial color="#15803d" />
          </mesh>
          <mesh position={[0, 0.26, 0]}>
            <sphereGeometry args={[0.08, 8, 6]} />
            <meshStandardMaterial color={c} emissive={c} emissiveIntensity={0.25} />
          </mesh>
        </group>
      ))}
    </>
  );
}

function Bridge() {
  return (
    <group position={[0, -0.25, 0.6]}>
      {Array.from({ length: 7 }, (_, i) => (
        <mesh key={i} position={[-0.75 + i * 0.25, 0.02 + Math.sin((i / 6) * Math.PI) * 0.18, 0]}>
          <boxGeometry args={[0.2, 0.06, 0.6]} />
          <meshStandardMaterial color="#a16207" roughness={0.9} />
        </mesh>
      ))}
    </group>
  );
}
