// 每日一卦頁與占卜結果用的白話摘要。建置時由 src/content/gua/*.md 產生 /gua/note/<卦序>.json，
// 頁面只下載當天需要的兩卦，不必把 64 卦的內容都放進程式檔。

/** replies 每一列的欄位順序 */
export const REPLY_COLUMN: Record<string, number> = { 工作: 0, 感情: 1, 財運: 2, 學業: 3, 家庭: 4, 人際: 5, 健康: 6 };

export interface DailyNote {
  /** 一句話重點 */
  summary: string;
  /** 卦辭白話 */
  guaci: string;
  /** 由初爻到上爻 */
  yao: { plain: string; advice: string }[];
  /** 逐句解讀（yijing-reading.json）；爻由初爻到上爻，乾、坤多一筆用九／用六 */
  reading: { guaci: string; yao: string[] };
  /** 依主題的回覆：第 0 筆是卦辭，之後由初爻到上爻（乾、坤多一筆用九／用六）；每筆的欄位見 REPLY_COLUMN */
  replies: string[][];
  /** 不分主題的提醒，順序同 replies */
  general: string[];
}

export const dailyNoteUrl = (num: number) => `/gua/note/${String(num).padStart(2, '0')}.json`;

/** 每日一卦頁的感情、工作、財運：照當天的變爻（由 0 起算）說，不用整卦的通論 */
export function yaoTopics(note: Pick<DailyNote, 'replies'>, yao: number): { topic: string; text: string }[] {
  const row = note.replies[yao + 1];
  return ['感情', '工作', '財運'].map((topic) => ({ topic, text: row[REPLY_COLUMN[topic]] }));
}

/** 乾用九、坤用六不分主題的提醒 */
const YONG_ADVICE: Record<number, string> = {
  1: '大家都有本事的時候，不必搶著當頭，各自把份內的事做好。',
  2: '選定正的方向，長久守下去，不要半途改變。',
};

export function composeNote(
  num: number,
  note: Pick<DailyNote, 'summary' | 'guaci' | 'yao'>,
  reading: { guaci: string; yao: string[] },
  replies: string[][],
): DailyNote {
  const yong = YONG_ADVICE[num];
  return {
    summary: note.summary,
    guaci: note.guaci,
    yao: note.yao.map(({ plain, advice }) => ({ plain, advice })),
    reading: { guaci: reading.guaci, yao: reading.yao },
    replies,
    general: [note.summary, ...note.yao.map((y) => y.advice), ...(yong ? [yong] : [])],
  };
}

/** 往前數 days 天的日期（不含當天），新到舊 */
export function pastDates(today: string, days: number): string[] {
  const base = Date.parse(`${today}T00:00:00Z`);
  return Array.from({ length: days }, (_, i) => new Date(base - (i + 1) * 86_400_000).toISOString().slice(0, 10));
}
