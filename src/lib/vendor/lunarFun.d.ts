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
};
export default lunarFun;
