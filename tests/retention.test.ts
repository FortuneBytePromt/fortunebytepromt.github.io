import { describe, expect, it } from 'vitest';
import { dailyNumbers, dailyReading, taipeiDate } from '../src/lib/daily';
import { EMPTY_STREAK, parseStreak, previousDate, visit } from '../src/lib/streak';

describe('每日一卦', () => {
  it('同一天結果固定', () => {
    expect(dailyNumbers('2026-11-28')).toEqual(dailyNumbers('2026-11-28'));
    expect(dailyReading('2026-11-28').base.key).toBe(dailyReading('2026-11-28').base.key);
  });

  it('數字落在 100–999', () => {
    for (let d = 1; d <= 28; d++) {
      for (const n of dailyNumbers(`2026-02-${String(d).padStart(2, '0')}`)) {
        expect(n).toBeGreaterThanOrEqual(100);
        expect(n).toBeLessThanOrEqual(999);
      }
    }
  });

  it('一年內分布到多種卦（非固定少數幾卦）', () => {
    const seen = new Set<number>();
    for (let i = 0; i < 365; i++) {
      const date = new Date(Date.UTC(2026, 0, 1) + i * 86_400_000).toISOString().slice(0, 10);
      seen.add(dailyReading(date).base.num);
    }
    expect(seen.size).toBeGreaterThan(50);
  });

  it('台灣時區跨日：UTC 16:00 已是台灣隔天', () => {
    expect(taipeiDate(new Date('2026-11-28T15:59:00Z'))).toBe('2026-11-28');
    expect(taipeiDate(new Date('2026-11-28T16:00:00Z'))).toBe('2026-11-29');
  });
});

describe('連續天數', () => {
  it('previousDate 跨月跨年', () => {
    expect(previousDate('2026-03-01')).toBe('2026-02-28');
    expect(previousDate('2027-01-01')).toBe('2026-12-31');
  });

  it('連續、同日、中斷', () => {
    let s = visit(EMPTY_STREAK, '2026-11-26');
    expect(s.count).toBe(1);
    s = visit(s, '2026-11-27');
    expect(s.count).toBe(2);
    expect(visit(s, '2026-11-27')).toBe(s); // 同日不變
    s = visit(s, '2026-11-30'); // 中斷
    expect(s).toEqual({ count: 1, best: 2, lastDate: '2026-11-30' });
  });

  it('parseStreak 擋掉髒資料', () => {
    expect(parseStreak(null)).toEqual(EMPTY_STREAK);
    expect(parseStreak({ count: -3, best: 'x', lastDate: 'yesterday' })).toEqual(EMPTY_STREAK);
    expect(parseStreak({ count: 4, best: 9, lastDate: '2026-11-28' })).toEqual({
      count: 4,
      best: 9,
      lastDate: '2026-11-28',
    });
  });
});
