import { useMemo } from 'react';

// Shared reward visuals: confetti that falls once, and a medal that spins in.
// Pure CSS (see index.css), so they cost nothing offline and stop under
// reduced motion.

const ARENA_COLORS = ['#22d3ee', '#818cf8', '#f59e0b', '#a78bfa', '#ffffff'];
const GARDEN_COLORS = ['#34d399', '#fbbf24', '#fb7185', '#a3e635', '#60a5fa'];

// Deterministic pseudo-random so the pattern is stable between renders.
const rnd = (i: number) => {
  const x = Math.sin(i * 91.7) * 43758.5453;
  return x - Math.floor(x);
};

export function Confetti({ theme, count = 42, fixed = false }: { theme: 'arena' | 'garden'; count?: number; fixed?: boolean }) {
  const pieces = useMemo(() => {
    const colors = theme === 'arena' ? ARENA_COLORS : GARDEN_COLORS;
    return Array.from({ length: count }, (_, i) => ({
      left: rnd(i) * 100,
      delay: rnd(i + 50) * 0.9,
      dur: 2.4 + rnd(i + 99) * 1.8,
      size: 6 + rnd(i + 7) * 7,
      color: colors[i % colors.length]!,
      round: rnd(i + 3) > 0.6,
      drift: (rnd(i + 11) - 0.5) * 120,
    }));
  }, [theme, count]);
  return (
    <div className="pointer-events-none overflow-hidden" style={{ position: fixed ? 'fixed' : 'absolute', inset: 0, zIndex: 30 }} aria-hidden="true" data-testid="confetti">
      {pieces.map((p, i) => (
        <span
          key={i}
          className="confetti-piece"
          style={
            {
              left: `${p.left}%`,
              width: p.size,
              height: p.round ? p.size : p.size * 0.45,
              background: p.color,
              borderRadius: p.round ? '50%' : 2,
              animationDelay: `${p.delay}s`,
              animationDuration: `${p.dur}s`,
              '--drift': `${p.drift}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

export function Medal({
  letter,
  color,
  emoji,
  theme,
  size = 148,
}: {
  letter: string;
  color: string;
  emoji: string;
  theme: 'arena' | 'garden';
  size?: number;
}) {
  const arena = theme === 'arena';
  return (
    <div className="relative [perspective:700px]" style={{ width: size, height: size * 1.18 }} aria-hidden="true">
      {/* ribbon */}
      <div className="absolute left-1/2 top-0 flex -translate-x-1/2 gap-1">
        <span className="block h-12 w-7 origin-top -rotate-12 rounded-b-md" style={{ background: arena ? '#4f46e5' : '#f43f5e' }} />
        <span className="block h-12 w-7 origin-top rotate-12 rounded-b-md" style={{ background: arena ? '#0891b2' : '#f59e0b' }} />
      </div>
      <div className="medal-spin absolute bottom-0 left-0" style={{ width: size, height: size, transformStyle: 'preserve-3d' }}>
        <div
          className="absolute inset-0 rounded-full shadow-2xl"
          style={{
            background: `conic-gradient(from 210deg, #fde68a, #f59e0b, #fef3c7, #d97706, #fde68a)`,
            boxShadow: `0 18px 40px -12px ${color}aa, inset 0 -6px 12px rgba(0,0,0,0.25)`,
          }}
        />
        <div
          className="absolute inset-[11%] flex flex-col items-center justify-center rounded-full"
          style={{
            background: `radial-gradient(circle at 35% 30%, #ffffff55, transparent 45%), radial-gradient(circle at 50% 60%, ${color}, ${color}cc 60%, #1e1b4b 140%)`,
            boxShadow: 'inset 0 4px 10px rgba(255,255,255,0.35), inset 0 -8px 14px rgba(0,0,0,0.3)',
          }}
        >
          <span className="font-black leading-none text-white drop-shadow-[0_3px_4px_rgba(0,0,0,0.35)]" style={{ fontSize: size * 0.36 }}>
            {letter}
          </span>
          <span style={{ fontSize: size * 0.16 }}>{emoji}</span>
        </div>
        <div className="medal-shine absolute inset-0 overflow-hidden rounded-full" />
      </div>
    </div>
  );
}
