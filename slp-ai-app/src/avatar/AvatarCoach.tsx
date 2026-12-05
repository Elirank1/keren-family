import { createPortal } from 'react-dom';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { ChildId, PromptType, TargetSound } from '@/lib/types';
import { isMuted } from '@/lib/media';
import { unlockAudio } from '@/lib/audio';
import { deviceFallbackAllowed, resolveModelAudio, voiceKey, type ModelSource } from '@/voice/voice';
import { lineInfo, lineUrls, voiceIdle, stopVoice, setCaption, type LineId } from '@/voice/narrator';
import { InlineApproval } from '@/voice/InlineApproval';
import type { AvatarMood } from './AvatarFace';
import { SOUND_CUE } from './visemes';
import { useLipSync } from './useLipSync';
import { TeacherPanel } from './TeacherPanel';
import { repo } from '@/db/repo';

export type { LineId };

export interface AvatarCoachHandle {
  model: () => Promise<void>;
  say: (lineId: LineId) => Promise<void>;
}

// The practice coach: the inside-the-mouth teacher with the coach's face as an
// inset. On entry it says what to do (English, then Hebrew), models the target
// with its mouth, then hands the turn to the child. It never judges — it only
// models, waits and cheers.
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
    intro?: LineId; // what to do in this step, said before the model
    compact?: boolean;
    helpTarget?: HTMLElement | null; // where the parent-only help goes (default: under the panel)
  }
