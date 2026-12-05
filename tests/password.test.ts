import { describe, expect, it } from 'vitest';
import { PASSWORD_MAX, PASSWORD_MIN, signupPasswordError } from '../src/lib/password';

describe('註冊密碼規則（與 Firebase 專案一致：8–32 個字元）', () => {
  it('規則數字', () => {
    expect(PASSWORD_MIN).toBe(8);
    expect(PASSWORD_MAX).toBe(32);
  });

  it('太短：6、7 個字元（舊頁面說 6 個就可以）會被擋下', () => {
    expect(signupPasswordError('')).toBe('請輸入密碼');
    expect(signupPasswordError('123456')).toMatch(/至少 8 個字元/);
    expect(signupPasswordError('1234567')).toMatch(/至少 8 個字元/);
  });

  it('8–32 個字元可以，不要求大小寫或數字', () => {
    expect(signupPasswordError('12345678')).toBeNull();
    expect(signupPasswordError('abcdefgh')).toBeNull();
    expect(signupPasswordError('a'.repeat(32))).toBeNull();
  });

  it('太長：33 個字元', () => {
    expect(signupPasswordError('a'.repeat(33))).toMatch(/最多 32 個字元/);
  });
});
