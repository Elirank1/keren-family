import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { repo } from '@/db/repo';
import { useAsync } from '@/lib/useAsync';
import { uid } from '@/lib/ids';
import { Button, Spinner } from '@/components/ui';
import { AudioRecorder } from '@/components/AudioRecorder';
import {
  LAVI_BASELINE_RATINGS,
  NIV_BASELINE_RATINGS,
  RatingPicker,
} from '@/components/RatingPicker';
import { SoundBadge } from '@/components/SoundBadge';
import { BackLink, PageHero } from '@/components/PageHero';
import type {
  AttemptRating,
  ChildId,
  PracticeSentence,
  PracticeWord,
  PromptType,
  TargetSound,
} from '@/lib/types';
import type { RecordingResult } from '@/lib/recorder';

interface BaselinePrompt {
  key: string;
  sound: TargetSound;
  promptType: PromptType;
  title: string;
  wordId?: string;
  sentenceId?: string;
}

interface BaselineData {
  childId: ChildId;
  displayName: string;
  prompts: BaselinePrompt[];
  already: Set<string>;
}

export default function BaselineScreen() {
  const { childId } = useParams<{ childId: ChildId }>();
  const navigate = useNavigate();

  const { data, loading } = useAsync(async (): Promise<BaselineData | null> => {
    if (!childId) return null;
    const child = await repo.getChild(childId);
    if (!child) return null;
    const enabled = await repo.getEnabledSounds(childId);
    const prompts: BaselinePrompt[] = [];
    for (const sound of enabled) {
      prompts.push({
        key: `${sound}-iso`,
        sound,
        promptType: 'isolated_sound',
        title: 'הצליל לבד',
      });
      const words = (await repo.getWordsBySound(sound))
        .filter((w: PracticeWord) => w.ageBands.includes(child.ageBand) && (w.enabled ?? true))
        .slice(0, childId === 'niv' ? 2 : 3);
      for (const w of words) {
        prompts.push({
          key: `${sound}-w-${w.id}`,
          sound,
          promptType: 'word',
          title: w.text,
          wordId: w.id,
        });
      }
      if (childId === 'lavi') {
        const sentences = await repo.getSentencesBySound(sound);
        const s: PracticeSentence | undefined = sentences.find((x) => x.enabled ?? true);
        if (s) {
          prompts.push({
            key: `${sound}-s-${s.id}`,
            sound,
            promptType: 'sentence',
            title: s.text,
            sentenceId: s.id,
          });
        }
      }
    }
    // What was already recorded in an earlier opening snapshot, so a parent who
    // stopped half-way sees where they are.
    const prior = (await repo.getAttemptsByChild(childId)).filter((a) => a.baseline);
    const already = new Set(
      prompts
        .filter((p) =>
          prior.some(
            (a) =>
              a.sound === p.sound &&
              a.promptType === p.promptType &&
              (a.wordId ?? null) === (p.wordId ?? null) &&
              (a.sentenceId ?? null) === (p.sentenceId ?? null),
          ),
        )
        .map((p) => p.key),
    );
    return { childId, displayName: child.displayName, prompts, already };
  }, [childId]);

  const ratingOptions = useMemo(
    () => (childId === 'lavi' ? LAVI_BASELINE_RATINGS : NIV_BASELINE_RATINGS),
    [childId],
  );

  const [saved, setSaved] = useState<Record<string, boolean>>({});

  if (loading) return <Spinner />;
  if (!data || !childId) {
    return (
      <main dir="rtl" className="flex min-h-screen items-center justify-center bg-slate-100 p-6 text-center">
        <div>
          <p className="mb-4">לא נמצא מידע לילד זה.</p>
          <Button onClick={() => navigate('/parent')}>חזרה</Button>
        </div>
      </main>
    );
  }

  const doneCount = data.prompts.filter((p) => saved[p.key] || data.already.has(p.key)).length;
  return (
    <main dir="rtl" className="mx-auto flex min-h-screen max-w-2xl flex-col gap-4 bg-slate-100 px-5 py-6 text-slate-900">
      <BackLink onClick={() => navigate('/parent')} />
      <PageHero
        title={`תמונת פתיחה — ${data.displayName}`}
        emoji="📸"
        tone="emerald"
        subtitle="מקליטים פעם אחת עכשיו, כדי להשוות לעצמנו בעוד כמה שבועות. זו אינה בדיקה קלינית."
        progress={{ done: doneCount, total: data.prompts.length, caption: 'הוקלטו', testId: 'baseline-progress' }}
      >
        <p className="text-xs font-bold text-white/90">
          טיפ: אומרים את המילה פעם אחת, בלי לתקן ובלי דוגמה. רוצים לשמוע איך הוא אומר את זה היום.
        </p>
      </PageHero>

      {data.prompts.length === 0 && (
        <p className="text-slate-600">אין צליל פעיל. אפשר להפעיל צליל בהגדרות הקלינאית.</p>
      )}

      <div className="flex flex-col gap-4">
        {data.prompts.map((p) => (
          <BaselinePromptCard
            key={p.key}
            childId={childId}
            prompt={p}
            ratingOptions={ratingOptions}
            done={!!saved[p.key]}
            recordedBefore={data.already.has(p.key)}
            onSaved={() => setSaved((prev) => ({ ...prev, [p.key]: true }))}
          />
        ))}
      </div>
    </main>
  );
}

