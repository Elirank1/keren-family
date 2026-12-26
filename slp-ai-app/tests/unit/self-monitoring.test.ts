import { describe, expect, it } from 'vitest';
import { selfMonitoring } from '@/lib/self-monitoring';
import type { AttemptRating, SelfRating } from '@/lib/types';

const a = (selfRating: SelfRating | undefined, rating: AttemptRating | undefined) => ({ selfRating, rating });

describe('self-monitoring agreement', () => {
  it('compares the child with the parent, and names over- and under-rating', () => {
    const r = selfMonitoring([
      a('right', 'independent'),
      a('right', 'after_model'), // right with a model still sounded right
      a('not_yet', 'not_yet'),
      a('right', 'not_yet'), // over
      a('not_yet', 'independent'), // under
      a('unsure', 'independent'),
      a(undefined, 'independent'), // no self rating: not compared
      a('right', 'skipped'), // not on the scale
    ]);
    expect(r).toEqual({ n: 5, agree: 3, over: 1, under: 1, unsure: 1, pct: 60 });
  });
  it('gives no percentage under five comparisons', () => {
    expect(selfMonitoring([a('right', 'independent')]).pct).toBeNull();
  });
});
