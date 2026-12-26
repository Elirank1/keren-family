import { useAsync } from '@/lib/useAsync';
import { repo } from '@/db/repo';
import { selfMonitoring, MIN_SELF_COMPARED } from '@/lib/self-monitoring';
import type { ChildId } from '@/lib/types';

// The child's own ear: how often his "sounded right / not yet" before the
// parent rated matched the parent's rating. A carryover skill, shown with n.
export function SelfAgreement({ childId }: { childId: ChildId }) {
  const { data } = useAsync(async () => selfMonitoring((await repo.getAttemptsByChild(childId)).filter((a) => !a.baseline)), [childId]);
  if (!data) return null;
  return (
    <section className="break-inside-avoid flex flex-col gap-2 rounded-3xl bg-white p-5 shadow-sm" data-testid="self-agreement" data-n={data.n}>
      <h2 className="font-black">🎧 ניטור עצמי: האוזן של הילד</h2>
      <p className="text-sm text-slate-600">
        אחרי כל הקלטה הילד בוחר קודם אם זה נשמע לו נכון, ורק אז ההורה מדרג. ההשוואה מראה אם הוא כבר שומע את עצמו — מיומנות
        מרכזית להעברת ההגייה לדיבור היומיומי.
      </p>
      {data.pct === null ? (
        <p className="text-sm font-bold text-slate-600" data-testid="self-agreement-score">
          עוד אין מספיק השוואות ({data.n} מתוך {MIN_SELF_COMPARED} לפחות)
        </p>
      ) : (
        <>
          <p className="text-lg font-black" data-testid="self-agreement-score">
            מסכים עם ההורה: {data.agree} מתוך {data.n} ({data.pct}%)
          </p>
          <div className="flex flex-wrap gap-2 text-xs font-bold">
            <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-900">חשב שנכון, ההורה שמע „עוד לא”: {data.over}</span>
            <span className="rounded-full bg-sky-100 px-2.5 py-1 text-sky-900">חשב „עוד לא”, ההורה שמע נכון: {data.under}</span>
            {data.unsure > 0 && <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">„לא בטוח”: {data.unsure}</span>}
          </div>
        </>
      )}
    </section>
  );
}
