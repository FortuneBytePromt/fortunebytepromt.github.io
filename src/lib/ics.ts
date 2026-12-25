// 每日一卦的行事曆訂閱檔（iCalendar，RFC 5545）。純函式，由 src/pages/daily.ics.ts 在建置時呼叫。
import { SITE } from '../config';
import { dailyReading } from './daily';
import { guaciBody } from './iching';

/** 每一天的說明只需要白話摘要的這幾個欄位 */
export interface IcsNote {
  summary: string;
  yao: { plain: string; advice: string }[];
}

/** 訂閱檔涵蓋的天數：建置日前 7 天到之後約 13 個月，每次部署都會往後延 */
export const PAST_DAYS = 7;
export const TOTAL_DAYS = 400;

const DAY_MS = 86_400_000;

/** 日期加減天數（YYYY-MM-DD） */
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** 文字欄位跳脫：反斜線、分號、逗號與換行 */
export function escapeText(text: string): string {
  return text.replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
}

/** 每行最多 75 個位元組（UTF-8），續行以一個空白開頭；不會切在一個字的中間 */
export function foldLine(line: string): string {
  const enc = new TextEncoder();
  const rows: string[] = [];
  let row = '';
  let size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (size + n > 75) {
      rows.push(row);
      row = ' ';
      size = 1;
    }
    row += ch;
    size += n;
  }
  rows.push(row);
  return rows.join('\r\n');
}

function dayEvent(date: string, noteOf: (num: number) => IcsNote): string[] {
  const { base, changed, changeIndex, yao } = dailyReading(date);
  const note = noteOf(base.num);
  const { plain, advice } = note.yao[changeIndex];
  const compact = date.replace(/-/g, '');
  const description = [
    advice,
    '',
    `今日變爻 ${yao.pos}：${plain}`,
    `${base.name}：${note.summary}`,
    `卦辭：${guaciBody(base)}`,
    `之卦：${changed.name}`,
    '',
    `完整解讀：${SITE.url}/daily.html`,
  ].join('\n');
  return [
    'BEGIN:VEVENT',
    `UID:daily-${compact}@fortunebytepromt.github.io`,
    `DTSTAMP:${compact}T000000Z`,
    `DTSTART;VALUE=DATE:${compact}`,
    `DTEND;VALUE=DATE:${addDays(date, 1).replace(/-/g, '')}`,
    `SUMMARY:${escapeText(`今日一卦：${base.name}・${yao.pos}`)}`,
    `DESCRIPTION:${escapeText(description)}`,
    `URL:${SITE.url}/daily.html`,
    // 不佔用時間，別人查空檔時不會顯示忙碌
    'TRANSP:TRANSPARENT',
    'END:VEVENT',
  ];
}

/** 從 today 前 PAST_DAYS 天起，共 days 天的全天活動 */
export function dailyCalendar(today: string, noteOf: (num: number) => IcsNote, days: number = TOTAL_DAYS): string {
  const start = addDays(today, -PAST_DAYS);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//FortuneByte//Daily Hexagram//ZH-TW',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:每日一卦',
    'X-WR-TIMEZONE:Asia/Taipei',
    'REFRESH-INTERVAL;VALUE=DURATION:P7D',
    'X-PUBLISHED-TTL:P7D',
    ...Array.from({ length: days }, (_, i) => dayEvent(addDays(start, i), noteOf)).flat(),
    'END:VCALENDAR',
  ];
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
