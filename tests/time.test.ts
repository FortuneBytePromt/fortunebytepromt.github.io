import { describe, expect, it } from 'vitest';
import { chineseHourLabel, chineseHourNumber, getTimeBasedNumbers, lunarString } from '../src/lib/time';

describe('時辰', () => {
  it('23 時與 0 時都是子時，1 時是丑時，22 時是亥時', () => {
    expect(chineseHourNumber(23)).toBe(1);
    expect(chineseHourNumber(0)).toBe(1);
    expect(chineseHourNumber(1)).toBe(2);
    expect(chineseHourNumber(22)).toBe(12);
    expect(chineseHourLabel(12)).toBe('午時');
  });
});

describe('時間起卦', () => {
  it('結果皆為 100–999', () => {
    const now = new Date(2026, 10, 28, 14, 30);
    for (const r of [0, 0.25, 0.5, 0.999999]) {
      for (const n of getTimeBasedNumbers(now, () => r)) {
        expect(n).toBeGreaterThanOrEqual(100);
        expect(n).toBeLessThanOrEqual(999);
      }
    }
  });

  it('注入相同的時間與亂數，結果固定', () => {
    const now = new Date(2026, 10, 28, 9, 0);
    expect(getTimeBasedNumbers(now, () => 0.42)).toEqual(getTimeBasedNumbers(now, () => 0.42));
  });

  it('農曆字串格式', () => {
    const s = lunarString(new Date(2026, 10, 28, 14, 0));
    expect(s).toMatch(/^農曆 \S{2}年 \S+ \S時$/);
    expect(s.match(/年/g)).toHaveLength(1); // 只有干支年，不重複「二零二六年」
  });
});
