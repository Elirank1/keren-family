import { describe, expect, it } from 'vitest';
import {
  STICKERS_PER_PAGE,
  buildAlbum,
  goldenStickerFor,
  pageTitle,
  remainingText,
  stickerAt,
  stickerForSession,
  stickerSessions,
  stickerSetSize,
} from '@/lib/stickers';
import type { ChildId, PracticeSession } from '@/lib/types';

// Minute n of a fixed day, as an ISO string (sorts chronologically).
const at = (n: number) => new Date(Date.UTC(2026, 11, 1, 8, n)).toISOString();

function session(
  id: string,
  childId: PracticeSession['childId'],
  minute: number | undefined,
  extra: Partial<PracticeSession> = {},
): PracticeSession {
  return {
    id,
    childId,
    sound: 's',
    missionId: `m_${id}`,
    startedAt: at(minute ?? 0),
    completedAt: minute === undefined ? undefined : at(minute),
    attemptIds: [],
    ...extra,
  };
}

const many = (child: ChildId, n: number, from = 0) =>
  Array.from({ length: n }, (_, i) => session(`${child}${from + i}`, child, from + i));

describe('sticker sets', () => {
  for (const child of ['lavi', 'niv'] as const) {
    it(`${child}: ~24 distinct stickers, full themed pages, distinct golden stickers`, () => {
      const n = stickerSetSize(child);
      expect(n).toBeGreaterThanOrEqual(24);
      expect(n % STICKERS_PER_PAGE).toBe(0);
      const set = Array.from({ length: n }, (_, i) => stickerAt(child, i));
      expect(new Set(set.map((s) => s.id)).size).toBe(n);
      expect(new Set(set.map((s) => s.emoji)).size).toBe(n);
      for (const s of set) {
        expect(s.emoji.length).toBeGreaterThan(0);
        expect(s.label).toMatch(/[\u0590-\u05FF]/); // Hebrew label
        expect(s.frame).toMatch(/^#[0-9a-f]{6}$/i);
      }
      const pages = n / STICKERS_PER_PAGE;
      const golds = Array.from({ length: pages }, (_, p) => goldenStickerFor(child, p));
      expect(new Set(golds.map((g) => g.id)).size).toBe(pages);
      expect(golds.every((g) => g.golden)).toBe(true);
      const titles = Array.from({ length: pages }, (_, p) => pageTitle(child, p).title);
      expect(new Set(titles).size).toBe(pages);
    });

    it(`${child}: cycles after the set and numbers the later rounds`, () => {
      const n = stickerSetSize(child);
      expect(stickerAt(child, n)).toEqual(stickerAt(child, 0));
      expect(stickerAt(child, n + 7)).toEqual(stickerAt(child, 7));
      const later = pageTitle(child, n / STICKERS_PER_PAGE);
      expect(later.title).toContain(pageTitle(child, 0).title);
      expect(later.title).toContain('2');
    });
  }

  it('each child has his own set', () => {
    const lavi = Array.from({ length: 24 }, (_, i) => stickerAt('lavi', i).emoji);
    const niv = Array.from({ length: 24 }, (_, i) => stickerAt('niv', i).emoji);
    expect(lavi).not.toEqual(niv);
    expect(stickerAt('lavi', 0).id).not.toBe(stickerAt('niv', 0).id);
  });
});

describe('stickers are derived from completed sessions', () => {
  it('an empty history is one empty page with 6 to go', () => {
    const album = buildAlbum('lavi', []);
    expect(album.total).toBe(0);
    expect(album.goldens).toBe(0);
    expect(album.pages).toHaveLength(1);
    expect(album.pages[0]!.slots).toEqual(Array(STICKERS_PER_PAGE).fill(null));
    expect(album.pages[0]!.remaining).toBe(6);
    expect(album.currentPage).toBe(0);
  });

  it('one sticker per completed session; incomplete sessions earn nothing', () => {
    const sessions = [session('a', 'lavi', 1), session('b', 'lavi', undefined), session('c', 'lavi', 3)];
    const album = buildAlbum('lavi', sessions);
    expect(album.total).toBe(2);
    expect(album.pages[0]!.slots.filter(Boolean).map((s) => s!.sessionId)).toEqual(['a', 'c']);
    expect(album.pages[0]!.remaining).toBe(4);
    expect(stickerForSession('lavi', sessions, 'b')).toBeUndefined();
  });

  it('is deterministic and independent of the order the store returns rows in', () => {
    const sessions = many('niv', 9);
    const a = buildAlbum('niv', sessions);
    const b = buildAlbum('niv', [...sessions].reverse());
    expect(b).toEqual(a);
    expect(buildAlbum('niv', sessions)).toEqual(a);
  });

  it('is stable when sessions are added: earlier stickers never change', () => {
    const first = many('lavi', 5);
    const before = buildAlbum('lavi', first).pages[0]!.slots;
    const after = buildAlbum('lavi', [...first, ...many('lavi', 4, 5), session('x', 'lavi', undefined)]);
    expect(after.pages[0]!.slots.slice(0, 5)).toEqual(before.slice(0, 5));
    expect(after.total).toBe(9);
    // the new sessions continue the sequence where it left off
    expect(after.pages[1]!.slots[0]).toMatchObject({ ...stickerAt('lavi', 6), ordinal: 6, sessionId: 'lavi6' });
  });

  it('is per child: the sibling never affects the album', () => {
    const sessions = [...many('lavi', 4), ...many('niv', 2, 10)];
    expect(buildAlbum('lavi', sessions).total).toBe(4);
    expect(buildAlbum('niv', sessions).total).toBe(2);
    expect(buildAlbum('niv', sessions).pages[0]!.slots[0]).toMatchObject(stickerAt('niv', 0));
    // adding sessions for Lavi leaves Niv's album exactly as it was
    expect(buildAlbum('niv', [...sessions, ...many('lavi', 8, 20)])).toEqual(buildAlbum('niv', sessions));
  });

  it('a shared sibling session earns a sticker for each child who took part', () => {
    const shared = session('sib', 'siblings', 5, { participantChildIds: ['niv', 'lavi'] });
    const sessions = [session('l1', 'lavi', 1), shared, session('n1', 'niv', 7)];
    expect(stickerSessions('lavi', sessions).map((s) => s.id)).toEqual(['l1', 'sib']);
    expect(stickerSessions('niv', sessions).map((s) => s.id)).toEqual(['sib', 'n1']);
    expect(stickerForSession('lavi', sessions, 'sib')?.sticker).toMatchObject(stickerAt('lavi', 1));
    expect(stickerForSession('niv', sessions, 'sib')?.sticker).toMatchObject(stickerAt('niv', 0));
  });

  it('a sibling session counts only for the listed participants; an unfinished one for nobody', () => {
    const onlyNiv = session('sib1', 'siblings', 2, { participantChildIds: ['niv'] });
    const unfinished = session('sib2', 'siblings', undefined, { participantChildIds: ['niv', 'lavi'] });
    const legacy = session('sib3', 'siblings', 3); // older row without the list: both played
    expect(stickerSessions('lavi', [onlyNiv, unfinished, legacy]).map((s) => s.id)).toEqual(['sib3']);
    expect(stickerSessions('niv', [onlyNiv, unfinished, legacy]).map((s) => s.id)).toEqual(['sib1', 'sib3']);
  });
});

describe('pages and golden stickers', () => {
  it('6 stickers fill a page, unlock its golden sticker and open the next empty page', () => {
    const sessions = many('lavi', 6);
    const album = buildAlbum('lavi', sessions);
    expect(album.goldens).toBe(1);
    expect(album.pages).toHaveLength(2);
    expect(album.pages[0]).toMatchObject({ complete: true, earned: 6, remaining: 0 });
    expect(album.pages[0]!.golden).toEqual(goldenStickerFor('lavi', 0));
    expect(album.pages[1]).toMatchObject({ complete: false, earned: 0, remaining: 6 });
    // the album opens on the page that holds the newest sticker (the full one)
    expect(album.currentPage).toBe(0);

    const sixth = stickerForSession('lavi', sessions, 'lavi5');
    expect(sixth?.completesPage).toBe(true);
    expect(sixth?.page.index).toBe(0);
    expect(stickerForSession('lavi', sessions, 'lavi4')?.completesPage).toBe(false);
  });

  it('a partial second page: the album opens there and counts what is left', () => {
    const album = buildAlbum('niv', many('niv', 10));
    expect(album.total).toBe(10);
    expect(album.goldens).toBe(1);
    expect(album.pages).toHaveLength(2);
    expect(album.currentPage).toBe(1);
    expect(album.pages[1]!.remaining).toBe(2);
    expect(album.pages[1]!.title).toBe(pageTitle('niv', 1).title);
  });

  it('page slots line up with ordinals across many pages', () => {
    const album = buildAlbum('lavi', many('lavi', 31));
    expect(album.pages).toHaveLength(6);
    expect(album.goldens).toBe(5);
    album.pages.forEach((p, pi) =>
      p.slots.forEach((s, j) => {
        if (s) expect(s.ordinal).toBe(pi * STICKERS_PER_PAGE + j);
      }),
    );
    expect(album.pages[5]!.earned).toBe(1);
  });

  it('remaining text is always forward-looking', () => {
    expect(remainingText(2)).toBe('עוד 2 מדבקות לדף!');
    expect(remainingText(1)).toBe('עוד מדבקה אחת לדף!');
    expect(remainingText(0)).toBe('הדף מלא!');
  });
});
