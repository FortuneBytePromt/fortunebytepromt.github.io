import { describe, expect, it } from 'vitest';
import { aggregate, toPublicStats, type FeedbackRow } from '../src/lib/stats';
import { buildPrompt, workerPayload } from '../src/lib/prompt';
import { castByNumbers } from '../src/lib/iching';
import { guaNumFromKey } from '../src/lib/records';

const rows = (n: number, gua: string, type: string, fb: string): FeedbackRow[] =>
  Array.from({ length: n }, () => ({ baseGua: gua, questionType: type, feedback: fb }));

describe('靈驗率彙總', () => {
  it('只計算有回饋的紀錄', () => {
    const a = aggregate([...rows(3, '11_地天泰', '工作', '準'), ...rows(1, '11_地天泰', '工作', '不準'), { baseGua: '11_地天泰' }]);
    expect(a.overall).toEqual({ accurate: 3, inaccurate: 1, total: 4, rate: 0.75 });
    expect(a.byGua.get(11)?.total).toBe(4);
  });

  it('公開版本過濾樣本數不足的類別', () => {
    const data = [...rows(8, '11_地天泰', '工作', '準'), ...rows(4, '11_地天泰', '工作', '不準'), ...rows(5, '01_乾為天', '感情', '準')];
    const p = toPublicStats(data, 10);
    expect(Object.keys(p.byGua)).toEqual(['11']); // 乾只有 5 筆，不公開
    expect(p.byGua['11']).toMatchObject({ accurate: 8, inaccurate: 4, total: 12 });
    expect(Object.keys(p.byType)).toEqual(['工作']);
    expect(p.totalFeedback).toBe(17);
  });

  it('忽略無效的卦鍵與回饋值', () => {
    const a = aggregate([{ baseGua: 'xx', feedback: '準' }, { baseGua: '99_假卦', feedback: '準' }, { baseGua: '01_乾為天', feedback: '還好' }]);
    expect(a.overall.total).toBe(2);
    expect(a.byGua.size).toBe(0);
  });
});

describe('提示詞與 payload', () => {
  const r = castByNumbers(104, 107, 103);

  it('提示詞含本卦、變爻與之互覆卦', () => {
    const p = buildPrompt(r, '新工作適合我嗎');
    expect(p).toContain('我想問 新工作適合我嗎 這件事');
    expect(p).toContain(`爻辭：${r.base.key} ${r.yao.pos} ${r.yao.text}`);
    expect(p).toContain(`之卦：${r.changed.key} 互卦：${r.hu.key} 覆卦：${r.fu.key}`);
  });

  it('Worker payload 欄位與後端相符', () => {
    expect(Object.keys(workerPayload(r, '工作', 'Q')).sort()).toEqual(
      ['baseLabel', 'changedJson', 'fuJson', 'guaCi', 'huJson', 'question', 'questionType', 'yaoName', 'yaoText', 'yaoXiang'].sort(),
    );
  });

  it('guaNumFromKey', () => {
    expect(guaNumFromKey('11_地天泰')).toBe(11);
    expect(guaNumFromKey('99_x')).toBeNull();
    expect(guaNumFromKey(undefined)).toBeNull();
  });
});
