// Clinical summaries of the parent's ratings. Every number here is a summary of
// what the PARENT rated (independent / after a model / not yet), never an
// automatic judgement of pronunciation. Percentages always travel with their n.
import type { AttemptRating, PracticeLevel, PracticeWord, RecordingAttempt, TargetSound, WordPosition } from './types';

export const SCORED: AttemptRating[] = ['independent', 'after_model', 'not_yet'];

export interface Trial {
  rating: AttemptRating;
  sound: TargetSound;
  promptType: RecordingAttempt['promptType'];
  positions: WordPosition[];
  at: number; // ms
  sessionId?: string;
  baseline: boolean;
}

// One attempt = the recorded production plus its quick repetitions, each with
// its own parent rating.
export function trialsOf(attempts: RecordingAttempt[], words: Map<string, PracticeWord>): Trial[] {
  const out: Trial[] = [];
  for (const a of attempts) {
    const positions = (a.wordId && words.get(a.wordId)?.positions) || [];
    const base = { sound: a.sound, promptType: a.promptType, positions, at: new Date(a.createdAt).getTime(), sessionId: a.sessionId, baseline: !!a.baseline };
    if (a.rating) out.push({ ...base, rating: a.rating });
    for (const r of a.extraReps ?? []) out.push({ ...base, rating: r });
  }
  return out;
}

export interface Rate {
  independent: number;
  afterModel: number;
  notYet: number;
  n: number; // trials on the independent / after-model / not-yet scale
  pct: number | null; // % independent, null when n is 0
}

export function rate(trials: Trial[]): Rate {
  let independent = 0;
  let afterModel = 0;
  let notYet = 0;
  for (const t of trials) {
    if (t.rating === 'independent') independent++;
    else if (t.rating === 'after_model') afterModel++;
    else if (t.rating === 'not_yet') notYet++;
  }
  const n = independent + afterModel + notYet;
  return { independent, afterModel, notYet, n, pct: n ? Math.round((independent / n) * 100) : null };
}

const DAY = 86_400_000;
const WEEK = 7 * DAY;

// Start of the (Sunday-based) week, local time.
export function weekStart(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - d.getDay());
  return d.getTime();
}

export interface WeekPoint {
  start: number;
  productions: number;
  rate: Rate;
}

export function weeklyTrend(trials: Trial[], weeks = 8, now = Date.now()): WeekPoint[] {
  const last = weekStart(now);
  const out: WeekPoint[] = [];
  for (let k = weeks - 1; k >= 0; k--) {
    const start = last - k * WEEK;
    const inWeek = trials.filter((t) => !t.baseline && t.at >= start && t.at < start + WEEK);
    out.push({ start, productions: inWeek.length, rate: rate(inWeek) });
  }
  return out;
}

export interface Probe {
  day: number;
  rate: Rate;
}

// Baseline / progress probes: rated without help, grouped by day.
export function probes(trials: Trial[]): Probe[] {
  const byDay = new Map<number, Trial[]>();
  for (const t of trials) {
    if (!t.baseline) continue;
    const d = new Date(t.at);
    d.setHours(0, 0, 0, 0);
    const k = d.getTime();
    byDay.set(k, [...(byDay.get(k) ?? []), t]);
  }
  return [...byDay.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([day, ts]) => ({ day, rate: rate(ts) }))
    .filter((p) => p.rate.n > 0);
}

// The ladder of practice levels the app can measure (prompt types).
export const LEVEL_OF_PROMPT: Record<RecordingAttempt['promptType'], PracticeLevel> = {
  isolated_sound: 'isolated_sound',
  syllable: 'syllable',
  word: 'word',
  phrase: 'phrase',
  sentence: 'sentence',
  story: 'conversation',
};
export const NEXT_LEVEL: Partial<Record<PracticeLevel, PracticeLevel>> = {
  listening: 'isolated_sound',
  isolated_sound: 'syllable',
  syllable: 'word',
  word: 'phrase',
  phrase: 'sentence',
  sentence: 'conversation',
};
export const PREV_LEVEL: Partial<Record<PracticeLevel, PracticeLevel>> = {
  syllable: 'isolated_sound',
  word: 'syllable',
  phrase: 'word',
  sentence: 'phrase',
  conversation: 'sentence',
};

export const MASTERY_PCT = 80;
export const STRUGGLE_PCT = 50;
export const MIN_SESSION_TRIALS = 10;

export interface Suggestion {
  kind: 'advance' | 'support' | 'keep' | 'not_enough';
  sessions: { pct: number; n: number }[]; // the sessions it is based on, latest first
  to?: PracticeLevel;
}

