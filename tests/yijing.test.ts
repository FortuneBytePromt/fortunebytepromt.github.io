import { describe, expect, it } from 'vitest';
import { HEXAGRAMS } from '../src/lib/iching';
import { YIZHUAN, YIZHUAN_INTRO, guaReading } from '../src/lib/yijing';

const readings = HEXAGRAMS.map((h) => guaReading(h.num));
/** 每段解讀文字（不含原文） */
const texts = [
  ...readings.flatMap((r) => [
    r.overview,
    r.guaci,
    r.tuan.reading,
    r.xiang.reading,
    ...r.yao,
    ...(r.wenyan ?? []).map((w) => w.reading),
  ]),
  ...YIZHUAN.flatMap((b) => b.chapters.flatMap((c) => c.items.flatMap((i) => [i.plain, i.reading]))),
];
const bare = (s: string) => s.replace(/\s/g, '');

describe('六十四卦解讀', () => {
  it('每卦都有總說、卦辭、彖傳、大象，解讀筆數與爻數相同', () => {
    for (const h of HEXAGRAMS) {
      const r = guaReading(h.num);
      expect(r.yao, h.name).toHaveLength(h.yao.length + (h.yong ? 1 : 0));
      expect(r.tuan.text && r.xiang.text, h.name).toBeTruthy();
    }
  });

  it('只有乾、坤有文言', () => {
    expect(readings.filter((r) => r.wenyan).map((r) => r.num)).toEqual([1, 2]);
  });

  it('屯卦六三爻辭以「即鹿无虞」開頭', () => {
    expect(HEXAGRAMS[2].yao[2].text).toMatch(/^即鹿无虞/);
  });
});

describe('易傳解讀', () => {
  it('五篇原文字數與校過的底本一致', () => {
    const count = (slug: string) =>
      YIZHUAN.find((b) => b.slug === slug)!
        .chapters.flatMap((c) => c.items.flatMap((i) => i.text))
        .reduce((n, t) => n + bare(t).length, 0);
    expect(YIZHUAN.map((b) => [b.slug, count(b.slug)])).toEqual([
      ['xici-shang', 2846],
      ['xici-xia', 2688],
      ['shuogua', 1249],
      ['xugua', 1089],
      ['zagua', 319],
    ]);
  });

  it('每篇都有一句話介紹', () => {
    for (const b of YIZHUAN) expect(YIZHUAN_INTRO[b.slug], b.slug).toBeTruthy();
  });
});

describe('解讀文字', () => {
  it('沒有空白段落、引號成對、沒有殘留標記', () => {
    for (const t of texts) {
      expect(t.trim().length, t).toBeGreaterThan(3);
      expect(t.split('「').length, t).toBe(t.split('」').length);
      expect(t, t).not.toMatch(/\*\*|\{|\}|\[\[|\|/);
    }
  });
});
