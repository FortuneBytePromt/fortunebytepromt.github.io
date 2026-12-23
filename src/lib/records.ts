// 占卜紀錄 divinationRecords 的存取。
// 欄位（2026-12 重新設計，向下相容舊資料）：
//   uid, email, questionType, question, baseGua, changedGua, yao, timestamp  ← 舊站即有
//   （yao：數字卦是一個爻位；大衍起卦可能是「初九、九五」或「不變」，見 dayan.ts movingLabel）
//   interpretation?  AI 解讀
//   feedback?        '準' | '不準'
//   updatedAt        每次建立／更新都寫入 serverTimestamp()，讓用戶端「只抓變動過的」（見 recordCache.ts）
//   tags?            問題分類標籤（最多 3 個，見 tools/tags/）
//   remindAfter?     隔天回訪提醒：毫秒時間戳，到了才再問；-1＝不要再問（見 followup.ts）
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  type QueryDocumentSnapshot,
} from 'firebase/firestore/lite';
import type { User } from 'firebase/auth';
import { db } from './firebase';
import type { Hexagram, Yao } from './iching';

export type Feedback = '準' | '不準';

/** 用戶端使用的紀錄：時間一律轉成毫秒數字，方便存進 localStorage 快取 */
export interface DivinationRecord {
  id: string;
  uid: string;
  email?: string;
  questionType: string;
  question: string;
  baseGua: string; // 例 "11_地天泰"
  changedGua: string;
  yao: string; // 例 "九三"、"初九、九五"、"不變"
  feedback?: Feedback;
  interpretation?: string;
  tags?: string[];
  remindAfter?: number;
  /** 建立時間（毫秒）；0＝未知 */
  time: number;
  /** 最後更新時間（毫秒）；舊資料沒有 updatedAt 時為 0 */
  updated: number;
}

export const COL = 'divinationRecords';

const ms = (t: unknown): number => (t instanceof Timestamp ? t.toMillis() : 0);

export function fromSnap(d: QueryDocumentSnapshot): DivinationRecord {
  const x = d.data();
  return {
    id: d.id,
    uid: String(x.uid ?? ''),
    email: x.email,
    questionType: String(x.questionType ?? ''),
    question: String(x.question ?? ''),
    baseGua: String(x.baseGua ?? ''),
    changedGua: String(x.changedGua ?? ''),
    yao: String(x.yao ?? ''),
    feedback: x.feedback === '準' || x.feedback === '不準' ? x.feedback : undefined,
    interpretation: typeof x.interpretation === 'string' ? x.interpretation : undefined,
    tags: Array.isArray(x.tags) ? x.tags.filter((t: unknown) => typeof t === 'string') : undefined,
    remindAfter: typeof x.remindAfter === 'number' ? x.remindAfter : undefined,
    time: ms(x.timestamp),
    updated: ms(x.updatedAt),
  };
}

type Savable = { base: Pick<Hexagram, 'key'>; changed: Pick<Hexagram, 'key'>; yao: Pick<Yao, 'pos'> };

export async function saveRecord(user: User, r: Savable, questionType: string, question: string): Promise<string> {
  const ref = await addDoc(collection(db, COL), {
    uid: user.uid,
    email: user.email ?? '',
    questionType,
    question,
    baseGua: r.base.key,
    changedGua: r.changed.key,
    yao: r.yao.pos,
    timestamp: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function saveInterpretation(id: string, interpretation: string): Promise<void> {
  await updateDoc(doc(db, COL, id), { interpretation, updatedAt: serverTimestamp() });
}

export async function setFeedback(id: string, feedback: Feedback): Promise<void> {
  await updateDoc(doc(db, COL, id), { feedback, updatedAt: serverTimestamp() });
}

/** 回訪提醒：到 when（毫秒）之後再問；-1＝不要再問 */
export async function setRemindAfter(id: string, when: number): Promise<void> {
  await updateDoc(doc(db, COL, id), { remindAfter: when, updatedAt: serverTimestamp() });
}

export async function deleteRecord(id: string): Promise<void> {
  await deleteDoc(doc(db, COL, id));
}

export const PAGE_SIZE = 20;

/** 依建立時間由新到舊分頁；before＝目前手上最舊一筆的時間（毫秒），不給＝從最新開始 */
export async function listMyRecords(uid: string, before?: number, size = PAGE_SIZE): Promise<DivinationRecord[]> {
  const q = before
    ? query(
        collection(db, COL),
        where('uid', '==', uid),
        orderBy('timestamp', 'desc'),
        startAfter(Timestamp.fromMillis(before)),
        limit(size),
      )
    : query(collection(db, COL), where('uid', '==', uid), orderBy('timestamp', 'desc'), limit(size));
  const snap = await getDocs(q);
  return snap.docs.map(fromSnap);
}

/**
 * 只抓 since（毫秒）之後有變動的紀錄。
 * 需要複合索引 divinationRecords：uid ↑ + updatedAt ↑（第一次執行失敗時，瀏覽器主控台的錯誤訊息會附上建立索引的連結）。
 */
export async function listMyChangesSince(uid: string, since: number, size = 200): Promise<DivinationRecord[]> {
  const q = query(
    collection(db, COL),
    where('uid', '==', uid),
    where('updatedAt', '>', Timestamp.fromMillis(since)),
    orderBy('updatedAt', 'asc'),
    limit(size),
  );
  const snap = await getDocs(q);
  return snap.docs.map(fromSnap);
}

/** "11_地天泰" → 11 */
export function guaNumFromKey(key: string | undefined): number | null {
  const n = Number((key ?? '').split('_')[0]);
  return Number.isInteger(n) && n >= 1 && n <= 64 ? n : null;
}
