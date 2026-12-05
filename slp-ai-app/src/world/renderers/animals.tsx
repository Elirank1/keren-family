import { useRef } from 'react';
import * as THREE from 'three';
import { useClock } from './common';

// Friendly low-poly animals built from primitives: no model files, nothing to
// license, tiny to ship, and they work offline. `happy` (0..1) grows with the
// place's level: a bigger bounce, a brighter cheek.

type AnimalProps = { happy: number; awake: boolean };

const Eye = ({ position }: { position: [number, number, number] }) => (
  <group position={position}>
    <mesh>
      <sphereGeometry args={[0.07, 12, 12]} />
      <meshStandardMaterial color="#111827" roughness={0.2} />
    </mesh>
    <mesh position={[0.02, 0.025, 0.05]}>
      <sphereGeometry args={[0.022, 8, 8]} />
      <meshBasicMaterial color="#ffffff" />
    </mesh>
  </group>
);

const Cheek = ({ position, happy }: { position: [number, number, number]; happy: number }) => (
  <mesh position={position}>
    <sphereGeometry args={[0.055, 10, 10]} />
    <meshBasicMaterial color="#fb7185" transparent opacity={0.35 + happy * 0.5} />
  </mesh>
);

function useBob(happy: number, awake: boolean, speed = 2.2) {
  const ref = useRef<THREE.Group>(null);
  useClock((t) => {
    if (!ref.current) return;
    const amp = awake ? 0.04 + happy * 0.1 : 0.01;
    ref.current.position.y = Math.abs(Math.sin(t * speed)) * amp;
    ref.current.rotation.z = awake ? Math.sin(t * speed) * 0.04 : 0;
  });
  return ref;
}

