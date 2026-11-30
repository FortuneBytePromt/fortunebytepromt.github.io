// 紫微斗數排盤（欽天門・欽天四化）。純函式、無外部狀態；規則與出處見 docs/ziwei-rules.md，
// 驗證見 tests/ziwei.rules.test.ts（規則表、手算範例、不變量）與 tests/ziwei.oracle.test.ts（與 iztro 差分比對）。
import lunarFun from '../vendor/lunarFun.js';

export const STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'] as const;
export const BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'] as const;
export const PALACE_NAMES = ['命宮', '兄弟', '夫妻', '子女', '財帛', '疾厄', '遷移', '交友', '官祿', '田宅', '福德', '父母'] as const;
export const MAJOR_STARS = ['紫微', '天機', '太陽', '武曲', '天同', '廉貞', '天府', '太陰', '貪狼', '巨門', '天相', '天梁', '七殺', '破軍'] as const;
/** 欽天門只用的十八顆星：十四主星＋左輔右弼文昌文曲 */
export const STARS = [...MAJOR_STARS, '左輔', '右弼', '文昌', '文曲'] as const;
export const HUA = ['祿', '權', '科', '忌'] as const;
/** 時辰名稱與鐘錶時間（子時跨日，另以早子／晚子區分） */
export const HOUR_RANGES = ['23–01', '01–03', '03–05', '05–07', '07–09', '09–11', '11–13', '13–15', '15–17', '17–19', '19–21', '21–23'] as const;

export const MIN_YEAR = 1901;
export const MAX_YEAR = 2099;

export type Gender = '男' | '女';
export type Hua = (typeof HUA)[number];
export type PalaceName = (typeof PALACE_NAMES)[number];
export type StarKind = 'major' | 'aux';

/** 十干四化〔祿、權、科、忌〕（欽天門與《全集》、陸斌兆同表：戊貪陰弼機、庚陽武陰同、壬梁紫輔武） */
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
  name: PalaceName;
  isShen: boolean;
  /** 來因宮（生年天干所在宮） */
  isLaiyin: boolean;
  stars: ChartStar[];
  /** 大限虛歲〔起, 迄〕 */
  decade: [number, number];
  /** 宮干飛化：化祿／權／科／忌落入的宮位地支 */
  flies: Record<Hua, number>;
  /** 離心自化（本宮宮干所化之星在本宮） */
  selfHua: Hua[];
  /** 向心自化（對宮宮干所化之星在本宮） */
  inwardHua: Hua[];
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
  /** 來因宮地支 */
  laiyin: number;
  bureau: { num: number; name: string };
  /** 大限是否順行（陽男陰女） */
  forward: boolean;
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

/** 五虎遁寅宮天干：甲己丙、乙庚戊、丙辛庚、丁壬壬、戊癸甲 */
const yinStemOf = (yearStem: number) => (2 * (yearStem % 5) + 2) % 10;

/** 五虎遁：由年干推該地支宮的天干 */
export function palaceStem(yearStem: number, branch: number): number {
  return mod(yinStemOf(yearStem) + mod12(branch - 2), 10);
}

