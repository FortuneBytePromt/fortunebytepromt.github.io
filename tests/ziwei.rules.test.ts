// 紫微斗數排盤：規則表、手算範例與不變量測試（規則見 docs/ziwei-rules.md）。
// 這份測試先於排盤程式撰寫，表格直接抄自書上的對照表，不從程式推導。
import { describe, expect, it } from 'vitest';
import {
  BRANCHES,
  STEMS,
  SIHUA,
  STARS,
  PALACE_NAMES,
  HUA,
  chartFromLunar,
  chartFromSolar,
  computeChart,
  mingBranch,
  nayinBureau,
  palaceStem,
  shenBranch,
  ziweiBranch,
  lunarLabel,
  laiyinBranch,
  turnPalace,
  palaceNameFrom,
  horoscope,
  type Chart,
  type Gender,
} from '../src/lib/ziwei';

const B = (s: string) => {
  const i = BRANCHES.indexOf(s as (typeof BRANCHES)[number]);
  if (i < 0) throw new Error(`不是地支：${s}`);
  return i;
};
const S = (s: string) => {
  const i = STEMS.indexOf(s as (typeof STEMS)[number]);
  if (i < 0) throw new Error(`不是天干：${s}`);
  return i;
};
const mod12 = (n: number) => ((n % 12) + 12) % 12;
const starAt = (c: Chart, name: string) => {
  const p = c.palaces.find((x) => x.stars.some((s) => s.name === name));
  if (!p) throw new Error(`盤上找不到 ${name}`);
  return p.branch;
};

describe('安紫微星對照表（5 局 × 農曆 30 日）', () => {
  // 書上常見的「紫微星安星表」，依局別逐日列出紫微所在地支
  const TABLE: Record<number, string> = {
    2: '丑寅寅卯卯辰辰巳巳午午未未申申酉酉戌戌亥亥子子丑丑寅寅卯卯辰',
    3: '辰丑寅巳寅卯午卯辰未辰巳申巳午酉午未戌未申亥申酉子酉戌丑戌亥',
    4: '亥辰丑寅子巳寅卯丑午卯辰寅未辰巳卯申巳午辰酉午未巳戌未申午亥',
    5: '午亥辰丑寅未子巳寅卯申丑午卯辰酉寅未辰巳戌卯申巳午亥辰酉午未',
    6: '酉午亥辰丑寅戌未子巳寅卯亥申丑午卯辰子酉寅未辰巳丑戌卯申巳午',
  };
  for (const [bureau, row] of Object.entries(TABLE)) {
    it(`${bureau} 局`, () => {
      const got = Array.from({ length: 30 }, (_, i) => BRANCHES[ziweiBranch(Number(bureau), i + 1)]).join('');
      expect(got).toBe(row);
    });
  }
});

describe('六十甲子納音 → 五行局', () => {
  const NAYIN =
    '海中金 爐中火 大林木 路旁土 劍鋒金 山頭火 澗下水 城頭土 白蠟金 楊柳木 泉中水 屋上土 霹靂火 松柏木 長流水 ' +
    '沙中金 山下火 平地木 壁上土 金箔金 覆燈火 天河水 大驛土 釵釧金 桑柘木 大溪水 沙中土 天上火 石榴木 大海水';
  const BUREAU: Record<string, number> = { 水: 2, 木: 3, 金: 4, 土: 5, 火: 6 };
  const names = NAYIN.split(' ');
  it('60 組干支全部正確', () => {
    for (let k = 0; k < 60; k++) {
      const element = names[Math.floor(k / 2)].slice(-1);
      expect(nayinBureau(k % 10, k % 12), `${STEMS[k % 10]}${BRANCHES[k % 12]}`).toBe(BUREAU[element]);
    }
  });
});

describe('五虎遁定宮干', () => {
  const YIN_START: Record<string, string> = { 甲: '丙', 己: '丙', 乙: '戊', 庚: '戊', 丙: '庚', 辛: '庚', 丁: '壬', 壬: '壬', 戊: '甲', 癸: '甲' };
  it('寅宮天干', () => {
    for (const [year, yin] of Object.entries(YIN_START)) expect(STEMS[palaceStem(S(year), B('寅'))]).toBe(yin);
  });
  it('甲年：寅丙 卯丁 … 亥乙 子丙 丑丁', () => {
    const order = '寅卯辰巳午未申酉戌亥子丑'.split('');
    expect(order.map((b) => STEMS[palaceStem(S('甲'), B(b))]).join('')).toBe('丙丁戊己庚辛壬癸甲乙丙丁');
  });
});

