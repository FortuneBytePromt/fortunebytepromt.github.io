import { describe, expect, it } from 'vitest';
import { QUESTION_TYPES } from '../src/config';
import { careLine, daysAgoLabel, pickFollowUp, snoozeUntil } from '../src/lib/followup';
import { mergeRecords, type RecordCache } from '../src/lib/recordCache';
import type { DivinationRecord } from '../src/lib/records';

const T = (s: string) => Date.parse(s); // 含時區的 ISO 字串
const NOW = T('2026-12-04T09:00:00+08:00');

let seq = 0;
const rec = (p: Partial<DivinationRecord>): DivinationRecord => ({
  id: `r${++seq}`,
  uid: 'u',
  questionType: '工作',
  question: '這份工作適合我嗎',
  baseGua: '11_地天泰',
  changedGua: '19_地澤臨',
  yao: '九二',
  time: T('2026-12-03T21:00:00+08:00'),
  updated: 0,
  ...p,
});

describe('隔天回訪 pickFollowUp', () => {
  it('昨天問、沒回饋 → 問', () => {
    const r = rec({});
    expect(pickFollowUp([r], NOW)?.id).toBe(r.id);
  });
  it('今天（台灣時間）問的不追問，即使 UTC 是前一天', () => {
    expect(pickFollowUp([rec({ time: T('2026-12-04T00:30:00+08:00') })], NOW)).toBeNull();
  });
  it('已回饋、沒填問題、超過 14 天都不問', () => {
    expect(
      pickFollowUp(
        [rec({ feedback: '準' }), rec({ question: '  ' }), rec({ time: T('2026-11-15T10:00:00+08:00') })],
        NOW,
      ),
    ).toBeNull();
  });
  it('remindAfter：-1 不再問；未到期先不問；到期再問', () => {
    expect(pickFollowUp([rec({ remindAfter: -1 })], NOW)).toBeNull();
    expect(pickFollowUp([rec({ remindAfter: NOW + 1000 })], NOW)).toBeNull();
    expect(pickFollowUp([rec({ remindAfter: NOW - 1000 })], NOW)).not.toBeNull();
  });
  it('今天關閉過的跳過，改問下一筆；多筆取最近', () => {
    const a = rec({ question: '面試會上嗎', time: T('2026-12-01T10:00:00+08:00') });
    const b = rec({ question: '他會回訊息嗎', time: T('2026-12-02T10:00:00+08:00') });
    expect(pickFollowUp([a, b], NOW)?.id).toBe(b.id);
    expect(pickFollowUp([a, b], NOW, new Set([b.id]))?.id).toBe(a.id);
  });
  it('同一題連占多次：其中一筆處理過，重複的都不再問', () => {
    const a = rec({ question: '沒救了 放到尾盤嗎', time: T('2026-12-02T10:00:00+08:00') });
    const b = rec({ question: '沒救了，放到尾盤嗎？', time: T('2026-12-02T10:00:07+08:00') });
    expect(pickFollowUp([a, b], NOW, new Set([b.id]))).toBeNull();
    expect(pickFollowUp([a, { ...b, feedback: '準' }], NOW)).toBeNull();
    expect(pickFollowUp([a, { ...b, remindAfter: NOW + 1 }], NOW)).toBeNull();
  });
  it('天數文字與延後', () => {
    expect(daysAgoLabel(T('2026-12-03T23:59:00+08:00'), NOW)).toBe('昨天');
    expect(daysAgoLabel(T('2026-12-02T08:00:00+08:00'), NOW)).toBe('前天');
    expect(daysAgoLabel(T('2026-11-29T08:00:00+08:00'), NOW)).toBe('5 天前');
    expect(snoozeUntil(NOW) - NOW).toBe(3 * 86_400_000);
  });
});

describe('紀錄快取 mergeRecords', () => {
  const empty: RecordCache = { v: 1, syncedAt: 0, complete: false, records: [] };
  it('同 id 以新資料為準、依時間新到舊、syncedAt 取最大 updated', () => {
    const a = rec({ id: 'a', time: 1, updated: 10 });
    const b = rec({ id: 'b', time: 2, updated: 20 });
    let c = mergeRecords(empty, [a, b]);
    expect(c.records.map((r) => r.id)).toEqual(['b', 'a']);
    expect(c.syncedAt).toBe(20);
    c = mergeRecords(c, [{ ...a, feedback: '準', updated: 30 }]);
    expect(c.records.find((r) => r.id === 'a')?.feedback).toBe('準');
    expect(c.records).toHaveLength(2);
    expect(c.syncedAt).toBe(30);
  });
  it('舊資料沒有 updatedAt（0）不會讓 syncedAt 倒退', () => {
    const c = mergeRecords({ ...empty, syncedAt: 50 }, [rec({ updated: 0 })]);
    expect(c.syncedAt).toBe(50);
  });
});

describe('careLine', () => {
  it('下拉選單每個類型（其他除外）都有專屬的關心語', () => {
    const generic = careLine('其他');
    for (const t of QUESTION_TYPES.filter((t) => t !== '其他')) expect(careLine(t), t).not.toBe(generic);
  });
});
