// 後台用的全部紀錄快取：只在第一次（或按「完整重新同步」）讀全集合，之後只讀 updatedAt 比上次新的。
// 這是 2026-11-28 單日 4.35 萬次讀取的主因（每次開後台都 loadAll＋總覽重讀 30 天）。
// 快取不含 AI 解讀（後台用不到），一萬筆約 3 MB。
import { collection, getDocs, orderBy, query, Timestamp, where } from 'firebase/firestore/lite';
import { db } from './firebase';
import { COL, fromSnap, type DivinationRecord } from './records';

const KEY = 'fb-admin-records';
const VERSION = 1;

export interface AdminCache {
  v: number;
  syncedAt: number;
  fullAt: number; // 上次完整讀取的時間（本機時鐘，僅供顯示）
  records: DivinationRecord[];
}

const slim = (r: DivinationRecord): DivinationRecord => ({ ...r, interpretation: undefined });

export function readAdminCache(): AdminCache | null {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return c && c.v === VERSION && Array.isArray(c.records) ? c : null;
  } catch {
    return null;
  }
}

function write(c: AdminCache) {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    /* 空間不足就只留在記憶體 */
  }
}

export async function fullSync(): Promise<AdminCache> {
  const snap = await getDocs(collection(db, COL));
  const records = snap.docs.map((d) => slim(fromSnap(d))).sort((a, b) => b.time - a.time);
  const c: AdminCache = {
    v: VERSION,
    syncedAt: Math.max(0, ...records.map((r) => r.updated)),
    fullAt: Date.now(),
    records,
  };
  write(c);
  return c;
}

/** 增量：只讀上次之後有變動的（單欄位索引，不需另建） */
export async function incrementalSync(c: AdminCache): Promise<{ cache: AdminCache; changed: number }> {
  const snap = await getDocs(
    query(collection(db, COL), where('updatedAt', '>', Timestamp.fromMillis(c.syncedAt)), orderBy('updatedAt', 'asc')),
  );
  if (snap.empty) return { cache: c, changed: 0 };
  const map = new Map(c.records.map((r) => [r.id, r]));
  let syncedAt = c.syncedAt;
  for (const d of snap.docs) {
    const r = slim(fromSnap(d));
    map.set(r.id, r);
    syncedAt = Math.max(syncedAt, r.updated);
  }
  const next = { ...c, syncedAt, records: [...map.values()].sort((a, b) => b.time - a.time) };
  write(next);
  return { cache: next, changed: snap.size };
}
