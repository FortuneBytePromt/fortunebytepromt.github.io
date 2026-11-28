// 時間起卦與農曆顯示（由舊站 time.js 移植；now / rng 可注入以便測試）。
import lunarFun from './vendor/lunarFun.js';
import { MIN_NUMBER, MAX_NUMBER } from './iching';

const BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];

/** 0–23 時 → 時辰序號 1（子）… 12（亥） */
export function chineseHourNumber(hour: number): number {
  return Math.floor(((hour + 1) % 24) / 2) + 1;
}

export function chineseHourLabel(hour: number): string {
  return `${BRANCHES[chineseHourNumber(hour) - 1]}時`;
}

/**
 * 以農曆年支、月、日與時辰加上隨機數產生三個起卦數字。
 * 與舊站相同的時間因子，但結果落在 100–999（舊站可能產生不足三位數的數字）。
 */
export function getTimeBasedNumbers(
  now: Date = new Date(),
  rng: () => number = Math.random,
): [number, number, number] {
  const [ly, lm, ld] = lunarFun.gregorianToLunal(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const branch = BRANCHES.indexOf(lunarFun.getEarthlyBranches(ly)) + 1;
  const hourNum = chineseHourNumber(now.getHours());
  const span = MAX_NUMBER - MIN_NUMBER + 1;
  const make = (k: number) => MIN_NUMBER + ((Math.floor(rng() * 1000) + k) % span);
  const upper = make(branch + lm + ld);
  const lower = make(branch + lm + ld + hourNum);
  const changing = make(branch + lm + ld + hourNum);
  return [lower, upper, changing];
}

/** 例「農曆 丙午年 十月初八 申時」 */
export function lunarString(now: Date = new Date()): string {
  const [ly, lm, ld, isRun] = lunarFun.gregorianToLunal(now.getFullYear(), now.getMonth() + 1, now.getDate());
  // formatLunarDate 會帶「二零二六年」，前面已有干支年，去掉以免年份重複
  const date = lunarFun.formatLunarDate(ly, lm, ld, isRun).replace(/^.*?年/, '');
  return `農曆 ${lunarFun.getHeavenlyStems(ly)}${lunarFun.getEarthlyBranches(ly)}年 ${date} ${chineseHourLabel(now.getHours())}`;
}
