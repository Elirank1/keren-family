import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ChildId, TargetSound } from '@/lib/types';
import { isMuted } from '@/lib/media';
import { lineUrl } from '@/voice/voice';
import { SoundBadge } from '@/components/SoundBadge';
import { AvatarFace } from '../AvatarFace';
import type { Viseme } from '../visemes';
import { MouthCutaway, type AirKind, type Highlight } from './MouthCutaway';
import type { PoseId } from './geometry';
import { playHiss, unlockAudio } from './hiss';
import { playUrl, type Playing } from '@/lib/audio';
import LESSONS from './lessons.json';

export interface LessonStep {
  pose: PoseId;
  release?: PoseId; // affricates: touch, then release into this pose
  viseme: Viseme;
  air?: AirKind;
  hiss?: 's' | 'sh';
  onset?: boolean;
  highlight?: Highlight;
  avoid?: boolean;
  check?: boolean;
  title: string;
  text?: string;
}

export function lessonFor(childId: ChildId, sound: TargetSound): LessonStep[] {
  return (LESSONS as Record<TargetSound, Record<ChildId, LessonStep[]>>)[sound][childId];
}

const SEEN_KEY = (c: ChildId, s: TargetSound) => `slp.secret.seen.${c}.${s}`;
export const hasSeenSecret = (c: ChildId, s: TargetSound) => {
  try {
    return localStorage.getItem(SEEN_KEY(c, s)) === '1';
  } catch {
    return true;
  }
};

const LETTER: Record<TargetSound, string> = { s: 'ס', sh: 'ש', ts: 'צ', ch: 'צ׳' };