function BaselinePromptCard({
  childId,
  prompt,
  ratingOptions,
  done,
  recordedBefore,
  onSaved,
}: {
  childId: ChildId;
  prompt: BaselinePrompt;
  ratingOptions: { value: AttemptRating; label: string }[];
  done: boolean;
  recordedBefore: boolean;
  onSaved: () => void;
}) {
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [rating, setRating] = useState<AttemptRating | undefined>();
  const [note, setNote] = useState('');

  const handleSave = async (result: RecordingResult) => {
    const blobId = await repo.saveAudioBlob(result.blob, result.mimeType, 'attempt');
    const attempt = await repo.saveAttempt({
      id: uid('attempt'),
      childId,
      sound: prompt.sound,
      wordId: prompt.wordId,
      sentenceId: prompt.sentenceId,
      promptType: prompt.promptType,
      recordingBlobId: blobId,
      mimeType: result.mimeType,
      durationMs: result.durationMs,
      baseline: true,
    });
    setAttemptId(attempt.id);
    onSaved();
  };

  return (
    <section
      data-testid={`baseline-prompt-${prompt.key}`}
      className={`rounded-3xl bg-white p-4 shadow-sm ring-1 transition ${done ? 'ring-2 ring-emerald-400' : 'ring-slate-200/70'}`}
    >
      <div className="mb-3 flex items-center gap-2">
        <SoundBadge sound={prompt.sound} size="sm" />
        <span className="text-xs text-slate-600">
          {prompt.promptType === 'isolated_sound'
            ? 'צליל'
            : prompt.promptType === 'word'
              ? 'מילה'
              : 'משפט'}
        </span>
        <h2 className="text-lg font-black">{prompt.title}</h2>
        {done ? (
          <span className="mr-auto rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800">✓ נשמר</span>
        ) : recordedBefore ? (
          <span className="mr-auto rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700">הוקלט כבר · אפשר שוב</span>
        ) : null}
      </div>
      <div className="flex flex-col items-center gap-3">
        <AudioRecorder promptType={prompt.promptType} onSave={handleSave} theme="garden" />
        {attemptId && (
          <div className="flex w-full flex-col items-center gap-3">
            <RatingPicker
              options={ratingOptions}
              value={rating}
              onChange={async (r) => {
                setRating(r);
                await repo.setAttemptRating(attemptId, r);
              }}
              theme="garden"
            />
            <label className="w-full">
              <span className="sr-only">הערת הורה</span>
              <textarea
                value={note}
                placeholder="הערת הורה (לא חובה)"
                onChange={(e) => setNote(e.target.value)}
                onBlur={async () => {
                  if (attemptId) await repo.setAttemptNote(attemptId, note);
                }}
                className="w-full rounded-2xl border border-slate-200 p-3 text-sm"
                rows={2}
              />
            </label>
          </div>
        )}
      </div>
    </section>
  );
}
