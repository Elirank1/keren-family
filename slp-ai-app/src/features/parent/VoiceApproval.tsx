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
      <button onClick={() => navigate('/parent')} className="w-fit text-base font-bold text-slate-600">
        → חזרה לאזור הורים
      </button>
      <h1 className="text-2xl font-black">🗣️ אישור קול האווטר</h1>
      <p className="rounded-2xl bg-white p-4 text-sm leading-relaxed text-slate-600 shadow-sm">
        {(strict ?? data.strict)
          ? 'מצב זהיר: האווטר משתמש בקליפ כדוגמה רק אחרי שהקשבתם ואישרתם.'
          : 'הקולות מושמעים כברירת מחדל. קליפ שתסמנו "לא מדויק" (כאן או במסך התרגול) לא ישמש יותר כדוגמה.'}{' '}
        קליפים שנכשלו בבדיקת התדרים לא נכללים בכלל. הקלטה שלכם או של הקלינאית תמיד קודמת לקול הסינתטי.
      </p>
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
          <p className="mt-1 text-sm text-slate-500">
            עד שייווצרו, האווטר מדגים בתנועות פה בלבד או משתמש בהקלטות הדוגמה שלכם.
          </p>
        </section>
      ) : (
        <>
          <p className="text-sm text-slate-500" data-testid="voice-approved-count">
            אושרו {approvedCount} קליפים
          </p>
          <div className="flex gap-2" role="tablist">
            {SOUNDS.map((s) => (
              <button
                key={s}
                role="tab"
                aria-selected={s === sound}
                onClick={() => setSound(s)}
                className={`rounded-2xl px-3 py-2 ${s === sound ? 'bg-indigo-600 text-white' : 'bg-white'}`}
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
                  className="flex flex-wrap items-center gap-2 rounded-2xl bg-white p-3 shadow-sm"
                >
                  <button
                    onClick={() => play(clip)}
                    className="rounded-xl bg-indigo-100 px-3 py-2 text-lg"
                    aria-label={`השמעה: ${clip.text}`}
                    data-testid="voice-play"
                  >
                    ▶️
                  </button>
                  <span className="flex-1 text-lg font-bold">{clip.text}</span>
                  <button
                    disabled={!canDecide}
                    onClick={() => void decide(akey, decision === 'approved' ? null : 'approved')}
                    className={`rounded-xl px-3 py-2 text-sm font-bold disabled:opacity-40 ${
                      decision === 'approved' ? 'bg-emerald-600 text-white' : 'bg-emerald-50 text-emerald-800'
                    }`}
                    data-testid="voice-approve"
                  >
                    ✓ נשמע נכון
                  </button>
                  <button
                    disabled={!canDecide}
                    onClick={() => void decide(akey, decision === 'rejected' ? null : 'rejected')}
                    className={`rounded-xl px-3 py-2 text-sm font-bold disabled:opacity-40 ${
                      decision === 'rejected' ? 'bg-rose-600 text-white' : 'bg-rose-50 text-rose-800'
                    }`}
                    data-testid="voice-reject"
                  >
                    ✗ לא מדויק
                  </button>
                </li>
              );
            })}
            {models.length === 0 && <li className="text-sm text-slate-400">אין קליפים לצליל הזה.</li>}
          </ul>

          {lines.length > 0 && (
            <details className="rounded-2xl bg-white p-3 shadow-sm">
              <summary className="cursor-pointer font-bold">משפטי עידוד ({lines.length}) — לא דורשים אישור</summary>
              <ul className="mt-2 flex flex-col gap-1">
                {lines.map((clip) => (
                  <li key={clip.key} className="flex items-center gap-2">
                    <button onClick={() => play(clip)} className="rounded-lg bg-slate-100 px-2 py-1" aria-label="השמעה">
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
