/**
 * Pure account-health evaluation for the Settings checkup card.
 *
 * Surfaces the three real failure modes of self-sovereign accounts:
 * 1. No recovery email (anonymous / "Start instantly" account)
 * 2. Only one way back in (losing the inbox locks the account — ADR-0009 D6)
 * 3. No second factor (authenticator app or passkey)
 */

export type AccountHealthStatus = 'protected' | 'attention' | 'at_risk';

export type AccountHealthAction = 'add_email' | 'add_way_in' | 'enable_mfa';

export interface AccountHealthCheck {
  id: 'email' | 'backup_way_in' | 'two_factor';
  label: string;
  detail: string;
  ok: boolean;
  action?: AccountHealthAction;
  actionLabel?: string;
}

export interface AccountHealthSummary {
  status: AccountHealthStatus;
  headline: string;
  summary: string;
  passedCount: number;
  totalCount: number;
  checks: AccountHealthCheck[];
}

export interface AccountHealthInput {
  hasEmail: boolean;
  /** Total sign-in methods (email + linked OAuth providers + passkeys). */
  waysIn: number;
  hasMfa: boolean;
  hasPasskey: boolean;
}

export function computeAccountHealth(input: AccountHealthInput): AccountHealthSummary {
  const { hasEmail, waysIn, hasMfa, hasPasskey } = input;

  const emailCheck: AccountHealthCheck = hasEmail
    ? {
        id: 'email',
        label: 'Recovery email set',
        detail: 'You can sign in with an emailed code or reset access if needed.',
        ok: true,
      }
    : {
        id: 'email',
        label: 'Add an email address',
        detail: 'Right now this browser is the only way back into your account.',
        ok: false,
        action: 'add_email',
        actionLabel: 'Add email',
      };

  const backupCheck: AccountHealthCheck =
    waysIn >= 2
      ? {
          id: 'backup_way_in',
          label: `${waysIn} ways to sign in`,
          detail: 'If you lose one method, another still gets you in.',
          ok: true,
        }
      : {
          id: 'backup_way_in',
          label: 'Add a second way to sign in',
          detail: 'Link Google, GitHub or a passkey so losing your inbox cannot lock you out.',
          ok: false,
          action: 'add_way_in',
          actionLabel: 'Add backup',
        };

  const twoFactorOk = hasMfa || hasPasskey;
  const twoFactorCheck: AccountHealthCheck = twoFactorOk
    ? {
        id: 'two_factor',
        label: hasMfa ? 'Two-factor authentication on' : 'Protected by a passkey',
        detail: hasMfa
          ? 'Your authenticator app guards sign-ins.'
          : 'Your device passkey resists phishing.',
        ok: true,
      }
    : {
        id: 'two_factor',
        label: 'Turn on two-factor authentication',
        detail: 'Protect your wallet settings and connected apps with an authenticator code.',
        ok: false,
        action: 'enable_mfa',
        actionLabel: 'Turn on 2FA',
      };

  const checks = [emailCheck, backupCheck, twoFactorCheck];
  const passedCount = checks.filter(c => c.ok).length;

  if (!hasEmail || waysIn === 0) {
    return {
      status: 'at_risk',
      headline: 'Add a way back into your account',
      summary: 'Without an email or linked sign-in method, clearing this browser loses access.',
      passedCount,
      totalCount: checks.length,
      checks,
    };
  }

  if (passedCount === checks.length) {
    return {
      status: 'protected',
      headline: 'Your account is protected',
      summary: 'Recovery email, backup sign-in and strong protection are all in place.',
      passedCount,
      totalCount: checks.length,
      checks,
    };
  }

  return {
    status: 'attention',
    headline: 'Account checkup',
    summary: `${passedCount} of ${checks.length} protections active. Finish the rest below.`,
    passedCount,
    totalCount: checks.length,
    checks,
  };
}
