// 紫微斗數排盤差分測試：以獨立實作的開源排盤程式 iztro（MIT）為對照答案。
// iztro 預設設定＝正月初一換年、閏月十五日為界、晚子時換日、四化「庚陽武陰同、壬梁紫左武」（欽天門同表）、
// 流年四化用太歲天干，與本站規則相同。只比對欽天門用到的十八顆星；來因宮對照 iztro 的 isOriginalPalace。
// 抽樣數可用環境變數 ZIWEI_ORACLE_N 調大（例：ZIWEI_ORACLE_N=20000 npx vitest run tests/ziwei.oracle.test.ts）。
import { describe, expect, it } from 'vitest';
import { astro } from 'iztro';
import { setLanguage } from 'iztro/lib/i18n';
import { getMutagensByHeavenlyStem } from 'iztro/lib/utils';
import { solar2lunar } from 'lunar-lite';
import { BRANCHES, STEMS, chartFromLunar, chartFromSolar, horoscope, solarToLunar, type Chart, type Gender, type SolarInput } from '../src/lib/ziwei';

const N = Number(process.env.ZIWEI_ORACLE_N ?? 300);
setLanguage('zh-TW');

/** 固定種子的亂數（mulberry32），讓每次抽樣相同、失敗可重現 */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** 鐘錶時間 → iztro 時辰序號（0 早子、1 丑 … 11 亥、12 晚子） */
const iztroTimeIndex = (hour: number) => (hour === 23 ? 12 : Math.floor((hour + 1) / 2));

const OUR_STARS = new Set([
  '紫微', '天機', '太陽', '武曲', '天同', '廉貞', '天府', '太陰', '貪狼', '巨門', '天相', '天梁', '七殺', '破軍',
  '左輔', '右弼', '文昌', '文曲',
]);
const HUA = ['祿', '權', '科', '忌'] as const;

type Summary = Record<string, unknown>;

/** 用 iztro 的大限／流年（horoscope）取某年的大限命宮、流年命宮與兩層四化 */
function iztroHoroscope(a: ReturnType<typeof astro.bySolar>, year: number) {
  const h = a.horoscope(`${year}-7-1`);
  return {
    age: h.age.nominalAge,
    decade: h.decadal.earthlyBranch,
    decadeHua: h.decadal.mutagen,
    yearly: h.yearly.heavenlyStem + h.yearly.earthlyBranch,
    yearHua: h.yearly.mutagen,
  };
}

function ourHoroscope(c: Chart, year: number) {
  const h = horoscope(c, year);
  return {
    age: h.age,
    decade: h.decade === null ? null : BRANCHES[h.decade],
    decadeHua: h.decadeHua ? HUA.map((x) => h.decadeHua![x].star) : null,
    yearly: STEMS[h.stem] + BRANCHES[h.ming],
    yearHua: HUA.map((x) => h.yearHua[x].star),
  };
}

/** 把 iztro 的盤整理成可比對的摘要 */
function summarizeIztro(a: ReturnType<typeof astro.bySolar>, year: number | null): Summary {
  const raw = a.rawDates.lunarDate;
  // 宮干飛化：用 iztro 的四化表與 iztro 盤上的星曜位置推算（palace().mutagedPlaces() 太慢）
  const where = new Map<string, string>();
  for (const p of a.palaces) for (const s of [...p.majorStars, ...p.minorStars]) where.set(s.name, p.earthlyBranch);
  const fliesOf = (stem: string) => getMutagensByHeavenlyStem(stem as Parameters<typeof getMutagensByHeavenlyStem>[0]).map((n) => where.get(n));
  const palaces = a.palaces.map((p, i) => {
    const stars = [...p.majorStars, ...p.minorStars, ...p.adjectiveStars]
      .filter((s) => OUR_STARS.has(s.name))
      .map((s) => s.name + ((s as { mutagen?: string }).mutagen || ''))
      .sort();
    const flies = fliesOf(p.heavenlyStem);
    const oppFlies = fliesOf(a.palaces[(i + 6) % 12].heavenlyStem);
    return {
      branch: p.earthlyBranch,
      stem: p.heavenlyStem,
      name: p.name === '僕役' ? '交友' : p.name,
      isShen: p.isBodyPalace,
      isLaiyin: p.isOriginalPalace,
      stars,
      decade: p.decadal.range,
      flies,
      selfHua: HUA.filter((_, k) => flies[k] === p.earthlyBranch),
      inwardHua: HUA.filter((_, k) => oppFlies[k] === p.earthlyBranch),
    };
  });
  return {
    lunar: [raw.lunarYear, raw.lunarMonth, raw.lunarDay, raw.isLeap],
    year: a.rawDates.chineseDate.yearly.join(''),
    ming: a.earthlyBranchOfSoulPalace,
    shen: a.earthlyBranchOfBodyPalace,
    bureau: a.fiveElementsClass,
    palaces,
    horoscope: year === null ? null : iztroHoroscope(a, year),
  };
}

