import { describe, expect, it } from 'vitest';
import { HEXAGRAMS } from '../src/lib/iching';
import { MIRROR_PAIRS, mirrorOf, shortName } from '../src/lib/mirror';
import { relationsOf } from '../src/lib/relations';

describe('倒過來看', () => {
  it('只收 7 組、10 個卦，沒有卦重複', () => {
    expect(MIRROR_PAIRS).toHaveLength(7);
    const nums = HEXAGRAMS.filter((h) => mirrorOf(h.num)).map((h) => h.num);
    expect(nums).toEqual([1, 27, 28, 41, 42, 43, 44, 62, 63, 64]);
    const all = MIRROR_PAIRS.flatMap((p) => (p.a[0] === p.b[0] ? [p.a[0]] : [p.a[0], p.b[0]]));
    expect(new Set(all).size).toBe(all.length);
  });

  it('對面的卦是覆卦，爻位上下顛倒，兩句都有重複的詞', () => {
    for (const p of MIRROR_PAIRS) {
      const m = mirrorOf(p.a[0])!;
      const [a, b] = m.lines;
      expect(relationsOf(a.gua.num).fu.num, a.gua.name).toBe(b.gua.num);
      expect(a.place + b.place, a.gua.name).toBe(7);
      expect(a.yao.text, a.gua.name).toContain(m.shared);
      expect(b.yao.text, b.gua.name).toContain(m.shared);
    }
  });

  it('從哪一卦看，就把那一卦的爻和提醒放在前面', () => {
    expect(mirrorOf(41)!.lines.map((l) => l.short + l.yao.pos)).toEqual(['損六五', '益六二']);
    expect(mirrorOf(42)!.lines.map((l) => l.short + l.yao.pos)).toEqual(['益六二', '損六五']);
    expect(mirrorOf(42)!.lines[0].tip).toBe(mirrorOf(41)!.lines[1].tip);
  });

  it('解讀裡提到的爻名和引用的字，都在這兩爻裡', () => {
    for (const p of MIRROR_PAIRS) {
      const { lines, reading } = mirrorOf(p.a[0])!;
      for (const pos of reading.match(/[初上][九六]|[九六][二三四五]/g) ?? [])
        expect(lines.map((l) => l.yao.pos), reading).toContain(pos);
      for (const [, q] of reading.matchAll(/「([^」]+)」/g))
        expect(lines.some((l) => l.yao.text.includes(q)), q).toBe(true);
      for (const t of [reading, ...p.tips]) expect(t.trim(), t).toMatch(/。$/);
    }
  });

  it('卦名簡稱', () => {
    expect(['乾為天', '山澤損', '雷山小過'].map(shortName)).toEqual(['乾', '損', '小過']);
  });
});
