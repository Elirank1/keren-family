import { beforeEach, describe, expect, it } from 'vitest';
import { generateMission, halfwayStep } from '@/lib/mission-engine';
import { getLaviMeta, getNivMeta, SEED_VERSION, seedSentences, seedWords } from '@/content';
import { db } from '@/db/db';
import { ensureSeeded, DEFAULT_LAVI_REPS } from '@/db/seed';
import type { ClinicalStage, MissionStep, TargetSound } from '@/lib/types';

const PRODUCING = new Set(['warmup', 'word', 'sentence', 'say_three', 'contrast']);
const productions = (steps: MissionStep[]) =>
  steps.reduce((n, s) => n + (PRODUCING.has(s.kind) ? (s.reps ?? 1) : 0), 0);

function mission(child: 'lavi' | 'niv', sound: TargetSound, stage: ClinicalStage = 'word') {
  return generateMission({
    childId: child,
    sound,
    ageBand: child === 'lavi' ? '7-9' : '3-4',
    stage,
    maxItems: child === 'lavi' ? 12 : 4,
    repsPerWord: child === 'lavi' ? DEFAULT_LAVI_REPS : 3,
    words: seedWords,
    sentences: seedSentences,
    avoidWords: [],
    laviMeta: child === 'lavi' ? getLaviMeta(sound) : undefined,
    nivMeta: child === 'niv' ? getNivMeta(sound) : undefined,
    rewardId: 'r',
    seed: 'dose',
  });
}

describe('session dose', () => {
  const sounds: TargetSound[] = ['s', 'sh', 'ts', 'ch'];
  it('school-age word level gives ~60–70 productions for every sound', () => {
    for (const s of sounds) {
      const n = productions(mission('lavi', s).steps);
      expect(n).toBeGreaterThanOrEqual(60);
      expect(n).toBeLessThanOrEqual(72);
    }
  });
  it('every school-age level is at least ~30 productions', () => {
    for (const stage of ['isolated_sound', 'syllable', 'phrase', 'sentence'] as ClinicalStage[]) {
      expect(productions(mission('lavi', 's', stage).steps)).toBeGreaterThanOrEqual(30);
    }
  });
  it('the preschooler says up to four words three times (~12)', () => {
    for (const s of sounds) {
      const say = mission('niv', s).steps.filter((x) => x.kind === 'say_three');
      expect(say.length).toBe(4);
      expect(productions(say)).toBe(12);
    }
  });
});

describe('dose migration (seed v4)', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });
  it('new installs start the school-age child at 5 per word', async () => {
    await ensureSeeded();
    const c = await db.clinicianConfigs.where('childId').equals('lavi').toArray();
    expect(c.length).toBeGreaterThan(0);
    expect(c.every((x) => x.maxRepetitions === DEFAULT_LAVI_REPS)).toBe(true);
    const niv = await db.clinicianConfigs.where('childId').equals('niv').toArray();
    expect(niv.every((x) => x.maxRepetitions === 3)).toBe(true);
  });
  it('raises the old default on installed devices, keeps hand-set values', async () => {
    await ensureSeeded();
    const lavi = await db.clinicianConfigs.where('childId').equals('lavi').toArray();
    await db.clinicianConfigs.bulkPut([
      { ...lavi[0], maxRepetitions: 3 },
      { ...lavi[1], maxRepetitions: 4 },
    ]);
    await db.settings.update('singleton', { seededVersion: 3 });
    await ensureSeeded();
    const after = await db.clinicianConfigs.where('childId').equals('lavi').toArray();
    expect(after.find((x) => x.sound === lavi[0].sound)?.maxRepetitions).toBe(DEFAULT_LAVI_REPS);
    expect(after.find((x) => x.sound === lavi[1].sound)?.maxRepetitions).toBe(4);
    expect((await db.settings.get('singleton'))?.seededVersion).toBe(SEED_VERSION);
  });
  it('adds the new words and hides the abstract one on installed devices', async () => {
    await ensureSeeded();
    await db.words.bulkDelete(['ch_chupar', 'sh_shual']);
    await db.words.update('sh_bikush', { enabled: true });
    await db.settings.update('singleton', { seededVersion: 4 });
    await ensureSeeded();
    expect(await db.words.get('ch_chupar')).toBeTruthy();
    expect(await db.words.get('sh_shual')).toBeTruthy();
    expect((await db.words.get('sh_bikush'))?.enabled).toBe(false);
  });
});

describe('sentence pools', () => {
  const has: Record<TargetSound, (t: string) => boolean> = {
    s: (t) => /ס/.test(t),
    sh: (t) => /ש/.test(t),
    ts: (t) => /צ(?!׳)/.test(t),
    ch: (t) => /צ׳/.test(t),
  };
  it('every sound has at least 7 sentences, enough for the sentence level (4) with variety', () => {
    for (const snd of ['s', 'sh', 'ts', 'ch'] as TargetSound[]) {
      expect(seedSentences.filter((x) => x.sound === snd && (x.enabled ?? true)).length).toBeGreaterThanOrEqual(7);
    }
  });
  it('each sentence carries its target sound at least twice', () => {
    for (const x of seedSentences) {
      const n = x.text.split(/[\s־]+/).filter((w) => has[x.sound](w)).length;
      expect(n, x.id).toBeGreaterThanOrEqual(2);
    }
  });
  it('the sentence level gets four sentences for every sound', () => {
    for (const snd of ['s', 'sh', 'ts', 'ch'] as TargetSound[]) {
      expect(mission('lavi', snd, 'sentence').steps.filter((x) => x.kind === 'sentence').length).toBe(4);
    }
  });
});

describe('word pools', () => {
  it('every sound has at least 12 practice words for the school-age child and 6 for the preschooler', () => {
    for (const s of ['s', 'sh', 'ts', 'ch'] as TargetSound[]) {
      const live = seedWords.filter((w) => w.sound === s && (w.enabled ?? true));
      expect(live.filter((w) => w.ageBands.includes('7-9')).length).toBeGreaterThanOrEqual(12);
      expect(live.filter((w) => w.ageBands.includes('3-4')).length).toBeGreaterThanOrEqual(6);
    }
  });
});

describe('halfway checkpoint', () => {
  it('sits in the middle of longer missions and is skipped for short ones', () => {
    const m = mission('lavi', 's');
    const h = halfwayStep(m, 1);
    const total = m.steps.slice(1).filter((x) => x.kind !== 'completion').length;
    expect(h).toBe(1 + Math.ceil(total / 2));
    const short = { ...m, steps: m.steps.slice(0, 3) };
    expect(halfwayStep(short, 1)).toBeNull();
  });
});
