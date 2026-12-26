import { useAsync } from '@/lib/useAsync';
import { repo } from '@/db/repo';
import { perceptionSummary } from '@/lib/perception';
import type { ChildId } from '@/lib/types';

// The preschooler's listening: in the sound hunt, how often his tap landed on
// a picture with the target sound. Perception, reported apart from production.
export function PerceptionCard({ childId }: { childId: ChildId }) {
  const { data } = useAsync(async () => perceptionSummary(await repo.getSessionsByChild(childId)), [childId]);
  if (!data) return null;
  return (
    <section className="break-inside-avoid flex flex-col gap-2 rounded-3xl bg-white p-5 shadow-sm" data-testid="perception-card" data-hunts={data.hunts}>
      <h2 className="font-black">🔎 שמיעה: משחק „איפה מסתתר הצליל”</h2>
      <p className="text-sm text-slate-600">
        בסוף כל תרגול הילד מחפש בין 6 תמונות את אלה שיש בהן את הצליל (בשאר אין שום צליל שורק). המדד: כמה מהלחיצות שלו היו על
        תמונה עם הצליל. זו הבחנה שמיעתית, נפרדת מההפקה.
      </p>
      {data.pct === null ? (
        <p className="text-sm font-bold text-slate-600" data-testid="perception-score">
          {data.hunts ? 'עוד משחק אחד ויהיה מדד ראשון' : 'עדיין לא שוחק'}
        </p>
      ) : (
        <>
          <p className="text-lg font-black" data-testid="perception-score">
            לחיצות על תמונה עם הצליל: {data.found} מתוך {data.found + data.foilTaps} ({data.pct}%) · {data.hunts} משחקים
          </p>
          {data.trend && (
            <p className="text-sm font-bold text-slate-700">
              מחצית ראשונה של המשחקים {data.trend.early}% ← מחצית אחרונה {data.trend.late}%
            </p>
          )}
        </>
      )}
    </section>
  );
}
