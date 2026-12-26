import { describe, expect, it } from 'vitest';
import { targetWords } from '@/lib/targets';

describe('targetWords', () => {
  it('finds each sound and keeps them apart', () => {
    expect(targetWords('הַסּוּס אוֹכֵל סָלָט', 's')).toEqual(['הַסּוּס', 'סָלָט']);
    expect(targetWords('הַשּׁוּעָל יָשֵׁן', 'sh')).toEqual(['הַשּׁוּעָל', 'יָשֵׁן']);
    expect(targetWords('הַצָּב מָצָא צַעֲצוּעַ', 'ts')).toEqual(['הַצָּב', 'מָצָא', 'צַעֲצוּעַ']);
    expect(targetWords('הַצִ׳יטָה רָאֲתָה אֶת צ׳אַרְלִי', 'ch')).toEqual(['הַצִ׳יטָה', 'צ׳אַרְלִי']);
  });
  it('tells sin (s) from shin (sh) when vocalized', () => {
    expect(targetWords('שָׂמֵחַ', 's')).toEqual(['שָׂמֵחַ']);
    expect(targetWords('שָׂמֵחַ', 'sh')).toEqual([]);
  });
  it('does not count צ׳ as צ, and finds the ch in קטשופ', () => {
    expect(targetWords('צִ׳יפְּס', 'ts')).toEqual([]);
    expect(targetWords('קֶטְשׁוּפּ', 'ch')).toEqual(['קֶטְשׁוּפּ']);
    expect(targetWords('קֶטְשׁוּפּ', 'sh')).toEqual([]);
    expect(targetWords('סֶנְדְוִויץ׳', 'ch')).toEqual(['סֶנְדְוִויץ׳']);
  });
  it('splits on maqaf and strips punctuation', () => {
    expect(targetWords('צ׳יק־צ׳ק!', 'ch')).toEqual(['צ׳יק', 'צ׳ק']);
  });
});
