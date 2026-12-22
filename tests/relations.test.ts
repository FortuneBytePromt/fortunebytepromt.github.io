import { describe, expect, it } from 'vitest';
import { relationsOf } from '../src/lib/relations';

describe('卦與卦的關係', () => {
  it('水澤節：互卦頤、覆卦渙，六爻之卦依序為坎、屯、需、兌、臨、中孚', () => {
    const r = relationsOf(60);
    expect([r.hu.num, r.fu.num]).toEqual([27, 59]);
    expect(r.changed.map((h) => h.num)).toEqual([29, 3, 5, 58, 19, 61]);
  });
  it('64 卦都查得到；之卦同一爻再變一次會回到本卦', () => {
    for (let n = 1; n <= 64; n++) {
      relationsOf(n).changed.forEach((h, i) => expect(relationsOf(h.num).changed[i].num).toBe(n));
    }
  });
});