/** 把本站的盤整理成同樣格式（iztro 的 palaces[0] 是寅宮） */
function summarizeOurs(c: Chart, year: number | null): Summary {
  const palaces = Array.from({ length: 12 }, (_, i) => {
    const p = c.palaces[(i + 2) % 12];
    return {
      branch: BRANCHES[p.branch],
      stem: STEMS[p.stem],
      name: p.name,
      isShen: p.isShen,
      isLaiyin: p.isLaiyin,
      stars: p.stars.map((s) => s.name + (s.hua ?? '')).sort(),
      decade: p.decade,
      flies: HUA.map((h) => BRANCHES[p.flies[h]]),
      selfHua: p.selfHua,
      inwardHua: p.inwardHua,
    };
  });
  return {
    lunar: [c.lunar!.year, c.lunar!.month, c.lunar!.day, c.lunar!.isLeap],
    year: STEMS[c.yearStem] + BRANCHES[c.yearBranch],
    ming: BRANCHES[c.ming],
    shen: BRANCHES[c.shen],
    bureau: c.bureau.name,
    palaces,
    horoscope: year === null ? null : ourHoroscope(c, year),
  };
}

/**
 * 依生日挑一個要比對的流年（起運後、2099 前），讓不同樣本涵蓋不同大限。
 * 2093 年後出生者到 2099 年可能還沒起運：iztro 以命宮當童限，本站不標大限（規則見 docs），這種情況不比對流年。
 */
function pickYear(c: Chart, salt: number): number | null {
  const year = Math.min(2099, c.lunar!.year + 6 + (salt % 95));
  return year - c.lunar!.year + 1 >= c.bureau.num ? year : null;
}

function compareSolar(s: SolarInput, gender: Gender) {
  const c = chartFromSolar(s, gender);
  const year = pickYear(c, s.month * 37 + s.day * 11 + s.hour);
  const ours = summarizeOurs(c, year);
  const theirs = summarizeIztro(astro.bySolar(`${s.year}-${s.month}-${s.day}`, iztroTimeIndex(s.hour), gender, true, 'zh-TW'), year);
  expect(ours, `${s.year}-${s.month}-${s.day} ${s.hour}:${String(s.minute).padStart(2, '0')} ${gender}，流年 ${year}`).toEqual(theirs);
}

/**
 * 已知例外：2057-09-28 起的一個月，lunar-lite／iztro 把九月初一算成八月三十（合朔時刻貼近午夜）；
 * 香港天文台公曆農曆對照表（T2057e.txt）為九月初一，本站依天文台。這段日期不與 iztro 比對，另在下方以天文台數值驗證。
 */
const isKnown2057 = (y: number, m: number, d: number) => y === 2057 && ((m === 9 && d >= 28) || (m === 10 && d <= 27));

describe('國曆轉農曆：香港天文台公曆農曆對照表抽查', () => {
  it('lunarFun 原表錯誤已校正的年份與 2057 例外', () => {
    // 1938 正月 30 天、二月初一是 3/2（T1938e.txt）
    expect(solarToLunar(1938, 3, 1)).toEqual({ year: 1938, month: 1, day: 30, isLeap: false });
    expect(solarToLunar(1938, 3, 2)).toEqual({ year: 1938, month: 2, day: 1, isLeap: false });
    // 1938 閏七月由 8/25 起
    expect(solarToLunar(1938, 8, 25)).toEqual({ year: 1938, month: 7, day: 1, isLeap: true });
    // 原表曾把 1939-02-18 算成「正月初零」
    expect(solarToLunar(1939, 2, 18)).toEqual({ year: 1938, month: 12, day: 30, isLeap: false });
    // 1958 十月三十是 12/10、十一月初一是 12/11（T1958e.txt）
    expect(solarToLunar(1958, 12, 10)).toEqual({ year: 1958, month: 10, day: 30, isLeap: false });
    expect(solarToLunar(1958, 12, 11)).toEqual({ year: 1958, month: 11, day: 1, isLeap: false });
    // 2057 八月 29 天、九月初一是 9/28、十月初一是 10/28（T2057e.txt）
    expect(solarToLunar(2057, 9, 27)).toEqual({ year: 2057, month: 8, day: 29, isLeap: false });
    expect(solarToLunar(2057, 9, 28)).toEqual({ year: 2057, month: 9, day: 1, isLeap: false });
    expect(solarToLunar(2057, 10, 28)).toEqual({ year: 2057, month: 10, day: 1, isLeap: false });
  });
});

