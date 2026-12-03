import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { ChildId, PromptType, TargetSound } from '@/lib/types';
import { isMuted } from '@/lib/media';
import { resolveModelAudio, lineUrl, type ModelSource } from '@/voice/voice';
import { AvatarFace, type AvatarMood } from './AvatarFace';
import { SOUND_CUE } from './visemes';
import { useLipSync } from './useLipSync';
import LINES from '@/voice/lines.json';
import { SecretButton } from './tongue/SoundSecret';

export type LineId = keyof typeof LINES;

export interface AvatarCoachHandle {
  model: () => Promise<void>;
  say: (lineId: LineId) => Promise<void>;
}

// The practice coach: says the target (with its mouth), then hands the turn to
// the child. It never judges — it only models, waits and cheers.
export const AvatarCoach = forwardRef<
  AvatarCoachHandle,
  {
    childId: ChildId;
    sound: TargetSound;
    promptType: PromptType;
    wordId?: string;
    sentenceId?: string;
    targetText?: string; // what the child will say (shown in the bubble)
    mood?: AvatarMood; // externally driven: listening while recording, happy after a rep
    autoModel?: boolean; // model once on mount
    compact?: boolean;
  }
>(function AvatarCoach({ childId, sound, promptType, wordId, sentenceId, targetText, mood: moodProp, autoModel = true, compact = false }, ref) {
  const lip = useLipSync(sound);
  const [source, setSource] = useState<ModelSource | null>(null);
  const [bubble, setBubble] = useState<string>('');
  const sourceRef = useRef<ModelSource | null>(null);
  const character = childId === 'lavi' ? 'lion' : 'turtle';
  const cue = SOUND_CUE[sound];

  useEffect(() => {
    let alive = true;
    void resolveModelAudio(sound, promptType, wordId, sentenceId).then((s) => {
      if (!alive) {
        if (s.kind !== 'none') s.revoke();
        return;
      }
      sourceRef.current = s;
      setSource(s);
    });
    return () => {
      alive = false;
      const s = sourceRef.current;
      if (s && s.kind !== 'none') s.revoke();
    };
  }, [sound, promptType, wordId, sentenceId]);

  const model = useCallback(async () => {
    const s = sourceRef.current;
    setBubble(targetText ? `תקשיב: ${targetText}` : cue.kid);
    if (s && s.kind !== 'none' && !isMuted()) await lip.speak(s.url);
    else await lip.demonstrate(promptType === 'isolated_sound' ? 2000 : 1400);
    await sayRef.current('your_turn');
  }, [cue.kid, lip, promptType, targetText]);

  // Guidance lines are not pronunciation models, so they play without approval.
  const say = useCallback(
    async (lineId: LineId) => {
      setBubble(LINES[lineId].text);
      const url = isMuted() ? undefined : await lineUrl(lineId);
      if (url) await lip.speak(url);
    },
    [lip],
  );
  const sayRef = useRef(say);
  sayRef.current = say;

  useImperativeHandle(ref, () => ({ model, say }), [model, say]);

  // Model automatically once the audio source is known.
  const autoDone = useRef(false);
  useEffect(() => {
    if (autoModel && source && !autoDone.current) {
      autoDone.current = true;
      void model();
    }
  }, [autoModel, source, model]);

  const mood: AvatarMood = lip.speaking ? 'speaking' : (moodProp ?? 'idle');
  const arena = childId === 'lavi';

  return (
    <div className="flex w-full flex-col items-center gap-2" data-testid="avatar-coach" data-model-source={source?.kind ?? 'loading'}>
      <div className="relative flex w-full items-end justify-center">
        {bubble && (
          <div
            className={`absolute -top-2 z-10 max-w-[80%] rounded-3xl px-4 py-2 text-center text-lg font-black shadow-lg ${
              arena ? 'bg-white text-slate-900' : 'bg-white text-emerald-800'
            } ${compact ? 'text-base' : ''}`}
            data-testid="avatar-bubble"
            aria-live="polite"
          >
            {bubble}
          </div>
        )}
        <div className={compact ? 'mt-9' : 'mt-10'}>
          <AvatarFace character={character} viseme={lip.viseme} air={lip.air} mood={mood} size={compact ? 120 : 160} />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
      <button
        onClick={() => void model()}
        disabled={lip.speaking}
        data-testid="avatar-model"
        className={`rounded-full px-4 py-1.5 text-sm font-black transition active:scale-95 disabled:opacity-50 ${
          arena ? 'bg-arena-surface text-white ring-1 ring-white/20' : 'bg-white text-emerald-700 shadow'
        }`}
      >
        👄 תראה ותשמע שוב
      </button>
      {!compact && <SecretButton childId={childId} sound={sound} variant={arena ? 'arena' : 'garden'} />}
      </div>
      {!compact && (
        <details className={`max-w-sm text-center text-sm ${arena ? 'text-slate-300' : 'text-slate-500'}`}>
          <summary className="cursor-pointer font-bold opacity-80">💡 איך עושים את הצליל?</summary>
          <p data-testid="avatar-cue" className="mt-1">{cue.cue}</p>
          {source?.kind === 'none' && (
            <p className="mt-1 text-xs opacity-70" data-testid="avatar-no-audio">
              אין עדיין קול לדוגמה: ההורה אומר/ת את המילה, והדמות מראה את הפה.
            </p>
          )}
        </details>
      )}
    </div>
  );
});
