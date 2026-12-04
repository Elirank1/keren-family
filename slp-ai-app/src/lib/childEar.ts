// The app learns each child's own sounds from the parent's ratings. Every
// recorded attempt keeps its hiss measurements (centroid, flatness, loudness);
// Lavi's ratings say which were correct ("independent" / "after model") and
// which were not ("not yet"). With enough examples, a new attempt is judged by
// its nearest rated examples instead of the population ranges, so the app
// gets used to this child's mouth and microphone and his typical error.
import type { AcousticCheck, AttemptRating, RecordingAttempt, TargetSound } from './types';
import { defaultVerdict, SHARP, type SibilantAnalysis, type Verdict } from './sibilant';

export const CORRECT: AttemptRating[] = ['independent', 'after_model'];
export const INCORRECT: AttemptRating[] = ['not_yet'];
export const MIN_CORRECT = 3;
export const MIN_INCORRECT = 2;

interface Example {
  x: number[];
  correct: boolean;
}

const features = (a: Pick<SibilantAnalysis, 'centroidHz' | 'flatness' | 'levelDb'>) => [
  a.centroidHz / 1000, // kHz: the main cue
  a.flatness * 8, // flat noise (lisp-like) vs a clear hiss
  a.levelDb / 8, // how strong the hiss is against the voice
];

export function examplesFor(attempts: RecordingAttempt[], childId: string, sound: TargetSound): Example[] {
  return attempts
    .filter((t) => t.childId === childId && t.sound === sound && t.acoustic?.found && t.rating)
    .filter((t) => CORRECT.includes(t.rating!) || INCORRECT.includes(t.rating!))
    .map((t) => ({ x: features(t.acoustic!), correct: CORRECT.includes(t.rating!) }));
}

export function judge(a: SibilantAnalysis, sound: TargetSound, examples: Example[]): { verdict: Verdict | 'different'; basis: 'default' | 'child' } {
  const fallback = { verdict: defaultVerdict(a, sound), basis: 'default' as const };
  if (!a.found) return fallback;
  const good = examples.filter((e) => e.correct);
  const bad = examples.filter((e) => !e.correct);
  if (good.length < MIN_CORRECT) return fallback;
  const x = features(a);
  const dist = (e: Example) => Math.hypot(...e.x.map((v, i) => v - x[i]!));
  let correct: boolean;
  if (bad.length >= MIN_INCORRECT) {
    // k-nearest rated examples (k = 3, or fewer when there are few).
    const k = Math.min(3, examples.length);
    const near = [...examples].sort((p, q) => dist(p) - dist(q)).slice(0, k);
    correct = near.filter((e) => e.correct).length * 2 > k;
  } else {
    // Only correct examples so far: is it close to how he says it right?
    const c = good.map((e) => e.x[0]!);
    const mean = c.reduce((s, v) => s + v, 0) / c.length;
    const sd = Math.sqrt(c.reduce((s, v) => s + (v - mean) ** 2, 0) / c.length);
    correct = Math.abs(x[0]! - mean) <= Math.max(2 * sd, 0.8);
  }
  if (correct) return { verdict: 'good', basis: 'child' };
  // Wrong side of the soft/sharp line → name the swap; otherwise "different".
  const d = defaultVerdict(a, sound);
  if (d === 'like_s' || d === 'like_sh') return { verdict: d, basis: 'child' };
  return { verdict: 'different', basis: 'child' };
}

export function toCheck(a: SibilantAnalysis, j: { verdict: Verdict | 'different'; basis: 'default' | 'child' }): AcousticCheck {
  return { ...a, verdict: j.verdict, basis: j.basis };
}

// How often the app's check agreed with the parent (Lavi's correctness ratings).
export function agreement(attempts: RecordingAttempt[]): { agree: number; total: number } {
  let agree = 0;
  let total = 0;
  for (const t of attempts) {
    const v = t.acoustic?.verdict;
    if (!v || v === 'unclear' || !t.rating) continue;
    const parentCorrect = CORRECT.includes(t.rating) ? true : INCORRECT.includes(t.rating) ? false : null;
    if (parentCorrect === null) continue;
    total++;
    if ((v === 'good') === parentCorrect) agree++;
  }
  return { agree, total };
}

export { SHARP };
