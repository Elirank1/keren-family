import { useAsync } from '@/lib/useAsync';
import { repo } from '@/db/repo';
import { agreement, examplesFor, MIN_CORRECT, MIN_INCORRECT } from '@/lib/childEar';
import type { TargetSound } from '@/lib/types';

const SOUNDS: TargetSound[] = ['s', 'sh', 'ts', 'ch'];
const LETTER: Record<TargetSound, string> = { s: 'ס', sh: 'ש', ts: 'צ', ch: 'צ׳' };

// "The app's ear": how often its check agreed with the parent's rating, and
// for which sounds it has already learned this child's own productions.
export function EarAgreement({ childId = 'lavi' }: { childId?: string }) {
  const { data } = useAsync(async () => {
    const all = (await repo.getAllAttempts()).filter((a) => a.childId === childId);
    const learned = SOUNDS.map((s) => {
      const ex = examplesFor(all, childId, s);
      return { s, good: ex.filter((e) => e.correct).length, bad: ex.filter((e) => !e.correct).length };
    });
    return { ...agreement(all), learned };
  }, [childId]);
  if (!data) return null;
  const pct = data.total ? Math.round((data.agree / data.total) * 100) : null;
  return (
    <section className="flex flex-col gap-2 rounded-3xl bg-white p-4 shadow-sm" data-testid="ear-agreement" data-total={data.total}>
      <h2 className="font-black">👂 האוזן של האפליקציה</h2>
      <p className="text-sm text-slate-600">
        האפליקציה בודקת כל הקלטה לפי השריקה עצמה (חדה ל-ס/צ, רכה ל-ש/צ׳) ולומדת מהדירוגים שלכם איך נשמעת הגייה נכונה של
        הילד. זה כלי עזר, לא אבחון: ההחלטה שלכם.
      </p>
      <p className={pct === null ? "text-sm font-bold text-slate-600" : "text-lg font-black"} data-testid="ear-agreement-score">
        {pct === null ? 'עוד אין מספיק הקלטות מדורגות להשוואה' : `הסכמה איתכם: ${data.agree} מתוך ${data.total} (${pct}%)`}
      </p>
      <div className="flex flex-wrap gap-2 text-xs">
        {data.learned.map((l) => {
          const ready = l.good >= MIN_CORRECT;
          return (
            <span key={l.s} className={`rounded-full px-2.5 py-1 font-bold ${ready ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
              {LETTER[l.s]}: {ready ? (l.bad >= MIN_INCORRECT ? 'למדה נכון וטעות' : 'למדה את הנכון') : `לומדת (${l.good}/${MIN_CORRECT})`}
            </span>
          );
        })}
      </div>
    </section>
  );
}
