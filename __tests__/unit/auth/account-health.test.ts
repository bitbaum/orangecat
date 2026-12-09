import { describe, expect, it } from 'vitest';
import { computeAccountHealth } from '@/lib/auth/account-health';

describe('computeAccountHealth', () => {
  it('flags anonymous accounts with no email as at_risk', () => {
    const res = computeAccountHealth({
      hasEmail: false,
      waysIn: 0,
      hasMfa: false,
      hasPasskey: false,
    });
    expect(res.status).toBe('at_risk');
    expect(res.passedCount).toBe(0);
    expect(res.checks[0]?.action).toBe('add_email');
  });

  it('asks for a backup sign-in and 2FA when only email is configured', () => {
    const res = computeAccountHealth({
      hasEmail: true,
      waysIn: 1,
      hasMfa: false,
      hasPasskey: false,
    });
    expect(res.status).toBe('attention');
    expect(res.passedCount).toBe(1);
    expect(res.checks.find(c => c.id === 'backup_way_in')?.ok).toBe(false);
    expect(res.checks.find(c => c.id === 'two_factor')?.ok).toBe(false);
  });

  it('marks account protected when email, backup method, and MFA or passkey are set', () => {
    const withMfa = computeAccountHealth({
      hasEmail: true,
      waysIn: 2,
      hasMfa: true,
      hasPasskey: false,
    });
    expect(withMfa.status).toBe('protected');
    expect(withMfa.passedCount).toBe(3);

    const withPasskey = computeAccountHealth({
      hasEmail: true,
      waysIn: 2,
      hasMfa: false,
      hasPasskey: true,
    });
    expect(withPasskey.status).toBe('protected');
    expect(withPasskey.passedCount).toBe(3);
  });
});
