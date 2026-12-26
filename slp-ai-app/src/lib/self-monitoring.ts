import type { RecordingAttempt } from './types';

// Self-monitoring: does the child hear his own production the way the parent
// does? Compared on the recorded production only (its first rating). The
// parent's rating stays the record; this is a measure of the child's ear.
//  - agree: "sounded right" vs a correct production (independent or after a
//    model), or "not yet" vs not yet.
//  - over:  "sounded right" but the parent heard not yet (the gap to work on).
//  - under: "not yet" but the parent heard it right (too hard on himself).
//  - "unsure" answers are counted but not compared.
export interface SelfMonitoring {
  n: number;
  agree: number;
  over: number;
  under: number;
  unsure: number;
  pct: number | null;
}

export const MIN_SELF_COMPARED = 5;

export function selfMonitoring(attempts: Pick<RecordingAttempt, 'selfRating' | 'rating'>[]): SelfMonitoring {
  let agree = 0;
  let over = 0;
  let under = 0;
  let unsure = 0;
  for (const a of attempts) {
    if (!a.selfRating || !a.rating) continue;
    if (a.selfRating === 'unsure') {
      unsure++;
      continue;
    }
    const parentRight = a.rating === 'independent' || a.rating === 'after_model';
    const parentNotYet = a.rating === 'not_yet';
    if (!parentRight && !parentNotYet) continue; // skipped etc.
    const selfRight = a.selfRating === 'right';
    if (selfRight === parentRight) agree++;
    else if (selfRight) over++;
    else under++;
  }
  const n = agree + over + under;
  return { n, agree, over, under, unsure, pct: n >= MIN_SELF_COMPARED ? Math.round((agree / n) * 100) : null };
}
