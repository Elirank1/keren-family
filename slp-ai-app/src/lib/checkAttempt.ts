import { repo } from '@/db/repo';
import { getAudioCtx } from './audio';
import { analyzeSibilant, decodeToMono, type SoundPosition } from './sibilant';
import { examplesFor, judge, toCheck } from './childEar';
import type { AcousticCheck, ChildId, TargetSound } from './types';

// Run the app's check on a just-recorded attempt and store it with the attempt.
export async function checkAttempt(
  attemptId: string,
  blob: Blob,
  childId: ChildId,
  sound: TargetSound,
  positions?: SoundPosition[],
): Promise<AcousticCheck | null> {
  try {
    const ctx =
      getAudioCtx() ??
      (typeof OfflineAudioContext !== 'undefined' ? new OfflineAudioContext(1, 1, 48000) : null);
    if (!ctx) return null;
    const { samples, sampleRate } = await decodeToMono(blob, ctx);
    const a = analyzeSibilant(samples, sampleRate, sound, positions);
    const examples = examplesFor(await repo.getAllAttempts(), childId, sound);
    const check = toCheck(a, judge(a, sound, examples));
    await repo.setAttemptAcoustic(attemptId, check);
    return check;
  } catch {
    return null; // undecodable recording: the parent's rating still works
  }
}
