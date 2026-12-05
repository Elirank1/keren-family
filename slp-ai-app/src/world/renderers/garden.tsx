import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Glow, Label, LevelUpPulse, cfg, useClock, type RendererProps } from './common';
import { ANIMALS, type AnimalKind } from './animals';
import { MAX_LEVEL } from '../types';

const PETALS = ['#fb7185', '#fbbf24', '#a78bfa', '#f472b6', '#facc15', '#60a5fa'];

function Flower({ position, color, scale = 1 }: { position: [number, number, number]; color: string; scale?: number }) {
  return (
    <group position={position} scale={scale}>
      <mesh position={[0, 0.2, 0]}>
        <cylinderGeometry args={[0.025, 0.03, 0.4, 6]} />
        <meshStandardMaterial color="#4d9e3f" />
      </mesh>
      {Array.from({ length: 5 }, (_, i) => {
        const a = (i / 5) * Math.PI * 2;
        return (
          <mesh key={i} position={[Math.cos(a) * 0.1, 0.42, Math.sin(a) * 0.1]} scale={[1, 0.5, 1]}>
            <sphereGeometry args={[0.08, 8, 6]} />
            <meshStandardMaterial color={color} roughness={0.6} />
          </mesh>
        );
      })}
      <mesh position={[0, 0.44, 0]}>
        <sphereGeometry args={[0.06, 8, 6]} />
        <meshStandardMaterial color="#fef08a" />
      </mesh>
    </group>
  );
}

function Tree({ position, scale = 1 }: { position: [number, number, number]; scale?: number }) {
  return (
    <group position={position} scale={scale}>
      <mesh position={[0, 0.8, 0]}>
        <cylinderGeometry args={[0.18, 0.28, 1.6, 8]} />
        <meshStandardMaterial color="#8b5a2b" flatShading />
      </mesh>
      {[[0, 2.1, 0, 1.0], [0.6, 1.8, 0.2, 0.7], [-0.55, 1.85, -0.1, 0.72], [0.1, 2.6, -0.2, 0.65]].map(([x, y, z, s], i) => (
        <mesh key={i} position={[x!, y!, z!]}>
          <icosahedronGeometry args={[s!, 1]} />
          <meshStandardMaterial color={i % 2 ? '#5fb84f' : '#4ea843'} flatShading roughness={0.8} />
        </mesh>
      ))}
    </group>
  );
}

// The meadow hub: the big friendly tree everyone returns to. Its fruit count
// shows how many friends have woken up.
export function GardenMeadow({ node, totalLevel = 0 }: RendererProps & { totalLevel?: number }) {
  const r = node.radius ?? 3;
  const fruit = Math.min(12, totalLevel);
  const sun = useRef<THREE.Group>(null);
  useClock((t) => {
    if (sun.current) sun.current.rotation.z = t * 0.2;
  });
  return (
    <group position={node.position}>
      <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[r, 40]} />
        <meshStandardMaterial color="#86d36f" roughness={0.9} />
      </mesh>
      <Tree position={[0, 0, 0]} scale={1.25} />
      {Array.from({ length: fruit }, (_, i) => {
        const a = (i / Math.max(fruit, 1)) * Math.PI * 2;
        return (
          <mesh key={i} position={[Math.cos(a) * 0.95, 2.4 + Math.sin(i * 1.7) * 0.5, Math.sin(a) * 0.95]}>
            <sphereGeometry args={[0.13, 10, 8]} />
            <meshStandardMaterial color={PETALS[i % PETALS.length]} emissive={PETALS[i % PETALS.length]} emissiveIntensity={0.25} />
          </mesh>
        );
      })}
      <group ref={sun} position={[-6, 9, -10]}>
        <mesh>
          <sphereGeometry args={[1.3, 24, 18]} />
          <meshBasicMaterial color="#fde047" />
        </mesh>
        <Glow color="#fde68a" size={7} opacity={0.7} />
      </group>
      <Label position={[0, 4.3, 0]} className="rounded-full bg-white/90 px-3 py-1 text-base font-black text-emerald-700 shadow-md">
        🌳 {node.label}
      </Label>
    </group>
  );
}

