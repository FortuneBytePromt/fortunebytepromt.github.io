import { describe, expect, it } from 'vitest';
import { dailyReading } from '../src/lib/daily';
import { PAST_DAYS, TOTAL_DAYS, addDays, dailyCalendar, escapeText, foldLine } from '../src/lib/ics';
import { detectPlatform, googleReminderUrl, inAppBrowser } from '../src/lib/phone';

const note = {
  summary: '順的時候,想好怎麼維持。',
  yao: Array.from({ length: 6 }, (_, i) => ({ plain: `第${i}爻白話；`, advice: `第${i}爻提醒` })),
};
const unfold = (ics: string) => ics.replace(/\r\n /g, '');

describe('每日一卦行事曆', () => {
  const ics = dailyCalendar('2026-12-24', () => note);

  it('每天一筆、日期連續不重複，跨年正確', () => {
    const starts = [...ics.matchAll(/DTSTART;VALUE=DATE:(\d{8})/g)].map((m) => m[1]);
    expect(starts).toHaveLength(TOTAL_DAYS);
    expect(starts[0]).toBe('20261217');
    expect(starts).toEqual(
      Array.from({ length: TOTAL_DAYS }, (_, i) => addDays('2026-12-24', i - PAST_DAYS).replace(/-/g, '')),
    );
    expect(new Set(ics.match(/UID:.+/g)).size).toBe(TOTAL_DAYS);
  });

  it('內容與網站當天的卦相同', () => {
    const r = dailyReading('2027-01-01');
    const event = unfold(ics).split('BEGIN:VEVENT').find((e) => e.includes('DATE:20270101\r\nDTEND'))!;
    expect(event).toContain('DTEND;VALUE=DATE:20270102');
    expect(event).toContain(`SUMMARY:今日一卦：${r.base.name}・${r.yao.pos}\r\n`);
    // 那一爻的提醒放最前面，整卦的話排在後面
    expect(event).toContain(`DESCRIPTION:第${r.changeIndex}爻提醒\\n\\n今日變爻 ${r.yao.pos}：第${r.changeIndex}爻白話`);
    expect(event).toContain(`\\n${r.base.name}：順的時候\\,想好`);
  });

  it('每行不超過 75 位元組且以 CRLF 換行', () => {
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    for (const line of ics.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
  });

  it('跳脫與折行可還原', () => {
    expect(escapeText('a;b,c\\d\ne')).toBe('a\\;b\\,c\\\\d\\ne');
    const long = 'DESCRIPTION:' + '卦𝌆a'.repeat(60);
    expect(unfold(foldLine(long))).toBe(long);
  });
});

describe('手機判斷', () => {
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile/15E148 Safari/604.1';
  const android = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile Safari/537.36';
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/26.0 Safari/605.1.15';

  it('分辨 iPhone、iPad、Android 與電腦', () => {
    expect(detectPlatform(iphone)).toBe('ios');
    expect(detectPlatform(mac, 5)).toBe('ios');
    expect(detectPlatform(mac, 0)).toBe('other');
    expect(detectPlatform(android)).toBe('android');
  });

  it('認出 App 內建瀏覽器，一般瀏覽器不誤判', () => {
    expect(inAppBrowser(`${iphone} Line/15.0.0`)).toBe('LINE');
    expect(inAppBrowser(`${iphone} Barcelona 400.0`)).toBe('Threads');
    expect(inAppBrowser(`${iphone} [FBAN/FBIOS;FBAV/500.0]`)).toBe('Facebook');
    expect(inAppBrowser('Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP1A; wv) Chrome/143')).toBe('這個 App');
    for (const ua of [iphone, android, mac]) expect(inAppBrowser(ua)).toBeNull();
  });

  it('提醒從明天早上 8 點開始、每天重複', () => {
    const q = new URL(googleReminderUrl('2026-12-31')).searchParams;
    expect(q.get('dates')).toBe('20270101T080000/20270101T080500');
    expect(q.get('recur')).toBe('RRULE:FREQ=DAILY');
  });
});
