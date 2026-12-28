'use client';

import { useEffect, useRef, useState } from 'react';
import Link from '@/components/ui/Link';
import { API_ROUTES } from '@/config/api-routes';
import { CATBOT_DESKTOP_COPY, CATBOT_DESKTOP_SIGN_IN } from '@/config/catbot-desktop';
import { ROUTES } from '@/config/routes';
import { apiErrorMessage } from '@/lib/api/errorMessage';

/** What the app put after the `#`: the browser's code and the app's own secret. */
export function readHandover(hash: string): { code: string; verifier: string } | null {
  const said = new URLSearchParams(hash.replace(/^#/, ''));
  const code = said.get('code');
  const verifier = said.get('verifier');
  return code && verifier ? { code, verifier } : null;
}

export function DesktopFinish() {
  const copy = CATBOT_DESKTOP_COPY.signIn;
  const [error, setError] = useState<string | null>(null);
  const asked = useRef(false);

  useEffect(() => {
    if (asked.current) {
      return;
    }
    asked.current = true;
    const handed = readHandover(window.location.hash);
    // The two are used once; they do not stay in the address or the history.
    window.history.replaceState(null, '', window.location.pathname);
    if (!handed) {
      setError(copy.staleLink);
      return;
    }
    void (async () => {
      try {
        const res = await fetch(API_ROUTES.AUTH.DESKTOP_EXCHANGE, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(handed),
        });
        const json = (await res.json().catch(() => ({}))) as unknown;
        if (!res.ok) {
          throw new Error(apiErrorMessage(json, copy.failed));
        }
        window.location.replace(CATBOT_DESKTOP_SIGN_IN.home);
      } catch (err) {
        setError(err instanceof Error ? err.message : copy.failed);
      }
    })();
  }, [copy]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-page px-4">
      {error ? (
        <div className="max-w-sm space-y-3 text-center">
          <p role="alert" className="mb-0 text-fg-primary">
            {error}
          </p>
          <Link
            href={ROUTES.AUTH_LOGIN}
            className="inline-flex min-h-11 items-center font-medium text-fg-primary underline"
          >
            {copy.again}
          </Link>
        </div>
      ) : (
        <p role="status" className="mb-0 text-fg-secondary">
          {copy.finishing}
        </p>
      )}
    </div>
  );
}
