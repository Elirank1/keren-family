import { describe, expect, it } from 'vitest';
import { levelSuggestion, narrative, probes, rate, trialsOf, weeklyTrend, type Trial } from '@/lib/clinical-metrics';
import type { AttemptRating, PracticeWord, RecordingAttempt } from '@/lib/types';

const NOW = new Date('2026-12-05T12:00:00').getTime();
const DAY = 86_400_000;

function t(rating: AttemptRating, daysAgo: number, extra: Partial<Trial> = {}): Trial {
  return { rating, sound: 's', promptType: 'word', positions: ['initial'], at: NOW - daysAgo * DAY, baseline: false, sessionId: `d${daysAgo}`, ...extra };
}
const many = (r: AttemptRating, n: number, daysAgo: number, extra: Partial<Trial> = {}) => Array.from({ length: n }, () => t(r, daysAgo, extra));

describe('clinical metrics (summaries of parent ratings)', () => {
  it('counts each quick repetition as its own rated trial', () => {
    const a = { id: 'a', childId: 'lavi', sound: 's', wordId: 'w', promptType: 'word', recordingBlobId: 'b', mimeType: 'x', durationMs: 1, createdAt: new Date(NOW).toISOString(), rating: 'independent', extraReps: ['not_yet', 'independent'] } as RecordingAttempt;
    const words = new Map([['w', { id: 'w', positions: ['final'] } as unknown as PracticeWord]]);
    const tr = trialsOf([a], words);
    expect(tr).toHaveLength(3);
    expect(tr[0]!.positions).toEqual(['final']);
    expect(rate(tr)).toMatchObject({ independent: 2, notYet: 1, n: 3, pct: 67 });
  });
  it('leaves non-scale ratings (Niv, skipped) out of the percentage', () => {
    expect(rate([t('participated', 1), t('skipped', 1), t('independent', 1)])).toMatchObject({ n: 1, pct: 100 });
    expect(rate([]).pct).toBeNull();
  });
  it('builds a weekly trend without baseline probes', () => {
    const w = weeklyTrend([...many('independent', 3, 0), ...many('not_yet', 2, 0, { baseline: true })], 4, NOW);
    expect(w).toHaveLength(4);
    expect(w[3]!.productions).toBe(3);
  });
  it('groups probes by day', () => {
    const p = probes([...many('independent', 2, 20, { baseline: true }), ...many('not_yet', 2, 20, { baseline: true }), ...many('independent', 4, 1, { baseline: true })]);
    expect(p.map((x) => x.rate.pct)).toEqual([50, 100]);
  });
  it('suggests (never applies) advancing after two strong sessions, and support after two weak ones', () => {
    expect(levelSuggestion([...many('independent', 9, 2), ...many('independent', 10, 1)], 's', 'word').kind).toBe('not_enough');
    const strong = levelSuggestion([...many('independent', 9, 2), t('not_yet', 2), ...many('independent', 10, 1)], 's', 'word');
    expect(strong).toMatchObject({ kind: 'advance', to: 'phrase' });
    const weak = levelSuggestion([...many('not_yet', 8, 2), ...many('independent', 2, 2), ...many('not_yet', 10, 1)], 's', 'word');
    expect(weak).toMatchObject({ kind: 'support', to: 'syllable' });
    const mixed = levelSuggestion([...many('independent', 6, 2), ...many('not_yet', 4, 2), ...many('independent', 10, 1)], 's', 'word');
    expect(mixed.kind).toBe('keep');
  });
  it('writes a factual summary with n and the change from the two weeks before', () => {
    const lines = narrative('לביא', [...many('independent', 6, 3), ...many('not_yet', 4, 3), ...many('independent', 4, 20), ...many('not_yet', 6, 20)], 2, NOW);
    expect(lines[0]).toContain('2 מפגשים');
    expect(lines[1]).toContain('60%');
    expect(lines[1]).toContain('עלייה של 20');
  });
});
