import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TOPICS, dailyNoteUrl, pastDates, topicLeads } from '../src/lib/dailyNote';

describe('每日一卦的白話摘要', () => {
  const files = readdirSync('src/content/gua').filter((f) => f.endsWith('.md'));

  it('64 卦都有感情、工作、財運的開頭說明', () => {
    expect(files).toHaveLength(64);
    for (const f of files) {
      const leads = topicLeads(readFileSync(`src/content/gua/${f}`, 'utf8'));
      for (const t of TOPICS) expect(leads[t].length, `${f} ${t}`).toBeGreaterThan(5);
    }
  });

  it('缺少段落時會報錯', () => {
    expect(() => topicLeads('## 問感情\n\n好好相處。\n')).toThrow('問工作');
    expect(() => topicLeads('## 問感情\n\n- 直接列點\n')).toThrow('問感情');
  });

  it('網址補零、往前日期可跨月跨年', () => {
    expect(dailyNoteUrl(3)).toBe('/gua/note/03.json');
    expect(pastDates('2027-01-02', 3)).toEqual(['2027-01-01', '2026-12-31', '2026-12-30']);
  });
});
