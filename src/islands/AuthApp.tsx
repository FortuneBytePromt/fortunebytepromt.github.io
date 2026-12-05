// 登入／註冊（login.html、register.html 共用；取代舊站兩個重複的頁面）
import { useState, type FormEvent } from 'react';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { auth } from '../lib/firebase';
import { useAuth } from '../lib/useAuth';
import { PASSWORD_MAX, PASSWORD_MIN, signupPasswordError } from '../lib/password';

type Tab = 'login' | 'register';

const ERRORS: Record<string, string> = {
  'auth/invalid-email': '無效的電子郵件格式',
  'auth/user-disabled': '此帳號已被停用',
  'auth/user-not-found': '電子郵件或密碼不正確',
  'auth/wrong-password': '電子郵件或密碼不正確',
  'auth/invalid-credential': '電子郵件或密碼不正確',
  'auth/missing-password': '請輸入密碼',
  'auth/email-already-in-use': '此電子郵件已被註冊',
  'auth/weak-password': `密碼需要 ${PASSWORD_MIN}–${PASSWORD_MAX} 個字元`,
  'auth/password-does-not-meet-requirements': `密碼需要 ${PASSWORD_MIN}–${PASSWORD_MAX} 個字元`,
  'auth/too-many-requests': '嘗試次數過多，請稍後再試',
  'auth/popup-closed-by-user': '登入視窗已關閉',
  'auth/popup-blocked': '瀏覽器擋住了登入視窗，請允許彈出視窗後再試',
  'auth/network-request-failed': '網路連線失敗，請稍後再試',
};
const errorMessage = (e: unknown) => ERRORS[(e as { code?: string })?.code ?? ''] ?? '發生錯誤，請稍後再試';

/** 只接受站內路徑，避免開放式轉址 */
function safeReturnTo(): string {
  const p = new URLSearchParams(location.search).get('returnTo') ?? '';
  return p.startsWith('/') && !p.startsWith('//') && !p.includes('\\') ? p : '/fortune.html';
}

export default function AuthApp({ initialTab = 'login' }: { initialTab?: Tab }) {
  const { user, loading } = useAuth();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const done = () => {
    setMsg({ ok: true, text: '成功！正在前往…' });
    setTimeout(() => location.assign(safeReturnTo()), 600);
  };

  async function run(fn: () => Promise<unknown>, onOk: () => void) {
    setMsg(null);
    setBusy(true);
    try {
      await fn();
      onOk();
    } catch (e) {
      setMsg({ ok: false, text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (tab === 'register') {
      const bad = signupPasswordError(password);
      if (bad) return setMsg({ ok: false, text: bad });
      if (password !== confirm) return setMsg({ ok: false, text: '兩次輸入的密碼不一致' });
      return run(() => createUserWithEmailAndPassword(auth, email.trim(), password), done);
    }
    run(() => signInWithEmailAndPassword(auth, email.trim(), password), done);
  }

  function resetPassword() {
    if (!email.trim()) return setMsg({ ok: false, text: '請先輸入電子郵件，再按「忘記密碼」' });
    run(
      () => sendPasswordResetEmail(auth, email.trim()),
      () => setMsg({ ok: true, text: '若此電子郵件已註冊，重設密碼信將寄到你的信箱。' }),
    );
  }

  if (loading) return <p className="muted">載入中…</p>;

  if (user) {
    return (
      <div className="stack" style={{ '--stack-gap': '16px' } as React.CSSProperties}>
        <p>
          你已登入為 <strong>{user.email}</strong>。
        </p>
        <div className="btn-row">
          <a className="btn btn-primary" href={safeReturnTo()}>
            繼續
          </a>
          <a className="btn" href="/history.html">
            我的紀錄
          </a>
          <button type="button" className="btn" onClick={() => signOut(auth)}>
            登出
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="stack" style={{ '--stack-gap': '22px' } as React.CSSProperties}>
      <div className="segmented" role="tablist" aria-label="登入或註冊">
        {(
          [
            ['login', '登入'],
            ['register', '註冊'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={`tab-${key}`}
            aria-selected={tab === key}
            aria-controls="auth-panel"
            onClick={() => {
              setTab(key);
              setMsg(null);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      <form id="auth-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="stack" onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="a-email">電子郵件</label>
          <input
            id="a-email"
            className="input"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="a-pw">密碼</label>
          <input
            id="a-pw"
            className="input"
            type="password"
            autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
            required
            maxLength={tab === 'register' ? PASSWORD_MAX : undefined}
            placeholder={tab === 'register' ? `${PASSWORD_MIN}–${PASSWORD_MAX} 個字元` : undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {tab === 'register' && (
          <div className="field">
            <label htmlFor="a-pw2">確認密碼</label>
            <input
              id="a-pw2"
              className="input"
              type="password"
              autoComplete="new-password"
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </div>
        )}

        <div aria-live="polite">{msg && <p className={msg.ok ? 'msg-ok' : 'field-error'}>{msg.text}</p>}</div>

        <div className="btn-row">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {tab === 'login' ? '登入' : '建立帳號'}
          </button>
          {tab === 'login' && (
            <button type="button" className="btn" onClick={resetPassword} disabled={busy}>
              忘記密碼
            </button>
          )}
        </div>
      </form>

      <div className="divider" role="separator">
        <span>或</span>
      </div>
      <button
        type="button"
        className="btn"
        disabled={busy}
        onClick={() => run(() => signInWithPopup(auth, new GoogleAuthProvider()), done)}
      >
        使用 Google 帳號{tab === 'login' ? '登入' : '註冊'}
      </button>
    </div>
  );
}