// "The secret of the sound": a step-by-step peek inside the mouth showing where
// the tongue lives for this sound, in the child's own register. The parent can
// replay any step; nothing is scored.
export function SoundSecret({ childId, sound, onClose }: { childId: ChildId; sound: TargetSound; onClose: () => void }) {
  const steps = lessonFor(childId, sound);
  const [i, setI] = useState(0);
  const [pose, setPose] = useState<PoseId>(steps[0].pose);
  const [air, setAir] = useState<AirKind>('none');
  const [run, setRun] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const audio = useRef<Playing | null>(null);
  const step = steps[i];
  const arena = childId === 'lavi';
  const last = i === steps.length - 1;

  const clear = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    audio.current?.stop();
    audio.current = null;
  };

  // Play the current step: move the mouth, then (if any) release + air + hiss.
  // On a replay the mouth first returns to where it came from (previous step's
  // pose, or rest), so the movement is always visible again.
  const play = useCallback(
    (replay: boolean) => {
      clear();
      const s = steps[i];
      const at = (ms: number, fn: () => void) => timers.current.push(setTimeout(fn, ms));
      const prev = i > 0 ? steps[i - 1].pose : 'rest';
      const leadIn: PoseId = replay ? (prev !== s.pose ? prev : 'rest') : s.pose;
      const t0 = leadIn === s.pose ? 0 : 750;
      setAir('none');
      setPose(leadIn);
      if (t0) at(t0, () => setPose(s.pose));
      if (s.release) {
        at(t0 + 900, () => {
          setPose(s.release!);
          if (s.air) setAir(s.air);
          if (s.hiss) playHiss(s.hiss, 1100, s.onset);
        });
      } else if (s.air) {
        at(t0 + 700, () => {
          setAir(s.air!);
          if (s.hiss) playHiss(s.hiss, 1500);
        });
      }
      // Narration (Gemini voice line), when it has been generated.
      if (!isMuted()) {
        const mine = timers.current;
        void lineUrl(`tip_${childId}_${sound}_${i + 1}`)
          .then((url) => (url ? playUrl(url) : null))
          .then((p) => {
            // Stale (step changed meanwhile): silence it at once.
            if (p && timers.current !== mine) p.stop();
            else if (p) audio.current = p;
          });
      }
    },
    [childId, i, sound, steps],
  );

  const lastStep = useRef(-1);
  useEffect(() => {
    const replay = lastStep.current === i;
    lastStep.current = i;
    play(replay);
    return clear;
  }, [play, i, run]);

  // iOS only lets audio start inside a tap: unlock on every control press.
  const go = (k: number) => {
    unlockAudio();
    setI(k);
  };
  const replayNow = () => {
    unlockAudio();
    setRun((r) => r + 1);
  };

  useEffect(() => {
    if (last) {
      try {
        localStorage.setItem(SEEN_KEY(childId, sound), '1');
      } catch {
        // private mode: fine
      }
    }
  }, [childId, last, sound]);

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label={`הסוד של ${LETTER[sound]}`}
      data-testid="sound-secret"
      data-step={i + 1}
      className={`fixed inset-0 z-50 flex flex-col items-center overflow-y-auto px-4 pb-6 pt-[max(env(safe-area-inset-top),1rem)] ${
        arena ? 'bg-gradient-to-b from-slate-950 via-indigo-950 to-slate-950 text-white' : 'bg-gradient-to-b from-sky-100 via-emerald-50 to-amber-50 text-slate-800'
      }`}
    >
      <header className="flex w-full max-w-md items-center gap-3">
        <SoundBadge sound={sound} size="md" />
        <h2 className="flex-1 text-2xl font-black">🔍 הסוד של {LETTER[sound]}</h2>
        <button
          onClick={onClose}
          data-testid="secret-close"
          aria-label="סגירה"
          className={`flex h-11 w-11 items-center justify-center rounded-full text-xl font-black ${arena ? 'bg-white/10' : 'bg-white shadow'}`}
        >
          ✕
        </button>
      </header>

      <div className="relative mt-3 w-full max-w-md">
        <div className={`overflow-hidden rounded-[2.2rem] ${arena ? 'shadow-2xl shadow-cyan-500/20 ring-2 ring-cyan-300/30' : 'shadow-xl'}`}>
          <MouthCutaway pose={pose} air={air} highlight={step.highlight ?? null} labels={arena} size={448} />
        </div>
        {/* the same mouth seen from the front: the child's coach */}
        <div
          className={`absolute -bottom-4 right-2 rounded-full p-1 ${arena ? 'bg-slate-900 ring-2 ring-cyan-300/50' : 'bg-white shadow-lg'}`}
          aria-hidden="true"
        >
          <AvatarFace character={arena ? 'lion' : 'turtle'} viseme={step.viseme} mood={air !== 'none' ? 'speaking' : 'idle'} air={air === 'thin' ? 'stream' : air === 'wide' ? 'puff' : null} size={84} />
        </div>
      </div>

      <section
        className={`mt-6 w-full max-w-md rounded-3xl p-4 text-center ${
          step.avoid
            ? 'bg-rose-500/15 ring-2 ring-rose-400'
            : arena
              ? 'bg-white/10 ring-1 ring-white/15'
              : 'bg-white shadow-md'
        }`}
        aria-live="polite"
      >
        <p className={`font-black ${arena ? 'text-2xl' : 'text-3xl'}`} data-testid="secret-title">
          {step.title}
        </p>
        {step.text && (
          <p className={`mt-1.5 text-base leading-relaxed ${arena ? 'text-slate-200' : 'text-slate-600'}`} data-testid="secret-text">
            {step.text}
          </p>
        )}
      </section>

      <div className="mt-1 flex items-center" aria-label={`שלב ${i + 1} מתוך ${steps.length}`}>
        {steps.map((s, k) => (
          <button key={k} onClick={() => go(k)} aria-label={`שלב ${k + 1}`} className="flex items-center justify-center">
            <span
              className={`block h-2.5 rounded-full transition-all duration-300 ${k === i ? 'w-7' : 'w-2.5'} ${
                s.avoid
                  ? 'bg-rose-400'
                  : k <= i
                    ? arena
                      ? 'bg-cyan-400'
                      : 'bg-emerald-500'
                    : arena
                      ? 'bg-white/25'
                      : 'bg-slate-300'
              }`}
            />
          </button>
        ))}
      </div>

      <div className="mt-1 flex w-full max-w-md gap-3">
        <button
          onClick={replayNow}
          data-testid="secret-replay"
          className={`flex-1 rounded-2xl py-3.5 text-lg font-black active:scale-[0.98] ${arena ? 'bg-white/10 ring-1 ring-white/20' : 'bg-white shadow'}`}
        >
          ↺ שוב
        </button>
        {last ? (
          <button
            onClick={onClose}
            data-testid="secret-done"
            className={`flex-[2] rounded-2xl py-3.5 text-lg font-black text-white shadow-lg active:scale-[0.98] ${
              arena ? 'bg-gradient-to-l from-indigo-500 to-cyan-500' : 'bg-emerald-500'
            }`}
          >
            {arena ? 'הבנתי! לאימון ⚡' : 'יאללה, משחקים! 🌼'}
          </button>
        ) : (
          <button
            onClick={() => go(i + 1)}
            data-testid="secret-next"
            className={`flex-[2] rounded-2xl py-3.5 text-lg font-black text-white shadow-lg active:scale-[0.98] ${
              arena ? 'bg-gradient-to-l from-indigo-500 to-cyan-500' : 'bg-emerald-500'
            }`}
          >
            הבא ←
          </button>
        )}
      </div>
    </div>
  );
}

// Self-contained trigger: a button that opens the secret as a full-screen
// layer above whatever screen it sits in (world dock, practice step).
export function SecretButton({ childId, sound, variant }: { childId: ChildId; sound: TargetSound; variant: 'arena' | 'garden' | 'chip' }) {
  const [open, setOpen] = useState(false);
  const fresh = !hasSeenSecret(childId, sound);
  const cls =
    variant === 'arena'
      ? 'bg-white/10 text-white ring-1 ring-white/20'
      : variant === 'garden'
        ? 'bg-white text-emerald-700 shadow'
        : 'bg-white/90 text-slate-800 shadow';
  return (
    <>
      <button
        onClick={() => {
          unlockAudio();
          setOpen(true);
        }}
        data-testid="secret-open"
        className={`relative inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-black transition active:scale-95 ${cls}`}
      >
        🔍 הסוד של {LETTER[sound]}
        {fresh && (
          <span className="absolute -top-1.5 -left-1.5 rounded-full bg-amber-400 px-1.5 text-[10px] font-black text-slate-900 motion-safe:animate-bounce">
            חדש
          </span>
        )}
      </button>
      {open && createPortal(<SoundSecret childId={childId} sound={sound} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}
