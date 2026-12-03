import { repo } from '@/db/repo';
import type { AttemptRating, ChildId, PracticePhase, RecordingAttempt, TargetSound } from './types';

// Principles of motor learning: full support (model before every try, blocked
// practice) while a sound is being acquired; fade the model once it is mostly
// produced independently, which favours retention and carryover.
// Driven only by the parent's own ratings — never by automatic audio scoring.
export const PHASE_WINDOW = 20; // most recent productions considered
export const PHASE_MIN = 15; // need at least this many to leave acquisition
export const PHASE_THRESHOLD = 0.8; // share rated "independent"

export function productionsOf(a: RecordingAttempt): AttemptRating[] {
  return [...(a.rating ? [a.rating] : []), ...(a.extraReps ?? [])];
}

export function phaseFromAttempts(attempts: RecordingAttempt[]): PracticePhase {
  const recent = [...attempts]
    .filter((a) => !a.baseline)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .flatMap((a) => [...productionsOf(a)].reverse())
    .slice(0, PHASE_WINDOW);
  if (recent.length < PHASE_MIN) return 'acquisition';
  const independent = recent.filter((r) => r === 'independent').length;
  return independent / recent.length >= PHASE_THRESHOLD ? 'consolidation' : 'acquisition';
}

export async function computePracticePhase(childId: ChildId, sound: TargetSound): Promise<PracticePhase> {
  const attempts = (await repo.getAttemptsByChild(childId)).filter((a) => a.sound === sound);
  return phaseFromAttempts(attempts);
}

// Total productions (recorded + quick reps) — the primary progress measure.
export function countProductions(attempts: RecordingAttempt[]): number {
  return attempts.filter((a) => !a.baseline).reduce((n, a) => n + 1 + (a.extraReps?.length ?? 0), 0);
}
