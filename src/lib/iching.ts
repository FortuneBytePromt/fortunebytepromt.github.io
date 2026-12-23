// 易經數字卦起卦（純函式，無 DOM／Firebase 依賴，可單元測試）。
// 完整保留舊站 fortune.html calculateHexagram() 的語意，以 tests/iching.golden.test.ts 對照 384 組舊結果驗證。
import hexagramsData from '../data/gua.json';
import mappingData from '../data/hexagramsMapping.json';

export interface Yao {
  pos: string; // 初九、六二…上六
  text: string;
  /** 〈小象傳〉對此爻的解釋，例 "潛龍勿用，陽在下也。"（來源與校勘見 tools/xiang/README.md） */
  xiang: string;
}

export interface Hexagram {
  num: number; // 1–64
  key: string; // 例 "11_地天泰"
  name: string; // 例 "地天泰"
  guaci: string; // 卦辭（含卦名前綴，例 "地天泰：泰，小往大來，吉亨。"）
  yao: Yao[]; // 由下而上 6 爻
  /** 只有乾（用九）、坤（用六）有：六爻全動時看的話。數字卦一次只變一爻，用不到；大衍起卦才會用到 */
  yong?: Yao;
}

/** 先天八卦序（餘數 0 = 坤）。三爻二進位由下而上，**1 = 陰、0 = 陽**（沿用舊站慣例）。 */
export const TRIGRAM_BINARY = ['111', '000', '001', '010', '011', '100', '101', '110'] as const;
export const TRIGRAM_NAMES = ['地', '天', '澤', '火', '雷', '風', '水', '山'] as const;

export const HEXAGRAMS: readonly Hexagram[] = hexagramsData as Hexagram[];
const MAPPING = mappingData as Record<string, { name: string; number: number }>;
const BY_NUM = new Map(HEXAGRAMS.map((h) => [h.num, h]));

export function getHexagram(num: number): Hexagram {
  const h = BY_NUM.get(num);
  if (!h) throw new Error(`沒有第 ${num} 卦`);
  return h;
}

/** 由上下卦索引查卦 */
function lookup(upperIdx: number, lowerIdx: number): Hexagram {
  const key = `${TRIGRAM_NAMES[upperIdx]}${TRIGRAM_NAMES[lowerIdx]}`;
  const entry = MAPPING[key];
  if (!entry) throw new Error(`對照表缺少 ${key}`);
  return getHexagram(entry.number);
}

function trigramIndex(bits: readonly number[]): number {
  return (TRIGRAM_BINARY as readonly string[]).indexOf(bits.join(''));
}

/** 由六爻查卦（由下而上，1 = 陰、0 = 陽） */
export function hexagramFromLines(lines: readonly number[]): Hexagram {
  return lookup(trigramIndex(lines.slice(3)), trigramIndex(lines.slice(0, 3)));
}

/** 互卦：下卦取 2、3、4 爻，上卦取 3、4、5 爻 */
export const huHexagram = (l: readonly number[]) => hexagramFromLines([l[1], l[2], l[3], l[2], l[3], l[4]]);

/** 覆卦（綜卦）：六爻上下顛倒 */
export const fuHexagram = (l: readonly number[]) => hexagramFromLines([...l].reverse());

export interface Reading {
  numbers: [number, number, number];
  /** 變爻位置，0 = 初爻（最下）… 5 = 上爻 */
  changeIndex: number;
  /** 本卦六爻，由下而上，1 = 陰、0 = 陽 */
  lines: number[];
  /** 之卦六爻 */
  changedLines: number[];
  base: Hexagram;
  /** 本卦的變爻爻辭 */
  yao: Yao;
  changed: Hexagram; // 之卦
  hu: Hexagram; // 互卦
  fu: Hexagram; // 覆卦（綜卦）
}

/** 以三個數字起卦：n1→下卦、n2→上卦、n3→變爻 */
export function castByNumbers(n1: number, n2: number, n3: number): Reading {
  const lower = n1 % 8;
  const upper = n2 % 8;
  const changeIndex = (n3 % 6 || 6) - 1;

  const lines = [...TRIGRAM_BINARY[lower], ...TRIGRAM_BINARY[upper]].map(Number);
  const base = lookup(upper, lower);

  const changedLines = [...lines];
  changedLines[changeIndex] = changedLines[changeIndex] ? 0 : 1;

  return {
    numbers: [n1, n2, n3],
    changeIndex,
    lines,
    changedLines,
    base,
    yao: base.yao[changeIndex],
    changed: hexagramFromLines(changedLines),
    hu: huHexagram(lines),
    fu: fuHexagram(lines),
  };
}

export const MIN_NUMBER = 100;
export const MAX_NUMBER = 999;

/** 驗證三個數字皆為 100–999 的整數；回傳錯誤訊息或 null */
export function validateNumbers(nums: readonly (number | null | undefined)[]): string | null {
  if (nums.length !== 3) return '請輸入三個數字';
  for (const n of nums) {
    if (n === null || n === undefined || !Number.isInteger(n)) return '請填完整三個整數';
    if (n < MIN_NUMBER || n > MAX_NUMBER) return `數字需介於 ${MIN_NUMBER}–${MAX_NUMBER}`;
  }
  return null;
}

/** 某卦的六爻（由下而上），供畫卦象用 */
export function linesOf(num: number): ('yang' | 'yin')[] {
  const entry = Object.entries(MAPPING).find(([, v]) => v.number === num);
  if (!entry) throw new Error(`對照表缺少第 ${num} 卦`);
  const [upperName, lowerName] = [...entry[0]];
  const bits = [
    ...TRIGRAM_BINARY[(TRIGRAM_NAMES as readonly string[]).indexOf(lowerName)],
    ...TRIGRAM_BINARY[(TRIGRAM_NAMES as readonly string[]).indexOf(upperName)],
  ];
  return bits.map((b) => (b === '1' ? 'yin' : 'yang'));
}

/** 卦辭去掉「卦名：」前綴，例 "地天泰：泰，小往大來" → "泰，小往大來" */
export function guaciBody(h: Hexagram): string {
  const i = h.guaci.indexOf('：');
  return i >= 0 ? h.guaci.slice(i + 1).trim() : h.guaci;
}
