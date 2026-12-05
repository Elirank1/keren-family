import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAsync } from '@/lib/useAsync';
import { Spinner } from '@/components/ui';
import { SoundBadge } from '@/components/SoundBadge';
import {
  approvalKey,
  clipUrl,
  getVoiceApprovals,
  listVoiceClips,
  setVoiceApproval,
  type VoiceApproval as Decision,
  type VoiceClip,
  voiceRequiresApproval,
} from '@/voice/voice';
import { repo } from '@/db/repo';
import type { TargetSound } from '@/lib/types';
import { BackLink, PageHero } from '@/components/PageHero';

const SOUNDS: TargetSound[] = ['s', 'sh', 'ts', 'ch'];

// Parent listens to each generated avatar clip before the avatar may use it as
// a pronunciation model. Approval unlocks only after the clip was played once.
export default function VoiceApproval() {
  const navigate = useNavigate();
  const [sound, setSound] = useState<TargetSound>('s');
  const [played, setPlayed] = useState<Set<string>>(new Set());
  const [strict, setStrict] = useState<boolean | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const { data, reload } = useAsync(async () => {
    const [clips, approvals, strict] = await Promise.all([listVoiceClips(), getVoiceApprovals(), voiceRequiresApproval()]);
    return { clips, approvals, strict };
  }, []);

  // Spinner only on first load: a reload after a save must not unmount the screen.
  if (!data) return <Spinner />;

  const models = data.clips.filter((c) => c.kind !== 'line' && c.sound === sound);
  const lines = data.clips.filter((c) => c.kind === 'line');
  const approvedCount = data.clips.filter((c) => data.approvals[approvalKey(c)] === 'approved').length;

  const play = (clip: VoiceClip) => {
    audioRef.current?.pause();
    const a = new Audio(clipUrl(clip));
    audioRef.current = a;
    void a.play().catch(() => {});
    setPlayed((prev) => new Set(prev).add(clip.key));
  };

  const decide = async (key: string, value: Decision | null) => {
    await setVoiceApproval(key, value);
    reload();
  };

  return (
    <main dir="rtl" className="mx-auto flex min-h-screen max-w-2xl flex-col gap-5 bg-slate-100 px-5 py-6 text-slate-900">
      <BackLink onClick={() => navigate('/parent')} />
      <PageHero
        title="אישור קול האווטר"
        emoji="🗣️"
        tone="indigo"
        subtitle={
          (strict ?? data.strict)
            ? 'מצב זהיר: האווטר משתמש בקליפ כדוגמה רק אחרי שהקשבתם ואישרתם.'
            : 'הקולות מושמעים כברירת מחדל. קליפ שתסמנו "לא מדויק" (כאן או במסך התרגול) לא ישמש יותר כדוגמה.'
        }
        progress={{ done: approvedCount, total: data.clips.filter((c) => c.kind !== 'line').length, caption: 'אושרו' }}
      >
        <p className="text-xs font-bold text-white/90">
          קליפים שנכשלו בבדיקת התדרים לא נכללים בכלל. הקלטה שלכם או של הקלינאית תמיד קודמת לקול הסינתטי.
        </p>
      </PageHero>
      <label className="flex items-center gap-3 rounded-2xl bg-white p-4 text-sm font-bold shadow-sm">
        <input
          type="checkbox"
          checked={strict ?? data.strict}
          onChange={(e) => {
            const v = e.target.checked;
            setStrict(v); // optimistic: the box reacts at once
            void repo.updateSettings({ voiceRequireApproval: v }).then(reload);
          }}
          data-testid="voice-strict"
          className="h-5 w-5"
        />
        מצב זהיר: להשמיע קול סינתטי רק אחרי אישור שלי
      </label>

      {data.clips.length === 0 ? (
        <section className="rounded-3xl bg-white p-6 text-center shadow-sm" data-testid="voice-empty">
          <p className="text-4xl" aria-hidden="true">🔇</p>
          <p className="mt-2 font-bold">עדיין אין קליפים של קול האווטר.</p>
          <p className="mt-1 text-sm text-slate-600">
            עד שייווצרו, האווטר מדגים בתנועות פה בלבד או משתמש בהקלטות הדוגמה שלכם.
          </p>
        </section>
      ) : (
        <>
          <p className="sr-only" data-testid="voice-approved-count">
            אושרו {approvedCount} קליפים
          </p>
          <div className="grid grid-cols-4 gap-2" role="tablist" aria-label="בחירת צליל">
            {SOUNDS.map((s) => (
              <button
                key={s}
                role="tab"
                aria-selected={s === sound}
                onClick={() => setSound(s)}
                className={`grid min-h-12 place-items-center rounded-2xl py-1.5 shadow-sm transition ${
                  s === sound ? 'bg-indigo-700 ring-2 ring-indigo-300' : 'bg-white ring-1 ring-slate-200'
                }`}
              >
                <SoundBadge sound={s} size="sm" />
              </button>
            ))}
          </div>

          <ul className="flex flex-col gap-2">
            {models.map((clip) => {
              const akey = approvalKey(clip);
              const decision = data.approvals[akey];
              const canDecide = played.has(clip.key);
              return (
                <li
                  key={clip.key}
                  data-testid={`voice-clip-${clip.key}`}
                  data-decision={decision ?? 'pending'}
                  className={`rounded-3xl bg-white p-3 shadow-sm ring-1 ${
                    decision === 'approved' ? 'ring-emerald-200' : decision === 'rejected' ? 'ring-rose-200' : 'ring-slate-200/70'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => play(clip)}
                      className={`grid h-12 w-12 shrink-0 place-items-center rounded-full text-xl shadow-sm ring-1 transition active:scale-95 ${
                        canDecide ? 'bg-indigo-50 ring-indigo-100' : 'bg-indigo-600 text-white ring-indigo-700'
                      }`}
                      aria-label={`השמעה: ${clip.text}`}
                      data-testid="voice-play"
                    >
                      ▶️
                    </button>
                    <div className="min-w-0 flex-1">
                      <span className="block text-xl font-black leading-tight">{clip.text}</span>
                      <span className="text-xs font-bold text-slate-600">
                        {!canDecide
                          ? 'הקשיבו קודם, ואז ✓ או ✗'
                          : decision === 'approved'
                            ? 'בשימוש כדוגמה'
                            : decision === 'rejected'
                              ? 'לא בשימוש'
                              : 'נשמע נכון?'}
                      </span>
                    </div>
                    <button
                      disabled={!canDecide}
                      onClick={() => void decide(akey, decision === 'approved' ? null : 'approved')}
                      aria-pressed={decision === 'approved'}
                      aria-label="נשמע נכון"
                      title="נשמע נכון"
                      className={`grid h-12 w-12 shrink-0 place-items-center rounded-full text-lg font-black ring-1 transition active:scale-95 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 disabled:ring-slate-200 ${
                        decision === 'approved' ? 'bg-emerald-700 text-white ring-emerald-800' : 'bg-emerald-50 text-emerald-800 ring-emerald-200'
                      }`}
                      data-testid="voice-approve"
                    >
                      ✓
                    </button>
                    <button
                      disabled={!canDecide}
                      onClick={() => void decide(akey, decision === 'rejected' ? null : 'rejected')}
                      aria-pressed={decision === 'rejected'}
                      aria-label="לא מדויק"
                      title="לא מדויק"
                      className={`grid h-12 w-12 shrink-0 place-items-center rounded-full text-lg font-black ring-1 transition active:scale-95 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 disabled:ring-slate-200 ${
                        decision === 'rejected' ? 'bg-rose-700 text-white ring-rose-800' : 'bg-rose-50 text-rose-800 ring-rose-200'
                      }`}
                      data-testid="voice-reject"
                    >
                      ✗
                    </button>
                  </div>
                </li>
              );
            })}
            {models.length === 0 && <li className="text-sm text-slate-600">אין קליפים לצליל הזה.</li>}
          </ul>

          {lines.length > 0 && (
            <details className="rounded-2xl bg-white p-3 shadow-sm">
              <summary className="cursor-pointer py-2 font-bold">משפטי עידוד ({lines.length}) — לא דורשים אישור</summary>
              <ul className="mt-2 flex flex-col gap-1">
                {lines.map((clip) => (
                  <li key={clip.key} className="flex items-center gap-2">
                    <button onClick={() => play(clip)} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-slate-100" aria-label={`השמעה: ${clip.text}`}>
                      ▶️
                    </button>
                    <span>{clip.text}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </main>
  );
}
