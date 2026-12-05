import type { PracticeWord, TargetSound } from '@/lib/types';
import { SoundBadge } from './SoundBadge';

// Emoji fallbacks per category so we never show a broken image. The word text
// remains the primary content; the emoji is decorative.
const CATEGORY_EMOJI: Record<string, string> = {
  animals: '🐾',
  home: '🏠',
  people: '👨‍👩‍👧',
  outside: '🌳',
  objects: '🧩',
  games: '🎯',
  events: '🎉',
  fantasy: '👑',
  actions: '🏃',
  numbers: '🔢',
  vehicles: '🚚',
  nature: '🌿',
  music: '🎵',
  food: '🍽️',
  descriptions: '✨',
  time: '🗓️',
  abstract: '💭',
  toys: '🧸',
  names: '🏷️',
};

// A picture per word, so a pre-reader (Niv) can tell the words apart.
const WORD_EMOJI: Record<string, string> = {
  s_sus: '🐴', s_sir: '🍲', s_saba: '👴', s_sabon: '🧼', s_sal: '🧺', s_kos: '🥛', s_safsal: '🪑',
  s_masrek: '🪮', s_kufsa: '📦', s_misnenet: '🫖', s_panas: '🔦', s_maslul: '🛤️', s_misderon: '🚪',
  s_mesiba: '🎉', s_nesikha: '👸', s_asita: '👍', s_ose: '🙌', s_asar: '🔟', s_masait: '🚚',
  sh_shemesh: '☀️', sh_shir: '🎵', sh_shoko: '🥛', sh_dvash: '🍯', sh_hadash: '✨', sh_shokolad: '🍫',
  sh_mivreshet: '🪥', sh_mishkafaim: '👓', sh_hodesh: '📅', sh_shtiah: '🧶', sh_bikush: '🙋',
  sh_shual: '🦊', sh_shaon: '⏰', sh_shablul: '🐌', sh_esh: '🔥', sh_nachash: '🐍', sh_keshet: '🌈', sh_hipushit: '🐞', sh_kvish: '🛣️',
  ts_tzav: '🐢', ts_tzel: '👤', ts_etz: '🌳', ts_hetz: '🏹', ts_beytsa: '🥚', ts_tzipor: '🐦',
  ts_tzalahat: '🍽️', ts_tznon: '🥗', ts_tzaatzua: '🧸', ts_matzlema: '📷', ts_kotz: '🌵', ts_notzetz: '✨',
  ts_nitzan: '🌱', ts_otzer: '🛑',
  ch_chips: '🍟', ch_chita: '🐆', ch_chili: '🌶️', ch_charlie: '🐶', ch_ketchup: '🍅', ch_sandwich: '🥪',
  ch_chupar: '🍬', ch_kuchi: '🤭', ch_cello: '🎻', ch_cheeseburger: '🍔', ch_richrach: '🧥', ch_chihuahua: '🐕',
  ch_chikchak: '⚡',
};

export function wordEmoji(word: Pick<PracticeWord, 'category'> & { id?: string }): string {
  return (word.id && WORD_EMOJI[word.id]) || CATEGORY_EMOJI[word.category] || '🔤';
}

const TARGET_COLOR: Record<TargetSound, string> = { s: '#22d3ee', sh: '#c4b5fd', ts: '#fbbf24', ch: '#fb7185' };
const MARK = /[\u0591-\u05C7]/; // nikud and other combining marks
const GERESH = /['\u05F3]/;

// Split Hebrew text into letters (each with its marks) and say which ones
// make the target sound: ס; ש (not שׂ); צ/ץ (not צ׳); צ׳.
export function targetSpans(text: string, sound: TargetSound): { t: string; hit: boolean }[] {
  const out: { t: string; hit: boolean }[] = [];
  const chars = [...text];
  for (let i = 0; i < chars.length; i++) {
    let t = chars[i]!;
    while (i + 1 < chars.length && MARK.test(chars[i + 1]!)) t += chars[++i]!;
    const geresh = i + 1 < chars.length && GERESH.test(chars[i + 1]!);
    const base = t[0]!;
    let hit = false;
    if (sound === 's') hit = base === 'ס';
    else if (sound === 'sh') hit = base === 'ש' && !t.includes('\u05C2');
    else if (sound === 'ts') hit = (base === 'צ' || base === 'ץ') && !geresh;
    else if (sound === 'ch') hit = (base === 'צ' || base === 'ץ') && geresh;
    if (hit && geresh) t += chars[++i]!;
    out.push({ t, hit });
  }
  return out;
}

// Text with the target-sound letters lit in the sound's colour.
export function TargetText({ text, sound, color }: { text: string; sound: TargetSound; color?: string }) {
  const c = color ?? TARGET_COLOR[sound];
  return (
    <>
      {targetSpans(text, sound).map((p, i) =>
        p.hit ? (
          <span key={i} className="target-letter" style={{ color: c }} data-testid="target-letter">
            {p.t}
          </span>
        ) : (
          <span key={i}>{p.t}</span>
        ),
      )}
    </>
  );
}

export function WordCard({
  word,
  theme = 'arena',
  showNikud = true,
  big = false,
  compact = false,
}: {
  word: PracticeWord;
  theme?: 'arena' | 'garden';
  showNikud?: boolean;
  big?: boolean;
  compact?: boolean; // one row: picture + word (leaves room for the avatar coach)
}) {
  const display = showNikud && word.textWithNikud ? word.textWithNikud : word.text;
  const bg =
    theme === 'arena'
      ? 'bg-gradient-to-br from-arena-surface to-slate-800 text-white border border-white/10'
      : 'bg-gradient-to-br from-white to-amber-50 text-slate-900 border border-amber-100';
  if (compact) {
    return (
      <div
        className={`word-pop flex items-center justify-center gap-3 rounded-[1.75rem] py-2 pe-6 ps-2 ${bg} ${theme === 'arena' ? 'shadow-lg shadow-black/30' : 'shadow-md'}`}
        data-testid="word-card"
      >
        <span
          className={`flex h-14 w-14 items-center justify-center rounded-2xl text-4xl ${theme === 'arena' ? 'bg-white/10' : 'bg-amber-100'}`}
          aria-hidden="true"
        >
          {wordEmoji(word)}
        </span>
        <span className="text-[2.6rem] font-black leading-tight" lang="he" dir="rtl">
          {theme === 'arena' ? <TargetText text={display} sound={word.sound} /> : display}
        </span>
      </div>
    );
  }
  return (
    <div
      className={`flex flex-col items-center justify-center gap-3 rounded-3xl p-6 ${bg}`}
      data-testid="word-card"
    >
      <div className={big ? 'text-7xl' : 'text-6xl'} aria-hidden="true">
        {wordEmoji(word)}
      </div>
      <div
        className={`text-center font-black leading-tight ${big ? 'text-5xl' : 'text-4xl'}`}
        lang="he"
        dir="rtl"
      >
        {display}
      </div>
      <SoundBadge sound={word.sound} />
    </div>
  );
}
