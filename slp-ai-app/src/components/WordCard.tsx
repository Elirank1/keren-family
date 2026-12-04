import type { PracticeWord } from '@/lib/types';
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
  ts_tzav: '🐢', ts_tzel: '👤', ts_etz: '🌳', ts_hetz: '🏹', ts_beytsa: '🥚', ts_tzipor: '🐦',
  ts_tzalahat: '🍽️', ts_tznon: '🥗', ts_tzaatzua: '🧸', ts_matzlema: '📷', ts_kotz: '🌵', ts_notzetz: '✨',
  ts_nitzan: '🌱', ts_otzer: '🛑',
  ch_chips: '🍟', ch_chita: '🐆', ch_chili: '🌶️', ch_charlie: '🐶', ch_ketchup: '🍅', ch_sandwich: '🥪',
  ch_chikchak: '⚡',
};

export function wordEmoji(word: Pick<PracticeWord, 'category'> & { id?: string }): string {
  return (word.id && WORD_EMOJI[word.id]) || CATEGORY_EMOJI[word.category] || '🔤';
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
      <div className={`flex items-center justify-center gap-3 rounded-3xl px-5 py-2 ${bg}`} data-testid="word-card">
        <span className="text-4xl" aria-hidden="true">
          {wordEmoji(word)}
        </span>
        <span className="text-4xl font-black leading-tight" lang="he" dir="rtl">
          {display}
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
