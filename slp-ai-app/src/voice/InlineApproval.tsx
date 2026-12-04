import { useEffect, useState } from 'react';
import { unlockAudio } from '@/lib/audio';
import { approvalKey, clipUrl, getVoiceApprovals, getVoiceClip, setVoiceApproval, type VoiceApproval, type VoiceClip } from './voice';
import { playVoice } from './narrator';

// The parent approves a generated pronunciation clip right where it is needed,
// in the practice screen, instead of hunting for it in the parent area. The
// safety rule is unchanged: listen first, then approve or reject; only an
// approved clip is ever used as a model. Approvals are stored on this device.
export function InlineApproval({
  keys,
  theme,
  onDecided,
}: {
  keys: string[]; // voice keys, e.g. word:ts_tsav, in the order they will be used
  theme: 'arena' | 'garden';
  onDecided: (key: string, decision: VoiceApproval) => void;
}) {
  const [pending, setPending] = useState<VoiceClip | null>(null);
  const [played, setPlayed] = useState(false);
  const [round, setRound] = useState(0);
  const sig = keys.join('|');

  useEffect(() => {
    let alive = true;
    void (async () => {
      const approvals = await getVoiceApprovals();
      for (const k of sig.split('|')) {
        const clip = k ? await getVoiceClip(k) : undefined;
        if (clip && !approvals[approvalKey(clip)]) {
          if (alive) {
            setPending(clip);
            setPlayed(false);
          }
          return;
        }
      }
      if (alive) setPending(null);
    })();
    return () => {
      alive = false;
    };
  }, [sig, round]);

  if (!pending) return null;
  const arena = theme === 'arena';

  const decide = async (d: VoiceApproval) => {
    await setVoiceApproval(approvalKey(pending), d);
    onDecided(pending.key, d);
    setRound((r) => r + 1);
  };

  return (
    <div
      dir="rtl"
      data-testid="inline-approval"
      data-key={pending.key}
      className={`flex w-full max-w-md flex-col gap-1.5 rounded-2xl px-3 py-2 text-sm ${
        arena ? 'bg-amber-400/15 text-amber-50 ring-1 ring-amber-300/40' : 'bg-amber-50 text-amber-900 ring-1 ring-amber-200'
      }`}
    >
      <p className="font-bold">
        👂 להורה: לאשר את הקול של „{pending.text}”? (פעם אחת במכשיר הזה)
      </p>
      <div className="flex gap-2">
        <button
          onClick={() => {
            unlockAudio();
            void playVoice(clipUrl(pending));
            setPlayed(true);
          }}
          data-testid="inline-approval-play"
          className={`rounded-xl px-3 py-1.5 font-black ${arena ? 'bg-white/15' : 'bg-white shadow-sm'}`}
        >
          ▶️ הקשבה
        </button>
        <button
          disabled={!played}
          onClick={() => void decide('approved')}
          data-testid="inline-approval-approve"
          className="flex-1 rounded-xl bg-emerald-600 px-3 py-1.5 font-black text-white disabled:opacity-40"
        >
          ✓ נשמע נכון
        </button>
        <button
          disabled={!played}
          onClick={() => void decide('rejected')}
          data-testid="inline-approval-reject"
          className={`rounded-xl px-3 py-1.5 font-black disabled:opacity-40 ${arena ? 'bg-rose-500/30 text-rose-50' : 'bg-rose-100 text-rose-800'}`}
        >
          ✗ לא מדויק
        </button>
      </div>
    </div>
  );
}
