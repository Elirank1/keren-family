import type { PracticeSyllable, TargetSound } from '@/lib/types';

// Nonsense syllables for the syllable level, built from one consonant and the
// five Hebrew vowels: CV (sound at the start), VC (at the end) and VCV (in the
// middle). Generated, so every sound gets the same, complete set.
const LETTER: Record<TargetSound, { initial: string; final: string; latin: string }> = {
  s: { initial: 'ס', final: 'ס', latin: 's' },
  sh: { initial: 'שׁ', final: 'שׁ', latin: 'sh' },
  ts: { initial: 'צ', final: 'ץ', latin: 'ts' },
  ch: { initial: 'צ', final: 'ץ', latin: 'ch' },
};
const GERESH = '׳';

// vowel: nikud after the consonant (CV), the open-syllable spelling, and the
// matching "א" + vowel for VC / VCV.
const VOWELS = [
  { key: 'a', cv: 'ָה', aleph: 'אַ', mid: 'ָה' },
  { key: 'i', cv: 'ִי', aleph: 'אִי', mid: 'ִי' },
  { key: 'u', cv: 'וּ', aleph: 'אוּ', mid: 'וּ' },
  { key: 'e', cv: 'ֶה', aleph: 'אֶ', mid: 'ֶה' },
  { key: 'o', cv: 'וֹ', aleph: 'אוֹ', mid: 'וֹ' },
] as const;

function cv(sound: TargetSound, v: (typeof VOWELS)[number]): string {
  const l = LETTER[sound].initial;
  // The geresh of צ׳ goes after the letter's vowel point, as in the word list (צִ׳יפְּס).
  const point = v.cv[0]!;
  const rest = v.cv.slice(1);
  if (v.key === 'u' || v.key === 'o') return sound === 'ch' ? `${l}${GERESH}${v.cv}` : `${l}${v.cv}`;
  return sound === 'ch' ? `${l}${point}${GERESH}${rest}` : `${l}${point}${rest}`;
}

function vc(sound: TargetSound, v: (typeof VOWELS)[number]): string {
  const f = LETTER[sound].final;
  return `${v.aleph}${f}${sound === 'ch' ? GERESH : ''}`;
}

function buildSyllables(): PracticeSyllable[] {
  const out: PracticeSyllable[] = [];
  for (const sound of ['s', 'sh', 'ts', 'ch'] as TargetSound[]) {
    const c = LETTER[sound].latin;
    for (const v of VOWELS) {
      out.push({ id: `${sound}_cv_${v.key}`, sound, text: cv(sound, v), shape: 'CV', position: 'initial', latin: `${c}${v.key}` });
    }
    for (const v of VOWELS) {
      out.push({ id: `${sound}_vc_${v.key}`, sound, text: vc(sound, v), shape: 'VC', position: 'final', latin: `${v.key}${c}` });
    }
    // VCV: the same vowel on both sides (asa, isi, usu).
    for (const v of VOWELS.slice(0, 3)) {
      out.push({ id: `${sound}_vcv_${v.key}`, sound, text: `${v.aleph}${cv(sound, v)}`, shape: 'VCV', position: 'medial', latin: `${v.key}${c}${v.key}` });
    }
  }
  return out;
}

export const seedSyllables: PracticeSyllable[] = buildSyllables();
