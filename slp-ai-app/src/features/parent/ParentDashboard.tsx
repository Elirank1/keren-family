import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { repo } from '@/db/repo';
import { useAsync } from '@/lib/useAsync';
import { EarAgreement } from '@/components/EarAgreement';
import { computeChildStats, WEEKLY_TARGET, type ChildStats } from '@/lib/stats';
import { Spinner } from '@/components/ui';
import { OfflineIndicator } from '@/components/OfflineIndicator';
import { SoundBadge } from '@/components/SoundBadge';
import { setParentUnlocked } from './parentAuth';
import type { ChildId, ChildProfile } from '@/lib/types';

const NAV_GROUPS: { title: string; items: { to: string; label: string; icon: string; hint: string }[] }[] = [
  {
    title: 'הכנה לתרגול',
    items: [
      { to: '/parent/model-audio', label: 'הקלטות דוגמה', icon: '🎙️', hint: 'הקול שלכם כדוגמה' },
      { to: '/parent/voice', label: 'קולות הדמות', icon: '🗣️', hint: 'האזנה ופסילה' },
      { to: '/parent/baseline/lavi', label: 'בדיקת התקדמות · לביא', icon: '📏', hint: 'פעם בשבועיים' },
      { to: '/parent/baseline/niv', label: 'בדיקת התקדמות · ניב', icon: '📏', hint: 'פעם בשבועיים' },
    ],
  },
  {
    title: 'הקלטות ונתונים',
    items: [
      { to: '/parent/recordings', label: 'ההקלטות שלנו', icon: '🎧', hint: 'להקשיב ולדרג' },
      { to: '/parent/export', label: 'ייצוא נתונים', icon: '📤', hint: 'גיבוי ושיתוף' },
    ],
  },
  {
    title: 'הגדרות',
    items: [
      { to: '/parent/calibration', label: 'כיול האוזן שלי', icon: '👂', hint: 'עם הקלינאית' },
      { to: '/parent/content', label: 'עריכת תוכן', icon: '✏️', hint: 'מילים ומשפטים' },
      { to: '/parent/privacy', label: 'פרטיות וקוד', icon: '🔐', hint: 'שמירה, מחיקה, קוד' },
    ],
  },
];

const DAY_NAMES = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

function lastSeen(iso?: string): string {
  if (!iso) return 'עוד לא תרגל';
  const d = new Date(iso);
  d.setHours(0, 0, 0, 0);
  const t = new Date();
  t.setHours(0, 0, 0, 0);
  const days = Math.round((t.getTime() - d.getTime()) / 86_400_000);
  return days <= 0 ? 'תרגל היום' : days === 1 ? 'תרגל אתמול' : `לפני ${days} ימים`;
}

