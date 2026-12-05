import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import type { ChildId, TargetSound } from '@/lib/types';
import { isMuted } from '@/lib/media';
import { unlockAudio } from '@/lib/audio';
import { lineUrl } from '@/voice/voice';
import { playVoice, stopVoice } from '@/voice/narrator';
import { AvatarFace, type AvatarMood } from './AvatarFace';
import { SOUND_POSE, type Viseme } from './visemes';
import { MouthCutaway, type AirKind, type Highlight } from './tongue/MouthCutaway';
import type { PoseId } from './tongue/geometry';
import { playHiss } from './tongue/hiss';
import { lessonFor } from './tongue/SoundSecret';

// Where the tongue sits for each sound while the coach speaks: the "home"
// pose, the brief touch of an affricate, and the kind of air.
const LIVE: Record<TargetSound, { home: PoseId; touch: PoseId | null; air: AirKind }> = {
  s: { home: 's', touch: null, air: 'thin' },
  sh: { home: 'sh', touch: null, air: 'wide' },
  ts: { home: 's', touch: 'ts_tap', air: 'thin' },
  ch: { home: 'sh', touch: 'ch_tap', air: 'wide' },
};

// Map the live mouth (driven by the audio) to the inside view. The hiss shows
// the tongue at home with air; voiced parts open the jaw; silences return the
// tongue to its home position, so between words the child sees where it lives.
export function livePose(sound: TargetSound, viseme: Viseme, air: 'stream' | 'puff' | null): { pose: PoseId; air: AirKind } {
  const L = LIVE[sound];
  if (air || viseme === SOUND_POSE[sound].viseme) return { pose: L.home, air: air ? L.air : 'none' };
  if (viseme === 'tap') return { pose: L.touch ?? 'teeth', air: 'none' };
  if (viseme === 'open') return { pose: 'rest', air: 'none' };
  return { pose: L.home, air: 'none' };
}

interface Override {
  pose: PoseId;
  air: AirKind;
  highlight: Highlight;
  viseme: Viseme;
}

