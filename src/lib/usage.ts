// 每日次數：統一只用 userUsage/{uid}_{YYYYMMDD}（UTC）＋ settings/system.dailyLimit。
// 取代舊站互不相通的 user_limits / fortune_records / userUsage 三套計數。
// 有部署 AI Worker 時由 Worker 在後端計次並強制；未部署時由前端計次（僅供顯示剩餘次數）。
import { doc, getDoc, increment, setDoc } from 'firebase/firestore/lite';
import { db } from './firebase';

export const DEFAULT_DAILY_LIMIT = 5;

/** UTC 日期 YYYYMMDD（與 Worker、Firestore 規則一致） */
export function utcDayKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10).replace(/-/g, '');
}

export function usageDocId(uid: string, now: Date = new Date()): string {
  return `${uid}_${utcDayKey(now)}`;
}

export async function getDailyLimit(): Promise<number> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'system'));
    const v = snap.exists() ? snap.data().dailyLimit : undefined;
    return typeof v === 'number' && v > 0 ? v : DEFAULT_DAILY_LIMIT;
  } catch {
    return DEFAULT_DAILY_LIMIT;
  }
}

export async function getTodayCount(uid: string): Promise<number> {
  const snap = await getDoc(doc(db, 'userUsage', usageDocId(uid)));
  const v = snap.exists() ? snap.data().count : 0;
  return typeof v === 'number' ? v : 0;
}

/** 前端計次（只在未部署 Worker 時使用；規則限定只能 +1） */
export async function incrementUsage(uid: string): Promise<void> {
  await setDoc(doc(db, 'userUsage', usageDocId(uid)), { count: increment(1) }, { merge: true });
}
