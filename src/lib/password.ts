// 註冊密碼規則：與 Firebase 專案（Authentication → Settings → Password policy）一致。
// 2026-12-05 以 validatePassword 查得：8–32 個字，不要求大小寫、數字或符號。
// 改了 Firebase 的密碼規則時，這裡要一起改，否則註冊會被 Firebase 拒絕（auth/password-does-not-meet-requirements）。
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 32;

/** 註冊密碼檢查；沒問題回傳 null */
export function signupPasswordError(pw: string): string | null {
  if (!pw) return '請輸入密碼';
  if (pw.length < PASSWORD_MIN) return `密碼至少 ${PASSWORD_MIN} 個字元`;
  if (pw.length > PASSWORD_MAX) return `密碼最多 ${PASSWORD_MAX} 個字元`;
  return null;
}