// The practice "teacher": the inside-the-mouth view (the secret of the sound)
// built into the screen, with the front-facing coach as an inset. While the
// coach talks the inside view follows the voice; tapping a lesson chip shows
// that step (pose, air, hiss) and plays its narration.
export function TeacherPanel({
  childId,
  sound,
  viseme,
  air,
  mood,
  speaking,
  compact = false,
  bubble,
  onLessonStart,
  action,
  showFace = true,
}: {
  showFace?: boolean; // the practice screen has the big companion instead
  action?: React.ReactNode; // e.g. the "watch and listen again" button, on the panel
  childId: ChildId;
  sound: TargetSound;
  viseme: Viseme;
  air: 'stream' | 'puff' | null;
  mood: AvatarMood;
  speaking: boolean;
  compact?: boolean;
  bubble?: React.ReactNode;
  onLessonStart?: () => void; // e.g. stop the coach's own speech
}) {
  const arena = childId === 'lavi';
  const steps = lessonFor(childId, sound);
  const [override, setOverride] = useState<Override | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clear = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  useEffect(() => clear, []);
  // The coach starts talking: the live view takes over again.
  useEffect(() => {
    if (speaking) {
      clear();
      setOverride(null);
      setActive(null);
    }
  }, [speaking]);

  const playStep = (k: number) => {
    unlockAudio();
    onLessonStart?.();
    clear();
    const s = steps[k];
    const at = (ms: number, fn: () => void) => timers.current.push(setTimeout(fn, ms));
    const lead: PoseId = s.pose === 'rest' ? 'smile' : 'rest';
    setActive(k);
    setOverride({ pose: lead, air: 'none', highlight: s.highlight ?? null, viseme: 'rest' });
    at(450, () => setOverride({ pose: s.pose, air: 'none', highlight: s.highlight ?? null, viseme: s.viseme }));
    let end = 2600;
    if (s.release) {
      at(1300, () => {
        setOverride({ pose: s.release!, air: s.air ?? 'none', highlight: s.highlight ?? null, viseme: s.viseme });
        if (s.hiss) playHiss(s.hiss, 1100, s.onset);
      });
      end = 3200;
    } else if (s.air) {
      at(1150, () => {
        setOverride({ pose: s.pose, air: s.air!, highlight: s.highlight ?? null, viseme: s.viseme });
        if (s.hiss) playHiss(s.hiss, 1400);
      });
      end = 3400;
    }
    // Keep the step on screen a while, then hand back to the live view.
    at(end + 2500, () => {
      setOverride(null);
      setActive(null);
    });
    if (!isMuted()) {
      stopVoice();
      void lineUrl(`tip_${childId}_${sound}_${k + 1}`).then((url) => (url ? playVoice(url) : null));
    }
  };

  const live = livePose(sound, viseme, air);
  const shown = override ?? { pose: live.pose, air: live.air, highlight: null, viseme };
  // Short phones (iPhone SE: 568–667px tall) get a smaller cutaway so the
  // record and save buttons stay above the fold.
  const short = useShortScreen();
  const cut = compact ? (short ? 150 : 196) : short ? 180 : 240;

  return (
    <div className="flex w-full flex-col items-center gap-2" data-testid="teacher-panel">
      <div className={`relative w-full ${bubble ? 'pt-12' : ''}`} style={{ maxWidth: cut }}>
        {bubble}
        <div className={`overflow-hidden rounded-[1.8rem] ${arena ? 'shadow-xl shadow-cyan-500/20 ring-2 ring-cyan-300/30' : 'shadow-lg ring-1 ring-emerald-100'}`}>
          <MouthCutaway
            pose={shown.pose}
            air={shown.air}
            highlight={shown.highlight}
            labels={arena && !compact}
            size={cut}
            tweenMs={override ? 650 : 170}
          />
        </div>
        {/* the same mouth from the front: the child's coach */}
        {showFace && <div className={`absolute -bottom-3 -right-2 rounded-full p-0.5 ${arena ? 'bg-slate-900 ring-2 ring-cyan-300/50' : 'bg-white shadow-lg'}`}>
          <AvatarFace
            character={arena ? 'lion' : 'turtle'}
            viseme={shown.viseme}
            air={shown.air === 'thin' ? 'stream' : shown.air === 'wide' ? 'puff' : null}
            mood={mood}
            size={compact || short ? 56 : 74}
          />
        </div>}
        {/* the face inset's corner is free when the companion is on screen */}
        {action && <div className={`absolute -bottom-3 ${showFace ? '-left-2' : '-right-2'}`}>{action}</div>}
      </div>
      {!compact && (
        <div className="-mx-5 mt-2 flex max-w-[100vw] gap-1.5 overflow-x-auto px-5 pb-1 [scrollbar-width:none]" data-testid="lesson-chips">
          {steps.map((s, k) => (
            <button
              key={k}
              onClick={() => playStep(k)}
              data-testid={`lesson-chip-${k + 1}`}
              aria-pressed={active === k}
              className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-black transition active:scale-95 ${
                active === k
                  ? arena
                    ? 'bg-cyan-400 text-slate-950'
                    : 'bg-emerald-500 text-white'
                  : s.avoid
                    ? arena
                      ? 'bg-rose-500/20 text-rose-200 ring-1 ring-rose-400/50'
                      : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
                    : arena
                      ? 'bg-white/10 text-white ring-1 ring-white/15'
                      : 'bg-white text-emerald-800 shadow-sm'
              }`}
            >
              <span className="opacity-80">{k + 1}.</span> {s.title}
            </button>
          ))}
        </div>
      )}
      {!compact && active !== null && steps[active].text && (
        <p className={`max-w-sm text-center text-sm ${arena ? 'text-slate-200' : 'text-slate-600'}`} data-testid="lesson-text" aria-live="polite">
          {steps[active].text}
        </p>
      )}
    </div>
  );
}

function useShortScreen(limit = 700): boolean {
  const q = `(max-height: ${limit}px)`;
  const [short, setShort] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(q).matches);
  useEffect(() => {
    const m = window.matchMedia?.(q);
    if (!m) return;
    const on = () => setShort(m.matches);
    m.addEventListener?.('change', on);
    return () => m.removeEventListener?.('change', on);
  }, [q]);
  return short;
}
