// 《易經》《易傳》逐句解讀。內容在 src/data/yijing-reading.json（64 卦）與 src/data/yizhuan.json（繫辭、說卦、序卦、雜卦）。
// 卦辭、爻辭、小象原文以 gua.json 為準，這裡只放彖傳、大象、文言的原文與各句解讀。
import readingData from '../data/yijing-reading.json';
import yizhuanData from '../data/yizhuan.json';

export interface Passage {
  text: string;
  reading: string;
}

export interface GuaReading {
  num: number;
  /** 整卦在講什麼 */
  overview: string;
  /** 卦辭解讀 */
  guaci: string;
  /** 彖傳 */
  tuan: Passage;
  /** 大象傳 */
  xiang: Passage;
  /** 由初爻到上爻；乾、坤多一筆用九／用六 */
  yao: string[];
  /** 文言傳，只有乾、坤有 */
  wenyan?: { text: string[]; reading: string }[];
}

export interface YizhuanItem {
  text: string[];
  plain: string;
  reading: string;
}
export interface YizhuanBook {
  slug: string;
  name: string;
  chapters: { heading: string; items: YizhuanItem[] }[];
}

/** 解讀上線日，用於結構化資料的 dateModified */
export const READING_DATE = '2026-12-23';

const BY_NUM = new Map((readingData as GuaReading[]).map((r) => [r.num, r]));

export function guaReading(num: number): GuaReading {
  const r = BY_NUM.get(num);
  if (!r) throw new Error(`第 ${num} 卦沒有解讀`);
  return r;
}

export const YIZHUAN = yizhuanData.books as YizhuanBook[];
/** 底本改字：[底本, 改作]，改作為空字串＝刪去 */
export const YIZHUAN_EDITS = yizhuanData.edits as [string, string][];

/** 各篇一句話介紹（列表、description 共用） */
export const YIZHUAN_INTRO: Record<string, string> = {
  'xici-shang': '從天地講到易怎麼寫成、怎麼用，談言行、占法，也談人怎麼看懂變化。',
  'xici-xia': '講聖人看著卦象做出器物，也講做人：知幾、改過、交朋友，還有憂患裡寫成的九個卦。',
  shuogua: '八卦各代表什麼：方位、性情、身體、家人，以及一長串的象。',
  xugua: '六十四卦為什麼照這個次序排，一卦接一卦怎麼走下來。',
  zagua: '把卦兩兩對著看，一兩個字說出每一卦的特色。',
};

export const yizhuanPath = (slug: string) => `/yizhuan/${slug}.html`;
