// 「倒過來看」：把卦上下顛倒，第 i 爻會落在覆卦的第 7−i 爻，兩句爻辭對著讀。
// 只收經文本身有詞句重複的 7 組（src/data/mirror.json），其餘的對應沒有用字證據，不放上卦頁。
import mirrorData from '../data/mirror.json';
import { getHexagram, type Hexagram, type Yao } from './iching';

interface MirrorPair {
  /** [卦序, 第幾爻（1–6，由下而上）] */
  a: [number, number];
  b: [number, number];
  /** 兩句爻辭都有的詞句 */
  shared: string;
  reading: string;
  /** 占到 a、b 這一爻時的提醒 */
  tips: [string, string];
}

export interface MirrorLine {
  gua: Hexagram;
  /** 卦名簡稱，例「損」 */
  short: string;
  /** 第幾爻（1–6） */
  place: number;
  yao: Yao;
  tip: string;
}

export interface Mirror {
  /** 顛倒後還是同一卦 */
  self: boolean;
  /** 本卦的爻在前，對面的爻在後 */
  lines: [MirrorLine, MirrorLine];
  shared: string;
  reading: string;
}

export const MIRROR_PAIRS = mirrorData as unknown as MirrorPair[];

/** 「山澤損」→「損」、「乾為天」→「乾」 */
export const shortName = (name: string) => (name[1] === '為' ? name[0] : name.slice(2));

const line = ([num, place]: [number, number], tip: string): MirrorLine => {
  const gua = getHexagram(num);
  return { gua, short: shortName(gua.name), place, yao: gua.yao[place - 1], tip };
};

/** 某卦的「倒過來看」；沒有收錄的卦回傳 null */
export function mirrorOf(num: number): Mirror | null {
  const p = MIRROR_PAIRS.find((x) => x.a[0] === num || x.b[0] === num);
  if (!p) return null;
  const a = line(p.a, p.tips[0]);
  const b = line(p.b, p.tips[1]);
  return { self: p.a[0] === p.b[0], lines: p.a[0] === num ? [a, b] : [b, a], shared: p.shared, reading: p.reading };
}
