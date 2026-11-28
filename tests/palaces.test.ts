import { describe, expect, it } from 'vitest';
import { PALACES, palaceOf } from '../src/lib/palaces';
import { getHexagram } from '../src/lib/iching';

describe('京房八宮', () => {
  it('八宮各 8 卦，恰好涵蓋 64 卦各一次', () => {
    expect(PALACES).toHaveLength(8);
    const all = PALACES.flatMap((p) => p.hexagrams);
    expect(all).toHaveLength(64);
    expect(new Set(all).size).toBe(64);
  });

  it('每宮第一卦為八純卦（本宮）', () => {
    const names = PALACES.map((p) => getHexagram(p.hexagrams[0]).name);
    expect(names).toEqual(['乾為天', '兌為澤', '離為火', '震為雷', '巽為風', '坎為水', '艮為山', '坤為地']);
  });

  it('與傳統八宮表一致（抽查乾宮、兌宮）', () => {
    const qian = PALACES.find((p) => p.palace === '乾')!;
    expect(qian.hexagrams.map((n) => getHexagram(n).name)).toEqual([
      '乾為天', '天風姤', '天山遯', '天地否', '風地觀', '山地剝', '火地晉', '火天大有',
    ]);
    const dui = PALACES.find((p) => p.palace === '兌')!;
    expect(dui.hexagrams.map((n) => getHexagram(n).name)).toEqual([
      '兌為澤', '澤水困', '澤地萃', '澤山咸', '水山蹇', '地山謙', '雷山小過', '雷澤歸妹',
    ]);
  });

  it('palaceOf：地天泰為坤宮三世卦、火天大有為乾宮歸魂卦', () => {
    expect(palaceOf(11)).toMatchObject({ stage: '三世' });
    expect(palaceOf(11).palace.palace).toBe('坤');
    expect(palaceOf(14).palace.palace).toBe('乾');
    expect(palaceOf(14).stage).toBe('歸魂');
  });
});
