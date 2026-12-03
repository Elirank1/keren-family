import { useEffect, useState } from 'react';
import type { Viseme } from './visemes';

export type AvatarCharacter = 'lion' | 'turtle';
export type AvatarMood = 'idle' | 'speaking' | 'listening' | 'happy' | 'thinking';

// An illustrated, hand-built SVG character. No image files: crisp at any size,
// offline, tiny, and the mouth is a real part we can drive frame by frame.
export function AvatarFace({
  character,
  viseme,
  mood,
  air,
  size = 220,
}: {
  character: AvatarCharacter;
  viseme: Viseme;
  mood: AvatarMood;
  air?: 'stream' | 'puff' | null;
  size?: number;
}) {
  const blink = useBlink();
  const happy = mood === 'happy';
  return (
    <svg
      viewBox="0 0 240 240"
      width={size}
      height={size}
      role="img"
      aria-label={character === 'lion' ? 'האריה המאמן' : 'הצב החבר'}
      className={`overflow-visible ${mood === 'happy' ? 'motion-safe:animate-[avatar-bounce_0.6s_ease-in-out_2]' : ''}`}
      data-testid="avatar-face"
      data-viseme={viseme}
      data-mood={mood}
    >
      <defs>
        <radialGradient id="mane" cx="50%" cy="45%" r="60%">
          <stop offset="0%" stopColor="#fbbf24" />
          <stop offset="70%" stopColor="#f97316" />
          <stop offset="100%" stopColor="#c2410c" />
        </radialGradient>
        <radialGradient id="lionFace" cx="50%" cy="40%" r="65%">
          <stop offset="0%" stopColor="#fff3d6" />
          <stop offset="100%" stopColor="#fcd38d" />
        </radialGradient>
        <radialGradient id="turtleHead" cx="45%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#d9f99d" />
          <stop offset="100%" stopColor="#84cc16" />
        </radialGradient>
        <linearGradient id="shell" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4ade80" />
          <stop offset="100%" stopColor="#15803d" />
        </linearGradient>
      </defs>
      {character === 'lion' ? <LionBody blink={blink} mood={mood} /> : <TurtleBody blink={blink} mood={mood} />}
      <g transform={`translate(120 ${character === 'lion' ? 160 : 162})`}>
        <Mouth viseme={viseme} happy={happy} />
        {air && <Airflow kind={air} />}
      </g>
    </svg>
  );
}

function useBlink() {
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const loop = () => {
      t = setTimeout(() => {
        setClosed(true);
        setTimeout(() => setClosed(false), 130);
        loop();
      }, 2200 + Math.random() * 2600);
    };
    loop();
    return () => clearTimeout(t);
  }, []);
  return closed;
}

function Eyes({ blink, mood, y, gap, r, color = '#1f2937' }: { blink: boolean; mood: AvatarMood; y: number; gap: number; r: number; color?: string }) {
  const happy = mood === 'happy';
  const listening = mood === 'listening';
  return (
    <g>
      {[-gap, gap].map((dx) =>
        happy || blink ? (
          <path
            key={dx}
            d={happy ? `M ${120 + dx - r} ${y + 2} q ${r} ${-r * 1.4} ${r * 2} 0` : `M ${120 + dx - r} ${y} h ${r * 2}`}
            stroke={color}
            strokeWidth={4}
            strokeLinecap="round"
            fill="none"
          />
        ) : (
          <g key={dx}>
            <ellipse cx={120 + dx} cy={y} rx={r} ry={r * 1.15} fill={color} />
            <circle cx={120 + dx + r * 0.35 + (listening ? 2 : 0)} cy={y - r * 0.4} r={r * 0.38} fill="#fff" />
            <circle cx={120 + dx - r * 0.3} cy={y + r * 0.45} r={r * 0.15} fill="#fff" opacity={0.8} />
          </g>
        ),
      )}
    </g>
  );
}

