import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { repo } from '@/db/repo';
import { useAsync } from '@/lib/useAsync';
import { Button, Spinner } from '@/components/ui';
import { deleteAllPracticeAudio, enforceRetention, RETENTION_OPTIONS } from '@/lib/retention';
import { PinSettings } from './PinSettings';
import { BackLink, PageHero } from '@/components/PageHero';

const CONFIRM_WORD = 'מחק';

export default function PrivacySettings() {
  const navigate = useNavigate();
  const [typed, setTyped] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const { data, reload } = useAsync(async () => {
    const [settings, attempts] = await Promise.all([repo.getSettings(), repo.getAllAttempts()]);
    const withAudio = attempts.filter((a) => !a.baseline && a.recordingBlobId).length;
    const baselines = attempts.filter((a) => a.baseline && a.recordingBlobId).length;
    return { days: settings?.recordingRetentionDays, withAudio, baselines };
  }, []);

  // Spinner only on first load: a reload after a save must not unmount the screen.
  if (!data) return <Spinner />;

  const setDays = async (days: number | undefined) => {
    await repo.updateSettings({ recordingRetentionDays: days });
    const removed = days ? await enforceRetention() : 0;
    setMessage(removed ? `נמחקו ${removed} הקלטות ישנות.` : 'נשמר.');
    reload();
  };

  const deleteAll = async () => {
    const n = await deleteAllPracticeAudio();
    setTyped('');
    setMessage(`נמחקו ${n} הקלטות תרגול. הדירוגים נשמרו.`);
    reload();
  };

  return (
    <main dir="rtl" className="mx-auto flex min-h-screen max-w-2xl flex-col gap-5 bg-slate-100 px-5 py-6 text-slate-900">
      <BackLink onClick={() => navigate('/parent')} />
      <PageHero
        title="פרטיות והקלטות"
        emoji="🔐"
        tone="slate"
        subtitle="כל ההקלטות נשמרות רק במכשיר הזה. אין שרת ואין העלאה."
      >
        <ul className="flex flex-col gap-1 text-xs font-bold text-white/90">
          <li>• מחיקה מסירה את הקול בלבד. הדירוגים וההתקדמות נשמרים.</li>
          <li>• הקלטות "תמונת פתיחה" לא נמחקות אוטומטית: הן נקודת ההשוואה של הקלינאית.</li>
        </ul>
      </PageHero>

      <section className="flex flex-col gap-3 rounded-3xl bg-white p-5 shadow-sm">
        <h2 className="text-lg font-black">מחיקה אוטומטית של הקלטות תרגול</h2>
        <p className="text-sm text-slate-600" data-testid="privacy-counts">
          כרגע במכשיר: {data.withAudio} הקלטות תרגול · {data.baselines} הקלטות פתיחה
        </p>
        <div className="flex flex-wrap gap-2">
          {RETENTION_OPTIONS.map((o) => (
            <Button
              key={o.label}
              variant={data.days === o.days ? 'primary' : 'secondary'}
              onClick={() => void setDays(o.days)}
              data-testid={`retention-${o.days ?? 'keep'}`}
            >
              {o.label}
            </Button>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-3xl border-2 border-rose-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-black text-rose-700">מחיקת כל הקלטות התרגול</h2>
        <p className="text-sm text-slate-600">
          לפני מחיקה כדאי לייצא את מה שהקלינאית צריכה. כדי לאשר, הקלידו <b>{CONFIRM_WORD}</b>.
        </p>
        <input
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          className="min-h-11 rounded-xl border border-slate-300 px-3 py-2"
          data-testid="delete-confirm-input"
          aria-label={`הקלידו ${CONFIRM_WORD} לאישור`}
        />
        <Button
          variant="danger"
          disabled={typed.trim() !== CONFIRM_WORD || data.withAudio === 0}
          onClick={() => void deleteAll()}
          data-testid="delete-all-recordings"
        >
          🗑️ מחיקת {data.withAudio} הקלטות
        </Button>
      </section>

      {message && (
        <p role="status" className="rounded-2xl bg-emerald-50 p-3 text-center font-bold text-emerald-800" data-testid="privacy-message">
          {message}
        </p>
      )}
      <PinSettings />
    </main>
  );
}
