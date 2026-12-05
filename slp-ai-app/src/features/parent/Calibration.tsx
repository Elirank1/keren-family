import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { repo } from '@/db/repo';
import { useAsync } from '@/lib/useAsync';
import { uid, nowIso } from '@/lib/ids';
import { Button, Spinner } from '@/components/ui';
import { AudioRecorder } from '@/components/AudioRecorder';
import { SoundBadge } from '@/components/SoundBadge';
import type { CalibrationClip, TargetSound } from '@/lib/types';
import type { RecordingResult } from '@/lib/recorder';
import { BackLink, PageHero } from '@/components/PageHero';

const SOUNDS: TargetSound[] = ['s', 'sh', 'ts', 'ch'];
export const CALIBRATION_PASS = 0.8;

// Parent ratings drive everything in this app (phase, progress, reports), so
// the parent's ear has to agree with the clinician's. The clinician records the
// same words said correctly and with the child's typical error; the parent then
// takes a blind listening quiz and sees their agreement score.
export default function Calibration({ back = '/parent' }: { back?: string }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState<'record' | 'quiz'>('record');
  const { data, reload } = useAsync(async () => {
    const s = await repo.getSettings();
    return { clips: s?.calibrationClips ?? [], history: s?.calibrationHistory ?? [] };
  }, []);

  // Spinner only on first load: a reload after a save must not unmount the screen.
  if (!data) return <Spinner />;
  const hasBoth = data.clips.some((c) => c.kind === 'correct') && data.clips.some((c) => c.kind === 'error');
  const last = data.history[data.history.length - 1];

  return (
    <main dir="rtl" className="mx-auto flex min-h-screen max-w-2xl flex-col gap-5 bg-slate-100 px-5 py-6 text-slate-900">
      <BackLink onClick={() => navigate(back)} label="חזרה" />
      <PageHero
        title="כיול אוזן ההורה"
        emoji="👂"
        tone="teal"
        subtitle="הדירוגים שלכם קובעים את קצב ההתקדמות. כאן מוודאים שהאוזן שלכם שומעת כמו של הקלינאית."
      >
        <ol className="grid grid-cols-2 gap-2 text-xs font-bold">
          <li className="rounded-2xl bg-white/15 p-2.5">① הקלינאית מקליטה כל מילה פעם נכון ופעם עם הטעות של הילד</li>
          <li className="rounded-2xl bg-white/15 p-2.5">② אתם עושים בוחן שמיעה קצר ורואים כמה אתם מסכימים איתה</li>
        </ol>
      </PageHero>
      {last && (
        <p className="text-sm font-bold text-slate-700" data-testid="calibration-last">
          בוחן אחרון: {Math.round((last.correct / last.total) * 100)}% התאמה (
          {new Date(last.at).toLocaleDateString('he-IL')})
        </p>
      )}

      <div className="flex gap-2">
        <Button variant={mode === 'record' ? 'primary' : 'secondary'} onClick={() => setMode('record')}>
          🎙️ הקלטות הקלינאית
        </Button>
        <Button
          variant={mode === 'quiz' ? 'primary' : 'secondary'}
          onClick={() => setMode('quiz')}
          disabled={!hasBoth}
          data-testid="calibration-quiz-tab"
        >
          🎧 בוחן שמיעה
        </Button>
      </div>
      {!hasBoth && (
        <p className="text-xs text-slate-600">לבוחן צריך לפחות הקלטה אחת "נכון" ואחת "טעות".</p>
      )}

      {mode === 'record' ? (
        <RecordPanel clips={data.clips} onChange={reload} />
      ) : (
        <Quiz
          clips={data.clips}
          onDone={async (correct, total) => {
            const s = await repo.getSettings();
            await repo.updateSettings({
              calibrationHistory: [...(s?.calibrationHistory ?? []), { at: nowIso(), correct, total }],
            });
            reload();
          }}
        />
      )}
    </main>
  );
}

function usePlayer() {
  const ref = useRef<{ a: HTMLAudioElement; url: string } | null>(null);
  useEffect(() => () => stop(), []);
  function stop() {
    if (ref.current) {
      ref.current.a.pause();
      URL.revokeObjectURL(ref.current.url);
      ref.current = null;
    }
  }
  async function play(blobId: string) {
    stop();
    const rec = await repo.getAudioBlob(blobId);
    if (!rec) return;
    const url = URL.createObjectURL(rec.blob);
    const a = new Audio(url);
    ref.current = { a, url };
    void a.play().catch(() => {});
  }
  return { play, stop };
}

