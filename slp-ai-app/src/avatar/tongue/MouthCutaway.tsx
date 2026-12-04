import { useEffect, useRef, useState } from 'react';
import {
  airPath,
  easeInOut,
  HINGE,
  jawAngle,
  lerpPose,
  POSES,
  rotate,
  smoothClosed,
  tonguePoints,
  type MouthPose,
  type PoseId,
} from './geometry';

export type AirKind = 'none' | 'thin' | 'wide';
export type Highlight = 'hill' | 'teeth' | 'lips' | 'tongue' | null;

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Smoothly animate between poses (ease-in-out), jump when motion is reduced.
function usePoseTween(target: MouthPose, ms = 650): MouthPose {
  const [pose, setPose] = useState(target);
  const from = useRef(target);
  const current = useRef(target);
  useEffect(() => {
    if (reducedMotion()) {
      current.current = target;
      setPose(target);
      return;
    }
    from.current = current.current;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      const p = lerpPose(from.current, target, easeInOut(t));
      current.current = p;
      setPose(p);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return pose;
}

// "Peek inside the mouth": a friendly side-view cutaway. The head looks left.
// Upper parts are fixed; the jaw (with lower teeth, lower lip and tongue)
// rotates about the hinge. The tongue has a face — kids follow a character far
// more readily than an anatomy diagram.
export function MouthCutaway({
  pose: poseId,
  air = 'none',
  highlight = null,
  labels = true,
  size = 340,
  tweenMs = 650,
}: {
  pose: PoseId;
  air?: AirKind;
  highlight?: Highlight;
  labels?: boolean;
  size?: number;
  tweenMs?: number; // shorter while following live speech
}) {
  const pose = usePoseTween(POSES[poseId], tweenMs);
  const a = jawAngle(pose);
  const tongue = smoothClosed(tonguePoints(pose));
  const atHome = poseId === 's' || poseId === 'sh' || poseId === 's_down';
  const touching = poseId === 'ts_tap' || poseId === 'ch_tap';
  const oops = poseId === 'oops';
  const lipDx = -pose.lip * (pose.lip > 0 ? 9 : 5); // forward (left) when rounded, back when smiling
  const lipBulge = pose.lip > 0 ? pose.lip : pose.lip * 0.6; // fuller when rounded, thinner when smiling

  // Tongue face sits on the body, follows it, eyes look toward the tip.
  const eyeL = rotate([194, pose.bodyY + 18], a);
  const eyeR = rotate([213, pose.bodyY + 15], a);
  const smileC = rotate([203, pose.bodyY + 30], a);
  const look = oops ? -2.2 : -1.4;

  return (
    <svg
      viewBox="0 0 360 300"
      width="100%"
      style={{ maxWidth: size, height: 'auto', display: 'block' }}
      role="img"
      aria-label="הפה מבפנים, במבט מהצד"
      data-testid="mouth-cutaway"
      data-pose={poseId}
      className="select-none"
    >
      <defs>
        <linearGradient id="mc-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e0f2fe" />
          <stop offset="100%" stopColor="#fef9c3" />
        </linearGradient>
        <linearGradient id="mc-skin" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffe1c7" />
          <stop offset="100%" stopColor="#f8c29c" />
        </linearGradient>
        <radialGradient id="mc-cavity" cx="62%" cy="55%" r="70%">
          <stop offset="0%" stopColor="#fb7185" />
          <stop offset="70%" stopColor="#e11d48" />
          <stop offset="100%" stopColor="#9f1239" />
        </radialGradient>
        <linearGradient id="mc-tongue" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ff8fb7" />
          <stop offset="100%" stopColor="#e64585" />
        </linearGradient>
        <linearGradient id="mc-tooth" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#e6eef8" />
        </linearGradient>
        <linearGradient id="mc-lip" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#f59e8b" />
          <stop offset="100%" stopColor="#f6b3a0" />
        </linearGradient>
        <radialGradient id="mc-glow">
          <stop offset="0%" stopColor="#fde047" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#fde047" stopOpacity="0" />
        </radialGradient>
        <filter id="mc-soft" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="#7c2d12" floodOpacity="0.18" />
        </filter>
        <clipPath id="mc-frame">
          <rect x="4" y="4" width="352" height="292" rx="34" />
        </clipPath>
      </defs>

      <g clipPath="url(#mc-frame)">
        <rect x="0" y="0" width="360" height="300" fill="url(#mc-sky)" />
        {/* little clouds outside, so "outside the mouth" reads as air */}
        <g fill="#ffffff" opacity="0.85">
          <ellipse cx="26" cy="38" rx="20" ry="9" />
          <ellipse cx="40" cy="32" rx="14" ry="9" />
          <ellipse cx="22" cy="250" rx="16" ry="7" />
        </g>

        {/* Mouth interior (cavity + throat) */}
        <path
          d="M 96 152 C 112 128, 150 104, 228 102 C 266 102, 294 118, 300 156 L 304 310 L 258 310 L 256 252 C 214 238, 150 226, 116 204 C 104 194, 98 172, 96 152 Z"
          fill="url(#mc-cavity)"
        />
        <path d="M 282 160 C 290 200, 292 250, 290 310 L 304 310 L 300 156 Z" fill="#9f1239" opacity="0.28" />

        {/* ---------- AIR (behind the jaw so it reads as flowing inside) ---------- */}
        {air !== 'none' && (
          <g data-testid="mouth-air" fill="none" strokeLinecap="round" strokeLinejoin="round">
            {(air === 'thin' ? [0] : [-7, 0, 7]).map((o) => (
              <g key={o}>
                <path d={airPath(pose, o)} stroke="#38bdf8" strokeWidth={air === 'thin' ? 8 : 7} opacity="0.55" />
                <path
                  d={airPath(pose, o)}
                  stroke="#ffffff"
                  strokeWidth={air === 'thin' ? 3.2 : 3.6}
                  strokeDasharray="2 11"
                  className="motion-safe:animate-[air-flow_0.55s_linear_infinite]"
                />
              </g>
            ))}
          </g>
        )}

        {/* ---------- LOWER JAW: rotates about the hinge ---------- */}
        <g transform={`rotate(${a} ${HINGE[0]} ${HINGE[1]})`}>
          <path
            d={jawPath(lipDx, lipBulge)}
            fill="url(#mc-skin)"
            stroke="#e39a73"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          {/* lower lip colour */}
          <path d={lowerLipPath(lipDx, lipBulge)} fill="url(#mc-lip)" />
          {/* lower gum */}
          <path d="M 103 190 C 106 178, 114 172, 124 178 C 124 190, 118 198, 108 198 Z" fill="#fda4af" />
          {/* lower incisor */}
          <path
            d="M 106 194 C 104 180, 108 168, 113 158 L 122 158 C 124 168, 123 182, 119 196 Z"
            fill="url(#mc-tooth)"
            stroke="#b6c4d6"
            strokeWidth="1.5"
            strokeLinejoin="round"
            filter="url(#mc-soft)"
          />
          {/* tongue */}
          <g data-testid="mouth-tongue" filter="url(#mc-soft)">
            <path d={tongue} fill="url(#mc-tongue)" stroke="#c0266d" strokeWidth="2.5" strokeLinejoin="round" />
            <path
              d={`M ${pose.tipX + 22} ${pose.bladeY + 6} C ${pose.tipX + 50} ${pose.bladeY + 2}, 196 ${pose.bodyY + 6}, 236 ${pose.backY + 8}`}
              stroke="#ffffff"
              strokeOpacity="0.35"
              strokeWidth="3"
              fill="none"
              strokeLinecap="round"
            />
          </g>
        </g>

        {/* tongue face — world space so it stays upright and crisp */}
        <g data-testid="tongue-face">
          {[eyeL, eyeR].map(([x, y], i) => (
            <g key={i}>
              <ellipse cx={x} cy={y} rx="5.4" ry="6.4" fill="#fff" />
              <circle cx={x + look} cy={y + 0.6} r="3" fill="#1e1b4b" />
              <circle cx={x + look + 1.1} cy={y - 1.1} r="1.1" fill="#fff" />
            </g>
          ))}
          <path
            d={`M ${smileC[0] - 7} ${smileC[1] - 2} Q ${smileC[0]} ${smileC[1] + (oops ? -3 : 5)} ${smileC[0] + 7} ${smileC[1] - 2}`}
            stroke="#831843"
            strokeWidth="2.2"
            fill="none"
            strokeLinecap="round"
          />
          {!oops && (
            <>
              <ellipse cx={eyeL[0] - 5} cy={eyeL[1] + 10} rx="3.6" ry="2" fill="#fb7185" opacity="0.75" />
              <ellipse cx={eyeR[0] + 6} cy={eyeR[1] + 10} rx="3.6" ry="2" fill="#fb7185" opacity="0.75" />
            </>
          )}
        </g>

        {/* ---------- UPPER HEAD: fixed ---------- */}
        <path d={headPath(lipDx, lipBulge)} fill="url(#mc-skin)" stroke="#e39a73" strokeWidth="2.5" strokeLinejoin="round" />
        <path d={upperLipPath(lipDx, lipBulge)} fill="url(#mc-lip)" />
        {/* nostril, eye, cheek */}
        <path d="M 66 104 C 70 100, 78 100, 82 104" stroke="#e39a73" strokeWidth="2" fill="none" strokeLinecap="round" />
        <path d="M 140 52 C 146 46, 156 46, 162 52" stroke="#7c2d12" strokeWidth="3.2" fill="none" strokeLinecap="round" />
        <path d="M 134 40 C 142 33, 156 32, 166 36" stroke="#b45309" strokeWidth="2.4" fill="none" strokeLinecap="round" opacity="0.6" />
        <ellipse cx="150" cy="78" rx="18" ry="10" fill="#fb923c" opacity="0.16" />

        {/* upper gum + the ridge ("the hill") */}
        <path d="M 102 134 C 110 126, 124 128, 140 124 C 138 134, 130 142, 120 142 C 112 142, 106 140, 102 134 Z" fill="#fda4af" />
        {/* upper incisor */}
        <path
          d="M 102 130 C 113 130, 118 140, 115 166 L 103 168 C 97 156, 96 140, 102 130 Z"
          fill="url(#mc-tooth)"
          stroke="#b6c4d6"
          strokeWidth="1.5"
          strokeLinejoin="round"
          filter="url(#mc-soft)"
        />

        {/* the tongue's home on the ridge */}
        <g data-testid="hill-marker" opacity={highlight === 'hill' || atHome || touching ? 1 : 0.55}>
          {(highlight === 'hill' || atHome || touching) && (
            <circle cx="128" cy="136" r="18" fill="url(#mc-glow)" className="motion-safe:animate-pulse" />
          )}
          <g transform="translate(150 100)">
            <path d="M -9 4 L 0 -5 L 9 4 L 9 13 L -9 13 Z" fill="#fde047" stroke="#a16207" strokeWidth="1.6" strokeLinejoin="round" />
            <rect x="-2.5" y="6" width="5" height="7" fill="#a16207" />
          </g>
          <path d="M 145 113 L 134 128" stroke="#a16207" strokeWidth="1.6" strokeDasharray="2 2" />
        </g>

        {/* oops: tongue out between the teeth */}
        {oops && (
          <g transform="translate(36 120)">
            <circle r="16" fill="#fff" stroke="#f43f5e" strokeWidth="3" />
            <path d="M -7 -7 L 7 7 M 7 -7 L -7 7" stroke="#f43f5e" strokeWidth="3.5" strokeLinecap="round" />
          </g>
        )}

        {labels && (
          <g fontFamily="inherit" fontWeight="800" fontSize="13" direction="rtl">
            <Label x={214} y={74} text="הגבעה 🏠" to={[150, 108]} active={highlight === 'hill' || atHome} />
            <Label x={42} y={262} text="שיניים" to={[108, 182]} active={highlight === 'teeth'} />
            <Label x={40} y={214} text="שפתיים" to={[62, 178]} active={highlight === 'lips'} />
          </g>
        )}
      </g>
      <rect x="4" y="4" width="352" height="292" rx="34" fill="none" stroke="#ffffff" strokeWidth="6" />
    </svg>
  );
}

function Label({ x, y, text, to, active }: { x: number; y: number; text: string; to: [number, number]; active: boolean }) {
  const w = text.length * 8 + 16;
  return (
    <g opacity={active ? 1 : 0.78}>
      <line x1={x} y1={y} x2={to[0]} y2={to[1]} stroke={active ? '#4f46e5' : '#64748b'} strokeWidth="1.6" strokeDasharray="3 3" />
      <rect x={x - w / 2} y={y - 12} width={w} height="23" rx="11.5" fill={active ? '#4f46e5' : '#ffffff'} stroke={active ? '#4f46e5' : '#cbd5e1'} />
      <text x={x} y={y + 4.5} textAnchor="middle" fill={active ? '#ffffff' : '#334155'}>
        {text}
      </text>
    </g>
  );
}

// ---- silhouettes (face looks left). lipDx moves the lips forward/back;
// bulge makes them fuller (rounded) or thinner (smile).
function headPath(dx: number, b: number): string {
  const lx = 58 + dx - b * 3;
  return `M 116 -10 C 112 18, 104 40, 94 54 C 82 72, 64 86, 60 98 C 58 106, 66 110, 76 110 C 82 110, 86 112, 86 116 C 84 122, ${76 + dx} 126, ${68 + dx} 129 C ${lx} 133, ${lx - 2} 142, ${lx + 4} ${147 + b * 2} C ${70 + dx} 152, ${84 + dx * 0.5} 152, 94 152 C 98 146, 100 140, 102 134 C 112 128, 126 130, 140 124 C 154 110, 190 102, 228 102 C 266 102, 294 118, 300 156 C 304 200, 304 250, 304 310 L 380 310 L 380 -10 Z`;
}
function upperLipPath(dx: number, b: number): string {
  const lx = 58 + dx - b * 3;
  return `M ${70 + dx} 128 C ${lx} 133, ${lx - 2} 142, ${lx + 4} ${147 + b * 2} C ${70 + dx} 152, ${84 + dx * 0.5} 152, 94 152 C ${88 + dx * 0.5} 142, ${80 + dx} 132, ${70 + dx} 128 Z`;
}
function jawPath(dx: number, b: number): string {
  const lx = 58 + dx - b * 3;
  return `M 94 156 C ${84 + dx * 0.5} 156, ${70 + dx} 156, ${lx + 6} ${160 - b * 2} C ${lx - 2} 166, ${lx} 180, ${lx + 10} ${184 + b * 2} C 72 190, 70 196, 68 202 C 62 214, 64 230, 76 240 C 96 254, 124 258, 152 262 C 192 268, 228 288, 244 310 L 258 310 L 256 252 C 214 238, 150 226, 116 204 C 108 198, 104 192, 104 190 C 100 178, 98 166, 94 156 Z`;
}
function lowerLipPath(dx: number, b: number): string {
  const lx = 58 + dx - b * 3;
  return `M 94 156 C ${84 + dx * 0.5} 156, ${70 + dx} 156, ${lx + 6} ${160 - b * 2} C ${lx - 2} 166, ${lx} 180, ${lx + 10} ${184 + b * 2} C ${80 + dx * 0.5} 180, ${90 + dx * 0.3} 170, 94 156 Z`;
}
