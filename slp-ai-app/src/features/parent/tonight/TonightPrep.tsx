import { Link, useNavigate } from 'react-router-dom';
import { useAsync } from '@/lib/useAsync';
import { Spinner } from '@/components/ui';
import { computeReadiness } from './tonight';

function CheckRow({
  ok,
  label,
  detail,
  testid,
}: {
  ok: boolean;
  label: string;
  detail?: string;
  testid: string;
}) {
  return (
    <li className="flex items-center gap-3 py-3" data-testid={testid} data-ok={ok}>
      <span
        className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-black ${ok ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}
        aria-hidden="true"
      >
        {ok ? '✓' : '!'}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-bold">{label}</span>
        {detail && <span className="block text-sm text-slate-600">{detail}</span>}
      </span>
    </li>
  );
}

function ActionCard({ to, testid, icon, title, text, done, doneText }: { to: string; testid: string; icon: string; title: string; text: string; done: boolean; doneText: string }) {
  return (
    <Link
      to={to}
      data-testid={testid}
      className="group flex items-center gap-4 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200/60 transition hover:shadow-md active:scale-[0.99]"
    >
      <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-indigo-50 text-3xl" aria-hidden="true">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-lg font-black">{title}</span>
          <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${done ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>
            {done ? `✓ ${doneText}` : 'מומלץ לפני הערב'}
          </span>
        </span>
        <span className="mt-0.5 block text-sm text-slate-600">{text}</span>
      </span>
      <span className="text-xl text-slate-500 transition group-hover:-translate-x-1" aria-hidden="true">←</span>
    </Link>
  );
}

export default function TonightPrep() {
  const navigate = useNavigate();
  const { data, loading } = useAsync(() => computeReadiness(), []);

  if (loading || !data) return <Spinner />;
  const checks = [data.modelAudioReady, data.baselineReady, data.firstMissionReady, data.micSupported, data.storageOk];
  const ready = checks.filter(Boolean).length;

  return (
    <main dir="rtl" className="mx-auto flex min-h-screen max-w-2xl flex-col gap-5 bg-slate-100 px-5 py-6 text-slate-900">
      <button onClick={() => navigate('/parent')} className="w-fit text-base font-bold text-slate-600">
        → חזרה לאזור הורים
      </button>

      <header className="relative overflow-hidden rounded-3xl bg-gradient-to-l from-indigo-600 to-cyan-600 p-6 text-white shadow-md">
        <div className="pointer-events-none absolute -left-8 -top-8 h-36 w-36 rounded-full bg-white/10" aria-hidden="true" />
        <div className="flex items-center gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-black">הכנה לתרגול הערב</h1>
            <p className="mt-1 text-indigo-100">כמה דקות עכשיו = תרגול חלק עם לביא וניב הערב.</p>
          </div>
          <div className="relative grid h-20 w-20 shrink-0 place-items-center" data-testid="tonight-ready">
            <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90" aria-hidden="true">
              <circle cx="18" cy="18" r="15.5" fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="3.5" />
              <circle
                cx="18"
                cy="18"
                r="15.5"
                fill="none"
                stroke="#fff"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={`${(ready / checks.length) * 97.4} 97.4`}
                className="reward-fill"
              />
            </svg>
            <span className="text-center text-sm font-black leading-tight">
              <span dir="ltr" className="block text-xl">{ready}/{checks.length}</span>
              מוכן
            </span>
          </div>
        </div>
      </header>

      {/* Two guided batch actions */}
      <div className="flex flex-col gap-3">
        <ActionCard
          to="/parent/tonight/model"
          testid="tonight-model"
          icon="🎙️"
          title="הקלטת דוגמאות"
          text="הצליל, מילים ומשפט — בתור אחד, רץ אוטומטית. דקות ספורות לחבילת קול."
          done={data.modelAudioReady}
          doneText="יש דוגמאות"
        />
        <ActionCard
          to="/parent/tonight/baseline"
          testid="tonight-baseline"
          icon="📸"
          title="תמונת פתיחה"
          text="הקלטת בסיס להשוואה עתידית — לכל ילד וצליל. אפשר לעצור ולהמשיך."
          done={data.baselineReady}
          doneText="נשמרה"
        />
      </div>

      {/* Tonight checklist */}
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h2 className="text-xl font-black">צ׳קליסט מוכנות</h2>
        <ul className="divide-y divide-slate-100">
          <CheckRow
            testid="check-model"
            ok={data.modelAudioReady}
            label="דוגמאות קול מוכנות"
            detail={data.modelAudioCount ? `${data.modelAudioCount} הקלטות` : 'אין עדיין'}
          />
          <CheckRow
            testid="check-baseline"
            ok={data.baselineReady}
            label="תמונת פתיחה מוכנה"
            detail={`לביא ${data.baselineByChild.lavi} · ניב ${data.baselineByChild.niv}`}
          />
          <CheckRow
            testid="check-mission"
            ok={data.firstMissionReady}
            label="משימה ראשונה מוכנה"
            detail={data.firstMissionReady ? 'יש צלילים פעילים לתרגול' : 'אין צליל פעיל — מפעילים באזור הקלינאית'}
          />
          <CheckRow
            testid="check-mic"
            ok={data.micSupported}
            label="מיקרופון נתמך"
            detail={data.micSupported ? 'תקין' : 'לא נתמך בדפדפן'}
          />
          <CheckRow
            testid="check-storage"
            ok={data.storageOk}
            label="אחסון מקומי תקין"
            detail={data.storageOk ? 'כתיבה/קריאה הצליחו' : 'בעיה באחסון'}
          />
        </ul>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          <Link to="/parent/diagnostics" data-testid="tonight-diagnostics" className="rounded-2xl bg-slate-100 px-4 py-3 font-bold hover:bg-slate-200">
            🩺 בדיקת מכשיר (אייפון)
          </Link>
          <Link to="/parent/export" className="rounded-2xl bg-slate-100 px-4 py-3 font-bold hover:bg-slate-200">
            📤 תזכורת: ייצוא נתונים
          </Link>
        </div>
      </section>

      <p className="text-center text-xs text-slate-600">
        כל ההקלטות נשמרות מקומית במכשיר בלבד. אחסון הדפדפן אינו גיבוי — כדאי לייצא מדי פעם.
      </p>
    </main>
  );
}
