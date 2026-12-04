// 隔天回訪：使用者之後再登入時，關心他之前問過、還沒回饋的問題，順便收集「靈驗／未應」。
// 規則（純函式，tests/followup.test.ts）：
//   - 只挑「沒有回饋」「有填問題」「不是今天問的」「14 天內」的紀錄
//   - remindAfter = -1（不要再問）跳過；remindAfter 在未來（「過幾天再問我」）先跳過
//   - 同一天按過「關閉」的那一筆，當天不再出現（localStorage，由元件處理）
//   - 多筆符合時挑最近的一筆，一次只問一題，避免像催繳
import { taipeiDate } from './daily';
import type { DivinationRecord } from './records';

export const FOLLOW_UP_WINDOW_DAYS = 14;
export const SNOOZE_DAYS = 3;
const DAY = 86_400_000;

/** 比對「同一個問題」：去掉空白與標點 */
export const sameQuestion = (q: string | undefined) => (q ?? '').replace(/[\s，。、！？!?,.：:「」"'~～…]/g, '');

export function pickFollowUp(
  records: readonly DivinationRecord[],
  now: number,
  dismissedToday: ReadonlySet<string> = new Set(),
): DivinationRecord | null {
  const today = taipeiDate(new Date(now));
  // 同一個問題常被連續占好幾次：只要其中一筆已回饋／延後／不再問／今天關閉過，其餘重複的都不問
  const handled = new Set<string>();
  for (const r of records) {
    if (r.feedback || r.remindAfter === -1 || (r.remindAfter ?? 0) > now || dismissedToday.has(r.id)) {
      handled.add(sameQuestion(r.question));
    }
  }
  let best: DivinationRecord | null = null;
  for (const r of records) {
    if (r.feedback || !r.question?.trim() || !r.time) continue;
    if (handled.has(sameQuestion(r.question))) continue;
    if (taipeiDate(new Date(r.time)) >= today) continue; // 今天剛問的不追問
    if (now - r.time > FOLLOW_UP_WINDOW_DAYS * DAY) continue;
    if (!best || r.time > best.time) best = r;
  }
  return best;
}

/** 「昨天」「3 天前」（以台灣日期計算） */
export function daysAgoLabel(time: number, now: number): string {
  const d = Math.round(
    (Date.parse(`${taipeiDate(new Date(now))}T00:00:00+08:00`) - Date.parse(`${taipeiDate(new Date(time))}T00:00:00+08:00`)) /
      DAY,
  );
  if (d <= 1) return '昨天';
  if (d === 2) return '前天';
  return `${d} 天前`;
}

/** 依問題類型給一句關心的話 */
const CARE: Record<string, string> = {
  工作: '工作上的這件事，後來有進展了嗎？',
  感情: '這段感情，最近還好嗎？',
  健康: '身體還好嗎？也記得好好照顧自己。',
  財運: '財務上的安排，後來怎麼樣了？',
  學業: '準備得還順利嗎？',
  家庭: '家裡的情況，後來還好嗎？',
  人際: '和身邊的人，後來相處得還好嗎？',
  運勢: '這陣子過得還順心嗎？',
  生活: '那件事後來決定好了嗎？',
};
export function careLine(questionType: string): string {
  return CARE[questionType] ?? '事情後來怎麼樣了？';
}

export function snoozeUntil(now: number): number {
  return now + SNOOZE_DAYS * DAY;
}

const DISMISS_KEY = (date: string) => `fb-followup-dismissed:${date}`;
export function readDismissed(now: number): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(DISMISS_KEY(taipeiDate(new Date(now)))) ?? '[]'));
  } catch {
    return new Set();
  }
}
export function addDismissed(now: number, id: string): void {
  try {
    const k = DISMISS_KEY(taipeiDate(new Date(now)));
    const s = readDismissed(now);
    s.add(id);
    localStorage.setItem(k, JSON.stringify([...s]));
  } catch {
    /* 略過 */
  }
}