// The parents' home: what to do next, each child's week at a glance (never
// side by side as a comparison: each card stands alone), and the tools grouped.
export default function ParentDashboard() {
  const navigate = useNavigate();
  const { data, loading } = useAsync(async () => {
    const children = await repo.getChildren();
    const stats: Record<string, ChildStats> = {};
    for (const c of children) stats[c.id] = await computeChildStats(c.id);
    return { children, stats };
  }, []);

  if (loading || !data) return <Spinner />;
  const due = data.children.filter((c) => data.stats[c.id]!.probeDue);
  const practicedToday = data.children.filter((c) => (data.stats[c.id]!.daily.at(-1) ?? 0) > 0);

  return (
    <main dir="rtl" className="mx-auto flex min-h-screen max-w-3xl flex-col gap-5 bg-slate-100 px-5 py-6 text-slate-900">
      <header className="flex items-center justify-between">
        <div>
          <p className="text-sm font-bold text-slate-600">{new Date().toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1 className="whitespace-nowrap text-2xl font-black">אזור הורים</h1>
        </div>
        <div className="flex items-center gap-2">
          <OfflineIndicator />
          <button
            onClick={() => {
              setParentUnlocked(false);
              navigate('/');
            }}
            className="whitespace-nowrap rounded-2xl bg-white px-3 py-2 text-sm font-bold shadow-sm ring-1 ring-slate-200"
            data-testid="parent-lock"
            aria-label="נעילת אזור ההורים"
          >
            🔒 נעילה
          </button>
        </div>
      </header>

      <HowItWorks />

      {/* the one thing to do next */}
      <Link
        to="/parent/tonight"
        data-testid="open-tonight"
        className="group relative flex items-center gap-4 overflow-hidden rounded-3xl bg-gradient-to-l from-indigo-600 via-violet-600 to-cyan-600 p-5 text-white shadow-lg shadow-indigo-900/20 transition hover:brightness-110"
      >
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-3xl" aria-hidden="true">
          🌙
        </span>
        <span className="flex-1">
          <span className="block text-xl font-black">הכנה לתרגול הערב</span>
          <span className="block text-sm text-indigo-100">
            {practicedToday.length === data.children.length
              ? 'שניהם כבר תרגלו היום. כל הכבוד!'
              : 'דוגמאות קול, בדיקת מכשיר, ומוכנים. כמה דקות.'}
          </span>
        </span>
        <span className="text-2xl transition group-hover:-translate-x-1" aria-hidden="true">
          ←
        </span>
      </Link>

      {due.length > 0 && (
        <Link
          to="/parent/tonight/baseline"
          data-testid="probe-due"
          className="flex items-center gap-3 rounded-3xl bg-amber-50 p-4 text-amber-900 ring-2 ring-amber-200"
        >
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-2xl" aria-hidden="true">
            📏
          </span>
          <span className="flex-1 text-sm">
            <b className="block text-base">הגיע הזמן לבדיקת התקדמות</b>
            {due.map((c) => c.displayName).join(' ו')}: 3 דקות, בלי עזרה ובלי דוגמה, פעם בשבועיים. ככה רואים התקדמות אמיתית.
          </span>
          <span aria-hidden="true">←</span>
        </Link>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {data.children.map((child) => (
          <ChildCard key={child.id} child={child} s={data.stats[child.id]!} />
        ))}
      </div>

      <EarAgreement childId="lavi" />

      {NAV_GROUPS.map((g) => (
        <section key={g.title}>
          <h2 className="mb-2 text-sm font-black text-slate-600">{g.title}</h2>
          <nav aria-label={g.title} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {g.items.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                data-testid={`nav-${item.to.split('/').pop()}`}
                className="flex flex-col gap-1 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200/60 transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <span className="text-2xl" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="font-black leading-tight">{item.label}</span>
                <span className="text-xs text-slate-600">{item.hint}</span>
              </Link>
            ))}
          </nav>
        </section>
      ))}

      <p className="rounded-2xl bg-white/60 p-3 text-center text-xs text-slate-600" data-testid="parent-disclaimer">
        המערכת מיועדת לתרגול ביתי ואינה מחליפה הערכה או הנחיה של קלינאית תקשורת. אחסון הדפדפן אינו גיבוי, כדאי לייצא מדי פעם.
      </p>
    </main>
  );
}

function ChildCard({ child, s }: { child: ChildProfile; s: ChildStats }) {
  const id = child.id as ChildId;
  const lavi = id === 'lavi';
  const target = WEEKLY_TARGET[id];
  const pct = Math.min(1, s.weeklyProductions / target);
  const max = Math.max(1, ...s.daily);
  const today = new Date().getDay();
  const delta = s.recentRate.pct !== null && s.previousRate.pct !== null && s.previousRate.n >= 10 ? s.recentRate.pct - s.previousRate.pct : null;
  return (
    <section
      data-testid={`dashboard-${id}`}
      className={`flex flex-col gap-4 rounded-3xl bg-white p-5 shadow-sm ring-1 ${lavi ? 'ring-indigo-100' : 'ring-emerald-100'}`}
    >
      <div className="flex items-center gap-3">
        <span
          className={`flex h-12 w-12 items-center justify-center rounded-2xl text-3xl ${lavi ? 'bg-indigo-100' : 'bg-emerald-100'}`}
          aria-hidden="true"
        >
          {lavi ? '🦁' : '🐢'}
        </span>
        <div className="flex-1">
          <h2 className="text-xl font-black">{child.displayName}</h2>
          <p className="text-sm text-slate-600">{lastSeen(s.lastPracticeDate)}</p>
        </div>
        {s.streakDays > 1 && (
          <span className="rounded-full bg-orange-100 px-3 py-1 text-sm font-black text-orange-700" data-testid={`streak-${id}`}>
            🔥 {s.streakDays} ימים ברצף
          </span>
        )}
      </div>

      <div className="flex items-center gap-4">
        {/* weekly dose ring */}
        <div className="relative h-24 w-24 shrink-0" data-testid={`weekly-${id}`}>
          <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
            <circle cx="50" cy="50" r="42" fill="none" stroke="#f1f5f9" strokeWidth="11" />
            <circle
              cx="50"
              cy="50"
              r="42"
              fill="none"
              stroke={pct >= 1 ? '#10b981' : lavi ? '#6366f1' : '#10b981'}
              strokeWidth="11"
              strokeLinecap="round"
              strokeDasharray={264}
              strokeDashoffset={264 * (1 - pct)}
              className="transition-[stroke-dashoffset] duration-1000"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center" role="progressbar" aria-label="הפקות השבוע" aria-valuenow={s.weeklyProductions} aria-valuemax={target}>
            <span className="text-2xl font-black leading-none">{s.weeklyProductions}</span>
            <span className="text-[10px] text-slate-600" dir="ltr">
              / {target}
            </span>
          </div>
        </div>
        <div className="flex-1">
          <p className="mb-1 text-xs font-bold text-slate-600">הפקות ב-7 הימים האחרונים</p>
          {/* oldest on the right, today on the left (reading direction) */}
          <div className="flex h-14 items-end gap-1.5" aria-hidden="true">
            {s.daily.map((v, i) => (
              <div key={i} className="flex h-full flex-1 flex-col justify-end">
                <div
                  className={`w-full rounded-md ${v ? (lavi ? 'bg-indigo-400' : 'bg-emerald-400') : 'bg-slate-100'}`}
                  style={{ height: `${Math.max(8, (v / max) * 100)}%` }}
                  title={String(v)}
                />
              </div>
            ))}
          </div>
          <div className="mt-0.5 flex gap-1.5 text-center text-[9px] text-slate-500">
            {s.daily.map((_, i) => (
              <span key={i} className="flex-1">
                {DAY_NAMES[(today - 6 + i + 7) % 7]}
              </span>
            ))}
          </div>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-2xl bg-slate-50 p-3">
          <dt className="text-xs text-slate-600">מפגשים שהושלמו</dt>
          <dd className="text-xl font-black" data-testid={`sessions-${id}`}>
            {s.sessionsCompleted}
          </dd>
        </div>
        <div className="rounded-2xl bg-slate-50 p-3">
          {lavi ? (
            <>
              <dt className="text-xs text-slate-600">עצמאי ב-14 יום (הדירוג שלכם)</dt>
              <dd className="text-xl font-black">
                {s.recentRate.pct === null ? '—' : `${s.recentRate.pct}%`}
                {delta !== null && delta !== 0 && (
                  <span className={`ms-1 text-sm ${delta > 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                    {delta > 0 ? '▲' : '▼'}
                    {Math.abs(delta)}
                  </span>
                )}
              </dd>
            </>
          ) : (
            <>
              <dt className="text-xs text-slate-600">משחקי צליל השבוע</dt>
              <dd className="text-xl font-black">{s.daily.filter(Boolean).length} ימים</dd>
            </>
          )}
        </div>
      </dl>

      <div className="flex flex-wrap items-center gap-1">
        <span className="me-1 text-xs text-slate-600">צלילים פעילים:</span>
        {s.enabledSounds.length ? s.enabledSounds.map((snd) => <SoundBadge key={snd} sound={snd} size="sm" />) : <span className="text-sm text-slate-500">אין</span>}
      </div>
    </section>
  );
}

const ONBOARD_KEY = 'slp-ai:onboarded';

// First visit only: how the app works, in three steps, and installing it.
function HowItWorks() {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(ONBOARD_KEY) !== '1';
    } catch {
      return false;
    }
  });
  if (!open) return null;
  const steps = [
    { icon: '🧒', title: 'הילד מתרגל עם הדמות', text: '5 עד 10 דקות ביום. הדמות מדגימה, מראה מה קורה בתוך הפה, ומעודדת.' },
    { icon: '👂', title: 'אתם מקשיבים ומדרגים', text: 'עצמאי, אחרי דוגמה או עוד לא. האפליקציה בודקת את השריקה ומציעה, ההחלטה שלכם.' },
    { icon: '🩺', title: 'הקלינאית רואה את התמונה', text: 'דוח עם מגמות ובדיקות התקדמות. היא מחליטה מתי לעלות רמה.' },
  ];
  return (
    <section className="relative rounded-3xl bg-white p-5 shadow-sm ring-1 ring-indigo-100" data-testid="onboarding">
      <h2 className="mb-3 text-lg font-black">👋 ככה זה עובד</h2>
      <ol className="flex flex-col gap-3">
        {steps.map((st, i) => (
          <li key={i} className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-xl" aria-hidden="true">
              {st.icon}
            </span>
            <span>
              <b className="block">{st.title}</b>
              <span className="text-sm text-slate-600">{st.text}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-3 rounded-2xl bg-slate-50 p-3 text-xs text-slate-600">
        📲 באייפון: שיתוף ← "הוספה למסך הבית", והאפליקציה תיפתח במסך מלא ותעבוד גם בלי אינטרנט.
      </p>
      <button
        onClick={() => {
          try {
            localStorage.setItem(ONBOARD_KEY, '1');
          } catch {
            // private mode: just hide it for now
          }
          setOpen(false);
        }}
        data-testid="onboarding-dismiss"
        className="mt-3 w-full rounded-2xl bg-indigo-600 py-3 font-black text-white"
      >
        הבנתי, מתחילים
      </button>
    </section>
  );
}
