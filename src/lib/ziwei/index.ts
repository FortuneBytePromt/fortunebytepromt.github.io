// 紫微斗數排盤（北派・飛星四化）。純函式、無外部狀態；規則與出處見 docs/ziwei-rules.md，
// 驗證見 tests/ziwei.rules.test.ts（規則表、手算範例、不變量）與 tests/ziwei.oracle.test.ts（與 iztro 差分比對）。
import lunarFun from '../vendor/lunarFun.js';

export const STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'] as const;
export const BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'] as const;
export const PALACE_NAMES = ['命宮', '兄弟', '夫妻', '子女', '財帛', '疾厄', '遷移', '交友', '官祿', '田宅', '福德', '父母'] as const;
export const MAJOR_STARS = ['紫微', '天機', '太陽', '武曲', '天同', '廉貞', '天府', '太陰', '貪狼', '巨門', '天相', '天梁', '七殺', '破軍'] as const;
export const HUA = ['祿', '權', '科', '忌'] as const;
/** 時辰名稱與鐘錶時間（子時跨日，另以早子／晚子區分） */
export const HOUR_RANGES = ['23–01', '01–03', '03–05', '05–07', '07–09', '09–11', '11–13', '13–15', '15–17', '17–19', '19–21', '21–23'] as const;

export const MIN_YEAR = 1901;
export const MAX_YEAR = 2099;

export type Gender = '男' | '女';
export type Hua = (typeof HUA)[number];
export type StarKind = 'major' | 'lucky' | 'bad' | 'other';

/** 十干四化〔祿、權、科、忌〕（北派通行版：庚陽武陰同、壬梁紫左武） */
export const SIHUA: readonly (readonly [string, string, string, string])[] = [
  ['廉貞', '破軍', '武曲', '太陽'], // 甲
  ['天機', '天梁', '紫微', '太陰'], // 乙
  ['天同', '天機', '文昌', '廉貞'], // 丙
  ['太陰', '天同', '天機', '巨門'], // 丁
  ['貪狼', '太陰', '右弼', '天機'], // 戊
  ['武曲', '貪狼', '天梁', '文曲'], // 己
  ['太陽', '武曲', '太陰', '天同'], // 庚
  ['巨門', '太陽', '文曲', '文昌'], // 辛
  ['天梁', '紫微', '左輔', '武曲'], // 壬
  ['破軍', '巨門', '太陰', '貪狼'], // 癸
];

const BUREAU_NAMES: Record<number, string> = { 2: '水二局', 3: '木三局', 4: '金四局', 5: '土五局', 6: '火六局' };

export interface SolarInput {
  year: number;
  month: number;
  day: number;
  /** 0–23 */
  hour: number;
  minute: number;
}

export interface LunarDate {
  year: number;
  month: number;
  day: number;
  isLeap: boolean;
}

/** 排盤所需的最小資料（閏月已依規則換成實際排盤用的月份） */
export interface BirthData {
  yearStem: number;
  yearBranch: number;
  /** 排盤用月份 1–12 */
  month: number;
  /** 農曆日 1–30 */
  day: number;
  /** 時辰地支序號：子 0 … 亥 11 */
  hour: number;
  gender: Gender;
}

export interface ChartStar {
  name: string;
  kind: StarKind;
  /** 生年四化 */
  hua?: Hua;
}

export interface Palace {
  branch: number;
  stem: number;
  name: (typeof PALACE_NAMES)[number];
  isShen: boolean;
  stars: ChartStar[];
  /** 大限虛歲〔起, 迄〕 */
  decade: [number, number];
  /** 小限虛歲（前 10 輪） */
  minorAges: number[];
  /** 宮干飛化：化祿／權／科／忌落入的宮位地支 */
  flies: Record<Hua, number>;
  /** 離心自化（宮干所化之星在本宮） */
  selfHua: Hua[];
}

export interface Chart {
  gender: Gender;
  /** 國曆輸入時的出生日期（晚子時已換到隔天前的原始日期） */
  solar?: SolarInput;
  /** 農曆生日（晚子時已換到隔天） */
  lunar?: LunarDate;
  /** 排盤用月份（閏月依十五日為界調整後） */
  chartMonth: number;
  yearStem: number;
  yearBranch: number;
  hourBranch: number;
  ming: number;
  shen: number;
  bureau: { num: number; name: string };
  /** 大限是否順行（陽男陰女） */
  forward: boolean;
  mingZhu: string;
  shenZhu: string;
  /** 以地支序號為索引：palaces[0] 是子宮 */
  palaces: Palace[];
}

const mod = (n: number, m: number) => ((n % m) + m) % m;
const mod12 = (n: number) => mod(n, 12);

// ── 基本規則 ────────────────────────────────────────────────

