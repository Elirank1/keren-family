import { describe, expect, it } from 'vitest';
import { generateMission } from '@/lib/mission-engine';
import { getLaviMeta, seedPhrases, seedSentences, seedStories, seedSyllables, seedWords } from '@/content';
import { LEVEL_OF_PROMPT } from '@/lib/clinical-metrics';
import { targetWords } from '@/lib/targets';
import { countProductions } from '@/lib/practice-phase';
import type { ClinicalStage, MissionStep, RecordingAttempt, TargetSound } from '@/lib/types';

const SOUNDS: TargetSound[] = ['s', 'sh', 'ts', 'ch'];
const PRODUCING = new Set(['warmup', 'syllable', 'word', 'phrase', 'sentence', 'story', 'say_three', 'contrast']);
const productions = (steps: MissionStep[]) => steps.reduce((n, s) => n + (PRODUCING.has(s.kind) ? (s.reps ?? 1) : 0), 0);

function lavi(sound: TargetSound, stage: ClinicalStage, seed = 'lv') {
  return generateMission({
    childId: 'lavi', sound, ageBand: '7-9', stage, maxItems: 12, repsPerWord: 5,
    words: seedWords, sentences: seedSentences.filter((s) => s.sound === sound),
    syllables: seedSyllables, phrases: seedPhrases.filter((p) => p.sound === sound), stories: seedStories.filter((s) => s.sound === sound),
    avoidWords: [], laviMeta: getLaviMeta(sound), rewardId: 'r', seed,
  });
}

describe('syllable content', () => {
  it('13 per sound: 5 initial (CV), 5 final (VC), 3 medial (VCV), each with the target', () => {
    for (const s of SOUNDS) {
      const xs = seedSyllables.filter((x) => x.sound === s);
      expect(xs.length).toBe(13);
      expect(xs.filter((x) => x.position === 'initial').length).toBe(5);
      expect(xs.filter((x) => x.position === 'final').length).toBe(5);
      expect(xs.filter((x) => x.position === 'medial').length).toBe(3);
      for (const x of xs) expect(targetWords(x.text, s), x.id).toHaveLength(1);
    }
    expect(new Set(seedSyllables.map((x) => x.id)).size).toBe(seedSyllables.length);
  });
});

describe('phrase and story content', () => {
  it('12 phrases per sound, each with its target and no other target sound', () => {
    for (const s of SOUNDS) {
      const xs = seedPhrases.filter((x) => x.sound === s);
      expect(xs.length).toBe(12);
      for (const x of xs) {
        const t = x.textWithNikud ?? x.text;
        expect(targetWords(t, s).length, x.id).toBeGreaterThan(0);
        for (const o of SOUNDS.filter((o) => o !== s)) expect(targetWords(t, o), `${x.id} has ${o}`).toEqual([]);
      }
    }
  });
  it('2 stories per sound, every sentence carries the target, 8+ target words each', () => {
    for (const s of SOUNDS) {
      const xs = seedStories.filter((x) => x.sound === s);
      expect(xs.length).toBe(2);
      for (const st of xs) {
        let n = 0;
        for (const line of st.sentences) {
          const k = targetWords(line.textWithNikud ?? line.text, s).length;
          expect(k, `${st.id}: ${line.text}`).toBeGreaterThan(0);
          n += k;
        }
        expect(n).toBeGreaterThanOrEqual(8);
      }
    }
  });
});