describe('命宮、身宮', () => {
  it('寅宮起正月順數到生月，再起子時逆數（命）／順數（身）', () => {
    // 正月子時：命身都在寅
    expect(BRANCHES[mingBranch(1, 0)]).toBe('寅');
    expect(BRANCHES[shenBranch(1, 0)]).toBe('寅');
    // 四月午時：四月在巳，逆數七格到亥；順數七格也到亥
    expect(BRANCHES[mingBranch(4, 6)]).toBe('亥');
    expect(BRANCHES[shenBranch(4, 6)]).toBe('亥');
    // 正月丑時：命在丑、身在卯
    expect(BRANCHES[mingBranch(1, 1)]).toBe('丑');
    expect(BRANCHES[shenBranch(1, 1)]).toBe('卯');
    // 十二月亥時：十二月在丑，逆數十二格回到丑後一格…＝寅；身＝子
    expect(BRANCHES[mingBranch(12, 11)]).toBe('寅');
    expect(BRANCHES[shenBranch(12, 11)]).toBe('子');
  });
});

describe('四化表（北派通行版）', () => {
  const TABLE: Record<string, string> = {
    甲: '廉貞 破軍 武曲 太陽',
    乙: '天機 天梁 紫微 太陰',
    丙: '天同 天機 文昌 廉貞',
    丁: '太陰 天同 天機 巨門',
    戊: '貪狼 太陰 右弼 天機',
    己: '武曲 貪狼 天梁 文曲',
    庚: '太陽 武曲 太陰 天同',
    辛: '巨門 太陽 文曲 文昌',
    壬: '天梁 紫微 左輔 武曲',
    癸: '破軍 巨門 太陰 貪狼',
  };
  it('十干四化', () => {
    for (const [stem, stars] of Object.entries(TABLE)) expect(SIHUA[S(stem)].join(' ')).toBe(stars);
  });
});

describe('欽天門十八顆星', () => {
  it('十四主星＋左輔右弼文昌文曲，四化用到的星全在其中', () => {
    expect([...STARS].sort()).toEqual(
      ['紫微', '天機', '太陽', '武曲', '天同', '廉貞', '天府', '太陰', '貪狼', '巨門', '天相', '天梁', '七殺', '破軍', '左輔', '右弼', '文昌', '文曲'].sort(),
    );
    for (const row of SIHUA) for (const star of row) expect(STARS).toContain(star);
  });
});

describe('來因宮（生年天干所在宮，只取寅到亥）', () => {
  it('甲戌 乙酉 丙申 丁未 戊午 己巳 庚辰 辛卯 壬寅 癸亥', () => {
    expect(STEMS.map((_, i) => BRANCHES[laiyinBranch(i)]).join('')).toBe('戌酉申未午巳辰卯寅亥');
  });
  it('壬年子寅同干取寅、辛年丑卯同干取卯', () => {
    expect(STEMS[palaceStem(S('壬'), B('子'))]).toBe('壬');
    expect(STEMS[palaceStem(S('壬'), B('寅'))]).toBe('壬');
    expect(BRANCHES[laiyinBranch(S('壬'))]).toBe('寅');
    expect(STEMS[palaceStem(S('辛'), B('丑'))]).toBe('辛');
    expect(STEMS[palaceStem(S('辛'), B('卯'))]).toBe('辛');
    expect(BRANCHES[laiyinBranch(S('辛'))]).toBe('卯');
  });
});

describe('宮位轉換', () => {
  it('夫妻的夫妻＝財帛、夫妻的官祿＝福德、子女的田宅＝命宮、遷移的遷移＝命宮', () => {
    const ming = B('亥');
    expect(palaceNameFrom(ming, turnPalace(ming, '夫妻', '夫妻'))).toBe('財帛');
    expect(palaceNameFrom(ming, turnPalace(ming, '夫妻', '官祿'))).toBe('福德');
    expect(palaceNameFrom(ming, turnPalace(ming, '子女', '田宅'))).toBe('命宮');
    expect(palaceNameFrom(ming, turnPalace(ming, '遷移', '遷移'))).toBe('命宮');
    for (const n of PALACE_NAMES) expect(palaceNameFrom(ming, turnPalace(ming, '命宮', n))).toBe(n);
  });
});

