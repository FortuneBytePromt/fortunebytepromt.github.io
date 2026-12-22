// 互動占卜頁用到的登入、次數、紀錄與 AI。解卦、計次、紀錄都沿用占卜頁的同一套程式。
import { signOut as fbSignOut, type User } from 'firebase/auth';
import { SITE, type QuestionType } from '../config';
import { streamInterpretation, type StreamResult } from '../lib/ai';
import { auth, watchUser } from '../lib/firebase';
import type { Reading } from '../lib/iching';
import { workerPayload } from '../lib/prompt';
import { saveInterpretation, saveRecord } from '../lib/records';
import { getDailyLimit, getTodayCount } from '../lib/usage';

/** 問題分類結果（分類提示詞與規則在伺服器端，不在這個公開 repo） */
export interface Classification {
  category: QuestionType;
  /** 可能違反三不占 */
  refuse: boolean;
  refuseReason: string;
  /** 問題已經夠具體 */
  specific: boolean;
  summary: string;
  advice: string;
  options: string[];
  source: 'ai' | 'rules';
}

export interface Backend {
  /** 等登入狀態確定 */
  ready: Promise<void>;
  signedIn(): boolean;
  /** 今天還能請 AI 解卦幾次；查不到時為 null */
  remaining(): number | null;
  refresh(): Promise<void>;
  signOut(): Promise<void>;
  /** 失敗時丟出錯誤；登入失效時錯誤的 status 為 401 */
  classify(question: string, signal: AbortSignal): Promise<Classification>;
  /** 存成占卜紀錄，回傳紀錄 id；失敗回傳 null（不影響看結果） */
  save(r: Reading, category: string, question: string): Promise<string | null>;
  saveText(recordId: string, text: string): Promise<void>;
  interpret(r: Reading, category: string, question: string, onText: (full: string) => void, signal: AbortSignal): Promise<StreamResult>;
}

export function createBackend(onChange: () => void): Backend {
  let user: User | null = null;
  let left: number | null = null;

  async function refresh() {
    const who = user;
    let next: number | null = null;
    if (who) {
      try {
        const [count, limit] = await Promise.all([getTodayCount(who.uid), getDailyLimit()]);
        next = Math.max(0, limit - count);
      } catch {
        /* 查不到次數時不顯示，真正的限制由伺服器把關 */
      }
    }
    if (who !== user) return;
    left = next;
    onChange();
  }

  const ready = new Promise<void>((resolve) => {
    watchUser((u) => {
      user = u;
      left = null;
      onChange();
      resolve();
      void refresh();
    });
  });

  return {
    ready,
    signedIn: () => !!user,
    remaining: () => left,
    refresh,
    signOut: () => fbSignOut(auth),
    async classify(question, signal) {
      const token = await user?.getIdToken();
      const res = await fetch(SITE.classifyUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? ''}` },
        body: JSON.stringify({ question }),
        signal,
      });
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
      return res.json();
    },
    async save(r, category, question) {
      if (!user) return null;
      try {
        return await saveRecord(user, r, category, question);
      } catch {
        return null;
      }
    },
    saveText: saveInterpretation,
    async interpret(r, category, question, onText, signal) {
      if (!user) return { ok: false, reason: 'unauthorized' };
      try {
        const token = await user.getIdToken();
        return await streamInterpretation(SITE.workerUrl, token, workerPayload(r, category, question), onText, signal);
      } catch {
        return { ok: false, reason: 'network' }; // 串流中斷線
      }
    },
  };
}