function RecordPanel({ clips, onChange }: { clips: CalibrationClip[]; onChange: () => void }) {
  const [sound, setSound] = useState<TargetSound>('s');
  const [kind, setKind] = useState<CalibrationClip['kind']>('correct');
  const [label, setLabel] = useState('');
  const { play } = usePlayer();
  const list = clips.filter((c) => c.sound === sound);

  const save = async (r: RecordingResult) => {
    const blobId = await repo.saveAudioBlob(r.blob, r.mimeType, 'model');
    const clip: CalibrationClip = {
      id: uid('cal'),
      sound,
      kind,
      label: label.trim() || (kind === 'correct' ? 'נכון' : 'טעות'),
      blobId,
      mimeType: r.mimeType,
      createdAt: nowIso(),
    };
    const s = await repo.getSettings();
    await repo.updateSettings({ calibrationClips: [...(s?.calibrationClips ?? []), clip] });
    setLabel('');
    onChange();
  };

  const remove = async (clip: CalibrationClip) => {
    await repo.deleteAudioBlob(clip.blobId);
    const s = await repo.getSettings();
    await repo.updateSettings({ calibrationClips: (s?.calibrationClips ?? []).filter((c) => c.id !== clip.id) });
    onChange();
  };

  return (
    <section className="flex flex-col gap-4">
      <div className="flex gap-2" role="tablist">
        {SOUNDS.map((s) => (
          <button
            key={s}
            role="tab"
            aria-selected={s === sound}
            onClick={() => setSound(s)}
            className={`rounded-2xl px-3 py-2 ${s === sound ? 'bg-indigo-600 text-white' : 'bg-white'}`}
          >
            <SoundBadge sound={s} size="sm" />
          </button>
        ))}
      </div>

      <ul className="flex flex-col gap-2" data-testid="calibration-list">
        {list.map((c) => (
          <li key={c.id} className="flex items-center gap-2 rounded-2xl bg-white p-3 shadow-sm">
            <button onClick={() => void play(c.blobId)} className="rounded-xl bg-indigo-100 px-3 py-2" aria-label="השמעה">
              ▶️
            </button>
            <span
              className={`rounded-full px-2 py-1 text-xs font-bold ${
                c.kind === 'correct' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
              }`}
            >
              {c.kind === 'correct' ? 'נכון' : 'טעות'}
            </span>
            <span className="flex-1 font-bold">{c.label}</span>
            <button onClick={() => void remove(c)} className="text-sm text-rose-600" aria-label="מחיקה">
              🗑️
            </button>
          </li>
        ))}
        {list.length === 0 && <li className="text-sm text-slate-600">אין עדיין הקלטות לצליל הזה.</li>}
      </ul>

      <div className="flex flex-col gap-3 rounded-3xl bg-white p-4 shadow-sm">
        <p className="font-bold">הקלטה חדשה — הקלינאית מקליטה</p>
        <div className="flex gap-2">
          <Button variant={kind === 'correct' ? 'primary' : 'secondary'} onClick={() => setKind('correct')} data-testid="cal-kind-correct">
            ✓ הגייה נכונה
          </Button>
          <Button variant={kind === 'error' ? 'primary' : 'secondary'} onClick={() => setKind('error')} data-testid="cal-kind-error">
            ✗ טעות אופיינית
          </Button>
        </div>
        <input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder='למשל: "סוס — לשון בין השיניים"'
          className="rounded-xl border border-slate-300 px-3 py-2"
          data-testid="cal-label"
        />
        {/* fresh recorder after each saved exemplar */}
        <AudioRecorder key={clips.length} promptType="word" onSave={save} saveLabel="שמירת דוגמה" />
      </div>
    </section>
  );
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function Quiz({ clips, onDone }: { clips: CalibrationClip[]; onDone: (correct: number, total: number) => Promise<void> }) {
  const order = useMemo(() => shuffle(clips).slice(0, 12), [clips]);
  const [i, setI] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [answer, setAnswer] = useState<CalibrationClip['kind'] | null>(null);
  const [finished, setFinished] = useState(false);
  const { play } = usePlayer();
  const clip = order[i];

  if (finished) {
    const pct = Math.round((correct / order.length) * 100);
    const pass = correct / order.length >= CALIBRATION_PASS;
    return (
      <section className="rounded-3xl bg-white p-6 text-center shadow-sm" data-testid="calibration-result">
        <p className="text-5xl font-black">{pct}%</p>
        <p className="mt-2 font-bold">
          {correct} מתוך {order.length} תואמים לקלינאית
        </p>
        <p className="mt-2 text-sm text-slate-600">
          {pass
            ? 'מצוין — הדירוגים שלכם בבית אמינים.'
            : 'כדאי לשמוע שוב את הדוגמאות יחד עם הקלינאית ולחזור על הבוחן. בינתיים, כשמתלבטים — לבחור "אחרי דוגמה".'}
        </p>
      </section>
    );
  }

  const respond = (k: CalibrationClip['kind']) => {
    if (answer) return;
    setAnswer(k);
    if (k === clip.kind) setCorrect((n) => n + 1);
  };
  const next = async () => {
    if (i + 1 >= order.length) {
      setFinished(true);
      await onDone(correct, order.length);
      return;
    }
    setI(i + 1);
    setAnswer(null);
  };

  return (
    <section className="flex flex-col items-center gap-4 rounded-3xl bg-white p-6 shadow-sm" data-testid="calibration-quiz">
      <p className="text-sm text-slate-600">
        {i + 1} / {order.length}
      </p>
      <SoundBadge sound={clip.sound} />
      <Button onClick={() => void play(clip.blobId)} data-testid="quiz-play">
        ▶️ השמעה
      </Button>
      <div className="flex gap-2">
        <Button variant="secondary" onClick={() => respond('correct')} disabled={!!answer} data-testid="quiz-correct">
          ✓ נשמע נכון
        </Button>
        <Button variant="secondary" onClick={() => respond('error')} disabled={!!answer} data-testid="quiz-error">
          ✗ לא מדויק
        </Button>
      </div>
      {answer && (
        <div className="flex flex-col items-center gap-2" data-testid="quiz-feedback">
          <p className={`font-bold ${answer === clip.kind ? 'text-emerald-700' : 'text-amber-700'}`}>
            {answer === clip.kind ? 'תואם לקלינאית 👍' : 'הקלינאית סימנה אחרת'} — {clip.label}
          </p>
          <Button onClick={() => void next()} data-testid="quiz-next">
            {i + 1 >= order.length ? 'לתוצאה' : 'הבא ←'}
          </Button>
        </div>
      )}
    </section>
  );
}
