'use client';

/**
 * SettingsHealthBanner — compact account-health checkup at the top of /settings.
 * Gives one glance at recovery email, backup sign-in methods, and 2FA/passkeys,
 * with direct actions to fix anything missing.
 */

import { useEffect, useState } from 'react';
import { CheckCircle2, ShieldAlert, ShieldCheck, AlertTriangle } from 'lucide-react';
import Button from '@/components/ui/Button';
import {
  computeAccountHealth,
  type AccountHealthAction,
  type AccountHealthSummary,
} from '@/lib/auth/account-health';
import { getMFAFactors, listPasskeys, listSignInMethods } from '@/services/supabase/auth';

interface SettingsHealthBannerProps {
  hasEmail: boolean;
  mfaStatusKey: number;
  onAddEmail: () => void;
  onEnableMFA: () => void;
  onFocusWaysIn: () => void;
}

export function SettingsHealthBanner({
  hasEmail,
  mfaStatusKey,
  onAddEmail,
  onEnableMFA,
  onFocusWaysIn,
}: SettingsHealthBannerProps) {
  const [health, setHealth] = useState<AccountHealthSummary | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [{ methods }, { passkeys }, { verifiedFactors }] = await Promise.all([
        listSignInMethods().catch(() => ({ methods: [] })),
        listPasskeys().catch(() => ({ passkeys: [] })),
        getMFAFactors().catch(() => ({ verifiedFactors: [] })),
      ]);
      if (cancelled) {
        return;
      }
      const passkeyCount = passkeys?.length ?? 0;
      const waysIn = (methods?.length ?? 0) + passkeyCount;
      setHealth(
        computeAccountHealth({
          hasEmail,
          waysIn,
          hasMfa: (verifiedFactors?.length ?? 0) > 0,
          hasPasskey: passkeyCount > 0,
        })
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [hasEmail, mfaStatusKey]);

  if (!health) {
    return null;
  }

  const runAction = (action: AccountHealthAction) => {
    if (action === 'add_email') {
      onAddEmail();
    } else if (action === 'enable_mfa') {
      onEnableMFA();
    } else {
      onFocusWaysIn();
    }
  };

  const StatusIcon =
    health.status === 'protected'
      ? ShieldCheck
      : health.status === 'at_risk'
        ? ShieldAlert
        : AlertTriangle;

  const iconTone =
    health.status === 'protected'
      ? 'text-status-positive'
      : health.status === 'at_risk'
        ? 'text-status-negative'
        : 'text-status-warning';

  return (
    <section
      aria-label="Account health checkup"
      className="rounded-lg border border-default bg-surface-base p-5 sm:p-6"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-surface-overlay">
          <StatusIcon className={`h-5 w-5 ${iconTone}`} aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="font-heading text-base font-semibold text-fg-primary">
            {health.headline}
          </h2>
          <p className="mb-0 mt-0.5 text-sm text-fg-secondary">{health.summary}</p>
        </div>
      </div>

      <ul className="mt-4 divide-y divide-subtle rounded-md border border-default bg-surface-raised/40">
        {health.checks.map(check => (
          <li
            key={check.id}
            className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5"
          >
            <div className="flex min-w-0 items-start gap-2.5">
              <CheckCircle2
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  check.ok ? 'text-status-positive' : 'text-fg-tertiary'
                }`}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="mb-0 text-sm font-medium text-fg-primary">{check.label}</p>
                <p className="mb-0 text-xs text-fg-secondary">{check.detail}</p>
              </div>
            </div>
            {!check.ok && check.action && check.actionLabel && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => runAction(check.action!)}
                className="shrink-0"
              >
                {check.actionLabel}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
