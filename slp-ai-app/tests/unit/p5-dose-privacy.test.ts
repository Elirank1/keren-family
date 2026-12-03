import { describe, expect, it } from 'vitest';
import { phaseFromAttempts, countProductions, PHASE_MIN } from '@/lib/practice-phase';
import { expiredAttempts } from '@/lib/retention';
import { weeklyProductions, probeDue, lastBaselineAt } from '@/lib/stats';
import type { AttemptRating, RecordingAttempt } from '@/lib/types';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-03T12:00:00Z');
let n = 0;
function att(p: Partial<RecordingAttempt> & { ageDays?: number }): RecordingAttempt {
  const { ageDays = 0, ...rest } = p;
  return {
    id: `a${n++}`,
    childId: 'lavi',
    sound: 's',
    promptType: 'word',
    recordingBlobId: 'blob',
    mimeType: 'audio/webm',
    durationMs: 1000,
    createdAt: new Date(NOW - ageDays * DAY).toISOString(),
    ...rest,
  };
}
const reps = (r: AttemptRating, k: number) => Array<AttemptRating>(k).fill(r);

describe('practice phase (parent ratings only)', () => {
  it('stays in acquisition until enough productions exist', () => {
    const few = [att({ rating: 'independent', extraReps: reps('independent', PHASE_MIN - 2) })];
    expect(phaseFromAttempts(few)).toBe('acquisition');
  });
  it('moves to consolidation at >=80% independent', () => {
    const a = [att({ rating: 'independent', extraReps: [...reps('independent', 16), ...reps('after_model', 3)] })];
    expect(phaseFromAttempts(a)).toBe('consolidation');
  });
  it('stays in acquisition below threshold', () => {
    const a = [att({ rating: 'after_model', extraReps: [...reps('independent', 14), ...reps('not_yet', 5)] })];
    expect(phaseFromAttempts(a)).toBe('acquisition');
  });
  it('ignores baseline attempts and unrated ones', () => {
    const a = [att({ baseline: true, rating: 'independent', extraReps: reps('independent', 30) })];
    expect(phaseFromAttempts(a)).toBe('acquisition');
    expect(countProductions(a)).toBe(0);
  });
  it('counts productions as recorded + quick reps', () => {
    expect(countProductions([att({ extraReps: reps('independent', 4) }), att({})])).toBe(6);
  });
});

describe('weekly dose and progress probe', () => {
  it('counts only the last 7 days', () => {
    const a = [att({ extraReps: reps('independent', 2), ageDays: 1 }), att({ ageDays: 9 })];
    expect(weeklyProductions(a, NOW)).toBe(3);
  });
  it('probe is due with no baseline or one older than 14 days', () => {
    expect(probeDue([], NOW)).toBe(true);
    expect(probeDue([att({ baseline: true, ageDays: 20 })], NOW)).toBe(true);
    const fresh = [att({ baseline: true, ageDays: 3 }), att({ baseline: true, ageDays: 20 })];
    expect(probeDue(fresh, NOW)).toBe(false);
    expect(lastBaselineAt(fresh)).toBe(fresh[0].createdAt);
  });
});

describe('recording retention', () => {
  it('expires only old practice audio, never baselines or already-removed audio', () => {
    const old = att({ ageDays: 40 });
    const recent = att({ ageDays: 5 });
    const base = att({ ageDays: 40, baseline: true });
    const gone = att({ ageDays: 40, recordingBlobId: '' });
    expect(expiredAttempts([old, recent, base, gone], 30, NOW).map((a) => a.id)).toEqual([old.id]);
  });
});

describe('retention against the real store', () => {
  it('removes audio, keeps the rating, keeps baselines', async () => {
    const { db } = await import('@/db/db');
    const { repo } = await import('@/db/repo');
    const { ensureSeeded } = await import('@/db/seed');
    const { enforceRetention, deleteAllPracticeAudio } = await import('@/lib/retention');
    await db.delete();
    await db.open();
    await ensureSeeded();
    const mk = async (ageDays: number, baseline = false) => {
      const blobId = await repo.saveAudioBlob(new Blob(['x'], { type: 'audio/webm' }), 'audio/webm', 'attempt');
      return repo.saveAttempt({
        childId: 'lavi', sound: 's', promptType: 'word', recordingBlobId: blobId, mimeType: 'audio/webm',
        durationMs: 500, rating: 'independent', baseline,
        createdAt: new Date(Date.now() - ageDays * DAY).toISOString(),
      });
    };
    const old = await mk(45);
    const fresh = await mk(2);
    const base = await mk(45, true);
    await repo.updateSettings({ recordingRetentionDays: 30 });
    expect(await enforceRetention()).toBe(1);
    const after = await repo.getAttempt(old.id);
    expect(after?.rating).toBe('independent');
    expect(after?.recordingBlobId).toBe('');
    expect(await repo.getAudioBlob(old.recordingBlobId)).toBeUndefined();
    expect(await repo.getAudioBlob(base.recordingBlobId)).toBeDefined();
    expect(await deleteAllPracticeAudio()).toBe(1);
    expect(await repo.getAudioBlob(fresh.recordingBlobId)).toBeUndefined();
    expect(await repo.getAudioBlob(base.recordingBlobId)).toBeDefined();
  });
});