function LionBody({ blink, mood }: { blink: boolean; mood: AvatarMood }) {
  const tufts = Array.from({ length: 16 }, (_, i) => (i / 16) * Math.PI * 2);
  return (
    <g>
      {/* mane */}
      <g>
        {tufts.map((a, i) => (
          <ellipse
            key={i}
            cx={120 + Math.cos(a) * 82}
            cy={128 + Math.sin(a) * 82}
            rx={30}
            ry={22}
            transform={`rotate(${(a * 180) / Math.PI} ${120 + Math.cos(a) * 82} ${128 + Math.sin(a) * 82})`}
            fill="url(#mane)"
          />
        ))}
        <circle cx={120} cy={128} r={88} fill="url(#mane)" />
      </g>
      {/* ears */}
      {[-58, 58].map((dx) => (
        <g key={dx}>
          <circle cx={120 + dx} cy={66} r={20} fill="#fcd38d" stroke="#ea580c" strokeWidth={3} />
          <circle cx={120 + dx} cy={68} r={10} fill="#f9a8a8" />
        </g>
      ))}
      {/* face */}
      <ellipse cx={120} cy={134} rx={68} ry={66} fill="url(#lionFace)" />
      {/* brows */}
      <path d={mood === 'thinking' ? 'M 78 96 q 14 -10 28 -2' : 'M 78 98 q 14 -8 28 0'} stroke="#b45309" strokeWidth={5} strokeLinecap="round" fill="none" />
      <path d={mood === 'thinking' ? 'M 134 94 q 14 -8 28 4' : 'M 134 98 q 14 -8 28 0'} stroke="#b45309" strokeWidth={5} strokeLinecap="round" fill="none" />
      <Eyes blink={blink} mood={mood} y={116} gap={27} r={9} />
      {/* muzzle */}
      <ellipse cx={104} cy={150} rx={22} ry={16} fill="#fff7e6" />
      <ellipse cx={136} cy={150} rx={22} ry={16} fill="#fff7e6" />
      <path d="M 108 134 q 12 -6 24 0 q -4 12 -12 14 q -8 -2 -12 -14 z" fill="#7c2d12" />
      {/* cheeks */}
      <circle cx={70} cy={146} r={10} fill="#fb7185" opacity={mood === 'happy' ? 0.55 : 0.3} />
      <circle cx={170} cy={146} r={10} fill="#fb7185" opacity={mood === 'happy' ? 0.55 : 0.3} />
      {/* whisker dots */}
      {[-1, 1].map((s) => [0, 1, 2].map((k) => <circle key={`${s}${k}`} cx={120 + s * (26 + k * 7)} cy={148 + (k % 2) * 5} r={1.8} fill="#b45309" />))}
    </g>
  );
}

function TurtleBody({ blink, mood }: { blink: boolean; mood: AvatarMood }) {
  return (
    <g>
      {/* shell peeking behind */}
      <ellipse cx={120} cy={222} rx={104} ry={52} fill="url(#shell)" />
      {[-60, 0, 60].map((dx) => (
        <path key={dx} d={`M ${120 + dx - 22} 206 l 22 -14 l 22 14 l -8 20 h -28 z`} fill="#166534" opacity={0.45} />
      ))}
      {/* neck + head */}
      <rect x={92} y={170} width={56} height={50} rx={24} fill="#a3e635" />
      <ellipse cx={120} cy={122} rx={78} ry={70} fill="url(#turtleHead)" />
      {/* head spots */}
      <circle cx={84} cy={78} r={7} fill="#65a30d" opacity={0.5} />
      <circle cx={150} cy={70} r={5} fill="#65a30d" opacity={0.5} />
      <circle cx={164} cy={92} r={4} fill="#65a30d" opacity={0.5} />
      <Eyes blink={blink} mood={mood} y={112} gap={30} r={13} />
      <circle cx={68} cy={146} r={12} fill="#fb7185" opacity={mood === 'happy' ? 0.55 : 0.32} />
      <circle cx={172} cy={146} r={12} fill="#fb7185" opacity={mood === 'happy' ? 0.55 : 0.32} />
      <circle cx={113} cy={140} r={2.5} fill="#3f6212" />
      <circle cx={127} cy={140} r={2.5} fill="#3f6212" />
    </g>
  );
}

