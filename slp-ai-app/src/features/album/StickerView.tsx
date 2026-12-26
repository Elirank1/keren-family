import type { CSSProperties } from 'react';
import type { Sticker } from '@/lib/stickers';

// One sticker: emoji on a colored, die-cut frame (see .sticker in index.css).
// Golden stickers get a gold face and the medal's moving shine.
export function StickerView({
  sticker,
  size,
  tilt = 0,
  peel = false,
  delay = 0,
  locked = false,
  className = '',
}: {
  sticker: Sticker;
  size: number;
  tilt?: number;
  peel?: boolean; // play the peel-and-stick entrance
  delay?: number; // seconds
  locked?: boolean; // a not-yet-earned golden sticker, shown as a faded preview
  className?: string;
}) {
  const face = sticker.golden
    ? 'conic-gradient(from 210deg, #fde68a, #f59e0b, #fef3c7, #d97706, #fde68a)'
    : `radial-gradient(circle at 35% 30%, #ffffff66, transparent 55%), radial-gradient(circle at 50% 60%, ${sticker.frame}, ${sticker.frame}cc 70%)`;
  return (
    <span
      className={`sticker ${sticker.golden ? 'sticker-gold' : ''} ${locked ? 'sticker-locked' : ''} ${peel ? 'sticker-peel' : ''} ${className}`}
      style={
        {
          width: size,
          height: size,
          background: face,
          '--tilt': `${tilt}deg`,
          animationDelay: peel ? `${delay}s` : undefined,
        } as CSSProperties
      }
      aria-hidden="true"
    >
      <span className="relative leading-none drop-shadow-[0_2px_2px_rgba(0,0,0,0.25)]" style={{ fontSize: size * 0.56 }}>
        {sticker.emoji}
      </span>
      {sticker.golden && !locked && <span className="medal-shine absolute inset-0 overflow-hidden" />}
    </span>
  );
}
