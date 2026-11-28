// 占卜紀錄 divinationRecords 的存取（欄位與舊站相同，另加 interpretation）。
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
  updateDoc,
  where,
  type DocumentSnapshot,
  type Timestamp,
} from 'firebase/firestore/lite';
import type { User } from 'firebase/auth';
import { db } from './firebase';
import type { Reading } from './iching';

export type Feedback = '準' | '不準';

export interface DivinationRecord {
  id: string;
  uid: string;
  email?: string;
  questionType: string;
  question: string;
  baseGua: string; // 例 "11_地天泰"
  changedGua: string;
  yao: string; // 例 "九三"
  feedback?: Feedback;
  interpretation?: string;
  timestamp?: Timestamp;
}

const COL = 'divinationRecords';

export async function saveRecord(user: User, r: Reading, questionType: string, question: string): Promise<string> {
  const ref = await addDoc(collection(db, COL), {
    uid: user.uid,
    email: user.email ?? '',
    questionType,
    question,
    baseGua: r.base.key,
    changedGua: r.changed.key,
    yao: r.yao.pos,
    timestamp: serverTimestamp(),
  });
  return ref.id;
}

export async function saveInterpretation(id: string, interpretation: string): Promise<void> {
  await updateDoc(doc(db, COL, id), { interpretation });
}

export async function setFeedback(id: string, feedback: Feedback): Promise<void> {
  await updateDoc(doc(db, COL, id), { feedback });
}

export async function deleteRecord(id: string): Promise<void> {
  await deleteDoc(doc(db, COL, id));
}

export const PAGE_SIZE = 20;

export async function listMyRecords(
  uid: string,
  after?: DocumentSnapshot,
): Promise<{ records: DivinationRecord[]; last?: DocumentSnapshot }> {
  const q = after
    ? query(collection(db, COL), where('uid', '==', uid), orderBy('timestamp', 'desc'), startAfter(after), limit(PAGE_SIZE))
    : query(collection(db, COL), where('uid', '==', uid), orderBy('timestamp', 'desc'), limit(PAGE_SIZE));
  const snap = await getDocs(q);
  return {
    records: snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DivinationRecord, 'id'>) })),
    last: snap.docs[snap.docs.length - 1],
  };
}

/** "11_地天泰" → 11 */
export function guaNumFromKey(key: string | undefined): number | null {
  const n = Number((key ?? '').split('_')[0]);
  return Number.isInteger(n) && n >= 1 && n <= 64 ? n : null;
}
