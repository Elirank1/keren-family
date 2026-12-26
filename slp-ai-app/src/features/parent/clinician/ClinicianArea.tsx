import type React from 'react';
import { useState } from 'react';
import { PinSettings } from '../PinSettings';
import { Link, useNavigate } from 'react-router-dom';
import { repo, makeDefaultClinicalTarget } from '@/db/repo';
import { useAsync } from '@/lib/useAsync';
import { nowIso } from '@/lib/ids';
import { Button, Spinner } from '@/components/ui';
import { SoundBadge } from '@/components/SoundBadge';
import type {
  ChildId,
  ClinicalTargetProfile,
  ClinicianSoundConfig,
  ContrastItem,
  ContrastKind,
  InterventionMode,
  PerceptionStatus,
  PracticeLevel,
  Stimulability,
  SuspectedErrorType,
  TargetSound,
  WeeklyFocus,
  WordPosition,
} from '@/lib/types';

const SOUNDS: TargetSound[] = ['s', 'sh', 'ts', 'ch'];
const POSITIONS: WordPosition[] = ['initial', 'medial', 'final'];
const POSITION_LABEL: Record<WordPosition, string> = {
  initial: 'תחילית',
  medial: 'אמצעית',
  final: 'סופית',
};

const MODE_LABEL: Record<InterventionMode, string> = {
  unset: 'לא נבחר (תרגול ניטרלי)',
  motor_articulation: 'מוטורי-ארטיקולטורי',
  speech_perception: 'תפיסה שמיעתית',
  minimal_pairs: 'זוגות מינימליים',
  cycles: 'Cycles (מחזורים)',
  integrated: 'משולב',
  custom: 'מותאם אישית',
};
const ERROR_LABEL: Record<SuspectedErrorType, string> = {
  unset: 'לא נבחר',
  distortion: 'עיוות (distortion)',
  substitution: 'החלפה (substitution)',
  omission: 'השמטה (omission)',
  phoneme_collapse: 'קריסת פונמות',
  inconsistent: 'לא עקבי',
  mixed: 'מעורב',
};
const STIM_LABEL: Record<Stimulability, string> = {
  not_checked: 'לא נבדק',
  independent: 'עצמאי',
  after_model: 'אחרי דוגמה',
  not_currently_stimulable: 'לא ניתן לעורר כרגע',
};
const PERCEPTION_LABEL: Record<PerceptionStatus, string> = {
  not_checked: 'לא נבדק',
  discriminates: 'מבחין',
  inconsistent: 'לא עקבי',
  does_not_discriminate: 'לא מבחין',
};
const LEVEL_LABEL: Record<PracticeLevel, string> = {
  unset: 'לא נבחר',
  listening: 'האזנה',
  isolated_sound: 'צליל בודד',
  syllable: 'הברה',
  word: 'מילה',
  phrase: 'צירוף',
  sentence: 'משפט',
  conversation: 'שיחה',
};
const CONTRAST_KIND_LABEL: Record<ContrastKind, string> = {
  true_minimal_pair: 'זוג מינימלי אמיתי',
  near_minimal_pair: 'כמעט-מינימלי (לא זוג אמיתי)',
  listening_contrast: 'ניגוד להאזנה (לא זוג)',
  nonword_contrast: 'ניגוד עם מילת-תפל (לא זוג)',
};
const MODES: InterventionMode[] = [
  'unset',
  'motor_articulation',
  'speech_perception',
  'minimal_pairs',
  'cycles',
  'integrated',
  'custom',
];
const ERROR_TYPES: SuspectedErrorType[] = [
  'unset',
  'distortion',
  'substitution',
  'omission',
  'phoneme_collapse',
  'inconsistent',
  'mixed',
];
const STIMS: Stimulability[] = ['not_checked', 'independent', 'after_model', 'not_currently_stimulable'];
const PERCEPTIONS: PerceptionStatus[] = ['not_checked', 'discriminates', 'inconsistent', 'does_not_discriminate'];
const LEVELS: PracticeLevel[] = ['unset', 'listening', 'isolated_sound', 'syllable', 'word', 'phrase', 'sentence', 'conversation'];

const SOUND_HE: Record<TargetSound, string> = { s: 'ס', sh: 'ש', ts: 'צ', ch: 'צ׳' };
const FIELD =
  'w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-base text-slate-900 transition focus:border-teal-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-200';
