import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db/db';
import { repo, makeDefaultClinicalTarget } from '@/db/repo';
import { ensureSeeded } from '@/db/seed';
import { buildAndSaveMission } from '@/lib/mission-service';
import { generateMission } from '@/lib/mission-engine';
import { seedWords, seedSentences, getLaviMeta } from '@/content';
import type { ClinicalStage, TargetSound } from '@/lib/types';

const lavi = (stage: ClinicalStage, sound: TargetSound = 's') =>
  generateMission({
    childId: 'lavi',
    sound,
    ageBand: '7-9',
    stage,
    maxItems: 10,
    words: seedWords,
    sentences: seedSentences,
    avoidWords: [],
    laviMeta: getLaviMeta(sound),
    bossSentenceIds: getLaviMeta(sound).bossSentenceIds,
    rewardId: 'r',
    seed: 'level-test',
  });
const kinds = (stage: ClinicalStage) => lavi(stage).steps.map((s) => s.kind);
const count = (stage: ClinicalStage, k: string) => kinds(stage).filter((x) => x === k).length;

describe('the clinician-set practice level drives what Lavi produces', () => {
  it('isolated sound: the sound alone, no words or sentences', () => {
    expect(count('isolated_sound', 'warmup')).toBeGreaterThanOrEqual(3);
    expect(count('isolated_sound', 'word')).toBe(0);
    expect(count('isolated_sound', 'sentence')).toBe(0);
  });
  it('listening: perception before production, no words to say', () => {
    expect(count('listening', 'focused_listening')).toBeGreaterThanOrEqual(1);
    expect(count('listening', 'word')).toBe(0);
  });
  it('word (default): words plus one challenge sentence', () => {
    expect(count('word', 'word')).toBeGreaterThanOrEqual(6);
    expect(count('word', 'sentence')).toBe(1);
  });
  it('sentence: more connected speech than at the word level', () => {
    expect(count('sentence', 'sentence')).toBeGreaterThan(count('word', 'sentence'));
    expect(count('sentence', 'word')).toBeLessThan(count('word', 'word'));
  });
  it('every sentence used for a sound contains that sound', () => {
    for (const sound of ['s', 'sh', 'ts', 'ch'] as TargetSound[]) {
      for (const st of lavi('sentence', sound).steps.filter((s) => s.kind === 'sentence')) {
        const x = seedSentences.find((y) => y.id === st.sentenceId)!;
        expect(x.sound).toBe(sound);
      }
    }
  });
});

describe('one practice level', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await ensureSeeded();
  });
  it('setting the level in the plan (or applying a report suggestion) changes the mission', async () => {
    await repo.setClinicalTarget({ ...makeDefaultClinicalTarget('lavi', 's'), currentPracticeLevel: 'isolated_sound' });
    expect((await repo.getClinicianConfig('lavi', 's'))?.currentStage).toBe('isolated_sound');
    const m = await buildAndSaveMission('lavi', 's');
    expect(m.steps.some((s) => s.kind === 'word')).toBe(false);
  });
  it('an unset plan level keeps the stage that was in use', async () => {
    await repo.setClinicalTarget(makeDefaultClinicalTarget('lavi', 'sh'));
    expect((await repo.getClinicianConfig('lavi', 'sh'))?.currentStage).toBe('word');
  });
});