// A habitat: one animal friend per sound. Each completed level plants a flower
// around it and the animal gets bouncier. Not-yet-enabled sounds are a closed
// bud — present in the garden, but asleep and not tappable.
export function GardenHabitat({ node, state, selected, onSelect }: RendererProps) {
  const animal = cfg<AnimalKind>(node, 'animal', 'turtle');
  const ground = cfg(node, 'ground', '#bbf7d0');
  const accent = cfg(node, 'accent', '#34d399');
  const r = node.radius ?? 2.4;
  const awake = state?.unlocked ?? false;
  const level = state?.level ?? 0;
  const happy = level / MAX_LEVEL;
  const Animal = ANIMALS[animal];
  const holder = useRef<THREE.Group>(null);
  useClock((t) => {
    if (holder.current && selected) holder.current.rotation.y = node.angle + Math.sin(t * 1.5) * 0.25;
    else if (holder.current) holder.current.rotation.y = node.angle;
  });

  const flowers = useMemo(
    () =>
      Array.from({ length: MAX_LEVEL * 2 }, (_, i) => {
        const a = (i / (MAX_LEVEL * 2)) * Math.PI * 2 + 0.3;
        const d = r * (0.72 + (i % 2) * 0.14);
        return { pos: [Math.cos(a) * d, 0, Math.sin(a) * d] as [number, number, number], color: PETALS[i % PETALS.length]! };
      }),
    [r],
  );
  const bloomed = level * 2;

  return (
    <group
      position={node.position}
      onClick={(e) => {
        e.stopPropagation();
        if (awake) onSelect?.();
      }}
    >
      <mesh position={[0, 0.07, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[r, 36]} />
        <meshStandardMaterial color={awake ? ground : '#d6d3d1'} roughness={0.95} />
      </mesh>
      {selected && (
        <mesh position={[0, 0.09, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[r * 0.98, r * 1.08, 48]} />
          <meshBasicMaterial color="#fbbf24" />
        </mesh>
      )}
      <HabitatDecor animal={animal} awake={awake} />
      {flowers.map((f, i) => (
        <Flower key={i} position={f.pos} color={f.color} scale={i < bloomed ? 1 : 0.0001} />
      ))}
      {awake ? (
        <group ref={holder} rotation={[0, node.angle, 0]} scale={1.5 + happy * 0.4}>
          <Animal happy={happy} awake />
        </group>
      ) : (
        <Bud />
      )}
      {state?.focus && <Glow color="#fbbf24" size={4.5} opacity={0.45} position={[0, 1, 0]} />}
      <LevelUpPulse color={accent} active={!!state?.leveledUp} />
      {awake && selected && (
        <Label
          position={[0, 2.6, 0]}
          onClick={onSelect}
          className={`rounded-full bg-white/95 px-2.5 py-0.5 text-lg font-black text-slate-700 shadow-md ring-2 ${
            selected ? 'ring-amber-400' : 'ring-transparent'
          }`}
        >
          {state?.focus ? '⭐ ' : ''}
          {'★'.repeat(level)}
          <span className="text-slate-300">{'★'.repeat(MAX_LEVEL - level)}</span>
        </Label>
      )}
    </group>
  );
}

function Bud() {
  return (
    <group>
      <mesh position={[0, 0.35, 0]}>
        <cylinderGeometry args={[0.04, 0.05, 0.7, 6]} />
        <meshStandardMaterial color="#65a30d" />
      </mesh>
      <mesh position={[0, 0.8, 0]} scale={[1, 1.4, 1]}>
        <sphereGeometry args={[0.22, 12, 10]} />
        <meshStandardMaterial color="#a3e635" roughness={0.7} />
      </mesh>
    </group>
  );
}

function HabitatDecor({ animal, awake }: { animal: AnimalKind; awake: boolean }) {
  const dim = awake ? 1 : 0.55;
  switch (animal) {
    case 'horse':
      return (
        <group>
          {/* a little fence and a haystack */}
          {[-0.5, 0, 0.5].map((x, i) => (
            <mesh key={i} position={[1.2 + x, 0.25, -0.9]}>
              <boxGeometry args={[0.08, 0.5, 0.08]} />
              <meshStandardMaterial color="#a16207" />
            </mesh>
          ))}
          {[0.18, 0.38].map((y, i) => (
            <mesh key={i} position={[1.2, y, -0.9]}>
              <boxGeometry args={[1.15, 0.06, 0.05]} />
              <meshStandardMaterial color="#ca8a04" />
            </mesh>
          ))}
          <mesh position={[-1.1, 0.22, -0.7]}>
            <cylinderGeometry args={[0.32, 0.38, 0.42, 14]} />
            <meshStandardMaterial color={awake ? '#facc15' : '#d6c27a'} roughness={1} />
          </mesh>
        </group>
      );
    case 'turtle':
      return (
        <group>
          <mesh position={[1.1, 0.09, -0.6]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.85, 28]} />
            <meshStandardMaterial color="#38bdf8" roughness={0.15} metalness={0.1} transparent opacity={0.85 * dim + 0.1} />
          </mesh>
          {[[1.7, -0.2], [0.5, -1.1]].map(([x, z], i) => (
            <mesh key={i} position={[x!, 0.12, z!]} rotation={[-Math.PI / 2, 0, i]}>
              <circleGeometry args={[0.18, 12]} />
              <meshStandardMaterial color="#22c55e" />
            </mesh>
          ))}
        </group>
      );
    case 'sheep':
      return (
        <group>
          {Array.from({ length: 5 }, (_, i) => (
            <mesh key={i} position={[-1.6 + i * 0.4, 0.3, -1.2]}>
              <boxGeometry args={[0.08, 0.6, 0.08]} />
              <meshStandardMaterial color="#b45309" />
            </mesh>
          ))}
          <mesh position={[-0.8, 0.42, -1.2]}>
            <boxGeometry args={[1.7, 0.07, 0.05]} />
            <meshStandardMaterial color="#d97706" />
          </mesh>
        </group>
      );
    case 'bird':
      return (
        <group position={[-1.1, 0, -0.7]} scale={0.55}>
          <Tree position={[0, 0, 0]} />
        </group>
      );
    case 'cheetah':
      return (
        <group>
          {[[-1.1, -0.6, 0.45], [-0.5, -1.2, 0.32], [1.2, -0.8, 0.38]].map(([x, z, s], i) => (
            <mesh key={i} position={[x!, s! * 0.6, z!]}>
              <dodecahedronGeometry args={[s!, 0]} />
              <meshStandardMaterial color="#a8a29e" flatShading roughness={0.9} />
            </mesh>
          ))}
        </group>
      );
  }
}
