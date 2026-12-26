import type { ChildId, PracticeSession } from './types';

// The sticker album: a motivation layer derived purely from completed practice
// sessions. There is no sticker table — every completed session earns exactly
// one sticker, chosen by the session's ordinal for that child, so the album is
// fully reproducible from the sessions store and survives export/import.
//
// Every STICKERS_PER_PAGE stickers fill a themed page, and a full page unlocks
// that page's golden sticker. Each child has his own set and only ever sees his
// own album: nothing here compares the two children.

export const STICKERS_PER_PAGE = 6;

export interface Sticker {
  id: string;
  emoji: string;
  label: string; // Hebrew, for screen readers and Lavi's caption
  frame: string; // frame color (hex)
  golden?: boolean;
}

interface PageTheme {
  title: string;
  emoji: string;
  golden: { emoji: string; label: string };
  stickers: [string, string][]; // [emoji, label] x STICKERS_PER_PAGE
}

// Lavi (7.5): arena — sport, space, power animals, power symbols.
const LAVI_PAGES: PageTheme[] = [
  {
    title: 'זירת הספורט',
    emoji: '🏟️',
    golden: { emoji: '🏆', label: 'גביע הזירה' },
    stickers: [
      ['⚽', 'כדורגל'],
      ['🏀', 'כדורסל'],
      ['🎾', 'טניס'],
      ['🏈', 'פוטבול'],
      ['🥊', 'כפפת אגרוף'],
      ['🛹', 'סקייטבורד'],
    ],
  },
  {
    title: 'מסע לחלל',
    emoji: '🚀',
    golden: { emoji: '🌟', label: 'כוכב הזהב' },
    stickers: [
      ['🚀', 'טיל'],
      ['🪐', 'שבתאי'],
      ['🌙', 'ירח'],
      ['☄️', 'כוכב שביט'],
      ['🛸', 'חללית'],
      ['🛰️', 'לוויין'],
    ],
  },
  {
    title: 'חיות כוח',
    emoji: '🦁',
    golden: { emoji: '👑', label: 'כתר האריה' },
    stickers: [
      ['🦁', 'אריה'],
      ['🐯', 'נמר'],
      ['🦅', 'נשר'],
      ['🦈', 'כריש'],
      ['🐺', 'זאב'],
      ['🐉', 'דרקון'],
    ],
  },
  {
    title: 'גיבורי הכוח',
    emoji: '⚡',
    golden: { emoji: '🥇', label: 'מדליית זהב' },
    stickers: [
      ['⚡', 'ברק'],
      ['🛡️', 'מגן'],
      ['🔥', 'אש'],
      ['💎', 'יהלום'],
      ['🎯', 'מטרה'],
      ['🏹', 'קשת'],
    ],
  },
];

// Niv (3.5): garden — flowers, farm friends, fruit, little creatures.
const NIV_PAGES: PageTheme[] = [
  {
    title: 'הגינה פורחת',
    emoji: '🌻',
    golden: { emoji: '🌞', label: 'שמש זהב' },
    stickers: [
      ['🌻', 'חמנייה'],
      ['🌷', 'צבעוני'],
      ['🌼', 'פרח'],
      ['🍄', 'פטרייה'],
      ['🌱', 'נבט'],
      ['🌈', 'קשת בענן'],
    ],
  },
  {
    title: 'חברים בחווה',
    emoji: '🐮',
    golden: { emoji: '👑', label: 'כתר זהב' },
    stickers: [
      ['🐰', 'ארנב'],
      ['🐥', 'אפרוח'],
      ['🐮', 'פרה'],
      ['🐷', 'חזיר'],
      ['🐑', 'כבשה'],
      ['🐴', 'סוס'],
    ],
  },
  {
    title: 'פירות טעימים',
    emoji: '🍓',
    golden: { emoji: '🌟', label: 'כוכב זהב' },
    stickers: [
      ['🍓', 'תות'],
      ['🍎', 'תפוח'],
      ['🍌', 'בננה'],
      ['🍉', 'אבטיח'],
      ['🍇', 'ענבים'],
      ['🍒', 'דובדבן'],
    ],
  },
  {
    title: 'חברים קטנים',
    emoji: '🐞',
    golden: { emoji: '🏆', label: 'גביע זהב' },
    stickers: [
      ['🐞', 'פרת משה רבנו'],
      ['🦋', 'פרפר'],
      ['🐝', 'דבורה'],
      ['🐛', 'זחל'],
      ['🐌', 'חילזון'],
      ['🐢', 'צב'],
    ],
  },
];

const PAGES: Record<ChildId, PageTheme[]> = { lavi: LAVI_PAGES, niv: NIV_PAGES };

const FRAMES: Record<ChildId, string[]> = {
  lavi: ['#22d3ee', '#818cf8', '#a78bfa', '#f472b6', '#34d399', '#f59e0b'],
  niv: ['#a3e635', '#fbbf24', '#fb7185', '#60a5fa', '#34d399', '#fb923c'],
};

export const GOLD_FRAME = '#f59e0b';

/** Number of distinct regular stickers per child before the set cycles. */
export const stickerSetSize = (childId: ChildId) => PAGES[childId].length * STICKERS_PER_PAGE;

const themeAt = (childId: ChildId, pageIndex: number) => {
  const pages = PAGES[childId];
  return pages[((pageIndex % pages.length) + pages.length) % pages.length]!;
};

