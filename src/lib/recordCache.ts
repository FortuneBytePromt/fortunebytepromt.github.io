// 「我的占卜紀錄」本機快取：每次打開不再整批重讀，只向 Firestore 要「上次同步後有變動」的幾筆。
//   第一次：讀最新 FIRST_LOAD 筆（與舊版相同成本）
//   之後：where uid == 我 && updatedAt > 上次同步時間 → 通常 0～2 筆（空結果 Firestore 只算 1 次讀取）
//   舊資料（沒有 updatedAt）會在第一次載入時進快取，之後回饋／刪除都會在本機同步更新。
// 限制：在「另一台裝置」刪除的紀錄，這台快取不會知道 → 歷史頁有「重新整理」可清快取重抓。
import { listMyChangesSince, listMyRecords, PAGE_SIZE, type DivinationRecord } from './records';

const VERSION = 1;
const FIRST_LOAD = 30;
const MAX_KEEP = 500;
const key = (uid: string) => `fb-records:${uid}`;

export interface RecordCache {
  v: number;
  /** 已看到的最大 updatedAt（毫秒，伺服器時間）；下次只抓比它新的 */
  syncedAt: number;
  /** 是否已載入到最舊一筆（沒有更多可載入） */
  complete: boolean;
  records: DivinationRecord[];
}

const sortNewest = (a: DivinationRecord, b: DivinationRecord) => b.time - a.time;

/** 把新抓到的紀錄併進快取（同 id 以新的為準），回傳新物件 */
export function mergeRecords(cache: RecordCache, incoming: DivinationRecord[]): RecordCache {
  const map = new Map(cache.records.map((r) => [r.id, r]));
  let syncedAt = cache.syncedAt;
  for (const r of incoming) {
    map.set(r.id, r);
    syncedAt = Math.max(syncedAt, r.updated);
  }
  const records = [...map.values()].sort(sortNewest);
  return {
    ...cache,
    syncedAt,
    records: records.slice(0, MAX_KEEP),
    complete: cache.complete && records.length <= MAX_KEEP,
  };
}

export function readCache(uid: string): RecordCache | null {
  try {
    const c = JSON.parse(localStorage.getItem(key(uid)) ?? 'null');
    return c && c.v === VERSION && Array.isArray(c.records) ? (c as RecordCache) : null;
  } catch {
    return null;
  }
}

export function writeCache(uid: string, c: RecordCache): void {
  try {
    localStorage.setItem(key(uid), JSON.stringify(c));
  } catch {
    // 空間不足：舊紀錄的 AI 解讀先拿掉（需要時歷史頁會重新讀那一筆）
    try {
      const slim = { ...c, records: c.records.map((r, i) => (i < 50 ? r : { ...r, interpretation: undefined })) };
      localStorage.setItem(key(uid), JSON.stringify(slim));
    } catch {
      /* 無痕模式等：不快取 */
    }
  }
}

export function clearCache(uid: string): void {
  try {
    localStorage.removeItem(key(uid));
  } catch {
    /* 略過 */
  }
}

/** 本機修改單筆（回饋、提醒、刪除後）立即反映到快取，不必等下次同步 */
export function patchCached(uid: string, id: string, patch: Partial<DivinationRecord> | null): void {
  const c = readCache(uid);
  if (!c) return;
  const records = patch === null ? c.records.filter((r) => r.id !== id) : c.records.map((r) => (r.id === id ? { ...r, ...patch } : r));
  writeCache(uid, { ...c, records });
}

/**
 * 同步並回傳最新的快取。
 * 增量查詢失敗（例如複合索引還沒建立）時退回「重抓最新 FIRST_LOAD 筆」，功能不受影響。
 */
const inflight = new Map<string, Promise<RecordCache>>();

/** 同一頁面同時有多個元件要同步時，共用同一個請求 */
export function syncMyRecords(uid: string): Promise<RecordCache> {
  let p = inflight.get(uid);
  if (!p) {
    p = doSync(uid).finally(() => inflight.delete(uid));
    inflight.set(uid, p);
  }
  return p;
}

async function doSync(uid: string): Promise<RecordCache> {
  const cached = readCache(uid);
  if (cached) {
    try {
      const changes = await listMyChangesSince(uid, cached.syncedAt);
      const next = mergeRecords(cached, changes);
      writeCache(uid, next);
      return next;
    } catch (e) {
      console.warn('[recordCache] 增量同步失敗，改為重新讀取最新紀錄', e);
    }
  }
  const latest = await listMyRecords(uid, undefined, FIRST_LOAD);
  const fresh = mergeRecords({ v: VERSION, syncedAt: 0, complete: latest.length < FIRST_LOAD, records: [] }, latest);
  writeCache(uid, fresh);
  return fresh;
}

/** 往更舊的地方再載入一頁，併進快取 */
export async function loadOlder(uid: string, cache: RecordCache): Promise<RecordCache> {
  const oldest = cache.records[cache.records.length - 1]?.time;
  const page = await listMyRecords(uid, oldest || undefined);
  const next = mergeRecords({ ...cache, complete: page.length < PAGE_SIZE }, page);
  // 舊頁不應把 syncedAt 推進（舊資料的 updated 本來就比較小，Math.max 不會變動）
  writeCache(uid, next);
  return next;
}
