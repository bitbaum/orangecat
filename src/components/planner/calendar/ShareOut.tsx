'use client';

/**
 * Your entries in your phone's calendar: one private link that Apple
 * Calendar, Google Calendar or Outlook subscribes to, and whether to-dos with
 * a day are in it too.
 */
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import Button from '@/components/ui/Button';
import { SettingToggleRow } from '@/components/ui/SettingToggleRow';
import { API_ROUTES } from '@/config/api-routes';
import type { ShareLinks } from '@/services/planner/share';
import { LoadingRows } from '../LoadingRows';
import { plannerCall } from '../planner-call';
import { TryAgain } from '../TryAgain';
import { CONNECT_COPY as C, GOOGLE_ADD_BY_URL } from './connect-copy';

const URL_OF_IT = API_ROUTES.CALENDAR.SHARE;

export function ShareOut() {
  const [state, setState] = useState<'loading' | 'failed' | 'ready'>('loading');
  const [links, setLinks] = useState<ShareLinks | null>(null);
  const [todos, setTodos] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setState('loading');
    const read = await plannerCall<{ links: ShareLinks | null; todos: boolean }>(URL_OF_IT);
    if (read.ok) {
      setLinks(read.data.links);
      setTodos(read.data.todos);
    }
    setState(read.ok ? 'ready' : 'failed');
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function share(method: 'POST' | 'DELETE') {
    setBusy(true);
    const res = await fetch(URL_OF_IT, { method }).catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      toast.error(C.failed);
      return;
    }
    // What the link is now, and whether to-dos are still in it, is the server's to say.
    await load();
  }

  async function showTodos(on: boolean) {
    setBusy(true);
    setTodos(on);
    const kept = await plannerCall<{ todos: boolean }>(URL_OF_IT, 'PATCH', { todos: on });
    setBusy(false);
    setTodos(kept.ok ? kept.data.todos : !on);
    if (!kept.ok) {
      toast.error(kept.error);
    }
  }

  async function copy(text: string) {
    const copied = await navigator.clipboard?.writeText(text).then(
      () => true,
      () => false
    );
    if (copied) {
      toast.success(C.copied);
    } else {
      toast.error(C.notCopied);
    }
  }

  return (
    <section
      className="flex flex-col gap-3 rounded-2xl border border-default bg-surface-base p-4"
      aria-labelledby="cal-out"
    >
      <h2 id="cal-out" className="mb-0 text-base font-semibold text-fg-primary">
        {C.outTitle}
      </h2>
      <p className="mb-0 text-sm text-fg-secondary">{C.outBody}</p>
      {state === 'loading' ? (
        <LoadingRows label={C.outLoading} rows={1} />
      ) : state === 'failed' ? (
        <TryAgain message={C.outFailed} onRetry={() => void load()} />
      ) : !links ? (
        <Button type="button" variant="primary" disabled={busy} onClick={() => void share('POST')}>
          {C.outOn}
        </Button>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            <Button href={links.webcal} variant="primary">
              {C.apple}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                void copy(links.https);
                window.open(GOOGLE_ADD_BY_URL, '_blank', 'noopener');
              }}
            >
              {C.google}
            </Button>
          </div>
          <p className="mb-0 text-xs text-fg-tertiary">{C.googleHint}</p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-md bg-surface-raised px-2 py-2 text-xs text-fg-secondary">
              {links.https}
            </code>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void copy(links.https)}
            >
              {C.copy}
            </Button>
          </div>
          <p className="mb-0 text-xs text-fg-tertiary">{C.outPrivate}</p>
          <SettingToggleRow
            label={C.todos}
            detail={C.todosDetail}
            checked={todos}
            disabled={busy}
            onCheckedChange={on => void showTodos(on)}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => void share('POST')}
              title={C.renewHint}
            >
              {C.renew}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => void share('DELETE')}
            >
              {C.off}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
