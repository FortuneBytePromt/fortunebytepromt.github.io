// Firebase（npm 模組化 SDK）。只在瀏覽器端使用：引用它的 React island 一律用 client:only="react"。
// 這份設定是 Firebase 網頁端的公開識別資訊（本來就會出現在前端），安全性由 Firestore 規則把關。
import { initializeApp, getApps } from 'firebase/app';
import { getAuth, onAuthStateChanged, type User } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore/lite';

const firebaseConfig = {
  apiKey: 'AIzaSyBL3wpZ474dkRn2xtPA6bH66FOlz9itrmk',
  authDomain: 'fortunebyte-ed969.firebaseapp.com',
  projectId: 'fortunebyte-ed969',
  storageBucket: 'fortunebyte-ed969.firebasestorage.app',
  messagingSenderId: '1033648186140',
  appId: '1:1033648186140:web:2fca6d027cb0357664d0d9',
};

export const app = getApps()[0] ?? initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

/**
 * 過渡期管理員後援 UID：與 Firestore 規則 isAdmin() 相同。
 * 設定 isAdmin custom claim 後，前端與規則中的此 UID 應一併移除（見 tools/README.md）。
 */
export const ADMIN_UID_FALLBACK = 'fLhFeaiYwsVhDJ0O3ozFWbo2Qv22';

export function watchUser(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}

/** 介面用的管理員判斷；真正的資料權限由 Firestore 規則強制 */
export async function isAdmin(user: User | null): Promise<boolean> {
  if (!user) return false;
  try {
    const token = await user.getIdTokenResult(true);
    return token.claims.isAdmin === true || user.uid === ADMIN_UID_FALLBACK;
  } catch {
    return false;
  }
}