/** 命宮：寅宮起正月順數至生月，再起子時逆數至生時 */
export const mingBranch = (month: number, hour: number) => mod12(2 + month - 1 - hour);
/** 身宮：寅宮起正月順數至生月，再起子時順數至生時 */
export const shenBranch = (month: number, hour: number) => mod12(2 + month - 1 + hour);

/** 五虎遁：由年干推該地支宮的天干 */
export function palaceStem(yearStem: number, branch: number): number {
  const yinStem = (2 * (yearStem % 5) + 2) % 10; // 甲己丙、乙庚戊、丙辛庚、丁壬壬、戊癸甲
  return mod(yinStem + mod12(branch - 2), 10);
}

/** 納音五行局：甲子起每兩組干支一個納音，依「金火木土金火水土金木水土…」循環 */
const NAYIN_ELEMENT = '金火木土金火水土金木水土火木水金火木土金火水土金木水土火木水';
const ELEMENT_BUREAU: Record<string, number> = { 水: 2, 木: 3, 金: 4, 土: 5, 火: 6 };
export function nayinBureau(stem: number, branch: number): number {
  if (stem % 2 !== branch % 2) throw new Error('干支陰陽不相配');
  // 六十甲子序號：k ≡ stem (mod 10)、k ≡ branch (mod 12)
  let k = stem;
  while (k % 12 !== branch) k += 10;
  return ELEMENT_BUREAU[NAYIN_ELEMENT[Math.floor(k / 2)]];
}

/** 安紫微：找最小 x 使 (日 + x) 整除局數，商 q；寅宮起 1 數到 q，x 偶數順進、奇數逆退 x 宮 */
export function ziweiBranch(bureau: number, day: number): number {
  let x = 0;
  while ((day + x) % bureau !== 0) x++;
  const q = (day + x) / bureau;
  const base = 2 + q - 1;
  return mod12(x % 2 === 0 ? base + x : base - x);
}

const ZIWEI_SYSTEM: [string, number][] = [['紫微', 0], ['天機', -1], ['太陽', -3], ['武曲', -4], ['天同', -5], ['廉貞', -8]];
const TIANFU_SYSTEM: [string, number][] = [['天府', 0], ['太陰', 1], ['貪狼', 2], ['巨門', 3], ['天相', 4], ['天梁', 5], ['七殺', 6], ['破軍', 10]];

/** 年支三合局：寅午戌 0、申子辰 1、巳酉丑 2、亥卯未 3 */
function triad(branch: number): 0 | 1 | 2 | 3 {
  if ([2, 6, 10].includes(branch)) return 0;
  if ([8, 0, 4].includes(branch)) return 1;
  if ([5, 9, 1].includes(branch)) return 2;
  return 3;
}

const LUCUN = [2, 3, 5, 6, 5, 6, 8, 9, 11, 0]; // 甲寅 乙卯 丙巳 丁午 戊巳 己午 庚申 辛酉 壬亥 癸子
const KUI_YUE: [number, number][] = [
  [1, 7], // 甲 丑未
  [0, 8], // 乙 子申
  [11, 9], // 丙 亥酉
  [11, 9], // 丁 亥酉
  [1, 7], // 戊 丑未
  [0, 8], // 己 子申
  [1, 7], // 庚 丑未
  [6, 2], // 辛 午寅
  [3, 5], // 壬 卯巳
  [3, 5], // 癸 卯巳
];
const HUO_START = [1, 2, 3, 9]; // 依三合：寅午戌丑、申子辰寅、巳酉丑卯、亥卯未酉
const LING_START = [3, 10, 10, 10]; // 寅午戌卯，其餘戌
const TIANMA = [8, 2, 11, 5]; // 寅午戌申、申子辰寅、巳酉丑亥、亥卯未巳
const MINOR_START = [4, 10, 7, 1]; // 小限：寅午戌辰、申子辰戌、巳酉丑未、亥卯未丑

const MING_ZHU = ['貪狼', '巨門', '祿存', '文曲', '廉貞', '武曲', '破軍', '武曲', '廉貞', '文曲', '祿存', '巨門'];
const SHEN_ZHU = ['火星', '天相', '天梁', '天同', '文昌', '天機', '火星', '天相', '天梁', '天同', '文昌', '天機'];