describe('手算範例：國曆 1990-05-17 12:00 男', () => {
  const c = chartFromSolar({ year: 1990, month: 5, day: 17, hour: 12, minute: 0 }, '男');
  const at = (b: string) => c.palaces[B(b)];
  const names = (b: string) => at(b).stars.map((s) => s.name).sort();

  it('農曆四月廿三、庚午年、午時', () => {
    expect(c.lunar).toEqual({ year: 1990, month: 4, day: 23, isLeap: false });
    expect(STEMS[c.yearStem] + BRANCHES[c.yearBranch]).toBe('庚午');
    expect(BRANCHES[c.hourBranch]).toBe('午');
  });

  it('命宮丁亥、身宮同宮、土五局、陽男順行', () => {
    expect(BRANCHES[c.ming]).toBe('亥');
    expect(BRANCHES[c.shen]).toBe('亥');
    expect(STEMS[at('亥').stem]).toBe('丁');
    expect(c.bureau).toEqual({ num: 5, name: '土五局' });
    expect(c.forward).toBe(true);
  });

  it('來因宮：庚年在辰（交友宮）', () => {
    expect(BRANCHES[c.laiyin]).toBe('辰');
    expect(c.palaces.filter((p) => p.isLaiyin).map((p) => p.name)).toEqual(['交友']);
  });

  it('十二宮名（由命宮逆排）', () => {
    const order = '亥戌酉申未午巳辰卯寅丑子'.split('');
    expect(order.map((b) => at(b).name)).toEqual([
      '命宮', '兄弟', '夫妻', '子女', '財帛', '疾厄', '遷移', '交友', '官祿', '田宅', '福德', '父母',
    ]);
  });

  it('逐宮星曜', () => {
    expect(names('寅')).toEqual(['七殺']);
    expect(names('卯')).toEqual(['天同']);
    expect(names('辰')).toEqual(['武曲', '文昌'].sort());
    expect(names('巳')).toEqual(['太陽']);
    expect(names('午')).toEqual(['破軍']);
    expect(names('未')).toEqual(['天機', '左輔', '右弼'].sort());
    expect(names('申')).toEqual(['紫微', '天府'].sort());
    expect(names('酉')).toEqual(['太陰']);
    expect(names('戌')).toEqual(['貪狼', '文曲'].sort());
    expect(names('亥')).toEqual(['巨門']);
    expect(names('子')).toEqual(['廉貞', '天相'].sort());
    expect(names('丑')).toEqual(['天梁']);
  });

  it('生年四化：庚 太陽祿、武曲權、太陰科、天同忌', () => {
    const hua = c.palaces.flatMap((p) => p.stars.filter((s) => s.hua).map((s) => `${s.name}${s.hua}`)).sort();
    expect(hua).toEqual(['太陽祿', '武曲權', '太陰科', '天同忌'].sort());
  });

  it('大限：亥 5–14、子 15–24、丑 25–34 … 戌 115–124', () => {
    expect(at('亥').decade).toEqual([5, 14]);
    expect(at('子').decade).toEqual([15, 24]);
    expect(at('丑').decade).toEqual([25, 34]);
    expect(at('戌').decade).toEqual([115, 124]);
  });


  it('宮干飛化：命宮丁干 → 太陰祿入酉、天同權入卯、天機科入未、巨門忌入亥（自化忌）', () => {
    expect(at('亥').flies).toEqual({ 祿: B('酉'), 權: B('卯'), 科: B('未'), 忌: B('亥') });
    expect(at('亥').selfHua).toEqual(['忌']);
  });

  it('向心自化：對宮巳（辛干）巨門化祿入命宮亥；巳宮太陽離心自化權', () => {
    expect(at('亥').inwardHua).toEqual(['祿']);
    expect(at('巳').selfHua).toEqual(['權']);
    expect(at('巳').inwardHua).toEqual([]);
  });

  it('2026 丙午流年：虛歲 37、流年命宮午（疾厄）、大限寅（田宅 35–44）', () => {
    const h = horoscope(c, 2026);
    expect(STEMS[h.stem] + BRANCHES[h.branch]).toBe('丙午');
    expect(h.age).toBe(37);
    expect(BRANCHES[h.ming]).toBe('午');
    expect(BRANCHES[h.decade!]).toBe('寅');
    // 大限四化：寅宮戊干 → 貪狼祿入戌、太陰權入酉、右弼科入未、天機忌入未
    expect(h.decadeHua).toEqual({
      祿: { star: '貪狼', branch: B('戌') },
      權: { star: '太陰', branch: B('酉') },
      科: { star: '右弼', branch: B('未') },
      忌: { star: '天機', branch: B('未') },
    });
    // 流年四化（太歲天干丙）：天同祿卯、天機權未、文昌科辰、廉貞忌子
    expect(h.yearHuaStem).toBe(S('丙'));
    expect(h.yearHua).toEqual({
      祿: { star: '天同', branch: B('卯') },
      權: { star: '天機', branch: B('未') },
      科: { star: '文昌', branch: B('辰') },
      忌: { star: '廉貞', branch: B('子') },
    });
    // 宮干法：流年命宮午在本命是壬干 → 天梁祿丑、紫微權申、左輔科未、武曲忌辰
    const g = horoscope(c, 2026, 'palace');
    expect(g.yearHuaStem).toBe(S('壬'));
    expect(g.yearHua).toEqual({
      祿: { star: '天梁', branch: B('丑') },
      權: { star: '紫微', branch: B('申') },
      科: { star: '左輔', branch: B('未') },
      忌: { star: '武曲', branch: B('辰') },
    });
  });

  it('疊宮與轉宮：大限夫妻在子＝疊本命父母；流年夫妻在辰＝疊本命交友；本命夫妻的夫妻在未（財帛）', () => {
    const h = horoscope(c, 2026);
    expect(BRANCHES[turnPalace(h.decade!, '夫妻')]).toBe('子');
    expect(at('子').name).toBe('父母');
    expect(BRANCHES[turnPalace(h.ming, '夫妻')]).toBe('辰');
    expect(at('辰').name).toBe('交友');
    expect(BRANCHES[turnPalace(c.ming, '夫妻', '夫妻')]).toBe('未');
  });

  it('起運前的流年沒有大限（1991 虛歲 2）', () => {
    expect(horoscope(c, 1991).decade).toBeNull();
    expect(horoscope(c, 1991).decadeHua).toBeNull();
  });
});

