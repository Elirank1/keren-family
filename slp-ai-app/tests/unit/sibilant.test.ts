import { describe, expect, it } from 'vitest';
import { analyzeSibilant, defaultVerdict, hissSegments } from '@/lib/sibilant';
import { agreement, judge } from '@/lib/childEar';
import type { RecordingAttempt } from '@/lib/types';

const SR = 44100;
// Deterministic noise.
function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 2 - 1;
}
// Band noise as a sum of random-phase sines between lo and hi Hz.
function band(lo: number, hi: number, ms: number, amp: number, seed = 1): Float32Array {
  const n = Math.round((SR * ms) / 1000);
  const out = new Float32Array(n);
  const r = rng(seed);
  for (let k = 0; k < 60; k++) {
    const f = lo + ((hi - lo) * k) / 60;
    const ph = r() * Math.PI;
    for (let i = 0; i < n; i++) out[i] += (amp / 60) * Math.sin((2 * Math.PI * f * i) / SR + ph);
  }
  return out;
}
const vowel = (ms: number) => {
  const n = Math.round((SR * ms) / 1000);
  const out = new Float32Array(n);
  for (const [f, a] of [[220, 0.5], [440, 0.3], [700, 0.2], [1100, 0.1]] as const)
    for (let i = 0; i < n; i++) out[i] += a * Math.sin((2 * Math.PI * f * i) / SR);
  return out;
};
const cat = (...parts: Float32Array[]) => {
  const out = new Float32Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};
const quiet = (ms: number) => new Float32Array(Math.round((SR * ms) / 1000));

describe('hiss analysis', () => {
  it('a sharp hiss before a vowel is a good ס', () => {
    const a = analyzeSibilant(cat(quiet(100), band(6500, 10500, 350, 0.3), vowel(300), quiet(100)), SR, 's');
    expect(a.found).toBe(true);
    expect(a.centroidHz).toBeGreaterThan(7000);
    expect(defaultVerdict(a, 's')).toBe('good');
  });
  it('a soft hush said for ס is caught as "like ש"', () => {
    const a = analyzeSibilant(cat(quiet(100), band(2500, 5500, 350, 0.3), vowel(300)), SR, 's');
    expect(defaultVerdict(a, 's')).toBe('like_sh');
    expect(defaultVerdict(analyzeSibilant(cat(quiet(100), band(2500, 5500, 350, 0.3), vowel(300)), SR, 'sh'), 'sh')).toBe('good');
  });
  it('no hiss at all (vowel only) is "no hiss"', () => {
    const a = analyzeSibilant(cat(quiet(100), vowel(500), quiet(100)), SR, 's');
    expect(a.found).toBe(false);
    expect(defaultVerdict(a, 's')).toBe('no_hiss');
  });
  it('uses the position: a final ס in a צ׳ word is not mistaken for the target', () => {
    // "chips": soft hush at the start, sharp hiss at the end.
    const w = cat(quiet(80), band(2500, 5500, 200, 0.3, 2), vowel(250), band(6500, 10500, 250, 0.3, 3), quiet(80));
    expect(hissSegments(w, SR)).toHaveLength(2);
    expect(defaultVerdict(analyzeSibilant(w, SR, 'ch', ['initial']), 'ch')).toBe('good');
  });
});

describe("the child's own ear", () => {
  const A = (centroidHz: number) => ({ found: true, durationMs: 300, centroidHz, peakHz: centroidHz, flatness: 0.1, levelDb: -15 });
  const ex = (c: number, correct: boolean) => ({ x: [c / 1000, 0.8, -15 / 8], correct });
  it('falls back to population ranges until there are enough rated examples', () => {
    expect(judge(A(8000), 's', [ex(8000, true)]).basis).toBe('default');
  });
  it("learns this child's correct and error productions", () => {
    // This child's correct ס is lower than average; his error is lower still.
    const examples = [ex(6300, true), ex(6400, true), ex(6200, true), ex(4500, false), ex(4700, false)];
    expect(judge(A(6350), 's', examples)).toEqual({ verdict: 'good', basis: 'child' });
    expect(judge(A(4600), 's', examples).verdict).toBe('like_sh');
  });
  it('agreement counts only correctness ratings and skips unclear checks', () => {
    const t = (verdict: string, rating: string) => ({ acoustic: { verdict }, rating }) as unknown as RecordingAttempt;
    expect(agreement([t('good', 'independent'), t('like_sh', 'not_yet'), t('good', 'not_yet'), t('unclear', 'independent'), t('good', 'participated')])).toEqual({
      agree: 2,
      total: 3,
    });
  });
});
