'use client';

/**
 * The servers a person added themselves, on a bot's page: what there is, the
 * switch for each tool (asked every time, or off), a form to add one and a
 * way to remove one. The token goes in once and never comes back out; a
 * server that wants a sign-in instead says so, and the person is sent there
 * only by their own tap.
 */

import { useCallback, useEffect, useState } from 'react';
import { API_ROUTES } from '@/config/api-routes';
import { COMPANION_COPY } from '@/config/companions';
import Button from '@/components/ui/Button';
import { inCatbotDesktop } from '@/lib/catbot-desktop';
import type { Connection, ToolMode } from '@/services/connections/store';
import { logger } from '@/utils/logger';
import { DetailRow } from './TalkDetailsSheet';

interface Envelope {
  data?: { connections?: Connection[]; signIn?: { url: string; host: string } };
  error?: { message?: string };
}

const FIELD =
  'min-h-[44px] w-full rounded-xl border border-subtle bg-surface-base px-3 text-base text-fg-primary';

export function ConnectionsPart({ from }: { from?: string }) {
  const copy = COMPANION_COPY.talk.connections;
  const [connections, setConnections] = useState<Connection[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', url: '', token: '' });
  // The server wants the person to sign in there: where, until they go.
  const [signIn, setSignIn] = useState<{ url: string; host: string } | null>(null);

  /** Every change answers with the whole list, so the page shows what was stored. */
  const send = useCallback(
    async (url: string, init?: RequestInit): Promise<boolean> => {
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
        if (json.data.signIn) {
          setSignIn(json.data.signIn);
          return false;
        }
        setSignIn(null);
        if (json.data.connections) {
          setConnections(json.data.connections);
        }
        return true;
      } catch (err) {
        logger.error('connections did not change', err, 'ConnectionsPart');
        setError(err instanceof Error ? err.message : copy.failed);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [copy.failed]
  );

  useEffect(() => {
    void send(API_ROUTES.CONNECTIONS.BASE);
  }, [send]);

  async function add() {
    const ok = await send(API_ROUTES.CONNECTIONS.BASE, {
      method: 'POST',
      body: JSON.stringify({
        name: form.name,
        url: form.url,
        ...(form.token.trim() ? { token: form.token.trim() } : {}),
        ...(from ? { from } : {}),
      }),
    });
    if (ok) {
      setForm({ name: '', url: '', token: '' });
      setAdding(false);
    }
  }

  const change = (id: string, tool: string, mode: ToolMode) =>
    send(API_ROUTES.CONNECTIONS.ONE(id), {
      method: 'PATCH',
      body: JSON.stringify({ tool, mode }),
    });

  return (
    <div className="flex flex-col">
      <p className="mb-0 px-4 py-3 text-sm text-fg-secondary">{copy.intro}</p>
      {connections?.length === 0 && !adding && (
        <p className="mb-0 px-4 pb-2 text-base text-fg-tertiary">{copy.none}</p>
      )}
      {connections?.map(c => (
        <div key={c.id} className="flex flex-col">
          <DetailRow onClick={() => setOpen(v => (v === c.id ? null : c.id))}>
            <span className="flex min-w-0 flex-1 flex-col py-1">
              <span className="truncate">{c.name}</span>
              <span className="truncate text-sm text-fg-secondary">
                {c.host} · {copy.toolsOf(c.tools.length)}
              </span>
            </span>
          </DetailRow>
          {open === c.id && (
            <div className="flex flex-col gap-3 px-4 pb-3">
              {c.tools.length === 0 ? (
                <p className="mb-0 text-sm text-fg-secondary">{copy.noTools}</p>
              ) : (
                <p className="mb-0 text-sm text-fg-tertiary">{copy.theirWords}</p>
              )}
              <ul className="flex flex-col gap-2">
                {c.tools.map(t => (
                  <li key={t.name}>
                    <label className="flex min-h-[44px] items-center justify-between gap-3 text-base text-fg-primary">
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate">
                          {t.title}
                          {t.reads && (
                            <span className="text-sm text-fg-tertiary"> · {copy.reads}</span>
                          )}
                        </span>
                        {t.about && (
                          <span className="line-clamp-2 text-sm text-fg-secondary">{t.about}</span>
                        )}
                      </span>
                      <select
                        value={t.mode}
                        disabled={busy}
                        onChange={e => void change(c.id, t.name, e.target.value as ToolMode)}
                        className="min-h-[44px] shrink-0 rounded-xl border border-subtle bg-surface-raised px-3 text-base text-fg-primary"
                      >
                        <option value="ask">{copy.ask}</option>
                        {/* Only a tool the server marks as reading only. */}
                        {t.reads && <option value="auto">{copy.alone}</option>}
                        <option value="off">{copy.off}</option>
                      </select>
                    </label>
                  </li>
                ))}
              </ul>
              {removing === c.id ? (
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-sm text-fg-primary">{copy.removeConfirm(c.name)}</span>
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void send(API_ROUTES.CONNECTIONS.ONE(c.id), { method: 'DELETE' }).then(() =>
                        setRemoving(null)
                      )
                    }
                  >
                    {copy.remove}
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => setRemoving(null)}>
                    {copy.keep}
                  </Button>
                </div>
              ) : (
                <div>
                  <Button variant="outline" size="sm" onClick={() => setRemoving(c.id)}>
                    {copy.remove}
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      ))}
      {adding ? (
        <form
          className="flex flex-col gap-3 px-4 pb-3 pt-1"
          onSubmit={e => {
            e.preventDefault();
            void add();
          }}
        >
          <label className="flex flex-col gap-1 text-sm text-fg-secondary">
            <span>{copy.name}</span>
            <input
              className={FIELD}
              value={form.name}
              maxLength={40}
              required
              placeholder={copy.namePlaceholder}
              onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-fg-secondary">
            <span>{copy.url}</span>
            <input
              className={FIELD}
              type="url"
              inputMode="url"
              value={form.url}
              maxLength={500}
              required
              placeholder={copy.urlPlaceholder}
              onChange={e => setForm(f => ({ ...f, url: e.target.value }))}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-fg-secondary">
            <span>{copy.token}</span>
            <input
              className={FIELD}
              type="password"
              autoComplete="off"
              value={form.token}
              maxLength={4000}
              onChange={e => setForm(f => ({ ...f, token: e.target.value }))}
            />
            <span className="text-sm text-fg-tertiary">{copy.tokenHint}</span>
          </label>
          {signIn && (
            <div className="flex flex-col gap-2">
              <p className="mb-0 text-sm text-fg-primary">{copy.signInNeeded(signIn.host)}</p>
              {inCatbotDesktop() ? (
                // The app opens another site in the browser, and what the
                // browser comes back with never reaches the app.
                <p className="mb-0 text-sm text-fg-secondary">{copy.signInInBrowser}</p>
              ) : (
                <div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => window.location.assign(signIn.url)}
                  >
                    {copy.signIn(signIn.host)}
                  </Button>
                </div>
              )}
            </div>
          )}
          <div className="flex items-center gap-3">
            <Button type="submit" size="sm" isLoading={busy} disabled={busy}>
              {copy.save}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setAdding(false);
                setError(null);
              }}
            >
              {copy.cancel}
            </Button>
          </div>
        </form>
      ) : (
        <DetailRow onClick={() => setAdding(true)}>{copy.add}</DetailRow>
      )}
      {error && <p className="mb-0 px-4 pb-3 text-sm text-status-negative">{error}</p>}
    </div>
  );
}
