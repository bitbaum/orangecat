import { describe, expect, it } from 'vitest';
import { authModeFromParam } from '@/app/auth/useAuthForm';

// QA 2026-11-19: /auth?mode=signup opened Sign in.
describe('the side of the sign-in form a link opens', () => {
  it('reads every way a link says sign up or sign in', () => {
    expect(authModeFromParam('signup')).toBe('register');
    expect(authModeFromParam('register')).toBe('register');
    expect(authModeFromParam('login')).toBe('login');
    expect(authModeFromParam('signin')).toBe('login');
    expect(authModeFromParam('forgot')).toBe('forgot');
    expect(authModeFromParam('nonsense')).toBeNull();
    expect(authModeFromParam(null)).toBeNull();
  });
});