describe('the clinical hierarchy is real', () => {
  it('the syllable level practises syllables at all three positions', () => {
    for (const s of SOUNDS) {
      const m = lavi(s, 'syllable');
      const syl = m.steps.filter((x) => x.kind === 'syllable');
      expect(syl.length).toBe(8);
      const pos = new Set(syl.map((x) => seedSyllables.find((y) => y.id === x.syllableId)!.position));
      expect(pos).toEqual(new Set(['initial', 'medial', 'final']));
      expect(productions(m.steps)).toBeGreaterThanOrEqual(40);
    }
  });
  it('the phrase level practises phrases, after a short word warm-up', () => {
    for (const s of SOUNDS) {
      const m = lavi(s, 'phrase');
      const kinds = m.steps.map((x) => x.kind).filter((k) => PRODUCING.has(k));
      expect(kinds.filter((k) => k === 'phrase').length).toBe(6);
      expect(kinds.indexOf('word')).toBeLessThan(kinds.indexOf('phrase'));
      expect(productions(m.steps)).toBeGreaterThanOrEqual(40);
    }
  });
  it('the conversation level ends with a story whose reps = its target words', () => {
    for (const s of SOUNDS) {
      const m = lavi(s, 'conversation');
      const story = m.steps.filter((x) => x.kind === 'story');
      expect(story.length).toBe(1);
      const st = seedStories.find((x) => x.id === story[0]!.storyId)!;
      const n = st.sentences.reduce((k, l) => k + targetWords(l.textWithNikud ?? l.text, s).length, 0);
      expect(story[0]!.reps).toBe(n);
      expect(productions(m.steps)).toBeGreaterThanOrEqual(40);
    }
  });
  it('hidden phrases and stories are never used', () => {
    const phrases = seedPhrases.filter((p) => p.sound === 's').map((p) => ({ ...p, enabled: false }));
    const stories = seedStories.filter((p) => p.sound === 's').map((p) => ({ ...p, enabled: false }));
    const m = generateMission({
      childId: 'lavi', sound: 's', ageBand: '7-9', stage: 'conversation', maxItems: 12, repsPerWord: 5,
      words: seedWords, sentences: seedSentences.filter((x) => x.sound === 's'), syllables: seedSyllables, phrases, stories,
      avoidWords: [], laviMeta: getLaviMeta('s'), rewardId: 'r', seed: 'x',
    });
    expect(m.steps.some((x) => x.kind === 'story' || x.kind === 'phrase')).toBe(false);
  });
  it('every prompt type maps to its level', () => {
    expect(LEVEL_OF_PROMPT.syllable).toBe('syllable');
    expect(LEVEL_OF_PROMPT.phrase).toBe('phrase');
    expect(LEVEL_OF_PROMPT.story).toBe('conversation');
  });
  it('a story tally counts every marked word as one production', () => {
    const a = { promptType: 'story', rating: 'independent', extraReps: ['independent', 'not_yet', 'independent'] } as RecordingAttempt;
    expect(countProductions([a])).toBe(4);
  });
});

describe('voice pipeline copy of the syllables', () => {
  it('matches the generated syllables', async () => {
    const { readFileSync } = await import('node:fs');
    const copy = JSON.parse(readFileSync('scripts/media-pipeline/syllables.json', 'utf8'));
    expect(copy).toEqual(seedSyllables.map(({ id, sound, text, latin }) => ({ id, sound, text, latin })));
  });
});

describe('preschool sound hunt', () => {
  it('foil pictures have no sibilant at all', async () => {
    const { FOILS } = await import('@/content/foils');
    for (const f of FOILS) {
      for (const s of SOUNDS) expect(targetWords(f.textWithNikud, s), f.id).toEqual([]);
      expect(f.text, f.id).not.toMatch(/[זסשצץ]/);
    }
  });
  it('every Niv mission ends with a hunt: 2–3 practised words among 6 pictures', async () => {
    const { getNivMeta } = await import('@/content');
    for (const s of SOUNDS) {
      const m = generateMission({
        childId: 'niv', sound: s, ageBand: '3-4', stage: 'listening', maxItems: 4, repsPerWord: 3,
        words: seedWords, sentences: [], avoidWords: [], nivMeta: getNivMeta(s), rewardId: 'r', seed: 'h',
      });
      const kinds = m.steps.map((x) => x.kind);
      expect(kinds.at(-2)).toBe('sound_hunt');
      const hunt = m.steps.find((x) => x.kind === 'sound_hunt')!;
      const said = m.steps.filter((x) => x.kind === 'say_three').map((x) => x.wordId);
      expect(hunt.wordIds!.every((id) => said.includes(id))).toBe(true);
      expect(hunt.wordIds!.length + hunt.foilIds!.length).toBe(6);
    }
  });
});

describe('level suggestion at the new levels', () => {
  it('counts only syllable productions at the syllable level, and suggests the word level', async () => {
    const { levelSuggestion } = await import('@/lib/clinical-metrics');
    const t = (session: string, promptType: 'syllable' | 'word', rating: 'independent' | 'not_yet', at: number) =>
      ({ rating, sound: 's' as const, promptType, positions: [], at, sessionId: session, baseline: false });
    const trials = [
      ...Array.from({ length: 10 }, (_, i) => t('a', 'syllable', i < 9 ? 'independent' : 'not_yet', 1000 + i)),
      ...Array.from({ length: 10 }, (_, i) => t('b', 'syllable', 'independent', 2000 + i)),
      // Word productions in the same sessions are all "not yet": they must not count.
      ...Array.from({ length: 20 }, (_, i) => t(i < 10 ? 'a' : 'b', 'word', 'not_yet', 3000 + i)),
    ];
    expect(levelSuggestion(trials, 's', 'syllable')).toMatchObject({ kind: 'advance', to: 'word' });
  });
});
