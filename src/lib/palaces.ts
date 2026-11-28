// 京房八宮（資料由 tools/convert-articles.mjs 以演算法產生，並與舊站頁面比對過）
import palacesData from '../data/palaces.json';

export interface Palace {
  id: string; // 舊站網址 Y_0002…Y_0009
  palace: string; // 乾、兌、離、震、巽、坎、艮、坤
  trigram: string; // 天、澤、火…
  title: string;
  intro: string;
  date: string;
  category: string;
  hexagrams: number[]; // 本宮、一世…五世、遊魂、歸魂
}

export const PALACES = palacesData as Palace[];
export const PALACE_STAGES = ['本宮', '一世', '二世', '三世', '四世', '五世', '遊魂', '歸魂'] as const;

export function palaceOf(num: number): { palace: Palace; stage: (typeof PALACE_STAGES)[number] } {
  for (const palace of PALACES) {
    const i = palace.hexagrams.indexOf(num);
    if (i >= 0) return { palace, stage: PALACE_STAGES[i] };
  }
  throw new Error(`第 ${num} 卦不在任何一宮`);
}
