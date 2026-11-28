// 新起卦模組必須與舊站 fortune.html 的結果「完全一致」。
// fixture 由 tools/gen-legacy-golden.mjs 直接執行舊程式碼產生（384 組 = 所有有效組合）。
import { describe, expect, it } from 'vitest';
import golden from './fixtures/legacy-golden.json';
import { castByNumbers, HEXAGRAMS, linesOf, validateNumbers, guaciBody, getHexagram } from '../src/lib/iching';

type Case = {
  n: [number, number, number];
  out: {
    baseJsonKey: string;
    baseYaoName: string;
    yaoText: string;
    changedJson: string;
    huJson: string;
    fuJson: string;
  };
};

describe('castByNumbers 與舊演算法一致', () => {
  const cases = golden as Case[];

  it('涵蓋 384 組', () => {
    expect(cases).toHaveLength(384);
  });

  it.each(cases.map((c) => [c.n.join(','), c] as const))('%s', (_label, c) => {
    const r = castByNumbers(...c.n);
    expect({
      baseJsonKey: r.base.key,
      baseYaoName: r.yao.pos,
      yaoText: r.yao.text,
      changedJson: r.changed.key,
      huJson: r.hu.key,
      fuJson: r.fu.key,
    }).toEqual(c.out);
  });

  it('只取決於餘數：同餘數的不同數字結果相同', () => {
    const a = castByNumbers(104, 105, 102);
    const b = castByNumbers(104 + 8 * 50, 105 + 8 * 70, 102 + 6 * 100);
    expect(b.base.key).toBe(a.base.key);
    expect(b.yao.pos).toBe(a.yao.pos);
  });
});

describe('資料完整性', () => {
  it('64 卦、每卦 6 爻', () => {
    expect(HEXAGRAMS).toHaveLength(64);
    for (const h of HEXAGRAMS) expect(h.yao).toHaveLength(6);
  });

  it('linesOf：乾全陽、坤全陰、泰為下三陽上三陰', () => {
    expect(linesOf(1)).toEqual(Array(6).fill('yang'));
    expect(linesOf(2)).toEqual(Array(6).fill('yin'));
    expect(linesOf(11)).toEqual(['yang', 'yang', 'yang', 'yin', 'yin', 'yin']);
  });

  it('linesOf 與起卦的 lines 一致', () => {
    for (const c of golden as Case[]) {
      const r = castByNumbers(...c.n);
      expect(linesOf(r.base.num)).toEqual(r.lines.map((b) => (b ? 'yin' : 'yang')));
    }
  });

  it('guaciBody 去掉卦名前綴', () => {
    expect(guaciBody(getHexagram(11))).toBe('泰，小往大來，吉亨。');
  });
});

describe('validateNumbers', () => {
  it('合法', () => expect(validateNumbers([100, 555, 999])).toBeNull());
  it('缺數字', () => expect(validateNumbers([100, null, 999])).not.toBeNull());
  it('超出範圍', () => expect(validateNumbers([99, 555, 999])).not.toBeNull());
  it('非整數', () => expect(validateNumbers([100.5, 555, 999])).not.toBeNull());
});
