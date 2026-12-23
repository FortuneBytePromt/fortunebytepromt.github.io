// 每日一卦頁與大衍起卦結果用的白話摘要。建置時由 src/content/gua/*.md 產生 /gua/note/<卦序>.json，
// 頁面只下載當天需要的兩卦，不必把 64 卦的內容都放進程式檔。
export const TOPICS = ['感情', '工作', '財運'] as const;
export type Topic = (typeof TOPICS)[number];

export interface DailyNote {
  /** 一句話重點 */
  summary: string;
  /** 卦辭白話 */
  guaci: string;
  /** 由初爻到上爻 */
  yao: { plain: string; advice: string }[];
  /** 各主題的開頭重點 */
  topics: Record<Topic, string>;
  /** 逐句解讀（yijing-reading.json）；爻由初爻到上爻，乾、坤多一筆用九／用六 */
  reading: { guaci: string; yao: string[] };
}

export const dailyNoteUrl = (num: number) => `/gua/note/${String(num).padStart(2, '0')}.json`;

/** 取出「## 問感情」「## 問工作」「## 問財運」各段的第一句說明；缺少時丟出錯誤，讓建置失敗 */
export function topicLeads(markdown: string): Record<Topic, string> {
  const text = markdown.replace(/\r\n/g, '\n');
  return Object.fromEntries(
    TOPICS.map((topic) => {
      const lead = text.match(new RegExp(`^## 問${topic}\\n+([^\\n]+)`, 'm'))?.[1].trim();
      if (!lead || /^[-#*|]/.test(lead)) throw new Error(`找不到「問${topic}」的開頭說明`);
      return [topic, lead];
    }),
  ) as Record<Topic, string>;
}

/** 往前數 days 天的日期（不含當天），新到舊 */
export function pastDates(today: string, days: number): string[] {
  const base = Date.parse(`${today}T00:00:00Z`);
  return Array.from({ length: days }, (_, i) => new Date(base - (i + 1) * 86_400_000).toISOString().slice(0, 10));
}