/** 計算全部星曜所在地支 */
export function placeStars(b: BirthData, bureau: number): [string, StarKind, number][] {
  const list: [string, StarKind, number][] = [];
  const zw = ziweiBranch(bureau, b.day);
  const tf = mod12(4 - zw);
  for (const [n, off] of ZIWEI_SYSTEM) list.push([n, 'major', mod12(zw + off)]);
  for (const [n, off] of TIANFU_SYSTEM) list.push([n, 'major', mod12(tf + off)]);

  const m = b.month - 1;
  const h = b.hour;
  const t = triad(b.yearBranch);
  const lc = LUCUN[b.yearStem];
  list.push(
    ['左輔', 'lucky', mod12(4 + m)],
    ['右弼', 'lucky', mod12(10 - m)],
    ['文昌', 'lucky', mod12(10 - h)],
    ['文曲', 'lucky', mod12(4 + h)],
    ['天魁', 'lucky', KUI_YUE[b.yearStem][0]],
    ['天鉞', 'lucky', KUI_YUE[b.yearStem][1]],
    ['擎羊', 'bad', mod12(lc + 1)],
    ['陀羅', 'bad', mod12(lc - 1)],
    ['火星', 'bad', mod12(HUO_START[t] + h)],
    ['鈴星', 'bad', mod12(LING_START[t] + h)],
    ['地空', 'bad', mod12(11 - h)],
    ['地劫', 'bad', mod12(11 + h)],
    ['祿存', 'other', lc],
    ['天馬', 'other', TIANMA[t]],
    ['紅鸞', 'other', mod12(3 - b.yearBranch)],
    ['天喜', 'other', mod12(9 - b.yearBranch)],
  );
  return list;
}

const KIND_ORDER: Record<StarKind, number> = { major: 0, lucky: 1, bad: 2, other: 3 };

/** 由排盤資料計算整張盤 */
export function computeChart(b: BirthData): Chart {
  if (!(b.month >= 1 && b.month <= 12) || !(b.day >= 1 && b.day <= 30) || !(b.hour >= 0 && b.hour <= 11)) {
    throw new Error('排盤資料超出範圍');
  }
  const ming = mingBranch(b.month, b.hour);
  const shen = shenBranch(b.month, b.hour);
  const stems = Array.from({ length: 12 }, (_, br) => palaceStem(b.yearStem, br));
  const bureauNum = nayinBureau(stems[ming], ming);
  const forward = (b.yearStem % 2 === 0) === (b.gender === '男');

  const starPos = new Map<string, number>();
  const placed = placeStars(b, bureauNum);
  for (const [name, , br] of placed) starPos.set(name, br);
  const birthHua = new Map<string, Hua>(SIHUA[b.yearStem].map((n, k) => [n, HUA[k]]));

  const minorStart = MINOR_START[triad(b.yearBranch)];
  const minorDir = b.gender === '男' ? 1 : -1;

  const palaces: Palace[] = Array.from({ length: 12 }, (_, br) => {
    const stars: ChartStar[] = placed
      .filter(([, , pos]) => pos === br)
      .map(([name, kind]) => (birthHua.has(name) ? { name, kind, hua: birthHua.get(name) } : { name, kind }))
      .sort((x, y) => KIND_ORDER[x.kind] - KIND_ORDER[y.kind]);
    const k = forward ? mod12(br - ming) : mod12(ming - br);
    const firstAge = mod12((br - minorStart) * minorDir) + 1;
    const flies = Object.fromEntries(HUA.map((hh, i) => [hh, starPos.get(SIHUA[stems[br]][i])!])) as Record<Hua, number>;
    return {
      branch: br,
      stem: stems[br],
      name: PALACE_NAMES[mod12(ming - br)],
      isShen: br === shen,
      stars,
      decade: [bureauNum + 10 * k, bureauNum + 10 * k + 9],
      minorAges: Array.from({ length: 10 }, (_, i) => firstAge + 12 * i),
      flies,
      selfHua: HUA.filter((hh) => flies[hh] === br),
    };
  });

  return {
    gender: b.gender,
    chartMonth: b.month,
    yearStem: b.yearStem,
    yearBranch: b.yearBranch,
    hourBranch: b.hour,
    ming,
    shen,
    bureau: { num: bureauNum, name: BUREAU_NAMES[bureauNum] },
    forward,
    mingZhu: MING_ZHU[ming],
    shenZhu: SHEN_ZHU[b.yearBranch],
    palaces,
  };
}

// ── 曆法 ────────────────────────────────────────────────────

const daysInSolarMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** 國曆可排盤範圍：1901-02-19（農曆 1901 年正月初一）至 2099-12-31 */
export const MIN_SOLAR = '1901-02-19';
export const MAX_SOLAR = '2099-12-31';
const RANGE_MSG = `國曆日期需在 ${MIN_SOLAR} 至 ${MAX_SOLAR} 之間`;

