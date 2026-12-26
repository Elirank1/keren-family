import { useMemo, useState } from 'react';
import type { AttemptRating, MissionStep, PracticeStory, TargetSound } from '@/lib/types';
import type { RecordingResult } from '@/lib/recorder';
import { targetWords } from '@/lib/targets';
import { TargetText } from '@/components/WordCard';
import { AudioRecorder } from '@/components/AudioRecorder';
import { Button } from '@/components/ui';
import { cheerCompanion } from '@/avatar/Companion';

// Conversation (carryover) level: the reading child reads a short story aloud.
// Every word that carries the target sound is a button for the parent: one tap
// = sounded right, two = not yet, three = clear. Each marked word is one
// production in the clinical data. Recording the reading is optional.
type Mark = 'ok' | 'not_yet' | undefined;

export interface StoryStepProps {
  step: MissionStep;
  stories: Record<string, PracticeStory>;
  mission: { sound: TargetSound };
  onTally: (ratings: AttemptRating[], refs: { storyId: string }, recording?: RecordingResult) => Promise<void>;
  onAdvance: () => void;
}

export function StoryStep({ step, stories, mission, onTally, onAdvance }: StoryStepProps) {
  const story = step.storyId ? stories[step.storyId] : undefined;
  const sound = mission.sound;
  // Token list per sentence: words with a flag for whether they carry the target.
  const lines = useMemo(
    () =>
      (story?.sentences ?? []).map((s) => {
        const text = s.textWithNikud ?? s.text;
        const hits = new Set(targetWords(text, sound));
        return text.split(/(\s+)/).map((tok) => {
          const bare = tok.replace(/[.,!?;:"״]/g, '');
          const parts = bare.split('־');
          return { tok, hit: parts.some((p) => hits.has(p)) };
        });
      }),
    [story, sound],
  );
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [recording, setRecording] = useState<RecordingResult | null>(null);
  const [showRec, setShowRec] = useState(false);
  const [saving, setSaving] = useState(false);

  if (!story) {
    onAdvance();
    return null;
  }

  const total = lines.reduce((n, l) => n + l.filter((t) => t.hit).length, 0);
  const ok = Object.values(marks).filter((m) => m === 'ok').length;
  const notYet = Object.values(marks).filter((m) => m === 'not_yet').length;

  const cycle = (key: string) =>
    setMarks((m) => {
      const next: Mark = m[key] === undefined ? 'ok' : m[key] === 'ok' ? 'not_yet' : undefined;
      if (next === 'ok') cheerCompanion();
      return { ...m, [key]: next };
    });

  const finish = async () => {
    setSaving(true);
    const ratings: AttemptRating[] = [];
    lines.forEach((l, i) =>
      l.forEach((t, j) => {
        const m = marks[`${i}:${j}`];
        if (t.hit && m) ratings.push(m === 'ok' ? 'independent' : 'not_yet');
      }),
    );
    if (ratings.length || recording) await onTally(ratings, { storyId: story.id }, recording ?? undefined);
    onAdvance();
  };

  return (
    <section className="flex flex-1 flex-col gap-3" data-testid="story-step">
      <div className="flex items-center justify-center gap-2 text-cyan-300">
        <span className="text-2xl" aria-hidden="true">📖</span>
        <h2 className="text-2xl font-black">{story.title}</h2>
      </div>
      <p className="text-center text-base font-bold text-cyan-50/90">קרא בקול את הסיפור — לאט וברור</p>
      <article className="word-pop flex flex-col gap-3 rounded-3xl bg-arena-surface p-5 text-right ring-1 ring-cyan-300/20" lang="he">
        {lines.map((l, i) => (
          <p key={i} className="text-2xl font-black leading-[2.4rem]">
            {l.map((t, j) => {
              if (!t.hit) return <span key={j}>{t.tok}</span>;
              const key = `${i}:${j}`;
              const m = marks[key];
              return (
                <button
                  key={j}
                  type="button"
                  onClick={() => cycle(key)}
                  data-testid="story-word"
                  data-mark={m ?? 'none'}
                  aria-label={`${t.tok}: ${m === 'ok' ? 'נשמע טוב' : m === 'not_yet' ? 'עוד לא' : 'לא סומן'}`}
                  className={`mx-0.5 inline-flex min-h-11 items-center rounded-xl px-1.5 align-middle transition active:scale-95 ${
                    m === 'ok'
                      ? 'bg-emerald-400/25 ring-2 ring-emerald-300'
                      : m === 'not_yet'
                        ? 'bg-amber-400/20 ring-2 ring-amber-300'
                        : 'bg-white/5 ring-1 ring-white/20'
                  }`}
                >
                  <TargetText text={t.tok} sound={sound} />
                  {m && <span className="mr-1 text-base" aria-hidden="true">{m === 'ok' ? '✓' : '✗'}</span>}
                </button>
              );
            })}
          </p>
        ))}
      </article>

      <div className="rounded-2xl bg-white/5 p-3 text-sm text-slate-200 ring-1 ring-white/10" data-testid="story-tally">
        <p className="font-bold">👂 להורה: לחיצה על מילה מודגשת — פעם אחת ✓ נשמע טוב, פעמיים ✗ עוד לא.</p>
        <p className="mt-1" dir="rtl">
          <span className="font-black text-emerald-300">✓ {ok}</span> · <span className="font-black text-amber-300">✗ {notYet}</span> · נשארו {total - ok - notYet}
        </p>
      </div>

      {showRec ? (
        recording ? (
          <p className="text-center text-sm font-bold text-emerald-300" data-testid="story-recorded">🎙️ ההקלטה נשמרה — תישמר עם הסיפור</p>
        ) : (
          <AudioRecorder promptType="story" onSave={setRecording} theme="arena" meterSound={sound} />
        )
      ) : (
        <button type="button" onClick={() => setShowRec(true)} className="mx-auto min-h-11 text-sm font-bold underline opacity-80" data-testid="story-record-toggle">
          🎙️ להקליט את הקריאה לקלינאית (לא חובה)
        </button>
      )}

      <Button variant="arena" onClick={() => void finish()} disabled={saving} data-testid="story-finish">
        {ok + notYet > 0 ? `סיימנו לקרוא (${ok + notYet} מילים סומנו)` : 'סיימנו לקרוא'}
      </Button>
    </section>
  );
}
