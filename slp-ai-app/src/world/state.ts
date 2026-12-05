import { repo } from '@/db/repo';
import type { ChildId, TargetSound } from '@/lib/types';
import { MAX_LEVEL, type PlaceState } from './types';

// Sessions needed per level. Front-loaded so the first few home sessions are
// visibly rewarded (a 3.5-year-old needs to see the garden change on day 1).
const LEVEL_THRESHOLDS = [1, 2, 4, 7, 10];

export function levelFor(sessions: number): number {
  let level = 0;
  for (const t of LEVEL_THRESHOLDS) if (sessions >= t) level++;
  return Math.min(level, MAX_LEVEL);
}

const SEEN_KEY = (childId: ChildId) => `slp.world.seen.${childId}`;

function readSeen(childId: ChildId): Partial<Record<TargetSound, number>> {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY(childId)) ?? '{}');
  } catch {
    return {};
  }
}

// Remember what the child has already seen, so a level-up is shown once.
export function markWorldSeen(childId: ChildId, places: PlaceState[]) {
  const seen: Partial<Record<TargetSound, number>> = {};
  for (const p of places) seen[p.sound] = p.level;
  try {
    localStorage.setItem(SEEN_KEY(childId), JSON.stringify(seen));
  } catch {
    /* private mode: level-up just replays, harmless */
  }
}

export const SOUND_ORDER: TargetSound[] = ['s', 'sh', 'ts', 'ch'];

export async function loadWorldState(childId: ChildId): Promise<PlaceState[]> {
  const [enabled, focus, sessions] = await Promise.all([
    repo.getEnabledSounds(childId),
    repo.getWeeklyFocus(childId),
    repo.getSessionsByChild(childId),
  ]);
  const seen = readSeen(childId);
  return SOUND_ORDER.map((sound) => {
    const done = sessions.filter((s) => s.sound === sound && s.completedAt).length;
    const level = levelFor(done);
    const unlocked = enabled.includes(sound);
    return {
      sound,
      unlocked,
      focus: unlocked && focus?.sound === sound,
      sessions: done,
      level,
      leveledUp: seen[sound] !== undefined && level > (seen[sound] ?? 0),
    };
  });
}

// The place pre-selected when the child enters the world, so the next step is
// one tap on "start": a place that just levelled up, else this week's focus,
// else the unlocked sound practised least (keeps practice balanced).
export function recommendedPlace(places: PlaceState[]): PlaceState | undefined {
  const open = places.filter((p) => p.unlocked);
  return (
    open.find((p) => p.leveledUp) ??
    open.find((p) => p.focus) ??
    open.reduce<PlaceState | undefined>((best, p) => (!best || p.sessions < best.sessions ? p : best), undefined)
  );
}