export function Turtle({ happy, awake }: AnimalProps) {
  const ref = useBob(happy, awake, 1.6);
  const head = useRef<THREE.Group>(null);
  useClock((t) => {
    if (head.current) head.current.position.z = 0.62 + (awake ? Math.sin(t * 1.3) * 0.06 : -0.15);
  });
  return (
    <group ref={ref}>
      <mesh position={[0, 0.32, 0]} scale={[1, 0.62, 1.1]}>
        <sphereGeometry args={[0.55, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#3f9b57" roughness={0.6} flatShading />
      </mesh>
      {[[0, 0.62, 0], [0.26, 0.5, 0.2], [-0.26, 0.5, 0.2], [0.26, 0.5, -0.22], [-0.26, 0.5, -0.22]].map((p, i) => (
        <mesh key={i} position={p as [number, number, number]} scale={[1, 0.4, 1]}>
          <sphereGeometry args={[0.13, 8, 6]} />
          <meshStandardMaterial color="#2f7a43" flatShading />
        </mesh>
      ))}
      <mesh position={[0, 0.3, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[1, 1.1, 1]}>
        <circleGeometry args={[0.56, 24]} />
        <meshStandardMaterial color="#d9c38a" side={THREE.DoubleSide} />
      </mesh>
      <group ref={head} position={[0, 0.36, 0.62]}>
        <mesh>
          <sphereGeometry args={[0.24, 16, 14]} />
          <meshStandardMaterial color="#9fd67a" roughness={0.7} />
        </mesh>
        <Eye position={[0.1, 0.07, 0.18]} />
        <Eye position={[-0.1, 0.07, 0.18]} />
        <Cheek position={[0.15, -0.03, 0.16]} happy={happy} />
        <Cheek position={[-0.15, -0.03, 0.16]} happy={happy} />
      </group>
      {[[0.35, 0.4], [-0.35, 0.4], [0.35, -0.4], [-0.35, -0.4]].map(([x, z], i) => (
        <mesh key={i} position={[x, 0.12, z]}>
          <cylinderGeometry args={[0.09, 0.11, 0.24, 8]} />
          <meshStandardMaterial color="#9fd67a" />
        </mesh>
      ))}
    </group>
  );
}

export function Sheep({ happy, awake }: AnimalProps) {
  const ref = useBob(happy, awake, 2.6);
  const puffs: [number, number, number, number][] = [
    [0, 0.75, 0, 0.36], [0.28, 0.72, 0.1, 0.27], [-0.28, 0.72, 0.1, 0.27], [0.22, 0.75, -0.22, 0.27],
    [-0.22, 0.75, -0.22, 0.27], [0, 0.95, -0.05, 0.27], [0, 0.72, 0.3, 0.25], [0, 0.65, -0.35, 0.24],
  ];
  return (
    <group ref={ref}>
      {puffs.map(([x, y, z, s], i) => (
        <mesh key={i} position={[x, y, z]}>
          <icosahedronGeometry args={[s, 1]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.95} flatShading />
        </mesh>
      ))}
      <group position={[0, 0.8, 0.5]}>
        <mesh scale={[0.9, 1.05, 1]}>
          <sphereGeometry args={[0.22, 16, 14]} />
          <meshStandardMaterial color="#475569" roughness={0.8} />
        </mesh>
        <mesh position={[0.24, 0.05, -0.02]} rotation={[0, 0, -0.8]} scale={[1, 0.45, 0.6]}>
          <sphereGeometry args={[0.12, 10, 8]} />
          <meshStandardMaterial color="#334155" />
        </mesh>
        <mesh position={[-0.24, 0.05, -0.02]} rotation={[0, 0, 0.8]} scale={[1, 0.45, 0.6]}>
          <sphereGeometry args={[0.12, 10, 8]} />
          <meshStandardMaterial color="#334155" />
        </mesh>
        <mesh position={[0, 0.17, -0.04]}>
          <icosahedronGeometry args={[0.12, 1]} />
          <meshStandardMaterial color="#f8fafc" flatShading />
        </mesh>
        <Eye position={[0.08, 0.04, 0.17]} />
        <Eye position={[-0.08, 0.04, 0.17]} />
        <Cheek position={[0.13, -0.07, 0.15]} happy={happy} />
        <Cheek position={[-0.13, -0.07, 0.15]} happy={happy} />
      </group>
      {[[0.2, 0.2], [-0.2, 0.2], [0.2, -0.2], [-0.2, -0.2]].map(([x, z], i) => (
        <mesh key={i} position={[x, 0.22, z]}>
          <cylinderGeometry args={[0.055, 0.06, 0.45, 8]} />
          <meshStandardMaterial color="#334155" />
        </mesh>
      ))}
    </group>
  );
}

export function Bird({ happy, awake }: AnimalProps) {
  const ref = useBob(happy, awake, 3);
  const wingL = useRef<THREE.Mesh>(null);
  const wingR = useRef<THREE.Mesh>(null);
  useClock((t) => {
    const flap = awake ? Math.sin(t * (6 + happy * 6)) * (0.35 + happy * 0.4) : 0;
    if (wingL.current) wingL.current.rotation.z = 0.5 + flap;
    if (wingR.current) wingR.current.rotation.z = -0.5 - flap;
  });
  return (
    <group ref={ref}>
      <mesh position={[0, 0.45, 0]} scale={[1, 0.95, 1.1]}>
        <sphereGeometry args={[0.36, 18, 14]} />
        <meshStandardMaterial color="#38bdf8" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.38, 0.2]} scale={[0.8, 0.8, 0.5]}>
        <sphereGeometry args={[0.28, 14, 10]} />
        <meshStandardMaterial color="#e0f2fe" />
      </mesh>
      <mesh ref={wingL} position={[0.34, 0.5, -0.02]} scale={[0.45, 1, 0.75]}>
        <sphereGeometry args={[0.26, 10, 8]} />
        <meshStandardMaterial color="#0ea5e9" flatShading />
      </mesh>
      <mesh ref={wingR} position={[-0.34, 0.5, -0.02]} scale={[0.45, 1, 0.75]}>
        <sphereGeometry args={[0.26, 10, 8]} />
        <meshStandardMaterial color="#0ea5e9" flatShading />
      </mesh>
      <mesh position={[0, 0.5, 0.42]} rotation={[Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.08, 0.2, 10]} />
        <meshStandardMaterial color="#fb923c" />
      </mesh>
      <mesh position={[0, 0.83, -0.05]} rotation={[-0.4, 0, 0]}>
        <coneGeometry args={[0.07, 0.2, 6]} />
        <meshStandardMaterial color="#0ea5e9" flatShading />
      </mesh>
      <Eye position={[0.13, 0.6, 0.29]} />
      <Eye position={[-0.13, 0.6, 0.29]} />
      <Cheek position={[0.2, 0.47, 0.27]} happy={happy} />
      <Cheek position={[-0.2, 0.47, 0.27]} happy={happy} />
      <mesh position={[0, 0.4, -0.42]} rotation={[0.9, 0, 0]} scale={[1, 1, 0.3]}>
        <coneGeometry args={[0.16, 0.35, 6]} />
        <meshStandardMaterial color="#0284c7" flatShading />
      </mesh>
    </group>
  );
}

export function Cheetah({ happy, awake }: AnimalProps) {
  const ref = useBob(happy, awake, 2.8);
  const tail = useRef<THREE.Group>(null);
  useClock((t) => {
    if (tail.current) tail.current.rotation.x = -0.6 + Math.sin(t * (3 + happy * 3)) * (awake ? 0.35 : 0.05);
  });
  const spots: [number, number, number][] = [
    [0.18, 0.75, 0.1], [-0.18, 0.72, -0.12], [0.05, 0.8, -0.3], [-0.1, 0.8, 0.25], [0.24, 0.6, -0.25], [-0.24, 0.62, 0.05],
  ];
  return (
    <group ref={ref}>
      <mesh position={[0, 0.6, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <capsuleGeometry args={[0.26, 0.55, 6, 14]} />
        <meshStandardMaterial color="#f6b73c" roughness={0.6} />
      </mesh>
      {spots.map((p, i) => (
        <mesh key={i} position={p} scale={[1, 0.6, 1]}>
          <sphereGeometry args={[0.05, 8, 6]} />
          <meshStandardMaterial color="#3f2a14" />
        </mesh>
      ))}
      <group position={[0, 0.85, 0.5]}>
        <mesh>
          <sphereGeometry args={[0.25, 16, 14]} />
          <meshStandardMaterial color="#f6b73c" roughness={0.6} />
        </mesh>
        <mesh position={[0, -0.07, 0.19]} scale={[1, 0.7, 0.8]}>
          <sphereGeometry args={[0.12, 12, 10]} />
          <meshStandardMaterial color="#fef3c7" />
        </mesh>
        <mesh position={[0, -0.03, 0.27]}>
          <sphereGeometry args={[0.035, 8, 8]} />
          <meshStandardMaterial color="#1f2937" />
        </mesh>
        {[0.16, -0.16].map((x) => (
          <mesh key={x} position={[x, 0.2, -0.02]}>
            <coneGeometry args={[0.07, 0.13, 8]} />
            <meshStandardMaterial color="#e5a02a" />
          </mesh>
        ))}
        <Eye position={[0.09, 0.06, 0.2]} />
        <Eye position={[-0.09, 0.06, 0.2]} />
        <Cheek position={[0.15, -0.05, 0.17]} happy={happy} />
        <Cheek position={[-0.15, -0.05, 0.17]} happy={happy} />
      </group>
      {[[0.15, 0.3], [-0.15, 0.3], [0.15, -0.3], [-0.15, -0.3]].map(([x, z], i) => (
        <mesh key={i} position={[x, 0.2, z]}>
          <cylinderGeometry args={[0.06, 0.06, 0.42, 8]} />
          <meshStandardMaterial color="#f6b73c" />
        </mesh>
      ))}
      <group ref={tail} position={[0, 0.65, -0.52]}>
        <mesh position={[0, 0, -0.25]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.04, 0.05, 0.5, 8]} />
          <meshStandardMaterial color="#f6b73c" />
        </mesh>
        <mesh position={[0, 0, -0.5]}>
          <sphereGeometry args={[0.055, 8, 8]} />
          <meshStandardMaterial color="#3f2a14" />
        </mesh>
      </group>
    </group>
  );
}

// The horse (סוס) lives in Niv's ס place: the animal's own name carries the sound.
export function Horse({ happy, awake }: AnimalProps) {
  const ref = useBob(happy, awake, 2.4);
  const tail = useRef<THREE.Group>(null);
  useClock((t) => {
    if (tail.current) tail.current.rotation.x = 0.5 + Math.sin(t * (awake ? 4 : 1.2)) * (awake ? 0.25 : 0.06);
  });
  const coat = '#c08457';
  const mane = '#7c2d12';
  return (
    <group ref={ref}>
      {/* body */}
      <mesh position={[0, 0.72, 0]} scale={[0.78, 0.72, 1.15]}>
        <sphereGeometry args={[0.4, 18, 14]} />
        <meshStandardMaterial color={coat} roughness={0.7} />
      </mesh>
      {/* legs + hooves */}
      {[[0.2, 0.28], [-0.2, 0.28], [0.2, -0.28], [-0.2, -0.28]].map(([x, z], i) => (
        <group key={i} position={[x!, 0, z!]}>
          <mesh position={[0, 0.3, 0]}>
            <cylinderGeometry args={[0.065, 0.07, 0.5, 8]} />
            <meshStandardMaterial color={coat} />
          </mesh>
          <mesh position={[0, 0.06, 0]}>
            <cylinderGeometry args={[0.08, 0.085, 0.1, 8]} />
            <meshStandardMaterial color="#44403c" />
          </mesh>
        </group>
      ))}
      {/* neck + head */}
      <mesh position={[0, 1.05, 0.38]} rotation={[0.55, 0, 0]}>
        <cylinderGeometry args={[0.14, 0.2, 0.5, 12]} />
        <meshStandardMaterial color={coat} roughness={0.7} />
      </mesh>
      <group position={[0, 1.3, 0.55]}>
        <mesh scale={[0.85, 0.9, 1.25]}>
          <sphereGeometry args={[0.2, 16, 14]} />
          <meshStandardMaterial color={coat} roughness={0.7} />
        </mesh>
        {/* muzzle */}
        <mesh position={[0, -0.07, 0.2]} scale={[0.9, 0.75, 0.8]}>
          <sphereGeometry args={[0.14, 14, 12]} />
          <meshStandardMaterial color="#f5d0a9" roughness={0.8} />
        </mesh>
        {/* ears */}
        {[0.09, -0.09].map((x, i) => (
          <mesh key={i} position={[x, 0.2, -0.04]} rotation={[0, 0, x > 0 ? -0.25 : 0.25]}>
            <coneGeometry args={[0.05, 0.14, 6]} />
            <meshStandardMaterial color={coat} />
          </mesh>
        ))}
        {/* forelock */}
        <mesh position={[0, 0.17, 0.05]}>
          <icosahedronGeometry args={[0.07, 0]} />
          <meshStandardMaterial color={mane} flatShading />
        </mesh>
        <Eye position={[0.11, 0.05, 0.12]} />
        <Eye position={[-0.11, 0.05, 0.12]} />
        <Cheek position={[0.15, -0.06, 0.12]} happy={happy} />
        <Cheek position={[-0.15, -0.06, 0.12]} happy={happy} />
      </group>
      {/* mane along the neck */}
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[0, 1.2 - i * 0.12, 0.42 - i * 0.1]}>
          <icosahedronGeometry args={[0.075, 0]} />
          <meshStandardMaterial color={mane} flatShading />
        </mesh>
      ))}
      {/* tail */}
      <group ref={tail} position={[0, 0.85, -0.45]}>
        <mesh position={[0, -0.18, 0]}>
          <coneGeometry args={[0.09, 0.4, 7]} />
          <meshStandardMaterial color={mane} flatShading />
        </mesh>
      </group>
    </group>
  );
}

export const ANIMALS = { horse: Horse, turtle: Turtle, sheep: Sheep, bird: Bird, cheetah: Cheetah } as const;
export type AnimalKind = keyof typeof ANIMALS;
