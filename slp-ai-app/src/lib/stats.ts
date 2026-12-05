import { repo } from '@/db/repo';
import type { AttemptRating, ChildId, RecordingAttempt, TargetSound } from './types';
import { countProductions } from './practice-phase';
import { rate, trialsOf, type Rate } from './clinical-metrics';

// Evidence-informed weekly dose targets (productions = recorded + quick reps).
// ~50 productions x 3 sessions for the school-age child; a gentler goal for
// the pre-schooler, whose sessions are short and play-based.
export const WEEKLY_TARGET: Record<ChildId, number> = { lavi: 150, niv: 45 };
export const PROBE_INTERVAL_DAYS = 14;

export function weeklyProductions(attempts: RecordingAttempt[], now: number = Date.now()): number {
  const since = now - 7 * 86_400_000;
  return countProductions(attempts.filter((a) => new Date(a.createdAt).getTime() >= since));
}

export function lastBaselineAt(attempts: RecordingAttempt[]): string | undefined {
  return attempts
    .filter((a) => a.baseline)
    .map((a) => a.createdAt)
    .sort()
    .pop();
}

export function probeDue(attempts: RecordingAttempt[], now: number = Date.now()): boolean {
  const last = lastBaselineAt(attempts);
  return !last || now - new Date(last).getTime() > PROBE_INTERVAL_DAYS * 86_400_000;
}

export interface ChildStats {
  childId: ChildId;
  sessionsCompleted: number;
  lastPracticeDate?: string;
  enabledSounds: TargetSound[];
  ratingCounts: Partial<Record<AttemptRating, number>>;
  topWords: { wordId: string; count: number }[];
  latestAttempts: RecordingAttempt[];
  weeklyProductions: number;
  lastBaselineAt?: string;
  probeDue: boolean;
  daily: number[]; // productions per day, the last 7 days (oldest first)
  streakDays: number; // consecutive days with practice, ending today or yesterday
  recentRate: Rate; // parent-rated independence, last 14 days
  previousRate: Rate; // the 14 days before that
}

const DAY_MS = 86_400_000;
const dayKey = (ms: number) => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

export function dailyProductions(attempts: RecordingAttempt[], days = 7, now = Date.now()): number[] {
  const today = dayKey(now);
  const out = Array.from({ length: days }, () => 0);
  for (const a of attempts) {
    if (a.baseline) continue;
    const k = Math.round((today - dayKey(new Date(a.createdAt).getTime())) / DAY_MS);
    if (k >= 0 && k < days) out[days - 1 - k]! += 1 + (a.extraReps?.length ?? 0);
  }
  return out;
}

export function streak(attempts: RecordingAttempt[], now = Date.now()): number {
  const days = new Set(attempts.filter((a) => !a.baseline).map((a) => dayKey(new Date(a.createdAt).getTime())));
  let d = dayKey(now);
  if (!days.has(d)) d -= DAY_MS; // today not yet: the streak can still be alive from yesterday
  let n = 0;
  while (days.has(d)) {
    n++;
    d -= DAY_MS;
  }
  return n;
}

// Compute a child's dashboard summary. Deliberately keeps each child fully
// separate — there is no cross-child comparison anywhere.
export async function computeChildStats(childId: ChildId): Promise<ChildStats> {
  const [attempts, sessions, enabledSounds] = await Promise.all([
    repo.getAttemptsByChild(childId),
    repo.getSessionsByChild(childId),
    repo.getEnabledSounds(childId),
  ]);

  const completed = sessions.filter((s) => s.completedAt);
  const sorted = [...completed].sort((a, b) =>
    (b.completedAt ?? '').localeCompare(a.completedAt ?? ''),
  );

  const ratingCounts: Partial<Record<AttemptRating, number>> = {};
  for (const a of attempts) {
    if (a.rating) ratingCounts[a.rating] = (ratingCounts[a.rating] ?? 0) + 1;
  }

  const wordCounts = new Map<string, number>();
  for (const a of attempts) {
    if (a.wordId) wordCounts.set(a.wordId, (wordCounts.get(a.wordId) ?? 0) + 1);
  }
  const topWords = [...wordCounts.entries()]
    .map(([wordId, count]) => ({ wordId, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const latestAttempts = [...attempts]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 5);

  return {
    childId,
    sessionsCompleted: completed.length,
    lastPracticeDate: sorted[0]?.completedAt,
    enabledSounds,
    ratingCounts,
    topWords,
    latestAttempts,
    weeklyProductions: weeklyProductions(attempts),
    lastBaselineAt: lastBaselineAt(attempts),
    probeDue: probeDue(attempts),
    daily: dailyProductions(attempts),
    streakDays: streak(attempts),
    ...(() => {
      const trials = trialsOf(attempts, new Map()).filter((t) => !t.baseline);
      const now = Date.now();
      return {
        recentRate: rate(trials.filter((t) => t.at >= now - 14 * DAY_MS)),
        previousRate: rate(trials.filter((t) => t.at >= now - 28 * DAY_MS && t.at < now - 14 * DAY_MS)),
      };
    })(),
  };
}
