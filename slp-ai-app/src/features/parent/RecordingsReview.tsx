import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { repo } from '@/db/repo';
import { useAsync } from '@/lib/useAsync';
import { Spinner } from '@/components/ui';
import { SoundBadge } from '@/components/SoundBadge';
import type { AttemptRating, ChildId, RecordingAttempt } from '@/lib/types';

const RATING_LABEL: Record<AttemptRating, string> = {
  independent: 'עצמאי',
  after_model: 'אחרי דוגמה',
  not_yet: 'עוד לא',
  participated: 'השתתף',
  imitated: 'חיקה',
  skipped: 'דילגנו',
};

const PROMPT_LABEL = { isolated_sound: 'צליל', word: 'מילה', sentence: 'משפט' } as const;

// What the app's ear heard, as a short tag next to the recording (advisory).
const EAR: Record<NonNullable<RecordingAttempt['acoustic']>['verdict'], { text: string; tone: string }> = {
  good: { text: '👂 נשמע כמו צליל היעד', tone: 'bg-emerald-50 text-emerald-700' },
  like_sh: { text: '👂 נשמע רך (כמו ש)', tone: 'bg-amber-50 text-amber-700' },
  like_s: { text: '👂 נשמע חד (כמו ס)', tone: 'bg-amber-50 text-amber-700' },
  no_hiss: { text: '👂 לא נשמעה שריקה', tone: 'bg-rose-50 text-rose-700' },
  different: { text: '👂 שונה מהדוגמאות הנכונות שלו', tone: 'bg-amber-50 text-amber-700' },
  unclear: { text: '👂 לא ברור לאפליקציה', tone: 'bg-slate-100 text-slate-600' },
};
const RATE_NOW: AttemptRating[] = ['independent', 'after_model', 'not_yet'];

interface Row extends RecordingAttempt {
  label: string;
}

export default function RecordingsReview() {
  const navigate = useNavigate();
  const [child, setChild] = useState<ChildId>('lavi');
  const [version, setVersion] = useState(0); // bump to refetch after delete

  const { data, loading } = useAsync(async () => {
    const [attempts, words] = await Promise.all([
      repo.getAttemptsByChild(child),
      repo.getWords(),
    ]);
    const wordMap = new Map(words.map((w) => [w.id, w.text]));
    const rows: Row[] = await Promise.all(
      attempts
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(async (a) => {
          let label = '';
          if (a.wordId) label = wordMap.get(a.wordId) ?? a.wordId;
          else if (a.sentenceId) {
            const s = await repo.getSentence(a.sentenceId);
            label = s?.text ?? a.sentenceId;
          } else label = 'הצליל לבד';
          return { ...a, label };
        }),
    );
    return rows;
  }, [child, version]);

  return (
    <main dir="rtl" className="mx-auto flex min-h-screen max-w-2xl flex-col gap-5 bg-slate-100 px-5 py-6 text-slate-900">
      <button onClick={() => navigate('/parent')} className="w-fit text-base font-bold text-slate-600">
        → חזרה לאזור הורים
      </button>
      <header>
        <h1 className="text-2xl font-black">ההקלטות שלנו 🎧</h1>
        <p className="text-sm text-slate-600">
          כל ההקלטות נשמרות במכשיר בלבד. אפשר להאזין, ולמחוק מה שלא צריך.
        </p>
      </header>

      <div className="flex gap-2">
        {(['lavi', 'niv'] as ChildId[]).map((c) => (
          <button
            key={c}
            onClick={() => setChild(c)}
            data-testid={`recordings-child-${c}`}
            aria-pressed={child === c}
            className={`flex-1 rounded-2xl p-3 text-lg font-black ${
              child === c ? 'bg-indigo-600 text-white' : 'bg-white text-slate-700'
            }`}
          >
            {c === 'lavi' ? '🦁 לביא' : '🐢 ניב'}
          </button>
        ))}
      </div>

      {loading || !data ? (
        <Spinner />
      ) : data.length === 0 ? (
        <p className="rounded-3xl bg-white p-6 text-center text-slate-600 shadow-sm" data-testid="recordings-empty">
          אין עדיין הקלטות עבור {child === 'lavi' ? 'לביא' : 'ניב'}.
        </p>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="recordings-list">
          {data.map((row) => (
            <RecordingRow
              key={row.id}
              row={row}
              onDeleted={() => setVersion((v) => v + 1)}
            />
          ))}
        </ul>
      )}
    </main>
  );
}

