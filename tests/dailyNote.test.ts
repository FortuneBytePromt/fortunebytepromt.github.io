import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import DailyAdvice from '../src/components/react/DailyAdvice';
import { dailyReading } from '../src/lib/daily';
import { dailyNoteUrl, pastDates, yaoTopics } from '../src/lib/dailyNote';
import { addDays } from '../src/lib/ics';
import { noteOf } from './helpers/notes';

/** 頁面上「今天的提醒」到「感情、工作、財運」的文字，不含後面的整卦背景 */
function adviceText(date: string): string {
  const reading = dailyReading(date);
  const notes = { base: noteOf(reading.base.num), changed: noteOf(reading.changed.num) };
  const html = renderToStaticMarkup(createElement(DailyAdvice, { reading, notes }));
  return html.split('id="daily-gua"')[0].replace(/<[^>]+>/g, '');
}

describe('每日一卦的白話', () => {
  it('感情、工作、財運照變爻說，每一爻都不同，也不是整卦的話', () => {
    for (let num = 1; num <= 64; num++) {
      const note = noteOf(num);
      const seen = new Set([note.replies[0][1], note.replies[0][0], note.replies[0][2]]);
      for (let yao = 0; yao < 6; yao++) {
        const list = yaoTopics(note, yao);
        expect(list.map((x) => x.topic)).toEqual(['感情', '工作', '財運']);
        for (const { text } of list) seen.add(text);
      }
      expect(seen.size, `第 ${num} 卦`).toBe(21);
    }
  });

  it('頁面的建議來自當天那一爻（恆卦上六講搖擺，不能寫成適合長期）', () => {
    const text = adviceText('2026-12-25');
    for (const s of ['今日變爻（上六）', '情緒一直搖擺，關係會散。先安定自己。', '一直改來改去，什麼都做不成。先停下來。', '頻繁進出會虧，停下來。'])
      expect(text).toContain(s);
    expect(text).not.toContain('長期');
  });

  it('連續一年，提醒、解讀和三個主題都對得上那天的爻，沒有混進整卦的話', () => {
    for (let n = 0; n < 366; n++) {
      const date = addDays('2026-12-25', n);
      const { base, changeIndex: i } = dailyReading(date);
      const note = noteOf(base.num);
      const text = adviceText(date);
      for (const s of [note.yao[i].advice, note.yao[i].plain, note.reading.yao[i], ...yaoTopics(note, i).map((x) => x.text)])
        expect(text, `${date} ${base.name}`).toContain(s);
      for (const s of [note.summary, note.guaci, ...note.replies[0].slice(0, 3)]) expect(text, `${date} ${base.name}`).not.toContain(s);
    }
  });

  it('網址補零、往前日期可跨月跨年', () => {
    expect(dailyNoteUrl(3)).toBe('/gua/note/03.json');
    expect(pastDates('2027-01-02', 3)).toEqual(['2027-01-01', '2026-12-31', '2026-12-30']);
  });
});
