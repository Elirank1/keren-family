import { useEffect, useRef, useState } from 'react';
import { unlockAudio } from '@/lib/audio';
import { approvalKey, clipUrl, getVoiceApprovals, getVoiceClip, setVoiceApproval, voiceRequiresApproval, type VoiceApproval, type VoiceClip } from './voice';
import { playVoice, stopVoice } from './narrator';

// The parent approves generated pronunciation clips right where they are
// needed, in the practice screen. The safety rule is unchanged: listen first,
// then approve or reject; only an approved clip is ever used as a model.
// Several words on one screen are approved together: listen to all of them in
// a row, then one tap. If one sounds wrong, go word by word.
// Approvals are stored on this device.
export function InlineApproval({
  keys,
  theme,
  onDecided,
  onPlaying,
  onComplete,
}: {
  keys: string[]; // voice keys, e.g. word:ts_tzav, in the order they will be used
  theme: 'arena' | 'garden';
  onDecided?: (key: string, decision: VoiceApproval) => void;
  onPlaying?: (key: string | null) => void; // which clip is sounding (to highlight it)
  onComplete?: () => void; // nothing left to decide
}) {
  const [pending, setPending] = useState<VoiceClip[] | null>(null);
  const [strict, setStrict] = useState<boolean | null>(null);
  const [playable, setPlayable] = useState<VoiceClip[]>([]); // default mode: clips that may be rejected
  const [open, setOpen] = useState(false);
  const [played, setPlayed] = useState(false);
  const [listening, setListening] = useState(false);
  const [single, setSingle] = useState(false);
  const [round, setRound] = useState(0);
  const playToken = useRef(0);
  const decided = useRef(false);
  const sig = keys.join('|');

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [approvals, req] = await Promise.all([getVoiceApprovals(), voiceRequiresApproval()]);
      const list: VoiceClip[] = [];
      const live: VoiceClip[] = [];
      for (const k of sig.split('|')) {
        const clip = k ? await getVoiceClip(k) : undefined;
        if (!clip || list.some((c) => c.key === clip.key) || live.some((c) => c.key === clip.key)) continue;
        const d = approvals[approvalKey(clip)];
        if (!d) list.push(clip);
        if (d !== 'rejected') live.push(clip);
      }
      if (!alive) return;
      setStrict(req);
      setPlayable(live);
      setPending(list);
      setPlayed(false);
      if (list.length === 0 && decided.current) onComplete?.();
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, round]);

  useEffect(
    () => () => {
      playToken.current++;
    },
    [],
  );

  const arena = theme === 'arena';
  if (strict === false) {
    // Default mode: voices already play; the parent can reject one that sounds wrong.
    if (playable.length === 0) return null;
    const rejectOne = async (clip: VoiceClip) => {
      stopVoice();
      await setVoiceApproval(approvalKey(clip), 'rejected');
      onDecided?.(clip.key, 'rejected');
      setRound((r) => r + 1);
    };
    return (
      <div dir="rtl" data-testid="voice-report" className="flex w-full max-w-md flex-col items-center gap-1.5">
        {!open ? (
          <button
            onClick={() => setOpen(true)}
            data-testid="voice-report-open"
            className={`rounded-full px-3 py-1 text-xs font-bold ${arena ? 'text-slate-400' : 'text-slate-500'}`}
          >
            👂 להורה: קול לא נשמע נכון?
          </button>
        ) : (
          <div
            className={`flex w-full flex-col gap-1.5 rounded-2xl px-3 py-2 text-sm ${
              arena ? 'bg-white/10 ring-1 ring-white/15' : 'bg-white shadow-sm ring-1 ring-slate-200'
            }`}
          >
            <p className="font-bold">איזה קול לא מדויק? הוא לא ישמש יותר כדוגמה במכשיר הזה.</p>
            <div className="flex flex-wrap gap-1.5">
              {playable.map((c) => (
                <span key={c.key} className={`flex items-center gap-1 rounded-xl px-2 py-1 ${arena ? 'bg-white/10' : 'bg-slate-100'}`}>
                  <button onClick={() => { unlockAudio(); void playVoice(clipUrl(c)); }} aria-label={`השמעה: ${c.text}`} className="px-1">
                    ▶️
                  </button>
                  <span className="font-black">{c.text}</span>
                  <button
                    onClick={() => void rejectOne(c)}
                    data-testid={`voice-report-reject-${c.key}`}
                    aria-label={`לא מדויק: ${c.text}`}
                    className="rounded-lg bg-rose-100 px-2 py-0.5 font-black text-rose-700"
                  >
                    ✗
                  </button>
                </span>
              ))}
            </div>
            <button onClick={() => setOpen(false)} className="self-start text-xs font-bold opacity-70">
              סגירה
            </button>
          </div>
        )}
      </div>
    );
  }
  if (!pending || pending.length === 0) return null;
  const batch = !single && pending.length > 1;
  const shown = batch ? pending : pending.slice(0, 1);

  const listen = async () => {
    unlockAudio();
    const my = ++playToken.current;
    setListening(true);
    for (const clip of shown) {
      if (playToken.current !== my) return;
      onPlaying?.(clip.key);
      const p = await playVoice(clipUrl(clip));
      if (p) await p.done;
      await new Promise((r) => setTimeout(r, 250));
    }
    if (playToken.current !== my) return;
    onPlaying?.(null);
    setListening(false);
    setPlayed(true);
  };

  const decide = async (d: VoiceApproval) => {
    playToken.current++;
    stopVoice();
    onPlaying?.(null);
    setListening(false);
    decided.current = true;
    for (const clip of shown) {
      await setVoiceApproval(approvalKey(clip), d);
      onDecided?.(clip.key, d);
    }
    setRound((r) => r + 1);
  };

  const names = shown.map((c) => `„${c.text}”`).join(', ');

  return (
    <div
      dir="rtl"
      data-testid="inline-approval"
      data-key={shown[0].key}
      data-count={shown.length}
      className={`flex w-full max-w-md flex-col gap-1.5 rounded-2xl px-3 py-2 text-sm ${
        arena ? 'bg-amber-400/15 text-amber-50 ring-1 ring-amber-300/40' : 'bg-amber-50 text-amber-900 ring-1 ring-amber-200'
      }`}
    >
      <p className="font-bold">
        👂 להורה: {batch ? `לאשר את הקולות של ${names}?` : `לאשר את הקול של ${names}?`}{' '}
        <span className="font-normal opacity-70">(פעם אחת במכשיר הזה)</span>
      </p>
      <div className="flex gap-2">
        <button
          onClick={() => void listen()}
          disabled={listening}
          data-testid="inline-approval-play"
          className={`whitespace-nowrap rounded-xl px-3 py-1.5 font-black disabled:opacity-60 ${arena ? 'bg-white/15' : 'bg-white shadow-sm'}`}
        >
          {listening ? '🔊 …' : batch ? '▶️ הקשבה לכולן' : '▶️ הקשבה'}
        </button>
        <button
          disabled={!played}
          onClick={() => void decide('approved')}
          data-testid="inline-approval-approve"
          className="flex-1 rounded-xl bg-emerald-600 px-3 py-1.5 font-black text-white disabled:opacity-40"
        >
          {batch ? '✓ כולן נכונות' : '✓ נשמע נכון'}
        </button>
        {batch ? (
          <button
            disabled={!played}
            onClick={() => {
              setSingle(true);
              setPlayed(false);
            }}
            data-testid="inline-approval-some-wrong"
            className={`whitespace-nowrap rounded-xl px-3 py-1.5 font-black disabled:opacity-40 ${arena ? 'bg-rose-500/30 text-rose-50' : 'bg-rose-100 text-rose-800'}`}
          >
            ✗ משהו לא מדויק
          </button>
        ) : (
          <button
            disabled={!played}
            onClick={() => void decide('rejected')}
            data-testid="inline-approval-reject"
            className={`whitespace-nowrap rounded-xl px-3 py-1.5 font-black disabled:opacity-40 ${arena ? 'bg-rose-500/30 text-rose-50' : 'bg-rose-100 text-rose-800'}`}
          >
            ✗ לא מדויק
          </button>
        )}
      </div>
    </div>
  );
}