describe('國曆轉農曆：1901-02-19（農曆 1901 年正月初一）至 2099-12-31 每一天與 lunar-lite 一致', () => {
  it('逐日比對', () => {
    const bad: string[] = [];
    let n = 0;
    for (let d = new Date(Date.UTC(1901, 1, 19)); d.getUTCFullYear() < 2100; d.setUTCDate(d.getUTCDate() + 1)) {
      const y = d.getUTCFullYear();
      const m = d.getUTCMonth() + 1;
      const day = d.getUTCDate();
      n++;
      if (isKnown2057(y, m, day)) continue;
      const ours = solarToLunar(y, m, day);
      const ref = solar2lunar(`${y}-${m}-${day}`);
      if (
        ours.year !== ref.lunarYear ||
        ours.month !== ref.lunarMonth ||
        ours.day !== ref.lunarDay ||
        ours.isLeap !== ref.isLeap
      ) {
        if (bad.length < 20) bad.push(`${y}-${m}-${day}: 本站 ${JSON.stringify(ours)}，lunar-lite ${ref.toString()}`);
      }
    }
    expect(n).toBe(72635);
    expect(bad).toEqual([]);
  }, 120_000);
});

describe('整張盤與 iztro 一致', () => {
  it('邊界案例：農曆新年前後、閏月十五／十六、晚子時、早子時、跨年夜', () => {
    const cases: [SolarInput, Gender][] = [
      [{ year: 1990, month: 1, day: 26, hour: 10, minute: 0 }, '女'],
      [{ year: 1990, month: 1, day: 27, hour: 10, minute: 0 }, '女'],
      [{ year: 1990, month: 1, day: 26, hour: 23, minute: 10 }, '男'], // 除夕晚子時 → 正月初一
      [{ year: 1999, month: 12, day: 31, hour: 23, minute: 59 }, '男'], // 跨西元年
      [{ year: 2000, month: 1, day: 1, hour: 0, minute: 0 }, '女'],
      [{ year: 2023, month: 4, day: 5, hour: 8, minute: 0 }, '男'], // 2023 閏二月十五
      [{ year: 2023, month: 4, day: 6, hour: 8, minute: 0 }, '女'], // 閏二月十六
      [{ year: 2020, month: 5, day: 23, hour: 1, minute: 0 }, '男'], // 2020 閏四月初一
      [{ year: 2020, month: 6, day: 20, hour: 22, minute: 0 }, '女'], // 閏四月廿九
      [{ year: 2033, month: 12, day: 22, hour: 12, minute: 0 }, '男'], // 2033 閏十一月
      [{ year: 1901, month: 2, day: 19, hour: 12, minute: 0 }, '男'],
      [{ year: 2099, month: 12, day: 30, hour: 23, minute: 30 }, '女'],
    ];
    for (const [s, g] of cases) compareSolar(s, g);
  }, 60_000);

  it(`固定種子隨機抽樣 ${N} 張盤（1902–2099、任意時刻、男女）`, () => {
    const r = rng(20261130);
    for (let i = 0; i < N; i++) {
      const year = 1902 + Math.floor(r() * 198);
      const month = 1 + Math.floor(r() * 12);
      const day = 1 + Math.floor(r() * daysIn(year, month));
      const hour = Math.floor(r() * 24);
      const minute = Math.floor(r() * 60);
      if (year === 2099 && month === 12 && day === 31 && hour === 23) continue; // 隔天超出 2099
      if (isKnown2057(year, month, day) || isKnown2057(year, month, day - 1)) continue;
      compareSolar({ year, month, day, hour, minute }, r() < 0.5 ? '男' : '女');
    }
  }, 600_000);

  it('農曆輸入與 iztro.byLunar 一致（含閏月）', () => {
    const r = rng(42);
    const cases: [number, number, number, boolean][] = [
      [2023, 2, 15, true],
      [2023, 2, 16, true],
      [2020, 4, 1, true],
      [2020, 4, 29, true],
      [1984, 10, 29, true],
    ];
    for (let i = 0; i < 60; i++) {
      cases.push([1901 + Math.floor(r() * 198), 1 + Math.floor(r() * 12), 1 + Math.floor(r() * 29), false]);
    }
    for (const [y, m, d, leap] of cases) {
      const hour = Math.floor(r() * 12);
      const g: Gender = r() < 0.5 ? '男' : '女';
      const c = chartFromLunar({ year: y, month: m, day: d, isLeap: leap }, hour, g);
      const year = pickYear(c, m * 37 + d * 11 + hour);
      const ours = summarizeOurs(c, year);
      const theirs = summarizeIztro(astro.byLunar(`${y}-${m}-${d}`, hour, g, leap, true, 'zh-TW'), year);
      expect(ours, `農曆 ${y}-${leap ? '閏' : ''}${m}-${d} ${BRANCHES[hour]}時 ${g}`).toEqual(theirs);
    }
  }, 120_000);
});
