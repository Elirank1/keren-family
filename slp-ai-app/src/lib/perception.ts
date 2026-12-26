import type { PracticeSession } from './types';

// Sound hunt (perception, preschooler): of all his taps, how many were on a
// picture with the target sound. Every hunt ends with all of them found, so
// accuracy = found / (found + taps on pictures without it). Reported with n.
export interface PerceptionSummary {
  hunts: number;
  found: number;
  foilTaps: number;
  pct: number | null; // null with fewer than 2 hunts
  /** Accuracy of the first half of hunts vs the second, when there are 4+. */
  trend?: { early: number; late: number };
}

const acc = (xs: { found: number; foilTaps: number }[]) => {
  const f = xs.reduce((n, x) => n + x.found, 0);
  const t = f + xs.reduce((n, x) => n + x.foilTaps, 0);
  return t ? Math.round((f / t) * 100) : 0;
};

export function perceptionSummary(sessions: PracticeSession[]): PerceptionSummary {
  const hunts = sessions
    .filter((s) => s.hunt && s.hunt.found > 0)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .map((s) => s.hunt!);
  const found = hunts.reduce((n, h) => n + h.found, 0);
  const foilTaps = hunts.reduce((n, h) => n + h.foilTaps, 0);
  const half = Math.floor(hunts.length / 2);
  return {
    hunts: hunts.length,
    found,
    foilTaps,
    pct: hunts.length >= 2 ? acc(hunts) : null,
    trend: hunts.length >= 4 ? { early: acc(hunts.slice(0, half)), late: acc(hunts.slice(half)) } : undefined,
  };
}
