import type { TargetSound } from './types';

// Which words of a Hebrew text carry the target sound. Works on text with or
// without nikud; with nikud it tells שׁ (sh) from שׂ (sin = s).
const POINTS = '[\\u0591-\\u05C7]*';
const SHIN_DOT = '\\u05C1';
const SIN_DOT = '\\u05C2';

const PATTERN: Record<TargetSound, RegExp> = {
  // ס, or ש carrying a sin dot.
  s: new RegExp(`ס|ש[\\u0591-\\u05C0\\u05C3-\\u05C7]*${SIN_DOT}`),
  // ש carrying a shin dot, or a bare ש (no dot = unvocalized text, read as shin).
  // Not the ש of טש, which is the ch sound (קטשופ).
  sh: new RegExp(`(?<!ט${POINTS})ש(?![\\u0591-\\u05C7]*${SIN_DOT})`),
  // צ/ץ not followed (after its points) by a geresh.
  ts: new RegExp(`[צץ](?!${POINTS}[׳'])`),
  // צ׳/ץ׳ (the geresh may sit after the vowel point), and טש as in קטשופ.
  ch: new RegExp(`[צץ]${POINTS}[׳']|ט${POINTS}ש`),
};

/** Words (split on spaces and maqaf) that contain the target sound. */
export function targetWords(text: string, sound: TargetSound): string[] {
  return text
    .split(/[\s־]+/)
    .map((w) => w.replace(/[.,!?;:"״]/g, ''))
    .filter((w) => w && PATTERN[sound].test(w));
}

void SHIN_DOT;
