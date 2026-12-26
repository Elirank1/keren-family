import { describe, expect, it } from 'vitest';
import { perceptionSummary } from '@/lib/perception';
import type { PracticeSession } from '@/lib/types';

const s = (day: number, found: number, foilTaps: number): PracticeSession => ({
  id: `s${day}`, childId: 'niv', sound: 's', missionId: 'm', startedAt: `2026-12-${String(day).padStart(2, '0')}T10:00:00Z`, attemptIds: [], hunt: { found, foilTaps },
});

describe('sound hunt perception', () => {
  it('accuracy is found / all taps, with an early-vs-late trend', () => {
    const r = perceptionSummary([s(4, 3, 0), s(1, 3, 3), s(2, 3, 1), s(3, 3, 0)]);
    expect(r).toMatchObject({ hunts: 4, found: 12, foilTaps: 4, pct: 75 });
    expect(r.trend).toEqual({ early: 60, late: 100 }); // ordered by date, not input order
  });
  it('needs two hunts for a percentage, and ignores sessions without one', () => {
    const plain = { ...s(5, 0, 0), hunt: undefined };
    expect(perceptionSummary([s(1, 3, 2), plain]).pct).toBeNull();
  });
});