const CHECK = 'h-5 w-5 shrink-0 accent-teal-700';

function Field({ label, hint, children, className = '' }: { label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      <span className="text-sm font-bold text-slate-700">{label}</span>
      {children}
      {hint && <span className="text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

function Group({ icon, title, children }: { icon: string; title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-slate-50/70 p-4 ring-1 ring-slate-100">
      <h4 className="flex items-center gap-2 text-sm font-black text-teal-800">
        <span aria-hidden="true">{icon}</span>
        {title}
      </h4>
      {children}
    </div>
  );
}

function SaveRow({ onSave, testid, label, saved, extra }: { onSave: () => void; testid: string; label: string; saved: boolean; extra?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
      <Button variant="primary" onClick={onSave} data-testid={testid} className="!bg-teal-700 hover:!bg-teal-800">
        {label}
      </Button>
      {saved && (
        <span className="reward-pop rounded-full bg-emerald-100 px-3 py-1 text-sm font-bold text-emerald-700" role="status">
          ✓ נשמר
        </span>
      )}
      {extra}
    </div>
  );
}

function PositionToggles({ value, onToggle, testid }: { value: WordPosition[]; onToggle: (p: WordPosition) => void; testid: string }) {
  return (
    <div className="flex gap-2">
      {POSITIONS.map((p) => {
        const on = value.includes(p);
        return (
          <button
            key={p}
            type="button"
            onClick={() => onToggle(p)}
            data-testid={`${testid}-${p}`}
            aria-pressed={on}
            className={`flex-1 rounded-xl px-3 py-2.5 text-sm font-bold transition active:scale-95 ${
              on ? 'bg-teal-700 text-white shadow-sm' : 'bg-white text-slate-600 ring-1 ring-slate-200'
            }`}
          >
            {on ? '✓ ' : ''}
            {POSITION_LABEL[p]}
          </button>
        );
      })}
    </div>
  );
}

export default function ClinicianArea() {
  const navigate = useNavigate();
  const [childId, setChildId] = useState<ChildId>('lavi');
  const [sound, setSound] = useState<TargetSound>('s');

  const { data, loading, reload } = useAsync(
    async () => {
      const [config, focus, target, contrasts, configs] = await Promise.all([
        repo.getClinicianConfig(childId, sound),
        repo.getWeeklyFocus(childId),
        repo.getClinicalTarget(childId, sound),
        repo.getContrastItems(sound),
        repo.getClinicianConfigs(childId),
      ]);
      return { config, focus, target, contrasts, enabled: new Set(configs.filter((c) => c.enabled).map((c) => c.sound)) };
    },
    [childId, sound],
  );
  const name = childId === 'lavi' ? 'לביא' : 'ניב';

  return (
    <main dir="rtl" className="mx-auto flex min-h-screen max-w-2xl flex-col gap-5 bg-slate-100 px-5 py-6 text-slate-900">
      <div className="flex items-center justify-between">
        <button onClick={() => navigate('/')} className="w-fit text-base font-bold text-slate-600" data-testid="clinician-home">
          → לבית
        </button>
        <button onClick={() => navigate('/clinician/calibration')} className="rounded-full bg-white px-3 py-1.5 text-sm font-bold text-teal-700 shadow-sm" data-testid="clinician-calibration">
          👂 דוגמאות לכיול אוזן ההורה
        </button>
      </div>

      <header className="relative overflow-hidden rounded-3xl bg-gradient-to-l from-teal-700 to-emerald-600 p-5 text-white shadow-md">
        <div className="pointer-events-none absolute -left-10 -top-10 h-40 w-40 rounded-full bg-white/10" aria-hidden="true" />
        <div className="flex items-center gap-2">
          <span className="text-3xl" aria-hidden="true">🩺</span>
          <h1 className="text-2xl font-black">אזור קלינאי.ת / מטפל.ת</h1>
        </div>
        <p className="mt-1 text-sm text-teal-50">
          לקלינאית התקשורת המטפלת — או להורה בהנחייתה. כאן נקבעת תכנית התרגול הביתי
          בין הפגישות. הערכים זמניים עד אישור, והשלב לעולם אינו מתקדם אוטומטית.
        </p>
        {/* child selector */}
        <div className="mt-4 flex rounded-2xl bg-white/15 p-1">
          {(['lavi', 'niv'] as ChildId[]).map((c) => (
            <button
              key={c}
              onClick={() => setChildId(c)}
              data-testid={`clinician-child-${c}`}
              aria-pressed={c === childId}
              className={`flex-1 rounded-xl px-4 py-2 font-black transition ${c === childId ? 'bg-white text-teal-800 shadow' : 'text-white/90'}`}
            >
              {c === 'lavi' ? '🦁 לביא' : '🐢 ניב'}
            </button>
          ))}
        </div>
      </header>

      {loading || !data ? (
        <Spinner />
      ) : (
        <>
          <Link
            to={`/clinician/report/${childId}`}
            data-testid="clinician-report-link"
            className="group flex items-center gap-4 rounded-3xl bg-gradient-to-l from-indigo-600 to-sky-600 p-5 text-white shadow-lg shadow-indigo-500/20 transition active:scale-[0.99]"
          >
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/15 text-3xl" aria-hidden="true">📊</span>
            <span className="flex-1">
              <span className="block text-lg font-black">דוח התקדמות — {name}</span>
              <span className="block text-sm text-indigo-100">הפקה עצמאית עם n, מגמה, בדיקות, הצעת רמה, הדפסה</span>
            </span>
            <span className="text-2xl transition group-hover:-translate-x-1" aria-hidden="true">←</span>
          </Link>

          <ReviewLink />

          <WeeklyFocusCard key={`focus-${childId}`} childId={childId} focus={data.focus} onSaved={reload} />

          {/* per-sound clinical plan */}
          <section className="flex flex-col gap-3">
            <div className="sticky top-0 z-10 -mx-5 flex flex-col gap-2 bg-slate-100/90 px-5 py-2 backdrop-blur">
              <h2 className="font-black">תכנית לפי צליל — {name}</h2>
              <div className="flex gap-2">
                {SOUNDS.map((s) => (
                  <button
                    key={s}
                    onClick={() => setSound(s)}
                    data-testid={`clinician-sound-${s}`}
                    aria-pressed={s === sound}
                    className={`relative flex flex-1 items-center justify-center rounded-2xl py-2 transition ${
                      s === sound ? 'bg-teal-700 shadow-md ring-2 ring-teal-300' : 'bg-white ring-1 ring-slate-200'
                    }`}
                  >
                    <SoundBadge sound={s} size="sm" />
                    <span
                      className={`absolute -top-1 left-1 h-2.5 w-2.5 rounded-full ring-2 ring-white ${data.enabled.has(s) ? 'bg-emerald-500' : 'bg-slate-300'}`}
                      title={data.enabled.has(s) ? 'פעיל בתרגול' : 'לא פעיל'}
                      aria-hidden="true"
                    />
                  </button>
                ))}
              </div>
            </div>
            <ClinicalTargetCard
              key={`target-${childId}-${sound}`}
              childId={childId}
              sound={sound}
              target={data.target}
              config={data.config}
              onSaved={reload}
            />
            {data.config ? (
              <ConfigForm key={`${childId}-${sound}`} config={data.config} onSaved={reload} />
            ) : (
              <p className="text-slate-600">אין הגדרה לצירוף הזה.</p>
            )}
            <ContrastLibraryCard key={`contrast-${sound}`} sound={sound} items={data.contrasts} />
          </section>

          <PinSettings />
        </>
      )}
    </main>
  );
}

function WeeklyFocusCard({
  childId,
  focus,
  onSaved,
}: {
  childId: ChildId;
  focus: WeeklyFocus | undefined;
  onSaved: () => void;
}) {
  const [sound, setSound] = useState<TargetSound | ''>(focus?.sound ?? '');
  const [position, setPosition] = useState<WordPosition | ''>(focus?.position ?? '');
  const [note, setNote] = useState(focus?.note ?? '');
  const [saved, setSaved] = useState(false);

  const save = async () => {
    await repo.setWeeklyFocus(childId, {
      sound: sound || undefined,
      position: position || undefined,
      note,
      updatedAt: nowIso(),
    });
    setSaved(true);
    onSaved();
  };

  return (
    <section className="flex flex-col gap-4 rounded-3xl bg-white p-5 shadow-sm" data-testid="weekly-focus">
      <div>
        <h2 className="text-lg font-black">🎯 מיקוד השבוע</h2>
        <p className="text-sm text-slate-600">מה הקלינאית ביקשה לתרגל השבוע. מוצג להורה כתזכורת.</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="צליל">
          <select
            value={sound}
            data-testid="focus-sound"
            onChange={(e) => { setSound(e.target.value as TargetSound | ''); setSaved(false); }}
            className={FIELD}
          >
            <option value="">— ללא —</option>
            {SOUNDS.map((s) => <option key={s} value={s}>{SOUND_HE[s]}</option>)}
          </select>
        </Field>
        <Field label="מיקום במילה">
          <select
            value={position}
            data-testid="focus-position"
            onChange={(e) => { setPosition(e.target.value as WordPosition | ''); setSaved(false); }}
            className={FIELD}
          >
            <option value="">— ללא —</option>
            {POSITIONS.map((p) => <option key={p} value={p}>{POSITION_LABEL[p]}</option>)}
          </select>
        </Field>
      </div>
      <Field label="הנחיית הקלינאית להשבוע">
        <textarea
          value={note}
          data-testid="focus-note"
          onChange={(e) => { setNote(e.target.value); setSaved(false); }}
          rows={2}
          placeholder="לדוגמה: להתמקד ב-ס בתחילת מילה, רמז ויזואלי של נחש."
          className={FIELD}
        />
      </Field>
      <SaveRow
        onSave={save}
        testid="focus-save"
        label="שמירת מיקוד"
        saved={saved}
        extra={focus?.updatedAt ? <span className="text-xs text-slate-500">עודכן: {new Date(focus.updatedAt).toLocaleDateString('he-IL')}</span> : null}
      />
    </section>
  );
}

function ClinicalTargetCard({
  childId,
  sound,
  target,
  config,
  onSaved,
}: {
  childId: ChildId;
  sound: TargetSound;
  target: ClinicalTargetProfile | undefined;
  config: ClinicianSoundConfig | undefined;
  onSaved: () => void;
}) {
  // One practice level: the plan's level when set, else the stage practice runs at now.
  const [draft, setDraft] = useState<ClinicalTargetProfile>(() => {
    const t = target ?? makeDefaultClinicalTarget(childId, sound);
    return t.currentPracticeLevel === 'unset' && config ? { ...t, currentPracticeLevel: config.currentStage } : t;
  });
  const [saved, setSaved] = useState(false);

  const update = <K extends keyof ClinicalTargetProfile>(key: K, value: ClinicalTargetProfile[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setSaved(false);
  };
  const togglePosition = (pos: WordPosition) => {
    setDraft((d) => ({
      ...d,
      targetWordPositions: d.targetWordPositions.includes(pos)
        ? d.targetWordPositions.filter((p) => p !== pos)
        : [...d.targetWordPositions, pos],
    }));
    setSaved(false);
  };
  const save = async () => {
    await repo.setClinicalTarget(draft);
    setSaved(true);
    onSaved();
  };

  const needsContrast = draft.interventionMode === 'minimal_pairs' || draft.interventionMode === 'integrated';
  const isCycles = draft.interventionMode === 'cycles';
  const pos = draft.targetWordPositions;

  return (
    <section data-testid="clinical-target-card" className="flex flex-col gap-4 rounded-3xl bg-white p-5 shadow-sm ring-2 ring-teal-100">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-black">תכנית התערבות — {SOUND_HE[sound]}</h3>
          <p className="text-sm text-slate-600">האפליקציה לא בוחרת שיטה ולא מסיקה ערכים. עד שתבחרי מצב, התרגול נשאר ניטרלי.</p>
        </div>
        <span
          className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${draft.clinicianApproved ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}
        >
          {draft.clinicianApproved ? '✓ מאושר' : 'טיוטה'}
        </span>
      </div>

      <Group icon="🔎" title="תמונה קלינית">
        <Field label="אופי השגיאה המשוער">
          <select value={draft.suspectedErrorType} data-testid="target-error" onChange={(e) => update('suspectedErrorType', e.target.value as SuspectedErrorType)} className={FIELD}>
            {ERROR_TYPES.map((t) => <option key={t} value={t}>{ERROR_LABEL[t]}</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="מה הילד הפיק">
            <input value={draft.childProduction ?? ''} data-testid="target-production" onChange={(e) => update('childProduction', e.target.value)} placeholder="למשל: שוס" className={FIELD} />
          </Field>
          <Field label="המטרה">
            <input value={draft.intendedTarget ?? ''} data-testid="target-intended" onChange={(e) => update('intendedTarget', e.target.value)} placeholder="למשל: סוס" className={FIELD} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="יכולת עירור">
            <select value={draft.stimulability} data-testid="target-stimulability" onChange={(e) => update('stimulability', e.target.value as Stimulability)} className={FIELD}>
              {STIMS.map((s) => <option key={s} value={s}>{STIM_LABEL[s]}</option>)}
            </select>
          </Field>
          <Field label="תפיסה שמיעתית">
            <select value={draft.perceptionStatus} data-testid="target-perception" onChange={(e) => update('perceptionStatus', e.target.value as PerceptionStatus)} className={FIELD}>
              {PERCEPTIONS.map((p) => <option key={p} value={p}>{PERCEPTION_LABEL[p]}</option>)}
            </select>
          </Field>
        </div>
      </Group>

      <Group icon="🧭" title="גישה">
        <Field label="מצב התערבות">
          <select value={draft.interventionMode} data-testid="target-mode" onChange={(e) => update('interventionMode', e.target.value as InterventionMode)} className={FIELD}>
            {MODES.map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}
          </select>
        </Field>
        {(needsContrast || isCycles) && (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800" role="status" data-testid="target-gate-note">
            {needsContrast
              ? 'מצב זה ישתמש בפריטי ניגוד רק לאחר שתסמני „פעיל” + „מאושר” לפריטים בספריית הניגודים. אחרת התרגול נשאר ניטרלי.'
              : 'מצב Cycles אינו מופעל לפי גיל. הקשבה ממוקדת ותרגול קצר יופיעו לפי בחירתך בלבד.'}
          </p>
        )}
      </Group>

      <Group icon="🏠" title="מה מתרגלים בבית">
        <Field
          label="רמת תרגול"
          hint={
            childId === 'lavi'
              ? 'קובעת את תוכן המשימה: צליל לבד → הברות (סָה, אַס, אָסָה) → מילים → צירופים → משפטים → שיחה (קריאת סיפור, ההורה מסמן כל מילת יעד). הדוח יכול להציע שינוי — הוא מוחל רק בלחיצה שלך.'
              : 'אצל ניב (גיל גן) מבנה המשחק קבוע: הקשבה, בחירת תמונה ואמירת מילה. הרמה נשמרת לתיעוד ולדוח.'
          }
        >
          <select value={draft.currentPracticeLevel} data-testid="target-level" onChange={(e) => update('currentPracticeLevel', e.target.value as PracticeLevel)} className={FIELD}>
            {LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}
          </select>
        </Field>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-bold text-slate-700">מיקום הצליל במילה</span>
          <PositionToggles value={pos} onToggle={togglePosition} testid="target-position" />
          <span className="text-xs text-slate-500">
            {pos.length === 0 ? 'ללא בחירה: כל המיקומים (או מיקוד השבוע, אם נקבע לצליל הזה).' : pos.length === 1 ? `ריכוז על ${POSITION_LABEL[pos[0]!]}.` : 'כמה מיקומים: תרגול מעורב, ללא ריכוז.'}
          </span>
        </div>
        <Field label={`ריכוז על המיקוד: ${Math.round(draft.weeklyFocusRatio * 100)}% מהמילים`}>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={draft.weeklyFocusRatio}
            data-testid="target-ratio"
            onChange={(e) => update('weeklyFocusRatio', Number(e.target.value))}
            className="h-11 accent-teal-700"
          />
        </Field>
        <Field label="רמז להורה — מוצג בזמן התרגול" hint="יופיע להורה תחת „💡 להורה” במסך התרגול.">
          <input value={draft.cueText} data-testid="target-cue" onChange={(e) => update('cueText', e.target.value)} placeholder={config?.verbalCue || 'למשל: חיוך גדול, שיניים כמעט נוגעות, אוויר ארוך'} className={FIELD} />
        </Field>
      </Group>

      <Field label="הערות קליניות">
        <textarea value={draft.notes} data-testid="target-notes" onChange={(e) => update('notes', e.target.value)} rows={2} className={FIELD} />
      </Field>

      <SaveRow
        onSave={save}
        testid="target-save"
        label="שמירת תכנית"
        saved={saved}
        extra={
          <label className="flex min-h-11 items-center gap-2 text-sm font-bold text-slate-700">
            <input type="checkbox" checked={draft.clinicianApproved} data-testid="target-approve" onChange={(e) => update('clinicianApproved', e.target.checked)} className={CHECK} />
            מאושר קלינאית
          </label>
        }
      />
    </section>
  );
}

function ContrastLibraryCard({
  sound,
  items,
}: {
  sound: TargetSound;
  items: ContrastItem[];
}) {
  // Local copy so each toggle is optimistic and does NOT flash a full-page
  // reload spinner (which would also unmount the control mid-interaction).
  const [rows, setRows] = useState<ContrastItem[]>(items);
  const forSound = rows.filter((i) => i.targetSound === sound);

  const toggle = async (item: ContrastItem, patch: Partial<ContrastItem>) => {
    const next = { ...item, ...patch };
    setRows((rs) => rs.map((r) => (r.id === item.id ? next : r)));
    await repo.setContrastItem(next);
  };

  return (
    <section data-testid="contrast-library" className="flex flex-col gap-3 rounded-3xl bg-white p-5 shadow-sm">
      <div>
        <h3 className="text-lg font-black">↔️ ספריית ניגודים</h3>
        <p className="text-sm text-slate-600">
          מופיע בתרגול רק במצב „זוגות מינימליים” / „משולב”, ורק לפריטים שסומנו „פעיל” + „מאושר”.
          סוג הפריט מצוין במדויק — מה שאינו זוג מינימלי אמיתי לא יוצג ככזה.
        </p>
      </div>
      {forSound.length === 0 ? (
        <p className="rounded-2xl bg-slate-50 p-3 text-sm text-slate-500">אין פריטי ניגוד לצליל זה.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {forSound.map((item) => {
            const live = item.enabled && item.clinicianApproved;
            return (
              <li
                key={item.id}
                data-testid={`contrast-item-${item.id}`}
                className={`rounded-2xl p-3 ring-1 transition ${live ? 'bg-emerald-50/60 ring-emerald-200' : 'ring-slate-200'}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xl font-black" lang="he">
                    {item.targetWithNikud ?? item.targetWord} <span className="text-slate-300">↔</span> {item.contrastWithNikud ?? item.contrastWord}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                      item.kind === 'true_minimal_pair' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {CONTRAST_KIND_LABEL[item.kind]}
                  </span>
                </div>
                {!item.clinicallyReviewed && <p className="mt-1 text-xs font-bold text-amber-700">⚠️ לא נבדק קלינית</p>}
                <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
                  {(
                    [
                      ['clinicallyReviewed', 'נבדק קלינית', `contrast-reviewed-${item.id}`],
                      ['clinicianApproved', 'מאושר', `contrast-approve-${item.id}`],
                      ['enabled', 'פעיל בתרגול', `contrast-enable-${item.id}`],
                    ] as const
                  ).map(([k, label, tid]) => (
                    <label key={k} className={`flex min-h-11 items-center gap-2 rounded-xl px-2 py-2 font-bold ring-1 ${item[k] ? 'bg-teal-50 text-teal-800 ring-teal-200' : 'bg-white text-slate-600 ring-slate-200'}`}>
                      <input type="checkbox" checked={item[k]} data-testid={tid} onChange={(e) => toggle(item, { [k]: e.target.checked })} className={CHECK} />
                      {label}
                    </label>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// Home-practice settings for this sound (the plan above sets WHAT is practised).
function ConfigForm({ config, onSaved }: { config: ClinicianSoundConfig; onSaved: () => void }) {
  const [draft, setDraft] = useState<ClinicianSoundConfig>(config);
  const [saved, setSaved] = useState(false);

  const update = <K extends keyof ClinicianSoundConfig>(key: K, value: ClinicianSoundConfig[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setSaved(false);
  };

  const save = async () => {
    // The stage follows the plan's level (set above): never write back a stale copy.
    const cur = await repo.getClinicianConfig(draft.childId, draft.sound);
    await repo.updateClinicianConfig({ ...draft, currentStage: cur?.currentStage ?? draft.currentStage });
    setSaved(true);
    onSaved();
  };
  const reps = draft.maxRepetitions || 3;

  return (
    <section data-testid="clinician-form" className="flex flex-col gap-4 rounded-3xl bg-white p-5 shadow-sm">
      <label className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-100">
        <span>
          <span className="block font-black">צליל פעיל לתרגול</span>
          <span className="block text-xs text-slate-600">כבוי = הצליל לא מוצג לילד במסך הבית</span>
        </span>
        <input type="checkbox" checked={draft.enabled} data-testid="clinician-enabled" onChange={(e) => update('enabled', e.target.checked)} className="h-7 w-7 accent-teal-700" />
      </label>

      <div className="flex items-center justify-between gap-3">
        <span>
          <span className="block text-sm font-bold text-slate-700">הפקות לכל מילה</span>
          <span className="block text-xs text-slate-500">ההקלטה + חזרות מהירות שההורה מדרג</span>
        </span>
        <div className="flex items-center gap-1 rounded-2xl bg-slate-50 p-1 ring-1 ring-slate-200" data-testid="clinician-reps">
          <button type="button" onClick={() => update('maxRepetitions', Math.max(1, reps - 1))} className="grid h-11 w-11 place-items-center rounded-xl bg-white text-xl font-black shadow-sm" aria-label="פחות">−</button>
          <span className="w-8 text-center text-lg font-black" dir="ltr">{reps}</span>
          <button type="button" onClick={() => update('maxRepetitions', Math.min(8, reps + 1))} className="grid h-11 w-11 place-items-center rounded-xl bg-white text-xl font-black shadow-sm" aria-label="יותר">+</button>
        </div>
      </div>

      <Field label="מילים להימנע מהן" hint="מופרדות בפסיק. למשל מילים שהילד מתוסכל מהן כרגע.">
        <input
          value={draft.avoidWords.join(', ')}
          data-testid="clinician-avoid"
          onChange={(e) => update('avoidWords', e.target.value.split(',').map((s) => s.trim()).filter(Boolean))}
          className={FIELD}
        />
      </Field>
      <Field label="הערות להורה">
        <textarea value={draft.notes} onChange={(e) => update('notes', e.target.value)} rows={2} className={FIELD} />
      </Field>

      <SaveRow
        onSave={save}
        testid="clinician-save"
        label="שמירה"
        saved={saved}
        extra={
          <label className="flex min-h-11 items-center gap-2 text-sm font-bold text-slate-700">
            <input type="checkbox" checked={draft.clinicianApproved} onChange={(e) => update('clinicianApproved', e.target.checked)} className={CHECK} />
            מאושר קלינאית
          </label>
        }
      />
    </section>
  );
}

// Entry to the content review queue, with how much is still waiting.
function ReviewLink() {
  const { data } = useAsync(async () => {
    const [s, w, m] = await Promise.all([repo.getAllSentences(), repo.getWords(), repo.getModelAudioList()]);
    const all = [...s, ...w, ...m];
    return { pending: all.filter((x) => !x.clinicianApproved).length, total: all.length };
  }, []);
  if (!data) return null;
  const done = data.pending === 0;
  return (
    <Link
      to="/clinician/review"
      data-testid="clinician-review-link"
      className={`group flex items-center gap-4 rounded-3xl p-4 shadow-sm ring-1 transition active:scale-[0.99] ${
        done ? 'bg-white ring-emerald-200' : 'bg-amber-50 ring-amber-200'
      }`}
    >
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white text-2xl shadow-sm" aria-hidden="true">
        {done ? '✅' : '📝'}
      </span>
      <span className="flex-1">
        <span className="block font-black">אישור תוכן</span>
        <span className={`block text-sm font-bold ${done ? 'text-emerald-800' : 'text-amber-900'}`}>
          {done ? 'כל התוכן אושר' : `${data.pending} פריטים מחכים לעין שלך (משפטים, מילים, הקלטות)`}
        </span>
      </span>
      <span className="text-2xl text-slate-600 transition group-hover:-translate-x-1" aria-hidden="true">←</span>
    </Link>
  );
}
