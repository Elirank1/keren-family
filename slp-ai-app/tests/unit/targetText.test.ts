import { describe, expect, it } from 'vitest';
import { targetSpans } from '@/components/WordCard';

const hits = (text: string, sound: Parameters<typeof targetSpans>[1]) =>
  targetSpans(text, sound).filter((p) => p.hit).map((p) => p.t);

describe('target letters', () => {
  it('finds ס with its nikud', () => {
    expect(hits('סַל', 's')).toEqual(['סַ']);
    expect(hits('מִסְדְּרוֹן', 's')).toEqual(['סְ']);
  });
  it('ש but not שׂ', () => {
    expect(hits('שֶׁמֶשׁ', 'sh')).toEqual(['שֶׁ', 'שׁ']);
    expect(hits('שָׂמֵחַ', 'sh')).toEqual([]);
  });
  it('separates צ from צ׳', () => {
    expect(hits('צָב', 'ts')).toEqual(['צָ']);
    expect(hits('צ׳יפְּס', 'ts')).toEqual([]);
    expect(hits('צ׳יפְּס', 'ch')).toEqual(['צ׳']);
    expect(hits("צ'ופר", 'ch')).toEqual(["צ'"]);
  });
  it('keeps the text intact', () => {
    const t = 'הַסּוּס נוֹסֵעַ בַּמַּסְלוּל.';
    expect(targetSpans(t, 's').map((p) => p.t).join('')).toBe(t);
  });
});
