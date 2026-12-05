import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { repo } from '@/db/repo';
import { useAsync } from '@/lib/useAsync';
import { Spinner } from '@/components/ui';
import { BackLink, PageHero } from '@/components/PageHero';
import { AudioRecorder } from '@/components/AudioRecorder';
import { SoundBadge } from '@/components/SoundBadge';
import type {
  ModelAudio,
  PracticeSentence,
  PracticeWord,
  PromptType,
  TargetSound,
} from '@/lib/types';
import type { RecordingResult } from '@/lib/recorder';

const SOUNDS: TargetSound[] = ['s', 'sh', 'ts', 'ch'];

interface Target {
  key: string;
  label: string;
  promptType: PromptType;
  wordId?: string;
  sentenceId?: string;
}

export default function ModelAudioManager() {
  const navigate = useNavigate();
  const [sound, setSound] = useState<TargetSound>('s');
  // 'auto' = the first item without a recording is open, so after each save the
  // next one opens by itself; a key = the parent picked that row; null = all closed.
  const [open, setOpen] = useState<string | null | 'auto'>('auto');

  const { data, loading, reload } = useAsync(async () => {
    const [words, sentences, models, counts] = await Promise.all([
      repo.getWordsBySound(sound),
      repo.getSentencesBySound(sound),
      repo.getModelAudioList(),
      Promise.all(
        SOUNDS.map(async (s) => {
          const [w, se] = await Promise.all([repo.getWordsBySound(s), repo.getSentencesBySound(s)]);
          return [s, 1 + w.length + se.length] as const;
        }),
      ),
    ]);
    return { words, sentences, models, totals: Object.fromEntries(counts) as Record<TargetSound, number> };
  }, [sound]);

  if (loading || !data) return <Spinner />;

  const models = data.models.filter((m) => m.sound === sound);
  const targets: Target[] = [
    { key: 'iso', label: 'הצליל לבד', promptType: 'isolated_sound' },
    ...data.words.map((w: PracticeWord) => ({
      key: `w-${w.id}`,
      label: w.text,
      promptType: 'word' as PromptType,
      wordId: w.id,
    })),
    ...data.sentences.map((s: PracticeSentence) => ({
      key: `s-${s.id}`,
      label: s.text,
      promptType: 'sentence' as PromptType,
      sentenceId: s.id,
    })),
  ];
  const findExisting = (t: Target) =>
    models.find(
      (m: ModelAudio) =>
        m.promptType === t.promptType &&
        (t.wordId ? m.wordId === t.wordId : !m.wordId) &&
        (t.sentenceId ? m.sentenceId === t.sentenceId : !m.sentenceId),
    );
  const recorded = targets.filter((t) => findExisting(t)).length;
  const approved = models.filter((m) => m.clinicianApproved).length;
  const openKey = open === 'auto' ? targets.find((t) => !findExisting(t))?.key ?? null : open;

  const groups: { title: string; items: Target[] }[] = [
    { title: 'הצליל לבד', items: targets.filter((t) => t.promptType === 'isolated_sound') },
    { title: 'מילים', items: targets.filter((t) => t.promptType === 'word') },
    { title: 'משפטים', items: targets.filter((t) => t.promptType === 'sentence') },
  ].filter((g) => g.items.length > 0);

  return (
    <main dir="rtl" className="mx-auto flex min-h-screen max-w-2xl flex-col gap-4 bg-slate-100 px-5 py-6 text-slate-900">
      <BackLink onClick={() => navigate('/parent')} />
      <PageHero
        title="הקלטות דוגמה"
        emoji="🎙️"
        tone="violet"
        subtitle="הקול שלכם (או של הקלינאית) כדוגמה לילד. הדוגמה נשמעת לילד רק אחרי שהוקלטה."
        progress={{ done: recorded, total: targets.length, caption: 'הוקלטו', testId: 'model-progress' }}
      >
        <p className="inline-flex rounded-full bg-white/15 px-3 py-1 text-xs font-bold">
          ✓ {approved} מאושרות קלינאית · {recorded - approved} ממתינות לאישור
        </p>
      </PageHero>

      <div className="sticky top-0 z-10 -mx-5 bg-slate-100/95 px-5 py-2 backdrop-blur">
        <div className="grid grid-cols-4 gap-2" role="tablist" aria-label="בחירת צליל">
          {SOUNDS.map((s) => {
            const done = data.models.filter((m) => m.sound === s).length;
            return (
              <button
                key={s}
                role="tab"
                aria-selected={s === sound}
                onClick={() => {
                  setSound(s);
                  setOpen('auto');
                }}
                data-testid={`model-sound-${s}`}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 font-bold shadow-sm transition ${
                  s === sound ? 'bg-violet-700 text-white ring-2 ring-violet-300' : 'bg-white text-slate-700 ring-1 ring-slate-200'
                }`}
              >
                <SoundBadge sound={s} size="sm" />
                <span className="text-[11px] tabular-nums">
                  {Math.min(done, data.totals[s])}/{data.totals[s]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {groups.map((g) => (
        <section key={g.title} className="flex flex-col gap-2" aria-label={g.title}>
          <h2 className="px-1 text-sm font-black text-slate-700">
            {g.title} <span className="font-bold text-slate-600">· {g.items.length}</span>
          </h2>
          <div className="flex flex-col gap-2">
            {g.items.map((t) => (
              <ModelRow
                key={t.key}
                sound={sound}
                target={t}
                existing={findExisting(t)}
                isOpen={openKey === t.key}
                onToggle={() => setOpen(openKey === t.key ? null : t.key)}
                onChanged={() => {
                  setOpen('auto');
                  reload();
                }}
              />
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}

function ModelRow({
  sound,
  target,
  existing,
  isOpen,
  onToggle,
  onChanged,
}: {
  sound: TargetSound;
  target: Target;
  existing?: ModelAudio;
  isOpen: boolean;
  onToggle: () => void;
  onChanged: () => void;
}) {
  const [playing, setPlaying] = useState(false);

  const play = async () => {
    if (!existing) return;
    const blobRec = await repo.getAudioBlob(existing.blobId);
    if (blobRec) {
      const url = URL.createObjectURL(blobRec.blob);
      const audio = new Audio(url);
      setPlaying(true);
      audio.onended = () => {
        setPlaying(false);
        URL.revokeObjectURL(url);
      };
      void audio.play().catch(() => setPlaying(false));
    }
  };

  const save = async (result: RecordingResult) => {
    // Replace existing: delete old blob/record first.
    if (existing) await repo.deleteModelAudio(existing.id);
    const blobId = await repo.saveAudioBlob(result.blob, result.mimeType, 'model');
    await repo.saveModelAudio({
      sound,
      promptType: target.promptType,
      wordId: target.wordId,
      sentenceId: target.sentenceId,
      blobId,
      mimeType: result.mimeType,
      durationMs: result.durationMs,
      clinicianApproved: false,
      label: target.label,
    });
    onChanged();
  };

  const pill =
    'inline-flex min-h-11 items-center gap-1.5 rounded-full px-3.5 text-sm font-bold ring-1 transition active:scale-95';

  return (
    <section
      data-testid={`model-row-${target.key}`}
      className={`rounded-3xl bg-white p-3.5 shadow-sm ring-1 transition ${
        isOpen ? 'ring-2 ring-violet-400' : existing ? 'ring-slate-200/70' : 'ring-slate-200'
      }`}
    >
      <div className="flex items-center gap-3">
        {existing ? (
          <button
            onClick={play}
            data-testid={`model-play-${target.key}`}
            aria-label={`השמעת הדוגמה: ${target.label}`}
            className={`grid h-12 w-12 shrink-0 place-items-center rounded-full text-xl shadow-sm ring-1 transition active:scale-95 ${
              playing ? 'bg-violet-700 text-white ring-violet-800' : 'bg-violet-50 ring-violet-100'
            }`}
          >
            {playing ? '🔊' : '▶️'}
          </button>
        ) : (
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-slate-100 text-lg text-slate-500" aria-hidden="true">
            🎙️
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h3 className={`font-black leading-snug ${target.promptType === 'sentence' ? 'text-base' : 'text-lg'}`}>{target.label}</h3>
          {existing ? (
            <span
              data-testid={`model-status-${target.key}`}
              className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-xs font-bold ${
                existing.clinicianApproved ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
              }`}
            >
              {existing.clinicianApproved ? '✓ מאושר קלינאית' : 'ממתין לאישור קלינאית'}
            </span>
          ) : (
            <span className="text-xs text-slate-600">עוד לא הוקלטה דוגמה</span>
          )}
        </div>
        {!isOpen && (
          <button
            onClick={onToggle}
            data-testid={existing ? `model-replace-${target.key}` : `model-open-${target.key}`}
            className={`${pill} shrink-0 ${
              existing ? 'bg-white text-slate-700 ring-slate-200' : 'bg-violet-700 text-white ring-violet-800'
            }`}
          >
            {existing ? '🔁 מחדש' : '🎙️ הקלטה'}
          </button>
        )}
      </div>

      {existing && !isOpen && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
          <button
            onClick={async () => {
              await repo.setModelAudioApproved(existing.id, !existing.clinicianApproved);
              onChanged();
            }}
            data-testid={`model-approve-${target.key}`}
            className={`${pill} ${
              existing.clinicianApproved
                ? 'bg-white text-slate-700 ring-slate-200'
                : 'bg-emerald-50 text-emerald-800 ring-emerald-200'
            }`}
          >
            {existing.clinicianApproved ? 'בטל אישור' : '🩺 סמן כמאושר'}
          </button>
          <button
            onClick={async () => {
              await repo.deleteModelAudio(existing.id);
              onChanged();
            }}
            data-testid={`model-delete-${target.key}`}
            className={`${pill} mr-auto bg-white text-rose-700 ring-rose-100 hover:bg-rose-50`}
          >
            🗑️ מחיקה
          </button>
        </div>
      )}

      {isOpen && (
        <div className="mt-3 flex flex-col items-center gap-2 border-t border-slate-100 pt-3">
          <AudioRecorder
            promptType={target.promptType}
            onSave={save}
            theme="arena"
            saveLabel="שמירת דוגמה"
            meterSound={sound}
          />
          <button onClick={onToggle} className="min-h-11 px-3 text-sm font-bold text-slate-600">
            סגירה
          </button>
        </div>
      )}
    </section>
  );
}
