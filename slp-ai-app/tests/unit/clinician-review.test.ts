import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db/db';
import { repo, makeDefaultClinicalTarget } from '@/db/repo';
import { ensureSeeded } from '@/db/seed';
import { generateMission } from '@/lib/mission-engine';
import { buildAndSaveMission } from '@/lib/mission-service';
import { seedWords, seedSentences, getLaviMeta } from '@/content';

const sentenceIds = (sentences = seedSentences) =>
  generateMission({
    childId: 'lavi',
    sound: 's',
    ageBand: '7-9',
    stage: 'sentence',
    maxItems: 10,
    words: seedWords,
    sentences,
    avoidWords: [],
    laviMeta: getLaviMeta('s'),
    bossSentenceIds: getLaviMeta('s').bossSentenceIds,
    rewardId: 'r',
    seed: 'review-test',
  })
    .steps.filter((s) => s.kind === 'sentence')
    .map((s) => s.sentenceId);

describe('clinician content review', () => {
  it('a sentence the clinician hid never reaches practice, even the mission boss sentence', () => {
    const boss = getLaviMeta('s').bossSentenceIds[0];
    expect(sentenceIds()).toContain(boss);
    const hidden = seedSentences.map((x) => (x.id === boss ? { ...x, enabled: false } : x));
    const ids = sentenceIds(hidden);
    expect(ids).not.toContain(boss);
    expect(ids.length).toBeGreaterThan(0);
  });

  describe('stored', () => {
    beforeEach(async () => {
      await db.delete();
      await db.open();
      await ensureSeeded();
    });
    it('approval, nikud fix and hiding are saved on the sentence and respected by the mission', async () => {
      const [first] = await repo.getSentencesBySound('s');
      await repo.updateSentence(first.id, { clinicianApproved: true, textWithNikud: 'בְּדִיקָה' });
      let saved = await repo.getSentence(first.id);
      expect(saved?.clinicianApproved).toBe(true);
      expect(saved?.textWithNikud).toBe('בְּדִיקָה');

      const all = await repo.getSentencesBySound('s');
      for (const x of all) await repo.updateSentence(x.id, { enabled: false });
      saved = await repo.getSentence(first.id);
      expect(saved?.enabled).toBe(false);
      await repo.setClinicalTarget({ ...makeDefaultClinicalTarget('lavi', 's'), currentPracticeLevel: 'sentence' });
      const m = await buildAndSaveMission('lavi', 's');
      expect(m.steps.some((s) => s.kind === 'sentence')).toBe(false);
    });
  });
});
