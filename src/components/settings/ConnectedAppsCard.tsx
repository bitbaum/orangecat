'use client';

/**
 * Connected apps — everything a person has let in through "Sign in with
 * OrangeCat", and one button to take each one back.
 *
 * Lives on Settings → Integrations beside integration keys: keys are how the
 * person's own tools authenticate to OrangeCat; connected apps are how OTHER
 * apps authenticate as the person. Both answer "who can act as me?".
 */

import { useEffect, useState } from 'react';
import { AppWindow, ShieldAlert, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { FormattedDate } from '@/components/ui/FormattedDate';
import { API_ROUTES } from '@/config/api-routes';
import { OAUTH_CLIENT_ORIGINS, PROFILE_CLAIMS, type ProfileClaim } from '@/lib/oauth/config';
import type { ConnectedApp, ConnectedSignIn } from '@/services/auth/connectedApps';
import { logger } from '@/utils/logger';
import Button from '@/components/ui/Button';
import { ConnectedAppSignIns } from './ConnectedAppSignIns';

export default function ConnectedAppsCard() {
  const [apps, setApps] = useState<ConnectedApp[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState<Record<string, 'saving' | 'revoking'>>({});
  const finish = (id: string) =>
    setPending(previous => {
      const next = { ...previous };
      delete next[id];
      return next;
    });

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const res = await fetch(API_ROUTES.CONNECTED_APPS.BASE, {
          credentials: 'include',
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new Error(`Failed to load connected apps (${res.status})`);
        }
        const json = (await res.json()) as { data: { apps: ConnectedApp[] } };
        if (!cancelled) {
          setApps(json.data?.apps ?? []);
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          logger.error('Failed to load connected apps', { err });
          setError(err instanceof Error ? err.message : 'Failed to load connected apps');
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [attempt]);

  async function handleRevoke(app: ConnectedApp) {
    if (pending[app.clientId]) {
      return;
    }
    if (
      !window.confirm(
        `Disconnect ${app.name}? It will have to ask for your permission again before it can act as you.`
      )
    ) {
      return;
    }
    setPending(previous => ({ ...previous, [app.clientId]: 'revoking' }));
    try {
      const res = await fetch(API_ROUTES.CONNECTED_APPS.BY_CLIENT(app.clientId), {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!res.ok && res.status !== 404) {
        throw new Error(`Failed to disconnect (${res.status})`);
      }
      setApps(prev => prev.filter(a => a.clientId !== app.clientId));
      toast.success(`${app.name} disconnected`);
    } catch (err) {
      logger.error('Failed to revoke connected app', { err });
      toast.error(err instanceof Error ? err.message : 'Could not disconnect. Try again.');
    } finally {
      finish(app.clientId);
    }
  }

  function changeSignIns(
    clientId: string,
    update: (signIns: ConnectedSignIn[]) => ConnectedSignIn[]
  ) {
    setApps(prev =>
      prev.map(a => {
        if (a.clientId !== clientId) {
          return a;
        }
        const signIns = update(a.signIns);
        const removed = a.signIns.length - signIns.length;
        return { ...a, signIns, liveSessions: a.liveSessions - removed };
      })
    );
  }

  // Optimistic: the box flips at once and snaps back, with a message, if the
  // server says no — a privacy switch that lags reads as one that did not work.
  async function handleToggleClaim(app: ConnectedApp, claim: ProfileClaim, shown: boolean) {
    if (pending[app.clientId]) {
      return;
    }
    const before = app.withheldClaims;
    const next = shown ? before.filter(c => c !== claim) : [...before, claim];
    const apply = (withheldClaims: ProfileClaim[]) =>
      setApps(prev => prev.map(a => (a.clientId === app.clientId ? { ...a, withheldClaims } : a)));
    apply(next);
    setPending(previous => ({ ...previous, [app.clientId]: 'saving' }));
    try {
      const res = await fetch(API_ROUTES.CONNECTED_APPS.BY_CLIENT(app.clientId), {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ withheld: next }),
      });
      if (!res.ok) {
        throw new Error(`Could not save (${res.status})`);
      }
    } catch (err) {
      logger.error('Failed to update what a connected app sees', { err });
      apply(before);
      toast.error('Could not save that. Try again.');
    } finally {
      finish(app.clientId);
    }
  }

  if (loading) {
    return <p className="text-sm text-fg-secondary">Loading connected apps…</p>;
  }
  if (error) {
    return (
      <div className="space-y-3 rounded-lg border border-default p-4">
        <p role="alert" className="text-sm text-status-negative">
          {error}
        </p>
        <Button variant="outline" onClick={() => setAttempt(value => value + 1)}>
          Retry loading connected apps
        </Button>
      </div>
    );
  }
  if (apps.length === 0) {
    return (
      <div className="rounded-lg border border-subtle bg-surface-raised/30 p-6 text-center">
        <AppWindow className="mx-auto mb-2 h-6 w-6 text-fg-tertiary" />
        <p className="text-sm text-fg-secondary">
          No app has signed in with your OrangeCat account yet. When one does, it appears here and
          you can disconnect it any time.
        </p>
      </div>
    );
  }

  return (
    <ul className="divide-y divide-subtle rounded-lg border border-subtle bg-surface-base">
      {apps.map(app => (
        <li key={app.clientId} className="flex flex-wrap items-start justify-between gap-3 p-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium text-fg-primary">{app.name}</span>
              {app.registeredVia === OAUTH_CLIENT_ORIGINS.dcr && (
                <span
                  className="inline-flex items-center gap-1 rounded bg-status-warning-subtle px-1.5 py-0.5 text-2xs font-medium uppercase tracking-wide text-status-warning"
                  title="This app registered itself. Nobody at OrangeCat checked it."
                >
                  <ShieldAlert className="h-3 w-3" />
                  Unverified
                </span>
              )}
            </div>
            <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-fg-secondary">
              <span>
                Can:{' '}
                <code className="rounded bg-surface-raised px-1">
                  {app.scopes.length ? app.scopes.join(', ') : 'sign you in'}
                </code>
              </span>
              <span>
                Connected <FormattedDate value={app.grantedAt} mode="date" />
              </span>
              <span>
                Last used{' '}
                {app.lastUsedAt ? (
                  <FormattedDate value={app.lastUsedAt} mode="datetime" />
                ) : (
                  'never'
                )}
              </span>
              <span>
                {app.liveSessions === 1 ? '1 live session' : `${app.liveSessions} live sessions`}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleRevoke(app)}
            disabled={Boolean(pending[app.clientId])}
            className="inline-flex min-h-11 items-center gap-1 rounded-md border border-subtle px-2.5 py-1.5 text-xs text-fg-secondary hover:bg-surface-raised/60 hover:text-status-negative disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {pending[app.clientId] === 'revoking' ? 'Disconnecting…' : 'Disconnect'}
          </button>
          <ConnectedAppSignIns
            appName={app.name}
            signIns={app.signIns}
            onChange={update => changeSignIns(app.clientId, update)}
          />
          {app.scopes.includes('profile') && (
            <fieldset className="basis-full">
              <legend className="text-xs text-fg-secondary">Shown to {app.name}</legend>
              <div className="flex flex-wrap gap-x-5">
                {PROFILE_CLAIMS.map(c => (
                  <label
                    key={c.claim}
                    className="flex min-h-11 items-center gap-2 text-sm text-fg-primary"
                  >
                    <input
                      type="checkbox"
                      checked={!app.withheldClaims.includes(c.claim)}
                      disabled={Boolean(pending[app.clientId])}
                      onChange={e => handleToggleClaim(app, c.claim, e.target.checked)}
                      className="h-4 w-4 accent-accent-warm"
                    />
                    {c.label}
                  </label>
                ))}
              </div>
              <p className="text-xs text-fg-tertiary">
                Applies the next time you sign in to {app.name}.
              </p>
            </fieldset>
          )}
        </li>
      ))}
    </ul>
  );
}
