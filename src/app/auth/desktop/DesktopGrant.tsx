'use client';

/** The one question in the browser: sign the Catbot app in as this account? */
import { useState } from 'react';
import Button from '@/components/ui/Button';
import { API_ROUTES } from '@/config/api-routes';
import { CATBOT_DESKTOP_COPY } from '@/config/catbot-desktop';
import { ROUTES } from '@/config/routes';
import { apiErrorMessage } from '@/lib/api/errorMessage';

export function DesktopGrant({ challenge, name }: { challenge: string; name: string }) {
  const copy = CATBOT_DESKTOP_COPY.signIn;
  const [state, setState] = useState<'ask' | 'busy' | 'opened'>('ask');
  const [error, setError] = useState<string | null>(null);

  async function yes() {
    setState('busy');
    setError(null);
    try {
      const res = await fetch(API_ROUTES.AUTH.DESKTOP_GRANT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challenge }),
      });
      const json = (await res.json().catch(() => ({}))) as { data?: { link?: string } };
      if (!res.ok || !json.data?.link) {
        throw new Error(apiErrorMessage(json, copy.failed));
      }
      // The link opens the app on this computer; this tab stays.
      window.location.assign(json.data.link);
      setState('opened');
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.failed);
      setState('ask');
    }
  }

  /** Sign this browser out, sign in as somebody else, and come back to this question. */
  async function notMe() {
    setState('busy');
    await fetch(ROUTES.AUTH_SIGNOUT, { method: 'POST' }).catch(() => undefined);
    const back = `${ROUTES.AUTH_DESKTOP}?challenge=${challenge}`;
    window.location.assign(`${ROUTES.AUTH_LOGIN}&from=${encodeURIComponent(back)}`);
  }

  return (
    <div className="min-h-screen bg-surface-page px-4 py-16">
      <div className="mx-auto max-w-md space-y-6 rounded-2xl border border-default bg-surface-base p-6">
        <div>
          <h1 className="mb-0 text-2xl font-semibold text-fg-primary">{copy.askTitle}</h1>
          <p className="mb-0 mt-2 text-fg-secondary">{copy.askAs(name)}</p>
        </div>
        {state === 'opened' ? (
          <div role="status" className="space-y-1">
            <p className="mb-0 font-medium text-fg-primary">{copy.opened}</p>
            <p className="mb-0 text-sm text-fg-secondary">{copy.notOpened}</p>
          </div>
        ) : (
          <div className="space-y-3">
            <Button
              type="button"
              onClick={() => void yes()}
              disabled={state === 'busy'}
              className="h-12 w-full"
            >
              {copy.yes}
            </Button>
            <button
              type="button"
              onClick={() => void notMe()}
              disabled={state === 'busy'}
              className="flex min-h-11 w-full items-center justify-center text-sm font-medium text-fg-secondary hover:text-fg-primary"
            >
              {copy.notMe}
            </button>
          </div>
        )}
        {error && (
          <p role="alert" className="mb-0 text-sm text-status-negative">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
