import type { TargetSound } from '@/lib/types';

// Mouth shapes the avatar can show. Deliberately few and exaggerated: a young
// child reads big, clear shapes, not subtle realism.
export type Viseme = 'rest' | 'open' | 'smile' | 'round' | 'tap';

// The articulation pose that defines each target sound. This is the visual
// model ("watch my mouth") that sits beside the audio model.
export const SOUND_POSE: Record<TargetSound, { viseme: Viseme; onset?: Viseme; air: 'stream' | 'puff' }> = {
  s: { viseme: 'smile', air: 'stream' }, // lips spread, teeth together, thin air stream
  sh: { viseme: 'round', air: 'puff' }, // lips rounded forward ("kiss"), wide soft air
  ts: { viseme: 'smile', onset: 'tap', air: 'stream' }, // tiny "t" then s
  ch: { viseme: 'round', onset: 'tap', air: 'puff' }, // tiny "t" then sh
};

// Plain-language cue shown under the avatar (for the parent and for Lavi, who reads).
export const SOUND_CUE: Record<TargetSound, { title: string; cue: string; kid: string }> = {
  s: { title: 'ס — כוח האוויר', cue: 'חיוך גדול, שיניים סגורות, הלשון מאחורי השיניים. אוויר דק וחזק.', kid: 'נחש לוחש: סססס' },
  sh: { title: 'שׁ — כוח השקט', cue: 'שפתיים עגולות קדימה כמו נשיקה. אוויר רך ורחב.', kid: 'משתיקים: שששש' },
  ts: { title: 'צ — כוח הניצוץ', cue: 'טיק קטן עם קצה הלשון, ומיד אוויר דק של ס.', kid: 'טיק־סססס = צ' },
  ch: { title: 'צ׳ — כוח הפיצוץ', cue: 'טיק קטן ומיד שפתיים עגולות ואוויר רך של ש.', kid: 'טיק־שששש = צ׳' },
};

export function sibilantViseme(sound: TargetSound): Viseme {
  return SOUND_POSE[sound].viseme;
}