/** The regular sticker for a child's n-th completed session (0-based). Cycles. */
export function stickerAt(childId: ChildId, ordinal: number): Sticker {
  const n = stickerSetSize(childId);
  const i = ((ordinal % n) + n) % n;
  const theme = themeAt(childId, Math.floor(i / STICKERS_PER_PAGE));
  const [emoji, label] = theme.stickers[i % STICKERS_PER_PAGE]!;
  return { id: `${childId}-${i}`, emoji, label, frame: FRAMES[childId][i % STICKERS_PER_PAGE]! };
}

/** The golden sticker that a full page unlocks. */
export function goldenStickerFor(childId: ChildId, pageIndex: number): Sticker {
  const pages = PAGES[childId].length;
  const t = themeAt(childId, pageIndex);
  return { id: `${childId}-gold-${pageIndex % pages}`, emoji: t.golden.emoji, label: t.golden.label, frame: GOLD_FRAME, golden: true };
}

/** A page's title. The set cycles after its last page; later rounds are numbered. */
export function pageTitle(childId: ChildId, pageIndex: number): { title: string; emoji: string } {
  const t = themeAt(childId, pageIndex);
  const round = Math.floor(pageIndex / PAGES[childId].length) + 1;
  return { title: round > 1 ? `${t.title} · סיבוב ${round}` : t.title, emoji: t.emoji };
}

/** Did this child take part in the session? Sibling sessions count for each participant. */
export function tookPart(childId: ChildId, s: PracticeSession): boolean {
  if (s.childId === childId) return true;
  // Sibling mode is always played together; older rows may lack the list.
  if (s.childId === 'siblings') return (s.participantChildIds ?? ['lavi', 'niv']).includes(childId);
  return false;
}

/**
 * The sessions that earned this child a sticker, oldest first. Ordered by
 * completion time (ISO strings sort chronologically), then start time, then id,
 * so the order — and therefore each sticker — never changes when later
 * sessions are added.
 */
export function stickerSessions(childId: ChildId, sessions: PracticeSession[]): PracticeSession[] {
  const key = (s: PracticeSession) => [s.completedAt ?? '', s.startedAt ?? '', s.id] as const;
  return sessions
    .filter((s) => !!s.completedAt && tookPart(childId, s))
    .sort((a, b) => {
      const ka = key(a);
      const kb = key(b);
      for (let i = 0; i < ka.length; i++) {
        if (ka[i]! < kb[i]!) return -1;
        if (ka[i]! > kb[i]!) return 1;
      }
      return 0;
    });
}

export interface EarnedSticker extends Sticker {
  ordinal: number;
  sessionId: string;
  earnedAt: string;
}

export interface AlbumPage {
  index: number;
  title: string;
  emoji: string;
  slots: (EarnedSticker | null)[]; // always STICKERS_PER_PAGE long
  earned: number;
  remaining: number;
  complete: boolean;
  golden: Sticker;
}

export interface Album {
  childId: ChildId;
  total: number; // regular stickers earned (= completed sessions)
  goldens: number; // full pages
  pages: AlbumPage[]; // every started page, plus the next empty page after a full one
  currentPage: number; // the page holding the newest sticker
}

export function buildAlbum(childId: ChildId, sessions: PracticeSession[]): Album {
  const earned: EarnedSticker[] = stickerSessions(childId, sessions).map((s, ordinal) => ({
    ...stickerAt(childId, ordinal),
    ordinal,
    sessionId: s.id,
    earnedAt: s.completedAt!,
  }));
  const total = earned.length;
  const pageCount = Math.floor(total / STICKERS_PER_PAGE) + 1;
  const pages: AlbumPage[] = Array.from({ length: pageCount }, (_, index) => {
    const slots = Array.from({ length: STICKERS_PER_PAGE }, (_, j) => earned[index * STICKERS_PER_PAGE + j] ?? null);
    const n = slots.filter(Boolean).length;
    return {
      index,
      ...pageTitle(childId, index),
      slots,
      earned: n,
      remaining: STICKERS_PER_PAGE - n,
      complete: n === STICKERS_PER_PAGE,
      golden: goldenStickerFor(childId, index),
    };
  });
  return {
    childId,
    total,
    goldens: Math.floor(total / STICKERS_PER_PAGE),
    pages,
    currentPage: total === 0 ? 0 : Math.floor((total - 1) / STICKERS_PER_PAGE),
  };
}

export interface SessionSticker {
  sticker: EarnedSticker;
  page: AlbumPage;
  /** This session's sticker was the last one on its page: the golden sticker is unlocked. */
  completesPage: boolean;
  total: number;
}

/** The sticker a given session earned for this child, or undefined if it earned none. */
export function stickerForSession(childId: ChildId, sessions: PracticeSession[], sessionId: string): SessionSticker | undefined {
  const album = buildAlbum(childId, sessions);
  for (const page of album.pages) {
    const sticker = page.slots.find((s) => s?.sessionId === sessionId);
    if (sticker) {
      return {
        sticker,
        page,
        completesPage: page.complete && sticker.ordinal % STICKERS_PER_PAGE === STICKERS_PER_PAGE - 1,
        total: album.total,
      };
    }
  }
  return undefined;
}

/** "עוד 2 מדבקות לדף!" — always phrased as what is still to come, never a deficit. */
export function remainingText(remaining: number): string {
  if (remaining <= 0) return 'הדף מלא!';
  if (remaining === 1) return 'עוד מדבקה אחת לדף!';
  return `עוד ${remaining} מדבקות לדף!`;
}