function assertSolar(y: number, m: number, d: number) {
  if (!Number.isInteger(y) || y < MIN_YEAR || y > MAX_YEAR) throw new Error(RANGE_MSG);
  if (!Number.isInteger(m) || m < 1 || m > 12) throw new Error('月份不正確');
  if (!Number.isInteger(d) || d < 1 || d > daysInSolarMonth(y, m)) throw new Error('日期不存在');
  if (y === MIN_YEAR && (m === 1 || (m === 2 && d < 19))) throw new Error(RANGE_MSG);
}

/** 國曆 → 農曆 */
export function solarToLunar(year: number, month: number, day: number): LunarDate {
  assertSolar(year, month, day);
  const [ly, lm, ld, isLeap] = lunarFun.gregorianToLunal(year, month, day);
  return { year: ly, month: lm, day: ld, isLeap: Boolean(isLeap) };
}

/** 該農曆年的閏月（無則 0） */
export function leapMonthOf(lunarYear: number): number {
  const info = lunarFun.toJSON(lunarYear, lunarFun.LUNAR_INFO.YEAR_INFO[lunarYear - lunarFun.LUNAR_INFO.MIN_YEAR]);
  return info ? info.runMonth : 0;
}

/** 農曆月天數 */
export function lunarMonthDays(lunarYear: number, month: number, isLeap: boolean): number {
  return lunarFun.getLunarMonthNumberDays(lunarYear, month, isLeap);
}

/** 閏月以十五日為界：初一～十五算本月、十六以後算下個月 */
export function chartMonthOf(l: LunarDate): number {
  if (!l.isLeap || l.day <= 15) return l.month;
  return (l.month % 12) + 1;
}

/** 鐘錶時間 → 時辰地支序號（23:00 起為子時） */
export const hourBranchOf = (hour: number) => Math.floor((hour + 1) / 2) % 12;

function birthFromLunar(l: LunarDate, hour: number, gender: Gender): BirthData {
  return {
    yearStem: mod(l.year - 4, 10),
    yearBranch: mod12(l.year - 4),
    month: chartMonthOf(l),
    day: l.day,
    hour,
    gender,
  };
}

/** 以國曆生日排盤；23:00 以後（晚子時）以隔天的農曆日排盤 */
export function chartFromSolar(s: SolarInput, gender: Gender): Chart {
  assertSolar(s.year, s.month, s.day);
  if (!(Number.isInteger(s.hour) && s.hour >= 0 && s.hour <= 23)) throw new Error('時間不正確');
  let { year, month, day } = s;
  if (s.hour === 23) {
    const next = new Date(Date.UTC(year, month - 1, day + 1));
    year = next.getUTCFullYear();
    month = next.getUTCMonth() + 1;
    day = next.getUTCDate();
    if (year > MAX_YEAR) throw new Error(RANGE_MSG);
  }
  const lunar = solarToLunar(year, month, day);
  const chart = computeChart(birthFromLunar(lunar, hourBranchOf(s.hour), gender));
  return { ...chart, solar: s, lunar };
}

/** 以農曆生日與時辰排盤（子時請填該時辰所屬的農曆日） */
export function chartFromLunar(l: LunarDate, hour: number, gender: Gender): Chart {
  if (!Number.isInteger(l.year) || l.year < MIN_YEAR || l.year > MAX_YEAR) throw new Error(`年份需在 ${MIN_YEAR}–${MAX_YEAR}`);
  if (!Number.isInteger(l.month) || l.month < 1 || l.month > 12) throw new Error('月份不正確');
  if (l.isLeap && leapMonthOf(l.year) !== l.month) throw new Error(`農曆 ${l.year} 年沒有閏${l.month}月`);
  if (!Number.isInteger(l.day) || l.day < 1 || l.day > lunarMonthDays(l.year, l.month, l.isLeap)) throw new Error('農曆日期不存在');
  if (!Number.isInteger(hour) || hour < 0 || hour > 11) throw new Error('時辰不正確');
  const lunar = { ...l };
  const chart = computeChart(birthFromLunar(lunar, hour, gender));
  return { ...chart, lunar };
}

export const LUNAR_MONTHS = ['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'] as const;

/** 農曆日：初一…初十、十一…十九、二十、廿一…廿九、三十 */
export function lunarDayText(d: number): string {
  const n = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
  if (d <= 10) return `初${n[d]}`;
  if (d < 20) return `十${n[d - 10]}`;
  if (d === 20) return '二十';
  if (d < 30) return `廿${n[d - 20]}`;
  return '三十';
}

/** 農曆日期文字，例「庚午年四月廿三」「癸卯年閏二月十六」 */
export function lunarLabel(l: LunarDate): string {
  return `${STEMS[mod(l.year - 4, 10)]}${BRANCHES[mod12(l.year - 4)]}年${l.isLeap ? '閏' : ''}${LUNAR_MONTHS[l.month - 1]}月${lunarDayText(l.day)}`;
}
