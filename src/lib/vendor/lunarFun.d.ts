// lunarFun（https://github.com/iilu/lunarFun）用到的方法型別宣告
declare const lunarFun: {
  /** 公曆轉農曆：回傳 [農曆年, 月, 日, 是否閏月] */
  gregorianToLunal(year: number, month: number, day: number): [number, number, number, boolean];
  /** 天干，例「丙」 */
  getHeavenlyStems(year: number): string;
  /** 地支，例「午」 */
  getEarthlyBranches(year: number): string;
  /** 農曆日期文字，例「十月初八」 */
  formatLunarDate(year: number, month: number, day: number, isRun?: boolean): string;
  /** 農曆月天數（isRun＝該月為閏月） */
  getLunarMonthNumberDays(year: number, month: number, isRun?: boolean): number;
  /** 解析年份資料：閏月（runMonth，無則 0）與各月天數 */
  toJSON(year: number, numStr: string | number): { runMonth: number; runMonthDays: number; monthsDays: number[] } | '';
  LUNAR_INFO: { MIN_YEAR: number; MAX_YEAR: number; YEAR_INFO: (string | number)[] };
};
export default lunarFun;
