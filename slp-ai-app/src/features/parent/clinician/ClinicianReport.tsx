import { PerceptionCard } from '@/components/PerceptionCard';
import { PROMPT_LABEL, PROMPT_ORDER } from '@/lib/levels';
import { SelfAgreement } from '@/components/SelfAgreement';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAsync } from '@/lib/useAsync';
import { EarAgreement } from '@/components/EarAgreement';
import { computeClinicalReport } from '@/lib/clinical-report';
import {
  levelSuggestion,
  narrative,
  probes,
  rate,
  trialsOf,
  weeklyTrend,
  MASTERY_PCT,
  MIN_SESSION_TRIALS,
  type Rate,
  type Suggestion,
  type Trial,
  type WeekPoint,
} from '@/lib/clinical-metrics';
import { buildExportZip, downloadBlob } from '@/lib/export';
import { repo, makeDefaultClinicalTarget } from '@/db/repo';
import { Spinner } from '@/components/ui';
import { SoundBadge } from '@/components/SoundBadge';
import type { AttemptRating, ChildId, InterventionMode, PracticeLevel, TargetSound, WordPosition } from '@/lib/types';

const RATING_LABEL: Record<AttemptRating, string> = {
  independent: 'עצמאי',
  after_model: 'אחרי דוגמה',
  not_yet: 'עוד לא',
  participated: 'השתתף',
  imitated: 'חיקה',
  skipped: 'דילגנו',
};
const MODE_LABEL: Record<InterventionMode, string> = {
  unset: 'לא נבחר',
  motor_articulation: 'מוטורי',
  speech_perception: 'תפיסה',
  minimal_pairs: 'זוגות מינימליים',
  cycles: 'Cycles',
  integrated: 'משולב',
  custom: 'מותאם',
};
const LEVEL_LABEL: Record<PracticeLevel, string> = {
  unset: 'לא נקבעה',
  listening: 'האזנה',
  isolated_sound: 'צליל בודד',
  syllable: 'הברה',
  word: 'מילה',
  phrase: 'צירוף',
  sentence: 'משפט',
  conversation: 'שיחה',
};
const POS_LABEL: Record<WordPosition, string> = { initial: 'תחילית', medial: 'אמצעית', final: 'סופית' };
const SOUNDS: TargetSound[] = ['s', 'sh', 'ts', 'ch'];

