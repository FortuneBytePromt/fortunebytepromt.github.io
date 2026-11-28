// React hook：訂閱登入狀態（取代舊站四個頁面各自重複的 onAuthStateChanged）。
import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { isAdmin, watchUser } from './firebase';

export interface AuthState {
  user: User | null;
  loading: boolean;
}

export function useAuth(): AuthState {
  const [state, setState] = useState<AuthState>({ user: null, loading: true });
  useEffect(() => watchUser((user) => setState({ user, loading: false })), []);
  return state;
}

/** 管理員狀態：undefined = 檢查中 */
export function useIsAdmin(user: User | null, loading: boolean): boolean | undefined {
  const [admin, setAdmin] = useState<boolean | undefined>(undefined);
  useEffect(() => {
    if (loading) return;
    let alive = true;
    isAdmin(user).then((v) => alive && setAdmin(v));
    return () => {
      alive = false;
    };
  }, [user, loading]);
  return admin;
}
