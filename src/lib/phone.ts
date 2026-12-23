// 「放進手機」頁的判斷（純函式，可單元測試）：手機種類、是否在 App 內建瀏覽器、Google 日曆提醒連結。
import { SITE } from '../config';
import { addDays } from './ics';

export type Platform = 'ios' | 'android' | 'other';

export function detectPlatform(ua: string, maxTouchPoints = 0): Platform {
  if (/iPhone|iPad|iPod/.test(ua)) return 'ios';
  // iPadOS 的 Safari 會自稱 Macintosh，用觸控點數分辨
  if (/Macintosh/.test(ua) && maxTouchPoints > 1) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'other';
}

/** LINE、Facebook、Instagram、Threads 等 App 內建瀏覽器不能加到主畫面；回傳 App 名稱，一般瀏覽器回傳 null */
export function inAppBrowser(ua: string): string | null {
  if (/\bLine\//i.test(ua)) return 'LINE';
  if (/Instagram/.test(ua)) return 'Instagram';
  if (/Barcelona/.test(ua)) return 'Threads';
  if (/FBAN|FBAV|FB_IAB/.test(ua)) return 'Facebook';
  // Android 的 WebView 會在 UA 標示 wv
  if (/Android.*; wv\)/.test(ua)) return '這個 App';
  return null;
}

/** 在 Google 日曆新增「每天早上 8 點看今日一卦」的重複活動，從明天開始 */
export function googleReminderUrl(today: string): string {
  const day = addDays(today, 1).replace(/-/g, '');
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: '看今日一卦',
    details: `${SITE.url}/daily.html`,
    dates: `${day}T080000/${day}T080500`,
    ctz: 'Asia/Taipei',
    recur: 'RRULE:FREQ=DAILY',
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}
