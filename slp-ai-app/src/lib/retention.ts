import { db } from '@/db/db';
import { repo } from '@/db/repo';
import type { RecordingAttempt } from './types';

// Privacy: practice recordings are children's voices. Parents choose how long
// the audio stays on the device. Only the AUDIO is removed — the attempt row
// (rating, date, target) stays so progress history is not lost. Baseline
// snapshots are clinical reference points and are never auto-deleted.

export const RETENTION_OPTIONS: { days: number | undefined; label: string }[] = [
  { days: undefined, label: 'לשמור עד שאמחק' },
  { days: 30, label: '30 יום' },
  { days: 60, label: '60 יום' },
  { days: 90, label: '90 יום' },
];

export function expiredAttempts(
  attempts: RecordingAttempt[],
  days: number,
  now: number = Date.now(),
): RecordingAttempt[] {
  const cutoff = now - days * 86_400_000;
  return attempts.filter(
    (a) => !a.baseline && a.recordingBlobId && new Date(a.createdAt).getTime() < cutoff,
  );
}

async function dropAudio(attempts: RecordingAttempt[]): Promise<number> {
  if (!attempts.length) return 0;
  await db.transaction('rw', db.audioBlobs, db.attempts, async () => {
    for (const a of attempts) {
      await db.audioBlobs.delete(a.recordingBlobId);
      await db.attempts.update(a.id, { recordingBlobId: '' });
    }
  });
  return attempts.length;
}

// Called once at app start. Silent and best-effort.
export async function enforceRetention(now: number = Date.now()): Promise<number> {
  const days = (await repo.getSettings())?.recordingRetentionDays;
  if (!days) return 0;
  return dropAudio(expiredAttempts(await repo.getAllAttempts(), days, now));
}

// "Delete all practice recordings" — audio only, baselines kept.
export async function deleteAllPracticeAudio(): Promise<number> {
  const all = await repo.getAllAttempts();
  return dropAudio(all.filter((a) => !a.baseline && a.recordingBlobId));
}