/** 來因宮：寅到亥十宮中宮干等於生年干的那一宮（子丑不取） */
export function laiyinBranch(yearStem: number): number {
  return 2 + mod(yearStem - yinStemOf(yearStem), 10);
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

/** 安十八顆星，回傳〔星名, 類別, 地支〕 */
export function placeStars(b: BirthData, bureau: number): [string, StarKind, number][] {
  const list: [string, StarKind, number][] = [];
  const zw = ziweiBranch(bureau, b.day);
  const tf = mod12(4 - zw);
  for (const [n, off] of ZIWEI_SYSTEM) list.push([n, 'major', mod12(zw + off)]);
  for (const [n, off] of TIANFU_SYSTEM) list.push([n, 'major', mod12(tf + off)]);
  const m = b.month - 1;
  const h = b.hour;
  list.push(
    ['左輔', 'aux', mod12(4 + m)],
    ['右弼', 'aux', mod12(10 - m)],
    ['文昌', 'aux', mod12(10 - h)],
    ['文曲', 'aux', mod12(4 + h)],
  );
  return list;
}

/** 由排盤資料計算整張盤 */
export function computeChart(b: BirthData): Chart {
  if (!(b.month >= 1 && b.month <= 12) || !(b.day >= 1 && b.day <= 30) || !(b.hour >= 0 && b.hour <= 11)) {
    throw new Error('排盤資料超出範圍');
  }
  const ming = mingBranch(b.month, b.hour);
  const shen = shenBranch(b.month, b.hour);
  const laiyin = laiyinBranch(b.yearStem);
  const stems = Array.from({ length: 12 }, (_, br) => palaceStem(b.yearStem, br));
  const bureauNum = nayinBureau(stems[ming], ming);
  const forward = (b.yearStem % 2 === 0) === (b.gender === '男');

  const starPos = new Map<string, number>();
  const placed = placeStars(b, bureauNum);
  for (const [name, , br] of placed) starPos.set(name, br);
  const birthHua = new Map<string, Hua>(SIHUA[b.yearStem].map((n, k) => [n, HUA[k]]));
  const fliesOf = (br: number) => Object.fromEntries(HUA.map((hh, i) => [hh, starPos.get(SIHUA[stems[br]][i])!])) as Record<Hua, number>;

  const palaces: Palace[] = Array.from({ length: 12 }, (_, br) => {
    const stars: ChartStar[] = placed
      .filter(([, , pos]) => pos === br)
      .map(([name, kind]) => (birthHua.has(name) ? { name, kind, hua: birthHua.get(name) } : { name, kind }));
    const k = forward ? mod12(br - ming) : mod12(ming - br);
    const flies = fliesOf(br);
    const opposite = fliesOf(mod12(br + 6));
    return {
      branch: br,
      stem: stems[br],
      name: PALACE_NAMES[mod12(ming - br)],
      isShen: br === shen,
      isLaiyin: br === laiyin,
      stars,
      decade: [bureauNum + 10 * k, bureauNum + 10 * k + 9],
      flies,
      selfHua: HUA.filter((hh) => flies[hh] === br),
      inwardHua: HUA.filter((hh) => opposite[hh] === br),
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
    laiyin,
    bureau: { num: bureauNum, name: BUREAU_NAMES[bureauNum] },
    forward,
    palaces,
  };
}

// ── 宮位轉換、大限、流年 ─────────────────────────────────────

/** 以 base 宮為命，branch 宮的宮名（宮位轉換） */
export const palaceNameFrom = (base: number, branch: number): PalaceName => PALACE_NAMES[mod12(base - branch)];

/**
 * 宮位轉換（立太極）：從 base 宮（某層的命宮）出發，依序取各宮名，回傳最後所在的地支。
 * 例：turnPalace(命宮, '夫妻', '夫妻') ＝ 夫妻的夫妻宮（本命財帛宮）。
 */
export function turnPalace(base: number, ...names: PalaceName[]): number {
  return names.reduce((b, n) => mod12(b - PALACE_NAMES.indexOf(n)), base);
}

export type YearHuaMethod = 'taisui' | 'palace';
export type HuaPlace = Record<Hua, { star: string; branch: number }>;

export interface Horoscope {
  /** 西元年（以農曆年計） */
  year: number;
  /** 流年干支 */
  stem: number;
  branch: number;
  /** 虛歲 */
  age: number;
  /** 流年命宮（太歲宮）地支 */
  ming: number;
  /** 大限命宮地支；尚未起運時為 null */
  decade: number | null;
  /** 大限四化（大限命宮宮干） */
  decadeHua: HuaPlace | null;
  /** 流年四化所用天干 */
  yearHuaStem: number;
  yearHua: HuaPlace;
}

function huaPlace(c: Chart, stem: number): HuaPlace {
  const where = new Map<string, number>();
  for (const p of c.palaces) for (const s of p.stars) where.set(s.name, p.branch);
  return Object.fromEntries(HUA.map((h, k) => [h, { star: SIHUA[stem][k], branch: where.get(SIHUA[stem][k])! }])) as HuaPlace;
}

/**
 * 某一年的大限與流年。method：'taisui' 流年四化用太歲天干（預設）；'palace' 用流年命宮在本命的宮干（欽天宮干法）。
 */
export function horoscope(c: Chart, year: number, method: YearHuaMethod = 'taisui'): Horoscope {
  if (!c.lunar) throw new Error('需要出生農曆年才能推流年');
  if (!Number.isInteger(year) || year < MIN_YEAR || year > MAX_YEAR) throw new Error(`流年需在 ${MIN_YEAR}–${MAX_YEAR}`);
  const stem = mod(year - 4, 10);
  const branch = mod12(year - 4);
  const age = year - c.lunar.year + 1;
  const dp = c.palaces.find((p) => age >= p.decade[0] && age <= p.decade[1]);
  const yearHuaStem = method === 'taisui' ? stem : c.palaces[branch].stem;
  return {
    year,
    stem,
    branch,
    age,
    ming: branch,
    decade: dp ? dp.branch : null,
    decadeHua: dp ? huaPlace(c, dp.stem) : null,
    yearHuaStem,
    yearHua: huaPlace(c, yearHuaStem),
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