// A common criterion (e.g. ~80% over two consecutive sessions, as in chaining
// hierarchies) turned into a SUGGESTION for the clinician — never applied
// automatically. Looks at the last two sessions with enough rated trials at
// the level the clinician set (or the prompt types it maps to).
export function levelSuggestion(trials: Trial[], sound: TargetSound, level: PracticeLevel | undefined): Suggestion {
  // Every level now has its own prompt type (syllable, phrase, story for
  // conversation), so only productions at the clinician's level count.
  const measurable = !!level && Object.values(LEVEL_OF_PROMPT).includes(level);
  const atLevel = trials.filter((t) => t.sound === sound && !t.baseline && (!measurable || LEVEL_OF_PROMPT[t.promptType] === level));
  const bySession = new Map<string, Trial[]>();
  for (const t of atLevel) {
    const k = t.sessionId ?? `day:${weekStart(t.at)}:${new Date(t.at).toDateString()}`;
    bySession.set(k, [...(bySession.get(k) ?? []), t]);
  }
  const sessions = [...bySession.values()]
    .map((ts) => ({ last: Math.max(...ts.map((t) => t.at)), r: rate(ts) }))
    .filter((s) => s.r.n >= MIN_SESSION_TRIALS)
    .sort((a, b) => b.last - a.last)
    .slice(0, 2)
    .map((s) => ({ pct: s.r.pct!, n: s.r.n }));
  if (sessions.length < 2) return { kind: 'not_enough', sessions };
  if (sessions.every((s) => s.pct >= MASTERY_PCT)) {
    const to = level && level !== 'unset' ? NEXT_LEVEL[level] : undefined;
    return { kind: 'advance', sessions, to };
  }
  if (sessions.every((s) => s.pct < STRUGGLE_PCT)) {
    const to = level && level !== 'unset' ? PREV_LEVEL[level] : undefined;
    return { kind: 'support', sessions, to };
  }
  return { kind: 'keep', sessions };
}

const SOUND_HE: Record<TargetSound, string> = { s: 'ס', sh: 'ש', ts: 'צ', ch: 'צ׳' };
const POS_HE: Record<WordPosition, string> = { initial: 'בתחילת מילה', medial: 'באמצע מילה', final: 'בסוף מילה' };

// A short, plain-Hebrew summary of the last two weeks against the two before.
// Facts only, each with its n; no interpretation beyond "higher/lower".
export function narrative(name: string, trials: Trial[], sessionsInPeriod: number, now = Date.now()): string[] {
  const recent = trials.filter((t) => !t.baseline && t.at >= now - 14 * DAY);
  const before = trials.filter((t) => !t.baseline && t.at >= now - 28 * DAY && t.at < now - 14 * DAY);
  if (!recent.length) return [`ב-14 הימים האחרונים לא תועד תרגול של ${name}.`];
  const lines: string[] = [];
  const sounds = [...new Set(recent.map((t) => t.sound))];
  lines.push(
    `ב-14 הימים האחרונים ${name} תרגל ${sessionsInPeriod} מפגשים, ${recent.length} הפקות מדורגות (${sounds.map((s) => SOUND_HE[s]).join(', ')}).`,
  );
  for (const s of sounds) {
    const r = rate(recent.filter((t) => t.sound === s));
    if (r.pct === null) continue;
    const b = rate(before.filter((t) => t.sound === s));
    let line = `${SOUND_HE[s]}: הפקה עצמאית ב-${r.pct}% מההפקות (n=${r.n})`;
    if (b.pct !== null && b.n >= MIN_SESSION_TRIALS) {
      const d = r.pct - b.pct;
      line += d === 0 ? `, ללא שינוי מהשבועיים הקודמים` : `, ${d > 0 ? 'עלייה' : 'ירידה'} של ${Math.abs(d)} נקודות מהשבועיים הקודמים (${b.pct}%, n=${b.n})`;
    }
    const pos = (['initial', 'medial', 'final'] as WordPosition[])
      .map((p) => ({ p, r: rate(recent.filter((t) => t.sound === s && t.positions.includes(p))) }))
      .filter((x) => x.r.n >= 5 && x.r.pct !== null);
    if (pos.length >= 2) {
      const best = pos.reduce((a, x) => (x.r.pct! > a.r.pct! ? x : a));
      const worst = pos.reduce((a, x) => (x.r.pct! < a.r.pct! ? x : a));
      if (best.r.pct! - worst.r.pct! >= 15) line += `. חזק יותר ${POS_HE[best.p]} (${best.r.pct}%), מאתגר יותר ${POS_HE[worst.p]} (${worst.r.pct}%)`;
    }
    lines.push(line + '.');
  }
  return lines;
}
