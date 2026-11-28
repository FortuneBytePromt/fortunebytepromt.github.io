// 連續造訪天數的儲存：未登入存 localStorage；登入後同步到 Firestore users/{uid}.streak
// （取兩邊較新的紀錄合併，換裝置也能延續）。
import { doc, getDoc, setDoc } from 'firebase/firestore/lite';
import type { User } from 'firebase/auth';
import { db } from './firebase';
import { EMPTY_STREAK, parseStreak, visit, type Streak } from './streak';

const KEY = 'fb-streak';

function readLocal(): Streak {
  try {
    return parseStreak(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return EMPTY_STREAK;
  }
}
function writeLocal(s: Streak) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* 無痕模式等情況略過 */
  }
}

/** 兩份紀錄取較新的（日期較晚者；同日取天數較多者），best 取最大值 */
function newer(a: Streak, b: Streak): Streak {
  const best = Math.max(a.best, b.best);
  if (!a.lastDate) return { ...b, best };
  if (!b.lastDate) return { ...a, best };
  if (a.lastDate !== b.lastDate) return { ...(a.lastDate > b.lastDate ? a : b), best };
  return { ...(a.count >= b.count ? a : b), best };
}

/** 記錄今天的造訪並回傳最新 streak */
export async function recordVisit(today: string, user: User | null): Promise<Streak> {
  let current = readLocal();
  if (user) {
    try {
      const snap = await getDoc(doc(db, 'users', user.uid));
      current = newer(current, parseStreak(snap.data()?.streak));
    } catch {
      /* 讀不到雲端就用本機 */
    }
  }
  const next = visit(current, today);
  writeLocal(next);
  if (user) {
    setDoc(
      doc(db, 'users', user.uid),
      { streak: next, email: user.email ?? '', lastLogin: Date.now() },
      { merge: true },
    ).catch(() => {});
  }
  return next;
}