function RecordingRow({ row, onDeleted }: { row: Row; onDeleted: () => void }) {
  const [playing, setPlaying] = useState(false);
  const [rating, setRating] = useState<AttemptRating | undefined>(row.rating);
  const [missing, setMissing] = useState(false);

  const play = async () => {
    const blobRec = await repo.getAudioBlob(row.recordingBlobId);
    if (!blobRec) {
      setMissing(true);
      return;
    }
    const url = URL.createObjectURL(blobRec.blob);
    const audio = new Audio(url);
    setPlaying(true);
    audio.onended = () => {
      setPlaying(false);
      URL.revokeObjectURL(url);
    };
    audio.onerror = () => {
      setPlaying(false);
      setMissing(true);
      URL.revokeObjectURL(url);
    };
    void audio.play().catch(() => {
      setPlaying(false);
      URL.revokeObjectURL(url);
    });
  };

  const remove = async () => {
    await repo.deleteAttempt(row.id);
    onDeleted();
  };

  const askRate = !rating && row.childId === 'lavi' && !row.baseline;
  return (
    <li data-testid={`recording-${row.id}`} className="rounded-3xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200/60">
      <div className="flex items-center gap-3">
        <SoundBadge sound={row.sound} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-lg font-black">{row.label}</span>
            {row.baseline && (
              <span className="whitespace-nowrap rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-bold text-indigo-800">תמונת פתיחה</span>
            )}
          </div>
          <p className="text-xs text-slate-600">
            {PROMPT_LABEL[row.promptType]} · {new Date(row.createdAt).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}
            {rating ? <span className="font-bold text-slate-700"> · {RATING_LABEL[rating]}</span> : null}
          </p>
        </div>
        <button
          onClick={play}
          data-testid={`recording-play-${row.id}`}
          aria-label="האזנה"
          className={`grid h-12 w-12 shrink-0 place-items-center rounded-full text-xl shadow-sm ring-1 transition active:scale-95 ${
            playing ? 'bg-indigo-600 text-white ring-indigo-700' : 'bg-indigo-50 ring-indigo-100'
          }`}
        >
          {playing ? '⏸️' : '▶️'}
        </button>
        <button
          onClick={remove}
          data-testid={`recording-delete-${row.id}`}
          aria-label="מחיקה"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-lg text-slate-500 hover:bg-rose-50"
        >
          🗑️
        </button>
      </div>
      {(row.acoustic || askRate || missing) && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
          {row.acoustic && (
            <span
              className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${EAR[row.acoustic.verdict].tone}`}
              data-testid={`recording-ear-${row.id}`}
              title="השמיעה של האפליקציה: עזר בלבד, הדירוג שלכם קובע"
            >
              {EAR[row.acoustic.verdict].text}
            </span>
          )}
          {/* unrated (Lavi): rate here; ratings teach the app's ear and feed the report */}
          {askRate && (
            <div className="flex flex-1 items-center justify-end gap-1.5" data-testid={`recording-rate-${row.id}`}>
              <span className="text-xs text-slate-600">איך היה?</span>
              {RATE_NOW.map((r) => (
                <button
                  key={r}
                  onClick={async () => {
                    setRating(r);
                    await repo.setAttemptRating(row.id, r);
                  }}
                  className="whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-1.5 text-xs font-bold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-200 active:scale-95"
                >
                  {RATING_LABEL[r]}
                </button>
              ))}
            </div>
          )}
          {missing && (
            <p className="w-full text-xs font-bold text-rose-600" data-testid={`recording-missing-${row.id}`}>
              לא ניתן לטעון את ההקלטה במכשיר זה.
            </p>
          )}
        </div>
      )}
    </li>
  );
}