// The clinician's report: summaries of the parent's ratings (independent /
// after a model / not yet), always with n; a weekly trend; probes over time;
// a level suggestion the clinician confirms by hand; printable to PDF.
export default function ClinicianReport() {
  const { childId } = useParams<{ childId: ChildId }>();
  const navigate = useNavigate();
  const [exporting, setExporting] = useState(false);
  const [round, setRound] = useState(0);

  const { data, loading } = useAsync(async () => {
    if (!childId) return null;
    const [report, attempts, words, targets, sessions] = await Promise.all([
      computeClinicalReport(childId),
      repo.getAttemptsByChild(childId),
      repo.getWords(),
      repo.getClinicalTargets(childId),
      repo.getSessionsByChild(childId),
    ]);
    const trials = trialsOf(attempts, new Map(words.map((w) => [w.id, w])));
    const recentSessions = sessions.filter((s) => s.completedAt && Date.now() - new Date(s.completedAt).getTime() < 14 * 86_400_000).length;
    return { report, trials, targets: new Map(targets.map((t) => [t.sound, t])), recentSessions };
  }, [childId, round]);

  if (loading && !data) return <Spinner />;
  if (!data || !childId) {
    return (
      <main dir="rtl" className="flex min-h-screen items-center justify-center bg-slate-100 p-6 text-center">
        <button onClick={() => navigate('/clinician')} className="rounded-2xl bg-teal-700 px-5 py-3 font-bold text-white">
          חזרה
        </button>
      </main>
    );
  }

  const { report, trials, targets, recentSessions } = data;
  const name = childId === 'lavi' ? 'לביא' : 'ניב';
  const scale = childId === 'lavi'; // Niv's ratings are participation-only: no independence %
  const practice = trials.filter((t) => !t.baseline);

  const exportZip = async () => {
    setExporting(true);
    try {
      downloadBlob(await buildExportZip(), `slp-ai-report-${childId}.zip`);
    } finally {
      setExporting(false);
    }
  };

  const applyLevel = async (sound: TargetSound, to: PracticeLevel) => {
    const cur = targets.get(sound) ?? makeDefaultClinicalTarget(childId, sound);
    await repo.setClinicalTarget({ ...cur, currentPracticeLevel: to });
    setRound((r) => r + 1);
  };

  return (
    <main dir="rtl" className="report mx-auto flex min-h-screen max-w-3xl flex-col gap-5 bg-slate-100 px-5 py-6 text-slate-900">
      <div className="no-print flex items-center justify-between">
        <button onClick={() => navigate('/clinician')} className="text-base font-bold text-slate-600">
          → חזרה לאזור הקלינאית
        </button>
        <button
          onClick={() => window.print()}
          data-testid="report-print"
          className="rounded-2xl bg-white px-4 py-2 text-sm font-bold text-slate-700 shadow-sm ring-1 ring-slate-200"
        >
          🖨️ הדפסה / PDF
        </button>
      </div>

      <header className="rounded-3xl bg-gradient-to-l from-teal-600 to-emerald-700 p-5 text-white shadow-md">
        <p className="text-sm font-bold text-teal-100">דוח תרגול ביתי · {new Date().toLocaleDateString('he-IL')}</p>
        <h1 className="text-3xl font-black">{name}</h1>
        <p className="mt-1 text-sm text-teal-50">
          המספרים מסכמים את דירוגי ההורה בבית (עצמאי / אחרי דוגמה / עוד לא) ומוצגים תמיד עם מספר ההפקות (n). זה תיעוד תרגול, לא הערכה קלינית.
        </p>
      </header>

      {/* plain-language summary of the last two weeks */}
      <section className="rounded-3xl bg-white p-5 shadow-sm" data-testid="report-summary">
        <h2 className="mb-2 font-black">📝 סיכום 14 הימים האחרונים</h2>
        <ul className="flex list-disc flex-col gap-1 pe-5 text-sm leading-relaxed text-slate-700">
          {narrative(name, scale ? trials : trials.map((t) => ({ ...t, rating: 'skipped' as const })), recentSessions).map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
        {!scale && <p className="mt-2 text-xs text-slate-600">אצל ניב ההורה מדרג השתתפות בלבד, לכן אין אחוז הפקה עצמאית.</p>}
      </section>

      <div className="grid grid-cols-3 gap-3">
        <Stat label="סה״כ הפקות" value={report.totalProductions} testid="report-total" />
        <Stat label="מפגשים שהושלמו" value={report.sessionsCompleted} />
        <Stat label="דקות תרגול" value={report.totalPracticeMinutes} />
        <Stat label="ממוצע מפגש (דק׳)" value={report.avgSessionMinutes} />
        <Stat label="הקלטות" value={report.recordingsCount} />
        <Stat label="פריטי בדיקת התקדמות" value={report.baselineCount} />
      </div>

      <section className="rounded-3xl bg-white p-5 shadow-sm" data-testid="report-trend">
        <h2 className="font-black">📈 8 שבועות אחרונים</h2>
        <p className="mb-3 text-xs text-slate-600">עמודות: הפקות בשבוע. {scale ? 'קו: % הפקה עצמאית (נקודה רק כשיש לפחות 5 הפקות מדורגות).' : ''}</p>
        <TrendChart points={weeklyTrend(practice)} showRate={scale} />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-black">לפי צליל</h2>
        {SOUNDS.map((sound) => {
          const s = report.bySound.find((b) => b.sound === sound)!;
          const st = practice.filter((t) => t.sound === sound);
          return (
            <SoundCard
              key={sound}
              sound={sound}
              total={s.total}
              mode={s.interventionMode}
              level={s.practiceLevel}
              trials={st}
              probeTrials={trials.filter((t) => t.sound === sound)}
              suggestion={scale ? levelSuggestion(trials, sound, s.practiceLevel) : null}
              scale={scale}
              onApply={(to) => void applyLevel(sound, to)}
            />
          );
        })}
      </section>

      {childId === 'lavi' && <SelfAgreement childId={childId} />}
      {childId === 'lavi' && <EarAgreement childId={childId} />}
      {childId === 'niv' && <PerceptionCard childId={childId} />}

      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h2 className="mb-2 font-black">כל דירוגי ההורה</h2>
        {Object.keys(report.byRating).length ? (
          <div className="flex flex-wrap gap-2 text-sm">
            {(Object.entries(report.byRating) as [AttemptRating, number][]).map(([r, c]) => (
              <span key={r} className="rounded-full bg-slate-100 px-3 py-1 font-bold">
                {RATING_LABEL[r]}: {c}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-500">עדיין אין דירוגים</p>
        )}
      </section>

      {report.recentNotes.length > 0 && (
        <section className="rounded-3xl bg-white p-5 shadow-sm">
          <h2 className="mb-2 font-black">הערות הורה אחרונות</h2>
          <ul className="flex flex-col gap-2">
            {report.recentNotes.map((n, i) => (
              <li key={i} className="border-r-2 border-teal-300 pr-3 text-sm">
                <span className="font-bold">{n.label}</span> ({n.sound}) — {n.note}
                <span className="block text-xs text-slate-500">{new Date(n.createdAt).toLocaleDateString('he-IL')}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <button
        onClick={exportZip}
        disabled={exporting}
        data-testid="report-export"
        className="no-print rounded-2xl bg-teal-700 px-5 py-4 text-lg font-black text-white shadow-md disabled:opacity-50"
      >
        {exporting ? 'מכין…' : '📤 ייצוא מלא (כולל הקלטות)'}
      </button>
    </main>
  );
}

function Stat({ label, value, testid }: { label: string; value: number; testid?: string }) {
  return (
    <div className="rounded-2xl bg-white p-4 text-center shadow-sm">
      <div className="text-3xl font-black" data-testid={testid}>
        {value}
      </div>
      <div className="text-xs text-slate-600">{label}</div>
    </div>
  );
}

function Pct({ r, small = false }: { r: Rate; small?: boolean }) {
  if (r.pct === null) return <span className="text-slate-500">—</span>;
  const color = r.pct >= MASTERY_PCT ? 'text-emerald-700' : r.pct >= 50 ? 'text-amber-700' : 'text-rose-600';
  return (
    <span>
      <b className={`${color} ${small ? 'text-base' : 'text-3xl'} font-black`}>{r.pct}%</b>
      <span className="ms-1.5 text-xs text-slate-500" dir="ltr">
        {' '}
        n={r.n}
      </span>
    </span>
  );
}

// How much support the child needed: independent / after a model / not yet.
function CueBar({ r }: { r: Rate }) {
  if (!r.n) return null;
  const w = (x: number) => `${(x / r.n) * 100}%`;
  return (
    <div>
      <div className="flex h-3 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`עצמאי ${r.independent}, אחרי דוגמה ${r.afterModel}, עוד לא ${r.notYet}`}>
        <div className="bg-emerald-500" style={{ width: w(r.independent) }} />
        <div className="bg-amber-400" style={{ width: w(r.afterModel) }} />
        <div className="bg-rose-400" style={{ width: w(r.notYet) }} />
      </div>
      <div className="mt-1 flex gap-3 text-[11px] text-slate-600">
        <span>🟢 עצמאי {r.independent}</span>
        <span>🟡 אחרי דוגמה {r.afterModel}</span>
        <span>🔴 עוד לא {r.notYet}</span>
      </div>
    </div>
  );
}

function SoundCard({
  sound,
  total,
  mode,
  level,
  trials,
  probeTrials,
  suggestion,
  scale,
  onApply,
}: {
  sound: TargetSound;
  total: number;
  mode?: InterventionMode;
  level?: PracticeLevel;
  trials: Trial[];
  probeTrials: Trial[];
  suggestion: Suggestion | null;
  scale: boolean;
  onApply: (to: PracticeLevel) => void;
}) {
  const all = rate(trials);
  const pr = probes(probeTrials);
  return (
    <div className="break-inside-avoid rounded-3xl bg-white p-5 shadow-sm" data-testid={`report-sound-${sound}`}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SoundBadge sound={sound} size="sm" />
        <span className="text-lg font-black">{total} הפקות</span>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600">רמה: {LEVEL_LABEL[level ?? 'unset']}</span>
        {mode && mode !== 'unset' && <span className="rounded-full bg-teal-100 px-2 py-0.5 text-xs font-bold text-teal-800">{MODE_LABEL[mode]}</span>}
      </div>
      {!trials.length ? (
        <p className="text-sm text-slate-500">עדיין אין הפקות מתורגלות</p>
      ) : !scale ? (
        <p className="text-sm text-slate-600">{trials.length} השתתפויות מתועדות.</p>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold text-slate-600">הפקה עצמאית (כל התרגול)</p>
              <Pct r={all} />
            </div>
            <div className="flex-1">
              <CueBar r={all} />
            </div>
          </div>
          <Grid
            title="לפי רמה"
            rows={PROMPT_ORDER.filter(
              (p) => p === 'isolated_sound' || p === 'word' || p === 'sentence' || trials.some((t) => t.promptType === p),
            ).map((p) => [p === 'isolated_sound' ? 'צליל בודד' : PROMPT_LABEL[p], rate(trials.filter((t) => t.promptType === p))])}
          />
          <Grid
            title="לפי מיקום במילה"
            rows={(['initial', 'medial', 'final'] as WordPosition[]).map((p) => [POS_LABEL[p], rate(trials.filter((t) => t.promptType === 'word' && t.positions.includes(p)))])}
          />
        </div>
      )}

      {pr.length > 0 && (
        <div className="mt-4 rounded-2xl bg-slate-50 p-3" data-testid={`report-probes-${sound}`}>
          <p className="mb-1 text-xs font-bold text-slate-600">📏 בדיקות התקדמות (בלי עזרה ובלי דוגמה)</p>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {pr.map((p, i) => (
              <span key={p.day} className="flex items-center gap-2">
                {i > 0 && <span className="text-slate-300">←</span>}
                <span className="rounded-xl bg-white px-2 py-1 shadow-sm">
                  <span className="me-1 text-xs text-slate-500">{new Date(p.day).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' })}</span>
                  <Pct r={p.rate} small />
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {suggestion && <SuggestionBox s={suggestion} level={level} onApply={onApply} sound={sound} />}
    </div>
  );
}

function Grid({ title, rows }: { title: string; rows: [string, Rate][] }) {
  return (
    <div>
      <p className="mb-1 text-xs font-bold text-slate-600">{title}</p>
      <div className="grid grid-cols-3 gap-2">
        {rows.map(([label, r]) => (
          <div key={label} className="rounded-2xl bg-slate-50 p-2 text-center">
            <div className="text-xs text-slate-600">{label}</div>
            <Pct r={r} small />
          </div>
        ))}
      </div>
    </div>
  );
}

function SuggestionBox({ s, level, onApply, sound }: { s: Suggestion; level?: PracticeLevel; onApply: (to: PracticeLevel) => void; sound: TargetSound }) {
  const basis = s.sessions.map((x) => `${x.pct}% (n=${x.n})`).join(', ');
  const box = (tone: string, text: React.ReactNode) => (
    <div className={`mt-4 rounded-2xl p-3 text-sm ${tone}`} data-testid={`report-suggestion-${sound}`} data-kind={s.kind}>
      {text}
    </div>
  );
  if (s.kind === 'not_enough')
    return box(
      'bg-slate-50 text-slate-600',
      <>🧭 המלצת רמה תופיע אחרי שני מפגשים עם לפחות {MIN_SESSION_TRIALS} הפקות מדורגות בכל אחד.</>,
    );
  if (s.kind === 'keep') return box('bg-sky-50 text-sky-900', <>🧭 להמשיך ברמה הנוכחית. שני המפגשים האחרונים: {basis}.</>);
  const advance = s.kind === 'advance';
  return box(
    advance ? 'bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200' : 'bg-amber-50 text-amber-900 ring-1 ring-amber-200',
    <div className="flex flex-col gap-2">
      <p>
        🧭 {advance ? `שני מפגשים רצופים מעל ${MASTERY_PCT}% (${basis}).` : `שני מפגשים רצופים מתחת ל-50% (${basis}).`}{' '}
        {advance ? 'כדאי לשקול מעבר לרמה הבאה.' : 'כדאי לשקול רמה תומכת יותר.'}
      </p>
      {s.to && level && (
        <button
          onClick={() => onApply(s.to!)}
          className={`no-print w-fit rounded-xl px-3 py-1.5 text-sm font-black text-white ${advance ? 'bg-emerald-700' : 'bg-amber-700'}`}
          data-testid={`report-apply-${sound}`}
        >
          עדכון רמה: {LEVEL_LABEL[level]} ← {LEVEL_LABEL[s.to]}
        </button>
      )}
      <p className="text-xs opacity-90">ההחלטה של הקלינאית; האפליקציה לא משנה רמה בעצמה.</p>
    </div>,
  );
}

// Weekly productions (bars) with % independent (line). Plain SVG, prints well.
function TrendChart({ points, showRate }: { points: WeekPoint[]; showRate: boolean }) {
  const W = 320;
  const H = 140;
  const PAD = 22;
  const maxP = Math.max(10, ...points.map((p) => p.productions));
  const bw = (W - PAD * 2) / points.length;
  const x = (i: number) => W - PAD - (i + 0.5) * bw - 6; // RTL: latest week on the left; % axis on the right
  const yP = (v: number) => H - PAD - (v / maxP) * (H - PAD * 2);
  const yR = (v: number) => H - PAD - (v / 100) * (H - PAD * 2);
  const ratePts = points.map((p, i) => ({ i, pct: p.rate.n >= 5 ? p.rate.pct : null })).filter((p) => p.pct !== null) as { i: number; pct: number }[];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="מגמה שבועית">
      {[0, 50, 100].map((g) => (
        <g key={g}>
          <line x1={PAD} x2={W - PAD} y1={yR(g)} y2={yR(g)} stroke="#e2e8f0" strokeDasharray={g === 0 ? '' : '3 3'} />
          {showRate && (
            <text x={W - PAD + 3} y={yR(g) + 3} fontSize="8" fill="#94a3b8" textAnchor="start">
              {g}%
            </text>
          )}
        </g>
      ))}
      {points.map((p, i) => (
        <g key={p.start}>
          <rect x={x(i) - bw * 0.3} y={yP(p.productions)} width={bw * 0.6} height={H - PAD - yP(p.productions)} rx="3" fill={i === points.length - 1 ? '#14b8a6' : '#99f6e4'} />
          {p.productions > 0 && (
            <text x={x(i)} y={yP(p.productions) - 3} fontSize="8" fill="#0f766e" textAnchor="middle" fontWeight="700">
              {p.productions}
            </text>
          )}
          <text x={x(i)} y={H - 8} fontSize="7.5" fill="#64748b" textAnchor="middle">
            {new Date(p.start).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' })}
          </text>
        </g>
      ))}
      {showRate && ratePts.length > 1 && (
        <polyline points={ratePts.map((p) => `${x(p.i)},${yR(p.pct)}`).join(' ')} fill="none" stroke="#f59e0b" strokeWidth="2.2" strokeLinejoin="round" />
      )}
      {showRate &&
        ratePts.map((p) => <circle key={p.i} cx={x(p.i)} cy={yR(p.pct)} r="3.2" fill="#fff" stroke="#f59e0b" strokeWidth="2" />)}
    </svg>
  );
}
