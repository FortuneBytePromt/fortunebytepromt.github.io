// 連續造訪天數（藍圖 C）。純邏輯；儲存（localStorage / Firestore users 文件）由呼叫端處理。

export interface Streak {
  count: number; // 目前連續天數
  best: number; // 歷史最長
  lastDate: string | null; // 上次造訪日（YYYY-MM-DD，台灣時區）
}

export const EMPTY_STREAK: Streak = { count: 0, best: 0, lastDate: null };

/** YYYY-MM-DD 的前一天 */
export function previousDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d) - 86_400_000);
  return t.toISOString().slice(0, 10);
}

/** 今天造訪後的新 streak（同一天重複造訪不變） */
export function visit(prev: Streak, today: string): Streak {
  if (prev.lastDate === today) return prev;
  const count = prev.lastDate === previousDate(today) ? prev.count + 1 : 1;
  return { count, best: Math.max(prev.best, count), lastDate: today };
}

/** 從不可信來源（localStorage、Firestore）讀到的值正規化 */
export function parseStreak(raw: unknown): Streak {
  if (!raw || typeof raw !== 'object') return EMPTY_STREAK;
  const r = raw as Record<string, unknown>;
  const count = typeof r.count === 'number' && r.count >= 0 ? Math.floor(r.count) : 0;
  const best = typeof r.best === 'number' && r.best >= count ? Math.floor(r.best) : count;
  const lastDate =
    typeof r.lastDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.lastDate) ? r.lastDate : null;
  return { count, best, lastDate };
}
