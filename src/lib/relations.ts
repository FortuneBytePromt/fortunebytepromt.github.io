// 卦與卦的關係，沿用起卦程式推算（tests/relations.test.ts）。
import { castByNumbers, type Hexagram } from './iching';

/** 某卦的互卦、覆卦，以及六爻各自變動後的之卦（由初爻到上爻） */
export function relationsOf(num: number): { hu: Hexagram; fu: Hexagram; changed: Hexagram[] } {
  for (let lower = 1; lower <= 8; lower++) {
    for (let upper = 1; upper <= 8; upper++) {
      const r = castByNumbers(lower, upper, 1);
      if (r.base.num !== num) continue;
      return { hu: r.hu, fu: r.fu, changed: [1, 2, 3, 4, 5, 6].map((i) => castByNumbers(lower, upper, i).changed) };
    }
  }
  throw new Error(`沒有第 ${num} 卦`);
}