describe('曆法邊界', () => {
  it('農曆新年前出生仍屬前一年干支（1990-01-26 是己巳年臘月三十）', () => {
    const c = chartFromSolar({ year: 1990, month: 1, day: 26, hour: 10, minute: 0 }, '女');
    expect(STEMS[c.yearStem] + BRANCHES[c.yearBranch]).toBe('己巳');
    expect(c.lunar).toEqual({ year: 1989, month: 12, day: 30, isLeap: false });
    const next = chartFromSolar({ year: 1990, month: 1, day: 27, hour: 10, minute: 0 }, '女');
    expect(STEMS[next.yearStem] + BRANCHES[next.yearBranch]).toBe('庚午');
  });

  it('23:00 以後算隔天子時；00:59 仍是子時', () => {
    const late = chartFromSolar({ year: 1990, month: 5, day: 16, hour: 23, minute: 30 }, '男');
    const early = chartFromSolar({ year: 1990, month: 5, day: 17, hour: 0, minute: 30 }, '男');
    expect(late.lunar).toEqual(early.lunar);
    expect(BRANCHES[late.hourBranch]).toBe('子');
    expect(late.palaces).toEqual(early.palaces);
  });

  it('閏月以十五日為界：2023 閏二月十五算二月、十六算三月', () => {
    const d15 = chartFromLunar({ year: 2023, month: 2, day: 15, isLeap: true }, 3, '男');
    const d16 = chartFromLunar({ year: 2023, month: 2, day: 16, isLeap: true }, 3, '男');
    expect(d15.chartMonth).toBe(2);
    expect(d16.chartMonth).toBe(3);
    expect(BRANCHES[d15.ming]).toBe(BRANCHES[mingBranch(2, 3)]);
    expect(BRANCHES[d16.ming]).toBe(BRANCHES[mingBranch(3, 3)]);
  });

  it('農曆日期文字', () => {
    expect(lunarLabel({ year: 1990, month: 4, day: 23, isLeap: false })).toBe('庚午年四月廿三');
    expect(lunarLabel({ year: 2023, month: 2, day: 16, isLeap: true })).toBe('癸卯年閏二月十六');
    expect(lunarLabel({ year: 1989, month: 12, day: 30, isLeap: false })).toBe('己巳年十二月三十');
    expect(lunarLabel({ year: 2000, month: 1, day: 10, isLeap: false })).toBe('庚辰年正月初十');
    expect(lunarLabel({ year: 2000, month: 1, day: 20, isLeap: false })).toBe('庚辰年正月二十');
  });

  it('不存在的日期或閏月會拋錯', () => {
    expect(() => chartFromLunar({ year: 2023, month: 3, day: 15, isLeap: true }, 0, '男')).toThrow();
    expect(() => chartFromLunar({ year: 2023, month: 1, day: 31, isLeap: false }, 0, '男')).toThrow();
    expect(() => chartFromSolar({ year: 1899, month: 1, day: 1, hour: 0, minute: 0 }, '男')).toThrow();
    expect(() => chartFromSolar({ year: 2023, month: 2, day: 30, hour: 0, minute: 0 }, '男')).toThrow();
  });
});

