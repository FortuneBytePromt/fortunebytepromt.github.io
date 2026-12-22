// 同一天重複問同一件事的提醒（再三瀆）：只記在這台裝置的 localStorage，占卜頁與互動占卜頁共用。
import { taipeiDate } from './daily';

const storageKey = () => `fb-asked:${taipeiDate()}`;

/** 比對用：去掉空白與標點 */
export const normalizeQuestion = (q: string) => q.replace(/[\s，。、！？!?,.]/g, '');

export function askedToday(q: string): boolean {
  try {
    const list: string[] = JSON.parse(localStorage.getItem(storageKey()) ?? '[]');
    return list.includes(normalizeQuestion(q));
  } catch {
    return false;
  }
}

export function rememberAsked(q: string) {
  try {
    const list: string[] = JSON.parse(localStorage.getItem(storageKey()) ?? '[]');
    const n = normalizeQuestion(q);
    if (!list.includes(n)) localStorage.setItem(storageKey(), JSON.stringify([...list, n].slice(-20)));
  } catch {
    /* 無痕模式等情況下 localStorage 不可用，略過 */
  }
}
