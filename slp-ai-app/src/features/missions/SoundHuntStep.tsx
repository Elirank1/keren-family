import { useEffect, useMemo, useRef, useState } from 'react';
import type { MissionStep, PracticeWord, TargetSound } from '@/lib/types';
import { FOIL_BY_ID } from '@/content/foils';
import { wordEmoji } from '@/components/WordCard';
import { Confetti } from '@/components/Reward';
import { SoundBadge } from '@/components/SoundBadge';
import { Button } from '@/components/ui';
import { cheerCompanion } from '@/avatar/Companion';
import { deviceFallbackAllowed, resolveModelAudio } from '@/voice/voice';
import { speakHebrew } from '@/voice/deviceSpeech';
import { narrate, playVoice } from '@/voice/narrator';
import { isMuted, playClip } from '@/lib/media';
import { seededShuffle, makeRng } from '@/lib/rng';

// Preschool sound hunt (perception): a few pictures hide the target sound,
// the rest have no hissing sound at all. Tap a picture to hear its word; a
// picture with the sound lights up with a star. Nothing is ever "wrong" —
// a picture without it just peeks and says "not here, let's keep looking".
interface Card {
  key: string;
  emoji: string;
  text: string;
  speak: string;
  target: boolean;
  wordId?: string;
}

export interface SoundHuntStepProps {
  step: MissionStep;
  words: Record<string, PracticeWord>;
  mission: { id: string; sound: TargetSound };
  onAdvance: () => void;
  /** The hunt's result, reported once every picture with the sound is found. */
  onHunt?: (result: { found: number; foilTaps: number }) => void;
}

const FOUND_ADVANCE_MS = 1800;

export function SoundHuntStep({ step, words, mission, onAdvance, onHunt }: SoundHuntStepProps) {
  const cards = useMemo<Card[]>(() => {
    const t = (step.wordIds ?? [])
      .map((id) => words[id])
      .filter(Boolean)
      .map((w) => ({ key: `w:${w!.id}`, emoji: wordEmoji(w!), text: w!.text, speak: w!.textWithNikud ?? w!.text, target: true, wordId: w!.id }));
    const f = (step.foilIds ?? [])
      .map((id) => FOIL_BY_ID[id])
      .filter(Boolean)
      .map((x) => ({ key: `f:${x!.id}`, emoji: x!.emoji, text: x!.text, speak: x!.textWithNikud, target: false }));
    return seededShuffle([...t, ...f], makeRng(`${mission.id}:${step.id}`));
  }, [step, words, mission.id]);
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const [peek, setPeek] = useState<string | null>(null);
  const saidNotHere = useRef(false);
  const foilTaps = useRef(0);
  const total = cards.filter((c) => c.target).length;
  const found = cards.filter((c) => c.target && opened.has(c.key)).length;
  const allFound = total > 0 && found === total;

  useEffect(() => {
    void narrate('sound_hunt');
  }, []);
  const advanceRef = useRef(onAdvance);
  advanceRef.current = onAdvance;
  const onHuntRef = useRef(onHunt);
  onHuntRef.current = onHunt;
  useEffect(() => {
    if (!allFound) return;
    onHuntRef.current?.({ found: total, foilTaps: foilTaps.current });
    playClip('sfx_star_collect');
    void narrate('great');
    const t = setTimeout(() => advanceRef.current(), FOUND_ADVANCE_MS + 1200);
    return () => clearTimeout(t);
  }, [allFound, total]);

  if (total === 0) {
    onAdvance();
    return null;
  }

  const sayCard = async (c: Card) => {
    if (isMuted()) return;
    if (c.wordId) {
      const src = await resolveModelAudio(mission.sound, 'word', c.wordId);
      if (src.kind !== 'none') {
        await playVoice(src.url);
        return;
      }
      if (!(await deviceFallbackAllowed(mission.sound, 'word', c.wordId))) return;
    }
    // Foil words have no target sound, so the device voice may always say them.
    await speakHebrew(c.speak);
  };

  // React at once (a preschooler needs the star or the peek right under his
  // finger); the word plays alongside, and "not here" waits for it.
  const tap = async (c: Card) => {
    const said = sayCard(c);
    if (c.target) {
      if (!opened.has(c.key)) {
        setOpened((o) => new Set(o).add(c.key));
        playClip('sfx_spark');
        cheerCompanion();
      }
      return;
    }
    foilTaps.current++;
    setPeek(c.key);
    setTimeout(() => setPeek((p) => (p === c.key ? null : p)), 900);
    if (!saidNotHere.current) {
      saidNotHere.current = true;
      await Promise.race([said, new Promise((r) => setTimeout(r, 2500))]);
      void narrate('hunt_not_here');
    }
  };

  return (
    <section className="flex flex-1 flex-col items-center gap-3 text-center" data-testid="sound-hunt" data-found={found} data-total={total}>
      <div className="flex items-center gap-2">
        <span className="text-3xl" aria-hidden="true">🔎</span>
        <h2 className="text-2xl font-black">איפה מסתתר</h2>
        <SoundBadge sound={mission.sound} size="sm" />
      </div>
      <p className="text-base font-bold text-emerald-900/80">לוחצים על תמונה ומקשיבים</p>
      <div className="flex gap-1.5" role="img" aria-label={`נמצאו ${found} מתוך ${total}`} data-testid="hunt-stars">
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={`text-3xl transition ${i < found ? 'scale-110' : 'opacity-25 grayscale'}`} aria-hidden="true">
            ⭐
          </span>
        ))}
      </div>
      <div className="grid w-full grid-cols-2 gap-3 sm:grid-cols-3">
        {cards.map((c) => {
          const isOpen = opened.has(c.key);
          const isPeek = peek === c.key;
          return (
            <button
              key={c.key}
              type="button"
              onClick={() => void tap(c)}
              data-testid={`hunt-card-${c.key.replace(':', '-')}`}
              data-target={c.target}
              data-found={isOpen || undefined}
              aria-label={c.text}
              className={`relative flex aspect-square flex-col items-center justify-center gap-1 rounded-3xl border-4 bg-white text-slate-900 shadow-sm transition active:scale-95 ${
                isOpen ? 'border-amber-300 bg-amber-50 scale-[1.03]' : isPeek ? 'hunt-peek border-transparent' : 'border-transparent'
              }`}
            >
              <span className="text-6xl" aria-hidden="true">{c.emoji}</span>
              {isOpen && (
                <span className="absolute -top-2 -left-2 grid h-11 w-11 place-items-center rounded-full bg-amber-300 text-2xl shadow" aria-hidden="true">
                  ⭐
                </span>
              )}
              {isPeek && <span className="absolute -top-2 -left-2 text-3xl" aria-hidden="true">🙈</span>}
            </button>
          );
        })}
      </div>
      {allFound ? (
        <Button variant="garden" onClick={onAdvance} data-testid="hunt-continue">
          מצאנו הכול! 🌟
        </Button>
      ) : (
        <button onClick={onAdvance} data-testid="skip-step" className="min-h-11 text-sm font-bold underline opacity-70">
          אפשר לדלג היום
        </button>
      )}
      {allFound && <Confetti theme="garden" count={26} fixed />}
    </section>
  );
}
