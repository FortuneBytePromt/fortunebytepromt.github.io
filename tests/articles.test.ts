import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { castByNumbers, getHexagram, linesOf } from '../src/lib/iching';

const read = (f: string) => readFileSync(new URL(`../src/content/articles/${f}`, import.meta.url), 'utf8');

describe('F_0002 三十二對卦（文章說明以此為準）', () => {
  const rows = [...read('F_0002.md').matchAll(/^\| \[(\d+) (\S+?)\]\(\/gua\/(\d+)\.html\)、\[(\d+) (\S+?)\]\(\/gua\/(\d+)\.html\) \| (\S+) \|/gm)];
  const relation = (a: number, b: number) => {
    const [x, y] = [linesOf(a), linesOf(b)];
    const fu = [...x].reverse().join() === y.join();
    const bian = x.every((l, i) => l !== y[i]);
    return fu && bian ? '兩者皆是' : fu ? '覆' : bian ? '變' : '無';
  };

  it('32 列依序涵蓋 64 卦，卦名、連結與關係都正確', () => {
    expect(rows).toHaveLength(32);
    rows.forEach(([, a, nameA, linkA, b, nameB, linkB, rel], i) => {
      expect([+a, +b, +linkA, +linkB]).toEqual([2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 2]);
      // 八純卦名為「乾為天」，其餘卦名去掉前兩字（上下卦）
      const short = (n: number) => getHexagram(n).name.replace(/為.$/, '').replace(/^[天澤火雷風水山地]{2}(?=.)/, '');
      expect([nameA, nameB]).toEqual([short(+a), short(+b)]);
      expect(rel, `${nameA}${nameB}`).toBe(relation(+a, +b));
    });
  });

  it('上下經各 18 個圖形（倒過來不變的卦算一個、其餘一對算一個）', () => {
    const shapes = (from: number, to: number) => {
      const set = new Set<string>();
      for (let n = from; n <= to; n++) set.add([linesOf(n).join(), [...linesOf(n)].reverse().join()].sort()[0]);
      return set.size;
    };
    expect([shapes(1, 30), shapes(31, 64)]).toEqual([18, 18]);
  });
});

it('F_0001 的驗算範例 327、518、645 為水山蹇九三，之卦水地比', () => {
  const r = castByNumbers(327, 518, 645);
  expect([r.base.name, r.yao.pos, r.changed.name]).toEqual(['水山蹇', '九三', '水地比']);
  const text = read('F_0001.md');
  expect(text).toContain(r.yao.text);
  expect(text).toContain(r.yao.xiang);
});
