import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ChildId, TargetSound } from '@/lib/types';
import { getCaption, getVoiceAnalyser, isVoicePlaying, subscribeCaption } from '@/voice/narrator';
import { getAudioCtx } from '@/lib/audio';
import { AvatarFace, type AvatarMood } from './AvatarFace';
import { SOUND_POSE, type Viseme } from './visemes';

// The child's companion — the "speech therapist" who stays with him through
// the whole practice: big, on a little stage, and it speaks every line (its
// mouth follows whatever voice is playing). The caption bubble shows what it
// says, English first and Hebrew under it.
// Anyone can make the companion cheer (a good try, a correct sound).
const cheerListeners = new Set<() => void>();
export function cheerCompanion(): void {
  cheerListeners.forEach((l) => l());
}

export function Companion({
  childId,
  sound,
  mood: moodProp = 'idle',
  demo,
  compact = false,
}: {
  childId: ChildId;
  sound: TargetSound;
  mood?: AvatarMood;
  demo?: { viseme: Viseme; air: 'stream' | 'puff' | null; active: boolean }; // mouth shown without audio
  compact?: boolean;
}) {
  const caption = useSyncExternalStore(subscribeCaption, getCaption, getCaption);
  const [mouth, setMouth] = useState<{ viseme: Viseme; air: 'stream' | 'puff' | null; talking: boolean }>({
    viseme: 'rest',
    air: null,
    talking: false,
  });
  const raf = useRef(0);
  const pose = SOUND_POSE[sound];
  const [cheering, setCheering] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const l = () => {
      setCheering(true);
      clearTimeout(t);
      t = setTimeout(() => setCheering(false), 1400);
    };
    cheerListeners.add(l);
    return () => {
      cheerListeners.delete(l);
      clearTimeout(t);
    };
  }, []);

  useEffect(() => {
    let last = '';
    const tick = () => {
      const an = getVoiceAnalyser();
      const ctx = getAudioCtx();
      let next: { viseme: Viseme; air: 'stream' | 'puff' | null; talking: boolean } = { viseme: 'rest', air: null, talking: false };
      if (an && ctx && isVoicePlaying()) {
        const bins = new Uint8Array(an.frequencyBinCount);
        an.getByteFrequencyData(bins);
        const hiStart = Math.floor((3500 / (ctx.sampleRate / 2)) * bins.length);
        let total = 0;
        let hi = 0;
        for (let i = 2; i < bins.length; i++) {
          total += bins[i]!;
          if (i >= hiStart) hi += bins[i]!;
        }
        const level = total / bins.length / 255;
        const hiRatio = total > 0 ? hi / total : 0;
        if (level < 0.04) next = { viseme: 'rest', air: null, talking: true };
        else if (hiRatio > 0.42) next = { viseme: pose.viseme, air: pose.air, talking: true };
        else next = { viseme: level > 0.12 ? 'open' : 'tap', air: null, talking: true };
      }
      const key = `${next.viseme}|${next.air}|${next.talking}`;
      if (key !== last) {
        last = key;
        setMouth(next);
      }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [pose]);

  const arena = childId === 'lavi';
  const showDemo = !mouth.talking && demo?.active;
  const viseme = showDemo ? demo!.viseme : mouth.viseme;
  const air = showDemo ? demo!.air : mouth.air;
  const mood: AvatarMood = mouth.talking || showDemo ? 'speaking' : cheering ? 'happy' : moodProp;
  const size = compact ? 92 : 120;

  return (
    <div className="flex w-full items-center gap-3" data-testid="companion" data-talking={mouth.talking}>
      {/* the stage: a floating character over a glowing pedestal */}
      <div className="relative shrink-0 [perspective:600px]" style={{ width: size, height: size + 14 }}>
        <div
          className={`absolute bottom-0 left-1/2 h-5 -translate-x-1/2 rounded-[50%] blur-[2px] ${
            arena ? 'bg-cyan-400/40 shadow-[0_0_30px_8px_rgba(34,211,238,0.35)]' : 'bg-emerald-900/20'
          }`}
          style={{ width: size * 0.78, transform: 'translateX(-50%) rotateX(60deg)' }}
        />
        <div className="absolute inset-x-0 top-0 motion-safe:animate-[companion-float_3.2s_ease-in-out_infinite]" style={{ transformStyle: 'preserve-3d' }}>
          <div className="drop-shadow-[0_14px_14px_rgba(0,0,0,0.35)]">
            <AvatarFace character={arena ? 'lion' : 'turtle'} viseme={viseme} air={air} mood={mood} size={size} />
          </div>
        </div>
      </div>
      {/* speech bubble, tail pointing at the companion */}
      <div className="relative min-h-[3.5rem] flex-1">
        {caption && (
          <div
            className={`relative rounded-3xl px-4 py-2.5 shadow-lg ${arena ? 'bg-white text-slate-900' : 'bg-white text-emerald-900'}`}
            data-testid="avatar-bubble"
            aria-live="polite"
          >
            <span
              className="absolute -right-2 top-1/2 h-4 w-4 -translate-y-1/2 rotate-45 bg-white"
              aria-hidden="true"
            />
            {caption.en && (
              <p dir="ltr" lang="en" className="text-right text-sm font-bold text-slate-500" data-testid="avatar-bubble-en">
                {caption.en}
              </p>
            )}
            <p className={`font-black leading-snug ${compact ? 'text-lg' : 'text-xl'}`}>{caption.he}</p>
          </div>
        )}
      </div>
    </div>
  );
}
