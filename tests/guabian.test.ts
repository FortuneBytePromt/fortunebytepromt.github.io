import { describe, expect, it } from 'vitest';
import data from '../src/data/guabian.json';
import { HEXAGRAMS, linesOf } from '../src/lib/iching';
import { dayanReading, type DayanReading, type LineNumber } from '../src/lib/dayan';
import { SHOWCASE, imageOf, readChange } from '../src/lib/guabian';
import { IMAGES } from '../src/lib/scene';

/** 由本卦、之卦造出六個數 */
function reading(from: number, to: number): DayanReading {
  const a = linesOf(from);
  const b = linesOf(to);
  return dayanReading(a.map((x, i): LineNumber => (x === 'yin' ? (x === b[i] ? 8 : 6) : x === b[i] ? 7 : 9)));
}
const num = (name: string) => HEXAGRAMS.find((h) => h.name === name)!.num;

describe('卦變資料', () => {
  it('八卦互變 56 種、不變 8 種、六十四卦起訖，一條都不缺', () => {
    const pairs = IMAGES.flatMap((a) => IMAGES.filter((b) => b !== a).map((b) => a + b));
    expect(Object.keys(data.pairs).sort()).toEqual(pairs.sort());
    expect(Object.keys(data.still).sort()).toEqual([...IMAGES].sort());
    expect(data.ends).toHaveLength(64);
    const texts = [...Object.values(data.pairs), ...Object.values(data.still), ...data.ends].flatMap((x) => Object.values(x));
    expect(texts).toHaveLength(56 * 5 + 8 * 2 + 64 * 2);
    for (const t of texts) expect(t.trim(), t).toBe(t);
    for (const t of texts) expect(t.length, t).toBeGreaterThan(1);
  });
});

describe('第一屏輪流出現的卦', () => {
  it('八種景在上面、下面各出現一次，而且每次都真的有爻在變', () => {
    expect(SHOWCASE.map((x) => x.outer).sort()).toEqual([...IMAGES].sort());
    expect(SHOWCASE.map((x) => x.inner).sort()).toEqual([...IMAGES].sort());
    SHOWCASE.forEach((x, i) => {
      const next = SHOWCASE[(i + 1) % SHOWCASE.length];
      expect(x.bits.some((b, k) => b !== next.bits[k]), `${x.name}→${next.name}`).toBe(true);
      expect(x.says.length, x.name).toBeGreaterThan(2);
    });
  });
});

describe('卦變讀法', () => {
  it('下卦是你、上卦是外面，方向沒有弄反', () => {
    for (const h of HEXAGRAMS) {
      const r = readChange(reading(h.num, h.num));
      const [up, low] = h.name[1] === '為' ? [h.name[2], h.name[2]] : [h.name[0], h.name[1]];
      expect([r.outer.from, r.inner.from], h.name).toEqual([up, low]);
    }
    expect(imageOf([0, 1, 1])).toBe('雷'); // 初爻是陽
  });

  it('4096 種都讀得出來，而且說的是真的有變的那一邊', () => {
    for (let a = 1; a <= 64; a++)
      for (let b = 1; b <= 64; b++) {
        const r = reading(a, b);
        expect(r.changed.num).toBe(b);
        const c = readChange(r);
        const low = r.moving.some((i) => i < 3);
        const up = r.moving.some((i) => i > 2);
        if (c.inner.changed !== low || c.outer.changed !== up) throw new Error(`${a}→${b} 誰變了判斷錯誤`);
        for (const s of [c.inner, c.outer]) if (!s.text || s.changed !== Boolean(s.image && s.guard)) throw new Error(`${a}→${b} 缺文字`);
        if (!c.start || !c.end || !c.headline || !c.detail || !c.rule) throw new Error(`${a}→${b} 缺文字`);
      }
  });

  it('屯變比：外面的雨沒變，你從雷變成地', () => {
    const c = readChange(reading(num('水雷屯'), num('水地比')));
    expect(c.headline).toBe('外面沒換，換的是你。');
    expect(c.inner).toMatchObject({ from: '雷', to: '地', changed: true, image: '雷聲收進土裡' });
    expect(c.outer).toMatchObject({ from: '水', to: '水', changed: false });
    expect(c.rule).toContain('以爻辭為準');
    expect([c.startLabel, c.endLabel]).toEqual(['眼前', '往後']);
  });

  it('特別的關係：對調、搬上去、搬下來、倒過來、全翻', () => {
    const notes = (a: string, b: string) => readChange(reading(num(a), num(b))).notes.join('');
    expect(notes('地天泰', '天地否')).toMatch(/全部相反.*倒過來.*對調/);
    expect(notes('水雷屯', '雷地豫')).toContain('「雷」，跑到上面去了');
    expect(notes('山水蒙', '澤山咸')).toContain('「山」，跑到下面來了');
    expect(notes('水雷屯', '山水蒙')).toContain('把「屯」整個倒過來，剛好得到「蒙」');
    expect(notes('水雷屯', '水地比')).toBe('');
    expect(notes('乾為天', '乾為天')).toBe('');
  });

  it('變爻越多，主從的說法跟著換', () => {
    const rule = (k: number) => readChange(dayanReading(Array.from({ length: 6 }, (_, i): LineNumber => (i < k ? 9 : 7)))).rule;
    expect(rule(0)).toContain('本卦卦辭');
    expect(rule(1)).toContain('以爻辭為準');
    expect(rule(2)).toContain('以爻辭為準');
    expect(rule(3)).toContain('兩卦的卦辭');
    expect(rule(5)).toContain('走到的這一卦');
    expect(rule(6)).toContain('六爻全動');
  });
});
