import { createContext, useContext, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import type { PlacedNode, PlaceState } from '../types';

// Props every renderer receives — the SLP-AI version of a p89 room component's
// (dimensions, openings, active, node). Renderers draw; the host owns the
// camera, selection and navigation.
export interface RendererProps {
  node: PlacedNode;
  state?: PlaceState;
  selected: boolean;
  onSelect?: () => void;
}

export const MotionContext = createContext({ reduced: false });
export const useReducedMotion = () => useContext(MotionContext).reduced;

// Elapsed-time hook that freezes under reduced motion.
export function useClock(cb: (t: number, dt: number) => void) {
  const reduced = useReducedMotion();
  useFrame((s, dt) => {
    if (!reduced) cb(s.clock.elapsedTime, dt);
  });
}

// Soft additive glow disc that always faces the camera. Cheaper than bloom
// post-processing and fine on an older iPhone.
export function Glow({
  color,
  size = 2,
  opacity = 0.6,
  position,
}: {
  color: string;
  size?: number;
  opacity?: number;
  position?: [number, number, number];
}) {
  const texture = useGlowTexture();
  return (
    <sprite position={position} scale={[size, size, 1]}>
      <spriteMaterial
        map={texture}
        color={color}
        transparent
        opacity={opacity}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </sprite>
  );
}

let glowTex: THREE.Texture | null = null;
function useGlowTexture() {
  return useMemo(() => {
    if (glowTex) return glowTex;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    if (g) {
      const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.35, 'rgba(255,255,255,0.45)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 64);
    }
    glowTex = new THREE.CanvasTexture(c);
    return glowTex;
  }, []);
}

// Hebrew text cannot be shaped by three.js text renderers reliably (RTL,
// niqqud); a DOM label pinned to a 3D point gets real browser typography.
export function Label({
  children,
  position,
  className = '',
  onClick,
  testId,
}: {
  children: React.ReactNode;
  position: [number, number, number];
  className?: string;
  onClick?: () => void;
  testId?: string;
}) {
  return (
    <Html position={position} center zIndexRange={[20, 0]} style={{ pointerEvents: onClick ? 'auto' : 'none' }}>
      <div
        dir="rtl"
        data-testid={testId}
        onClick={onClick}
        className={`select-none whitespace-nowrap ${onClick ? 'cursor-pointer' : ''} ${className}`}
      >
        {children}
      </div>
    </Html>
  );
}

// A short expanding ring — the "this place just changed" pulse shown when a
// level rose since the last visit (the room reflects state, p89-style).
export function LevelUpPulse({ color, active }: { color: string; active: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  const t0 = useRef<number | null>(null);
  useClock((t) => {
    if (!active || !ref.current || !mat.current) return;
    if (t0.current === null) t0.current = t;
    const p = ((t - t0.current) % 1.6) / 1.6;
    ref.current.scale.setScalar(1 + p * 3);
    mat.current.opacity = 0.8 * (1 - p);
  });
  if (!active) return null;
  return (
    <mesh ref={ref} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08, 0]}>
      <ringGeometry args={[1.6, 1.85, 48]} />
      <meshBasicMaterial ref={mat} color={color} transparent depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

export function cfg<T>(node: PlacedNode, key: string, fallback: T): T {
  const v = node.config?.[key];
  return (v === undefined ? fallback : v) as T;
}
