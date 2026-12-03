import { useRef } from 'react';
import * as THREE from 'three';
import { Glow, Label, LevelUpPulse, cfg, useClock, type RendererProps } from './common';
import { MAX_LEVEL } from '../types';

const HEX = 6;
const DARK = '#0b1224';
const STEEL = '#1e293b';

// The hub: a hexagonal platform with a floating power crystal. The crystal's
// brightness reflects total progress across all chambers.
export function ArenaCore({ node, totalLevel = 0 }: RendererProps & { totalLevel?: number }) {
  const crystal = useRef<THREE.Mesh>(null);
  const ringA = useRef<THREE.Mesh>(null);
  const ringB = useRef<THREE.Mesh>(null);
  const r = node.radius ?? 3;
  const charge = Math.min(1, totalLevel / (MAX_LEVEL * 4));
  useClock((t) => {
    if (crystal.current) {
      crystal.current.rotation.y = t * 0.6;
      crystal.current.position.y = 2.3 + Math.sin(t * 1.4) * 0.15;
    }
    if (ringA.current) ringA.current.rotation.z = t * 0.5;
    if (ringB.current) ringB.current.rotation.z = -t * 0.35;
  });
  return (
    <group position={node.position}>
      <mesh position={[0, 0.2, 0]}>
        <cylinderGeometry args={[r, r * 1.08, 0.4, HEX]} />
        <meshStandardMaterial color={STEEL} metalness={0.6} roughness={0.35} flatShading />
      </mesh>
      <mesh position={[0, 0.41, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[r * 0.82, r * 0.9, HEX]} />
        <meshBasicMaterial color="#6366f1" />
      </mesh>
      <mesh position={[0, 0.41, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[r * 0.55, 32]} />
        <meshBasicMaterial color="#312e81" transparent opacity={0.8} />
      </mesh>
      {/* orbiting rings around the crystal */}
      <mesh ref={ringA} position={[0, 2.3, 0]} rotation={[Math.PI / 2.4, 0, 0]}>
        <torusGeometry args={[1.25, 0.035, 8, 64]} />
        <meshBasicMaterial color="#22d3ee" />
      </mesh>
      <mesh ref={ringB} position={[0, 2.3, 0]} rotation={[Math.PI / 1.7, 0.4, 0]}>
        <torusGeometry args={[1.5, 0.025, 8, 64]} />
        <meshBasicMaterial color="#a78bfa" />
      </mesh>
      <mesh ref={crystal} position={[0, 2.3, 0]}>
        <octahedronGeometry args={[0.75, 0]} />
        <meshStandardMaterial
          color="#c7d2fe"
          emissive="#6366f1"
          emissiveIntensity={0.6 + charge * 1.6}
          metalness={0.2}
          roughness={0.15}
          flatShading
        />
      </mesh>
      <Glow color="#818cf8" size={3.2 + charge * 2} opacity={0.55} position={[0, 2.3, 0]} />
      <Label position={[0, 4.1, 0]} className="rounded-full bg-indigo-950/80 px-3 py-1 text-sm font-black text-indigo-100 ring-1 ring-indigo-400/60">
        🦁 {node.label}
      </Label>
    </group>
  );
}

// A power chamber for one sound. Five stacked energy rings = five levels; lit
// rings glow in the sound's colour. Locked chambers are dark glass.
export function ArenaChamber({ node, state, selected, onSelect }: RendererProps) {
  const color = cfg(node, 'color', '#22d3ee');
  const letter = cfg(node, 'letter', '?');
  const orb = useRef<THREE.Group>(null);
  const beacon = useRef<THREE.Mesh>(null);
  const r = node.radius ?? 2.4;
  const unlocked = state?.unlocked ?? false;
  const level = state?.level ?? 0;
  const focus = state?.focus ?? false;

  useClock((t) => {
    if (orb.current) {
      orb.current.position.y = 3.3 + Math.sin(t * 2 + node.position[0]) * 0.12;
      orb.current.rotation.y = t * (unlocked ? 1.2 : 0.2);
    }
    if (beacon.current) {
      const m = beacon.current.material as THREE.MeshBasicMaterial;
      m.opacity = 0.18 + Math.sin(t * 3) * 0.08;
    }
  });

  const tint = unlocked ? color : '#475569';
  return (
    <group
      position={node.position}
      onClick={(e) => {
        e.stopPropagation();
        if (unlocked) onSelect?.();
      }}
    >
      {/* base pod */}
      <mesh position={[0, 0.25, 0]}>
        <cylinderGeometry args={[r, r * 1.1, 0.5, HEX]} />
        <meshStandardMaterial color={unlocked ? STEEL : '#111827'} metalness={0.55} roughness={0.4} flatShading />
      </mesh>
      <mesh position={[0, 0.51, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[r * 0.78, r * 0.88, HEX]} />
        <meshBasicMaterial color={tint} transparent opacity={unlocked ? 1 : 0.35} />
      </mesh>
      {selected && (
        <mesh position={[0, 0.53, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[r * 0.95, r * 1.05, HEX]} />
          <meshBasicMaterial color="#fde68a" />
        </mesh>
      )}
      {/* energy column: one ring per level */}
      {Array.from({ length: MAX_LEVEL }, (_, i) => {
        const lit = unlocked && i < level;
        return (
          <mesh key={i} position={[0, 0.85 + i * 0.42, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.8 - i * 0.07, lit ? 0.07 : 0.04, 8, 40]} />
            <meshBasicMaterial color={lit ? color : '#334155'} transparent opacity={lit ? 1 : 0.5} />
          </mesh>
        );
      })}
      <mesh position={[0, 1.7, 0]}>
        <cylinderGeometry args={[0.12, 0.18, 2.4, 8]} />
        <meshStandardMaterial color={DARK} emissive={tint} emissiveIntensity={unlocked ? 0.25 + level * 0.12 : 0} />
      </mesh>
      {/* power orb */}
      <group ref={orb} position={[0, 3.3, 0]}>
        <mesh>
          <icosahedronGeometry args={[0.55, unlocked ? 1 : 0]} />
          <meshStandardMaterial
            color={unlocked ? color : '#334155'}
            emissive={unlocked ? color : '#000000'}
            emissiveIntensity={unlocked ? 0.5 + level * 0.25 : 0}
            roughness={0.25}
            flatShading
            transparent
            opacity={unlocked ? 1 : 0.6}
          />
        </mesh>
        {unlocked && <Glow color={color} size={2 + level * 0.45} opacity={0.5 + level * 0.06} />}
      </group>
      {focus && (
        <mesh ref={beacon} position={[0, 6, 0]}>
          <cylinderGeometry args={[0.35, 0.6, 9, 16, 1, true]} />
          <meshBasicMaterial color="#fbbf24" transparent opacity={0.22} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      )}
      <LevelUpPulse color={color} active={!!state?.leveledUp} />
      <Label
        position={[0, 4.55, 0]}
        onClick={unlocked ? onSelect : undefined}
        className={`flex items-center gap-1.5 rounded-2xl px-2.5 py-1 text-base font-black ring-1 ${
          unlocked ? 'bg-slate-950/85 text-white' : 'bg-slate-900/70 text-slate-500'
        } ${selected ? 'scale-110 ring-amber-300' : 'ring-white/20'}`}
      >
        <span
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-lg text-slate-950"
          style={{ background: unlocked ? color : '#475569' }}
        >
          {letter}
        </span>
        {unlocked ? (focus ? '⭐' : '') : '🔒'}
      </Label>
    </group>
  );
}
