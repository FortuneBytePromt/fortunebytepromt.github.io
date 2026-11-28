// 每日一卦（藍圖 C）：以台灣日期為種子，同一天所有人得到同一卦，可分享、可回訪。
import { castByNumbers, MIN_NUMBER, MAX_NUMBER, type Reading } from './iching';

/** 台灣時區的日期字串 YYYY-MM-DD */
export function taipeiDate(now: Date = new Date()): string {
  // en-CA 的日期格式即為 YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** FNV-1a 32 位元雜湊 */
function fnv1a(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32 決定性亂數 */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 某日期的三個起卦數字（100–999，決定性） */
export function dailyNumbers(date: string): [number, number, number] {
  const rng = mulberry32(fnv1a(`fortunebyte-daily:${date}`));
  const span = MAX_NUMBER - MIN_NUMBER + 1;
  const pick = () => MIN_NUMBER + Math.floor(rng() * span);
  return [pick(), pick(), pick()];
}

export function dailyReading(date: string = taipeiDate()): Reading {
  return castByNumbers(...dailyNumbers(date));
}
