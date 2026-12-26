import { useRef, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { buildExportZip, buildProgressJson, downloadBlob } from '@/lib/export';
import {
  previewBackup,
  readBackup,
  restoreBackup,
  RestoreError,
  type BackupPreview,
  type ParsedBackup,
  type RestoreMode,
  type RestoreSummary,
} from '@/lib/restore';
import { backupAgeLabel, backupIsDue, lastBackupAgeDays, markBackupDone } from '@/lib/backupAge';
import { Button } from '@/components/ui';
import { BackLink, PageHero } from '@/components/PageHero';

function formatDate(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return 'לא ידוע';
  return new Date(t).toLocaleString('he-IL', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function summaryLine(s: RestoreSummary): string {
  const parts = [
    `${s.attempts} ניסיונות`,
    `${s.sessions} סשנים`,
    `${s.recordings} הקלטות`,
  ];
  if (s.modelAudio) parts.push(`${s.modelAudio} הקלטות דוגמה`);
  if (s.clinicianConfigs + s.clinicalTargets) parts.push(`${s.clinicianConfigs + s.clinicalTargets} הגדרות קלינאית`);
  if (s.words + s.sentences) parts.push(`${s.words + s.sentences} מילים ומשפטים`);
  if (s.calibrationClips) parts.push(`${s.calibrationClips} קטעי כיול`);
  const head = s.mode === 'merge' ? 'המיזוג הושלם. נוספו' : 'השחזור הושלם. נטענו';
  const kept = s.mode === 'merge' && s.keptLocal ? ` (${s.keptLocal} פריטים שכבר היו במכשיר נשארו כמו שהם)` : '';
  return `${head}: ${parts.join(', ')}${kept}.`;
}

export default function ExportScreen() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState<'json' | 'zip' | 'read' | 'restore' | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [ageDays, setAgeDays] = useState<number | null>(() => lastBackupAgeDays());
  const [due, setDue] = useState(() => backupIsDue());

  const fileRef = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<ParsedBackup | null>(null);
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [mode, setMode] = useState<RestoreMode>('merge');
  const [includePin, setIncludePin] = useState(false);
  const [result, setResult] = useState<RestoreSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const exportJson = async () => {
    setBusy('json');
    try {
      const data = await buildProgressJson();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      downloadBlob(blob, 'slp-ai-progress.json');
      setStatus('קובץ JSON יוצא בהצלחה.');
    } finally {
      setBusy(null);
    }
  };

  const exportZip = async () => {
    setBusy('zip');
    try {
      const blob = await buildExportZip();
      downloadBlob(blob, 'slp-ai-export.zip');
      markBackupDone();
      setAgeDays(0);
      setDue(false);
      setStatus('קובץ ZIP כולל הקלטות יוצא בהצלחה. כדאי לשמור אותו מחוץ לטלפון (מייל, Drive או iCloud).');
    } finally {
      setBusy(null);
    }
  };

  const onPickFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setParsed(null);
    setPreview(null);
    setResult(null);
    setError(null);
    setIncludePin(false);
    if (!file) return;
    setBusy('read');
    try {
      const p = await readBackup(file);
      setParsed(p);
      setPreview(previewBackup(p));
    } catch (err) {
      setError(err instanceof RestoreError ? err.message : 'לא ניתן לקרוא את הקובץ. כדאי לנסות שוב או לבחור קובץ אחר.');
    } finally {
      setBusy(null);
    }
  };

  const confirmRestore = async () => {
    if (!parsed) return;
    setBusy('restore');
    setError(null);
    try {
      const summary = await restoreBackup(parsed, { mode, includePin });
      setResult(summary);
      setParsed(null);
      setAgeDays(lastBackupAgeDays());
      setDue(backupIsDue());
      if (fileRef.current) fileRef.current.value = '';
    } catch (err) {
      console.error('restore failed', err);
      setError('השחזור נכשל ולא שונה דבר במכשיר. הנתונים הקיימים נשארו כמו שהיו.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <main dir="rtl" className="mx-auto flex min-h-screen max-w-2xl flex-col gap-5 bg-slate-100 px-5 py-6 text-slate-900">
      <BackLink onClick={() => navigate('/parent')} />
      <PageHero
        title="ייצוא וגיבוי"
        emoji="💾"
        tone="slate"
        subtitle="הכל שמור רק בדפדפן של המכשיר הזה, וזה לא גיבוי. כדאי לייצא עותק פעם בשבוע או שבועיים."
      />

      <section
        className={`flex flex-col gap-1 rounded-3xl p-5 shadow-sm ${due ? 'bg-amber-50 ring-1 ring-amber-200' : 'bg-white'}`}
        data-testid="backup-status"
      >
        <p className="font-black" data-testid="backup-age">
          {ageDays === null ? 'עדיין לא נשמר גיבוי מלא במכשיר הזה' : `גיבוי אחרון: ${backupAgeLabel(ageDays)}`}
        </p>
        {due && (
          <p className="text-sm text-amber-900" data-testid="backup-reminder">
            אם הטלפון יוחלף או שהדפדפן יימחק, כל ההקלטות וההתקדמות יאבדו. כדאי לשמור עכשיו גיבוי ZIP מלא ולשלוח אותו לעצמכם.
          </p>
        )}
      </section>

      <section className="flex flex-col gap-3 rounded-3xl bg-white p-5 shadow-sm">
        <h2 className="font-black">ייצוא מלא (ZIP)</h2>
        <p className="text-sm text-slate-600">
          זה הגיבוי: כולל manifest, progress, הגדרות קלינאית, ותיקיית recordings עם כל ההקלטות. אפשר לשחזר ממנו בהמשך העמוד.
        </p>
        <Button variant="primary" onClick={exportZip} disabled={busy !== null} data-testid="export-zip">
          {busy === 'zip' ? 'מייצא…' : '📦 ייצוא ZIP מלא'}
        </Button>
      </section>

      <section className="flex flex-col gap-3 rounded-3xl bg-white p-5 shadow-sm">
        <h2 className="font-black">ייצוא התקדמות (JSON)</h2>
        <p className="text-sm text-slate-600">
          כולל פרופילים, סשנים, ניסיונות והגדרות — ללא קבצי הקול.
        </p>
        <Button variant="secondary" onClick={exportJson} disabled={busy !== null} data-testid="export-json">
          {busy === 'json' ? 'מייצא…' : '📄 ייצוא JSON'}
        </Button>
      </section>

      {status && (
        <p role="status" data-testid="export-status" className="rounded-2xl bg-emerald-100 p-3 text-center font-bold text-emerald-800">
          {status}
        </p>
      )}

      <section className="flex flex-col gap-3 rounded-3xl bg-white p-5 shadow-sm" aria-labelledby="restore-title">
        <h2 id="restore-title" className="font-black">שחזור מגיבוי</h2>
        <p className="text-sm text-slate-600">
          בטלפון חדש, או אחרי שהדפדפן נמחק: בוחרים את קובץ ה-ZIP ששמרתם. קודם תוצג תצוגה מקדימה, ושום דבר לא נכתב לפני האישור.
        </p>
        <label className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-slate-200 px-5 py-3 text-lg font-bold text-slate-900 hover:bg-slate-300 focus-within:ring-2 focus-within:ring-indigo-500">
          <span aria-hidden="true">📂</span>
          {busy === 'read' ? 'קורא את הקובץ…' : 'בחירת קובץ גיבוי'}
          <input
            ref={fileRef}
            type="file"
            accept=".zip,application/zip,.json,application/json"
            className="sr-only"
            onChange={onPickFile}
            disabled={busy === 'restore'}
            data-testid="restore-file"
          />
        </label>

        {error && (
          <p role="alert" data-testid="restore-error" className="rounded-2xl bg-rose-100 p-3 font-bold text-rose-800">
            {error}
          </p>
        )}

        {preview && parsed && (
          <div className="flex flex-col gap-3" data-testid="restore-preview">
            <div className="rounded-2xl bg-slate-50 p-4 text-sm">
              <p className="font-bold">גיבוי מתאריך {formatDate(preview.exportedAt)}</p>
              <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-slate-700">
                <li>{preview.counts.sessions} סשנים</li>
                <li>{preview.counts.attempts} ניסיונות</li>
                <li>{preview.counts.recordings} הקלטות</li>
                <li>{preview.counts.modelAudio} הקלטות דוגמה</li>
                <li>{preview.counts.clinicianConfigs + preview.counts.clinicalTargets} הגדרות קלינאית</li>
                <li>{preview.counts.calibrationClips} קטעי כיול</li>
              </ul>
              {preview.notes.length > 0 && (
                <ul className="mt-3 list-disc space-y-1 pr-5 text-slate-600">
                  {preview.notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              )}
            </div>

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 font-bold">איך לשחזר?</legend>
              <label className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-2xl p-3 ${mode === 'merge' ? 'bg-indigo-50 ring-2 ring-indigo-400' : 'bg-slate-50'}`}>
                <input
                  type="radio"
                  name="restore-mode"
                  className="mt-1 h-5 w-5"
                  checked={mode === 'merge'}
                  onChange={() => setMode('merge')}
                  data-testid="restore-mode-merge"
                />
                <span>
                  <span className="block font-bold">מיזוג (מומלץ)</span>
                  <span className="block text-sm text-slate-600">מוסיף מה שחסר במכשיר. מה שכבר קיים כאן, או עודכן כאן מאוחר יותר, לא נדרס.</span>
                </span>
              </label>
              <label className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-2xl p-3 ${mode === 'replace' ? 'bg-rose-50 ring-2 ring-rose-400' : 'bg-slate-50'}`}>
                <input
                  type="radio"
                  name="restore-mode"
                  className="mt-1 h-5 w-5"
                  checked={mode === 'replace'}
                  onChange={() => setMode('replace')}
                  data-testid="restore-mode-replace"
                />
                <span>
                  <span className="block font-bold">החלפה</span>
                  <span className="block text-sm text-slate-600">מוחק את ההיסטוריה וההקלטות שבמכשיר וטוען במקומן את מה שבגיבוי.</span>
                </span>
              </label>
            </fieldset>

            {mode === 'replace' && (
              <p className="rounded-2xl bg-amber-100 p-3 text-sm font-bold text-amber-900" data-testid="restore-replace-warning">
                ⚠️ כל תרגול שנעשה במכשיר הזה אחרי תאריך הגיבוי יימחק. אם יש ספק, עדיף לבחור מיזוג.
              </p>
            )}

            {preview.hasPin && (
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                <input type="checkbox" className="h-5 w-5" checked={includePin} onChange={(e) => setIncludePin(e.target.checked)} data-testid="restore-pin" />
                לשחזר גם את קוד ההורים מהגיבוי
              </label>
            )}

            <Button
              variant={mode === 'replace' ? 'danger' : 'primary'}
              onClick={confirmRestore}
              disabled={busy !== null}
              data-testid="restore-confirm"
            >
              {busy === 'restore' ? 'משחזר…' : mode === 'replace' ? 'להחליף ולשחזר' : 'למזג ולשחזר'}
            </Button>
          </div>
        )}

        {result && (
          <div role="status" data-testid="restore-result" className="rounded-2xl bg-emerald-100 p-3 text-emerald-900">
            <p className="font-bold">{summaryLine(result)}</p>
            {result.notes.length > 0 && (
              <ul className="mt-2 list-disc space-y-1 pr-5 text-sm">
                {result.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
