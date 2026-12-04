import { useEffect, useRef, useState } from 'react';
import type { PromptType, TargetSound } from '@/lib/types';
import { resolveModelAudio, type ModelSource } from '@/voice/voice';
import { playVoice } from '@/voice/narrator';
import { unlockAudio } from '@/lib/audio';
import { Button } from './ui';

// Plays the example for this target: a parent/clinician recording first, else
// the avatar's generated voice (unless the parent rejected it). Never browser TTS.
export function ModelPlayback({
  sound,
  promptType,
  wordId,
  sentenceId,
  theme = 'arena',
  autoPlay = false,
}: {
  sound: TargetSound;
  promptType: PromptType;
  wordId?: string;
  sentenceId?: string;
  theme?: 'arena' | 'garden';
  autoPlay?: boolean; // say it once on entry
}) {
  const [src, setSrc] = useState<ModelSource | null>(null);
  const srcRef = useRef<ModelSource | null>(null);

  useEffect(() => {
    let active = true;
    void resolveModelAudio(sound, promptType, wordId, sentenceId).then((s) => {
      if (!active) {
        if (s.kind !== 'none') s.revoke();
        return;
      }
      srcRef.current = s;
      setSrc(s);
      if (autoPlay && s.kind !== 'none') void playVoice(s.url);
    });
    return () => {
      active = false;
      const s = srcRef.current;
      if (s && s.kind !== 'none') s.revoke();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sound, promptType, wordId, sentenceId]);

  if (!src) return null;

  if (src.kind === 'none') {
    return (
      <p
        data-testid="model-audio-missing"
        className="rounded-2xl border border-dashed border-current/30 px-4 py-2 text-center text-sm opacity-70"
      >
        עוד לא הוקלטה דוגמה
      </p>
    );
  }

  return (
    <div className="flex flex-col items-center gap-2" data-testid="model-audio-present" data-source={src.kind}>
      <Button
        variant={theme}
        onClick={() => {
          unlockAudio();
          void playVoice(src.url);
        }}
      >
        🔊 האזנה לדוגמה
      </Button>
    </div>
  );
}