describe('不變量：甲子到癸酉十年 × 12 月 × 30 日 × 12 時辰 × 男女全部組合', () => {
  const ZIWEI_SYS: [string, number][] = [['紫微', 0], ['天機', -1], ['太陽', -3], ['武曲', -4], ['天同', -5], ['廉貞', -8]];
  const TIANFU_SYS: [string, number][] = [['天府', 0], ['太陰', 1], ['貪狼', 2], ['巨門', 3], ['天相', 4], ['天梁', 5], ['七殺', 6], ['破軍', 10]];
  const ALL = [...STARS].sort();
  const PALACE_ORDER = ['命宮', '兄弟', '夫妻', '子女', '財帛', '疾厄', '遷移', '交友', '官祿', '田宅', '福德', '父母'];

  it('全部成立', () => {
    let count = 0;
    const errors: string[] = [];
    let where = '';
    const same = (a: unknown, b: unknown, what: string) => {
      if (JSON.stringify(a) !== JSON.stringify(b) && errors.length < 20) errors.push(`${where} ${what}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
    };
    for (let year = 1984; year <= 1993; year++) {
      for (let month = 1; month <= 12; month++) {
        for (let day = 1; day <= 30; day++) {
          for (let hour = 0; hour < 12; hour++) {
            for (const gender of ['男', '女'] as Gender[]) {
              const yearStem = (year - 4) % 10;
              const yearBranch = (year - 4) % 12;
              const c = computeChart({ yearStem, yearBranch, month, day, hour, gender });
              count++;
              where = `${year}/${month}/${day} ${hour} ${gender}`;
              // 每顆星恰好出現一次
              const stars = c.palaces.flatMap((p) => p.stars.map((s) => s.name)).sort();
              same(stars, ALL, 'stars');
              // 命身宮公式
              same(c.ming, mod12(2 + month - 1 - hour), 'c.ming');
              same(c.shen, mod12(2 + month - 1 + hour), 'c.shen');
              // 宮名由命宮逆排
              PALACE_ORDER.forEach((name, k) => same(c.palaces[mod12(c.ming - k)].name, name, 'c.palaces[mod12(c.ming - k)].name'));
              same(c.palaces.filter((p) => p.isShen).map((p) => p.branch), [c.shen], 'c.palaces.filter((p) => p.isShen).map((p');
              // 主星相對位置
              const zw = starAt(c, '紫微');
              const tf = starAt(c, '天府');
              same(zw, ziweiBranch(c.bureau.num, day), 'zw');
              same(tf, mod12(4 - zw), 'tf');
              for (const [n, off] of ZIWEI_SYS) same(starAt(c, n), mod12(zw + off), 'starAt(c, n)');
              for (const [n, off] of TIANFU_SYS) same(starAt(c, n), mod12(tf + off), 'starAt(c, n)');
              // 輔星成對關係
              same(starAt(c, '左輔'), mod12(4 + month - 1), "starAt(c, '左輔')");
              same(starAt(c, '文曲'), mod12(4 + hour), "starAt(c, '文曲')");
              same(mod12(starAt(c, '文昌') + starAt(c, '文曲')), 2, "mod12(starAt(c, '文昌') + starAt(c, '文曲'))");
              same(mod12(starAt(c, '左輔') + starAt(c, '右弼')), 2, "mod12(starAt(c, '左輔') + starAt(c, '右弼'))");
              // 五行局＝命宮干支納音
              same(c.bureau.num, nayinBureau(c.palaces[c.ming].stem, c.ming), 'c.bureau.num');
              // 生年四化：四星各一，與四化表相符
              const hua = c.palaces.flatMap((p) => p.stars.filter((s) => s.hua).map((s) => [s.hua, s.name]));
              same(hua.length, 4, 'hua.length');
              (['祿', '權', '科', '忌'] as const).forEach((h, k) => {
                same(hua.find(([x]) => x === h)?.[1], SIHUA[yearStem][k], 'hua.find(([x]) => x === h)?.[1]');
              });
              // 大限：依陰陽男女定方向，十二宮連續涵蓋 120 年
              const yang = yearStem % 2 === 0;
              same(c.forward, yang === (gender === '男'), 'c.forward');
              const dir = c.forward ? 1 : -1;
              for (let k = 0; k < 12; k++) {
                const start = c.bureau.num + 10 * k;
                same(c.palaces[mod12(c.ming + dir * k)].decade, [start, start + 9], 'c.palaces[mod12(c.ming + dir * k)].decad');
              }
              // 來因宮：寅到亥之中宮干等於年干的那一宮，唯一
              same(c.palaces[c.laiyin].stem, yearStem, 'laiyin stem');
              same(c.laiyin >= 2, true, 'laiyin not 子丑');
              same(c.palaces.filter((p) => p.isLaiyin).map((p) => p.branch), [c.laiyin], 'isLaiyin');
              // 宮干飛化與自化
              for (const p of c.palaces) {
                (['祿', '權', '科', '忌'] as const).forEach((h, k) => same(p.flies[h], starAt(c, SIHUA[p.stem][k]), 'p.flies[h]'));
                same(p.selfHua, HUA.filter((h) => p.flies[h] === p.branch), 'p.selfHua');
                same(p.inwardHua, HUA.filter((h) => c.palaces[mod12(p.branch + 6)].flies[h] === p.branch), 'p.inwardHua');
                // 宮位轉換：甲宮的乙宮＝命宮 − 甲序 − 乙序
                const a = mod12(c.ming - p.branch);
                for (let b = 0; b < 12; b++) {
                  const t = turnPalace(c.ming, PALACE_NAMES[a], PALACE_NAMES[b]);
                  same(t, mod12(p.branch - b), 'turnPalace');
                  same(palaceNameFrom(p.branch, t), PALACE_NAMES[b], 'palaceNameFrom');
                }
              }
            }
          }
        }
      }
    }
    expect(count).toBe(10 * 12 * 30 * 12 * 2);
    expect(errors).toEqual([]);
  }, 120_000);
});

describe('流年不變量：1990 年生多種盤 × 1990–2099 每一年', () => {
  it('流年命宮＝年支、虛歲、大限涵蓋虛歲、大限四化＝大限宮干飛化、宮干法＝流年命宮宮干飛化', () => {
    const errors: string[] = [];
    for (let month = 1; month <= 12; month++) {
      for (const day of [1, 9, 17, 25]) {
        for (let hour = 0; hour < 12; hour += 3) {
          for (const gender of ['男', '女'] as Gender[]) {
            const c = chartFromLunar({ year: 1990, month, day, isLeap: false }, hour, gender);
            for (let year = 1990; year <= 2099; year++) {
              const h = horoscope(c, year);
              const g = horoscope(c, year, 'palace');
              const age = year - 1990 + 1;
              const dp = c.palaces.find((p) => age >= p.decade[0] && age <= p.decade[1]);
              const ok =
                h.age === age &&
                h.ming === mod12(year - 4) &&
                h.stem === (((year - 4) % 10) + 10) % 10 &&
                h.yearHuaStem === h.stem &&
                g.yearHuaStem === c.palaces[h.ming].stem &&
                h.decade === (dp ? dp.branch : null) &&
                HUA.every((x, k) => h.yearHua[x].star === SIHUA[h.stem][k] && h.yearHua[x].branch === starAt(c, SIHUA[h.stem][k])) &&
                HUA.every((x) => g.yearHua[x].branch === c.palaces[h.ming].flies[x]) &&
                (dp ? HUA.every((x) => h.decadeHua![x].branch === dp.flies[x]) : h.decadeHua === null);
              if (!ok && errors.length < 10) errors.push(`${month}/${day} ${hour} ${gender} ${year}`);
            }
          }
        }
      }
    }
    expect(errors).toEqual([]);
  });
});