// Mouth shapes, drawn around (0,0). Exaggerated on purpose.
function Mouth({ viseme, happy }: { viseme: Viseme; happy: boolean }) {
  const lip = '#9f1239';
  switch (viseme) {
    case 'open':
      return (
        <g>
          <ellipse cx={0} cy={2} rx={20} ry={17} fill="#7f1d1d" stroke={lip} strokeWidth={4} />
          <ellipse cx={0} cy={11} rx={11} ry={6} fill="#fb7185" />
          <rect x={-12} y={-13} width={24} height={6} rx={2} fill="#fff" />
        </g>
      );
    case 'smile':
      // ס: lips spread wide, teeth together — a big toothy grin.
      return (
        <g>
          <path d="M -32 -4 Q 0 -14 32 -4 Q 30 16 0 18 Q -30 16 -32 -4 Z" fill="#7f1d1d" stroke={lip} strokeWidth={4} strokeLinejoin="round" />
          <rect x={-26} y={-5} width={52} height={9} rx={3} fill="#fff" />
          <rect x={-24} y={4} width={48} height={8} rx={3} fill="#f1f5f9" />
          <line x1={-24} y1={4} x2={24} y2={4} stroke="#cbd5e1" strokeWidth={1.5} />
        </g>
      );
    case 'round':
      // ש: lips pushed forward into a round "kiss" with teeth just visible.
      return (
        <g>
          <ellipse cx={0} cy={2} rx={17} ry={16} fill="#be123c" />
          <ellipse cx={0} cy={2} rx={9} ry={8.5} fill="#7f1d1d" />
          <rect x={-6} y={-4} width={12} height={4} rx={1.5} fill="#fff" />
          <rect x={-6} y={5} width={12} height={4} rx={1.5} fill="#f1f5f9" />
        </g>
      );
    case 'tap':
      // "t" onset: slightly open, tongue tip up behind the top teeth.
      return (
        <g>
          <ellipse cx={0} cy={2} rx={18} ry={10} fill="#7f1d1d" stroke={lip} strokeWidth={4} />
          <rect x={-12} y={-7} width={24} height={5} rx={2} fill="#fff" />
          <path d="M -9 9 Q 0 -4 9 9 Z" fill="#fb7185" />
        </g>
      );
    default:
      return happy ? (
        <path d="M -22 -4 Q 0 22 22 -4 Q 0 6 -22 -4 Z" fill="#7f1d1d" stroke={lip} strokeWidth={4} strokeLinejoin="round" />
      ) : (
        <path d="M -18 0 Q 0 12 18 0" stroke={lip} strokeWidth={5} strokeLinecap="round" fill="none" />
      );
  }
}

// Visualised airflow: ס = one thin, fast, straight stream; ש = a wide, soft puff.
function Airflow({ kind }: { kind: 'stream' | 'puff' }) {
  if (kind === 'stream') {
    return (
      <g className="motion-safe:animate-[air-stream_0.9s_linear_infinite]" opacity={0.9}>
        {[0, 1, 2].map((i) => (
          <line key={i} x1={0} y1={22 + i * 14} x2={0} y2={30 + i * 14} stroke="#22d3ee" strokeWidth={4} strokeLinecap="round" opacity={1 - i * 0.25} />
        ))}
      </g>
    );
  }
  return (
    <g className="motion-safe:animate-[air-puff_1.2s_ease-out_infinite]" opacity={0.85}>
      {[-1, 0, 1].map((s) => (
        <path key={s} d={`M ${s * 6} 22 q ${s * 14 + 4} 14 ${s * 20} 34`} stroke="#a78bfa" strokeWidth={6} strokeLinecap="round" fill="none" opacity={s === 0 ? 0.9 : 0.6} />
      ))}
    </g>
  );
}