>(function AvatarCoach(
  { childId, sound, promptType, wordId, sentenceId, targetText, mood: moodProp, intro, compact = false, helpTarget },
  ref,
) {
  const lip = useLipSync(sound);
  const [source, setSource] = useState<ModelSource | null>(null);
  const [srcRound, setSrcRound] = useState(0);
  const sourceRef = useRef<ModelSource | null>(null);
  // No clip at all for this word/sentence: the device voice says it instead.
  const deviceRef = useRef(false);
  const [deviceVoice, setDeviceVoice] = useState(false);
  const modelOnResolve = useRef(false);
  const modelRef = useRef<() => Promise<void>>(async () => {});
  const seq = useRef(0); // bumps on unmount / new sequence: stale steps stop
  const cue = SOUND_CUE[sound];
  // The clinician's own wording of the cue (clinician area), shown to the parent.
  const [clinicianCue, setClinicianCue] = useState('');
  useEffect(() => {
    let alive = true;
    void repo.getClinicalTarget(childId, sound).then((t) => alive && setClinicianCue(t?.cueText?.trim() ?? ''));
    return () => {
      alive = false;
    };
  }, [childId, sound]);
  const arena = childId === 'lavi';

  useEffect(() => {
    let alive = true;
    void Promise.all([
      resolveModelAudio(sound, promptType, wordId, sentenceId),
      deviceFallbackAllowed(sound, promptType, wordId, sentenceId),
    ]).then(([s, device]) => {
      if (!alive) {
        if (s.kind !== 'none') s.revoke();
        return;
      }
      const old = sourceRef.current;
      if (old && old.kind !== 'none') old.revoke();
      sourceRef.current = s;
      deviceRef.current = s.kind === 'none' && device && !!targetText;
      setDeviceVoice(deviceRef.current);
      setSource(s);
      if (modelOnResolve.current) {
        modelOnResolve.current = false;
        void modelRef.current();
      }
    });
    return () => {
      alive = false;
    };
    // targetText follows the same ids; it is read when the source resolves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sound, promptType, wordId, sentenceId, srcRound]);

  useEffect(
    () => () => {
      seq.current++;
      const s = sourceRef.current;
      if (s && s.kind !== 'none') s.revoke();
    },
    [],
  );

  // Guidance lines are not pronunciation models, so they play without approval.
  const sayIn = useCallback(
    async (lineId: LineId, my: number, heOnly = false) => {
      const l = lineInfo(lineId);
      setCaption({ he: l.text, en: heOnly ? undefined : l.en });
      if (isMuted()) return;
      for (const url of await lineUrls(lineId, heOnly)) {
        if (seq.current !== my) return;
        await lip.speak(url);
      }
    },
    [lip],
  );

  const modelIn = useCallback(
    async (my: number) => {
      const s = sourceRef.current;
      setCaption({ he: targetText ? `תקשיב: ${targetText}` : cue.kid });
      if (s && s.kind !== 'none' && !isMuted()) await lip.speak(s.url);
      else if (deviceRef.current && targetText && !isMuted()) await lip.speakText(targetText, arena ? 1 : 0.9);
      else await lip.demonstrate(promptType === 'isolated_sound' ? 2000 : 1400);
      if (seq.current !== my) return;
      // Straight from the word to "עכשיו אתה" (Hebrew), no English in between.
      await sayIn('your_turn', my, true);
    },
    [arena, cue.kid, lip, promptType, sayIn, targetText],
  );

  const model = useCallback(async () => {
    const my = ++seq.current;
    await modelIn(my);
  }, [modelIn]);
  const say = useCallback(async (lineId: LineId) => {
    const my = ++seq.current;
    await sayIn(lineId, my);
  }, [sayIn]);

  modelRef.current = model;
  useImperativeHandle(ref, () => ({ model, say }), [model, say]);

  // On entry (once the audio source is known): wait for any narration still
  // playing, say the step's instruction, then model (or just cue the turn).
  const entryDone = useRef(false);
  useEffect(() => {
    if (!source || entryDone.current) return;
    entryDone.current = true;
    const my = ++seq.current;
    void (async () => {
      await voiceIdle();
      if (seq.current !== my) return;
      if (intro) await sayIn(intro, my);
      if (seq.current !== my) return;
      // "עכשיו אתה" is always preceded by the word itself, at every phase. Faded
      // support (consolidation) only means no re-model between repetitions.
      await modelIn(my);
    })();
  }, [intro, modelIn, sayIn, source]);

  const mood: AvatarMood = lip.speaking ? 'speaking' : (moodProp ?? 'idle');


  // Parent-only help (voice report, how the sound is made). The practice
  // screen puts it under the recorder, so the child's path stays on screen.
  const help = (
    <>
      {source && source.kind !== 'human' && (
        <InlineApproval
          keys={[voiceKey(promptType, sound, wordId, sentenceId)]}
          theme={arena ? 'arena' : 'garden'}
          onDecided={(_, d) => {
            if (d !== 'approved') {
              setSrcRound((r) => r + 1); // rejected: stop using it
              return;
            }
            // Use the newly approved clip right away.
            entryDone.current = true;
            modelOnResolve.current = true;
            setSrcRound((r) => r + 1);
          }}
        />
      )}
      {!compact && (
        <details className={`max-w-sm text-center text-sm ${arena ? 'text-slate-300' : 'text-slate-500'}`}>
          <summary className="cursor-pointer py-3 font-bold opacity-80">💡 להורה: איך עושים את הצליל?</summary>
          {clinicianCue && (
            <p data-testid="avatar-clinician-cue" className={`mt-1 rounded-xl px-3 py-1.5 font-bold ${arena ? 'bg-teal-400/15 text-teal-200' : 'bg-teal-50 text-teal-800'}`}>
              🩺 מהקלינאית: {clinicianCue}
            </p>
          )}
          <p data-testid="avatar-cue" className="mt-1">{cue.cue}</p>
          {source?.kind === 'none' && (
            <p className="mt-1 text-xs opacity-70" data-testid="avatar-no-audio">
              {deviceVoice
                ? 'אין עדיין הקלטה לזה: הקול של המכשיר אומר את המילה. הקלטה שלכם (הקלטות דוגמה) תחליף אותו.'
                : 'אין עדיין קול מאושר לדוגמה: ההורה אומר/ת את המילה, והדמות מראה את הפה.'}
            </p>
          )}
        </details>
      )}
    </>
  );

  return (
    <div className="flex w-full flex-col items-center gap-2" data-testid="avatar-coach" data-model-source={source?.kind ?? 'loading'} data-model-voice={source?.kind === 'none' ? (deviceVoice ? 'device' : 'silent') : source?.kind ?? 'loading'}>
      <TeacherPanel
        childId={childId}
        sound={sound}
        viseme={lip.viseme}
        air={lip.air}
        mood={mood}
        speaking={lip.speaking}
        compact={compact}
        showFace={false}
        onLessonStart={() => {
          seq.current++;
          lip.stop();
        }}
        action={
          <button
            onClick={() => {
              unlockAudio();
              stopVoice();
              void model();
            }}
            disabled={lip.speaking}
            data-testid="avatar-model"
            aria-label="תראה ותשמע שוב"
            title="תראה ותשמע שוב"
            className={`flex h-12 items-center gap-1 rounded-full px-3 text-sm font-black shadow-lg transition active:scale-95 disabled:opacity-50 ${
              arena ? 'bg-indigo-500 text-white ring-2 ring-cyan-300/50' : 'bg-emerald-500 text-white'
            }`}
          >
            👄 שוב
          </button>
        }
      />

      {helpTarget ? createPortal(help, helpTarget) : help}
    </div>
  );
});
