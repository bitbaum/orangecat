'use client';

/**
 * Who can use a bot, on its page: its invite link and the people who took
 * it. Only the owner sees this (the route answers the owner alone).
 */

import { useCallback, useEffect, useState } from 'react';
import { API_ROUTES } from '@/config/api-routes';
import { COMPANION_COPY } from '@/config/companions';
import { ROUTES } from '@/config/routes';
import Button from '@/components/ui/Button';
import type { BotSharing } from '@/services/companions/shares';
import { logger } from '@/utils/logger';

interface Envelope {
  data?: BotSharing;
  error?: { message?: string };
}

/** The whole link, from what the server keeps after `?join=`. */
export const inviteLink = (code: string, origin: string) =>
  `${origin}${ROUTES.AI_ASSISTANTS.TALK}?join=${encodeURIComponent(code)}`;

export function SharePart({ id }: { id: string }) {
  const copy = COMPANION_COPY.talk.share;
  const [sharing, setSharing] = useState<BotSharing | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [asking, setAsking] = useState<'renew' | string | null>(null);

  /** Every change answers with the whole state, so the page shows what was stored. */
  const send = useCallback(
    async (url: string, init?: RequestInit) => {
      setBusy(true);
      setError(null);
      try {
        const res = await fetch(url, {
          ...init,
          headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
        });
        const json = (await res.json()) as Envelope;
        if (!res.ok || !json.data) {
          throw new Error(json.error?.message || copy.failed);
        }
        setSharing(json.data);
      } catch (err) {
        logger.error('sharing did not change', err, 'SharePart');
        setError(err instanceof Error ? err.message : copy.failed);
      } finally {
        setBusy(false);
        setAsking(null);
      }
    },
    [copy.failed]
  );
  const url = API_ROUTES.AI_ASSISTANTS.SHARE(id);
  useEffect(() => {
    void send(url);
  }, [send, url]);
  const change = (to: 'make' | 'renew' | 'stop') =>
    send(url, { method: 'POST', body: JSON.stringify({ change: to }) });

  const link =
    sharing?.code && sharing.accepting ? inviteLink(sharing.code, window.location.origin) : null;
  const people = sharing?.people ?? [];
  const row = 'flex min-h-[44px] items-center justify-between gap-3 px-4';

  return (
    <div className="flex flex-col gap-2">
      <p className="mb-0 px-4 pt-3 text-sm text-fg-secondary">{copy.intro}</p>
      {sharing && people.length === 0 && !link && (
        <p className="mb-0 px-4 text-base text-fg-tertiary">{copy.onlyYou}</p>
      )}
      {sharing?.code && !sharing.accepting && (
        <p className="mb-0 px-4 text-base text-fg-tertiary">{copy.stopped}</p>
      )}
      {link ? (
        <div className="flex flex-col gap-2 px-4">
          <div className="flex items-center gap-2">
            <input
              readOnly
              value={link}
              aria-label={copy.link}
              onFocus={e => e.currentTarget.select()}
              className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-subtle bg-surface-raised px-3 text-base text-fg-primary"
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                void navigator.clipboard?.writeText(link).then(() => setCopied(true));
              }}
            >
              {copied ? copy.copied : copy.copy}
            </Button>
          </div>
          {asking === 'renew' ? (
            <div className="flex flex-col gap-2">
              <p className="mb-0 text-sm text-fg-secondary">{copy.renewConfirm}</p>
              <div className="flex gap-2">
                <Button type="button" disabled={busy} onClick={() => void change('renew')}>
                  {copy.renew}
                </Button>
                <Button type="button" variant="outline" onClick={() => setAsking(null)}>
                  {copy.keep}
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setCopied(false);
                  setAsking('renew');
                }}
              >
                {copy.renew}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => void change('stop')}
              >
                {copy.stop}
              </Button>
            </div>
          )}
        </div>
      ) : (
        sharing && (
          <div className="px-4">
            <Button type="button" disabled={busy} onClick={() => void change('make')}>
              {copy.make}
            </Button>
          </div>
        )
      )}
      {people.length > 0 && (
        <>
          <p className="mb-0 mt-2 px-4 text-sm text-fg-secondary">{copy.people(people.length)}</p>
          <ul className="flex flex-col">
            {people.map(p => {
              const who = p.name || (p.username ? `@${p.username}` : copy.someone);
              return (
                <li key={p.id} className={row}>
                  <span className="min-w-0 flex-1 truncate text-base text-fg-primary">
                    {who}
                    {p.name && p.username && (
                      <span className="text-sm text-fg-tertiary"> · @{p.username}</span>
                    )}
                  </span>
                  {asking === p.id ? (
                    <span className="flex shrink-0 gap-2">
                      <Button
                        type="button"
                        disabled={busy}
                        aria-label={copy.removeConfirm(who)}
                        onClick={() =>
                          void send(`${url}?user=${encodeURIComponent(p.id)}`, { method: 'DELETE' })
                        }
                      >
                        {copy.remove}
                      </Button>
                      <Button type="button" variant="outline" onClick={() => setAsking(null)}>
                        {copy.keep}
                      </Button>
                    </span>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      onClick={() => setAsking(p.id)}
                    >
                      {copy.remove}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {error && <p className="mb-0 px-4 text-sm text-status-negative">{error}</p>}
    </div>
  );
}
