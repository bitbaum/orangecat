'use client';

/**
 * The computers one connected app is signed in on, each with its name, when it
 * was last used, and a way to rename it or end it.
 *
 * One list per app, because the question after losing a laptop is "which of
 * these is it?", and ending that one must leave the one at home working.
 */

import { useState } from 'react';
import { toast } from 'sonner';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { FormattedDate } from '@/components/ui/FormattedDate';
import { API_ROUTES } from '@/config/api-routes';
import type { ConnectedSignIn } from '@/services/auth/connectedApps';
import { logger } from '@/utils/logger';

function SignInRow({
  appName,
  signIn,
  onRenamed,
  onRemoved,
}: {
  appName: string;
  signIn: ConnectedSignIn;
  onRenamed: (deviceName: string) => void;
  onRemoved: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function rename(event: React.FormEvent) {
    event.preventDefault();
    const name = draft?.trim();
    if (!name || busy) {
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(API_ROUTES.CONNECTED_APPS.SIGN_IN(signIn.id), {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      // Ended meanwhile, so trying again would never work: take it off the list.
      if (res.status === 404) {
        toast.error('This sign-in has already ended, so the name was not saved.');
        onRemoved();
        return;
      }
      if (!res.ok) {
        throw new Error(`Rename refused (${res.status})`);
      }
      // The server's words, not the typed ones: it may have cleaned them.
      const json = (await res.json()) as { data: { deviceName: string } };
      onRenamed(json.data.deviceName);
      setDraft(null);
    } catch (err) {
      logger.error('Failed to rename a sign-in', { err });
      toast.error('The name was not saved. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    // The hour is true: an access token already handed out runs out by itself.
    if (
      busy ||
      !window.confirm(
        `Remove "${signIn.deviceName}"? ${appName} is signed out there within an hour, and has to ask you again.`
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(API_ROUTES.CONNECTED_APPS.SIGN_IN(signIn.id), {
        method: 'DELETE',
        credentials: 'include',
      });
      // 404: it had already ended, which is what was asked for.
      if (!res.ok && res.status !== 404) {
        throw new Error(`Removal refused (${res.status})`);
      }
      onRemoved();
    } catch (err) {
      logger.error('Failed to remove a sign-in', { err });
      toast.error('It was not removed and still has access. Try again.');
      setBusy(false);
    }
  }

  if (draft !== null) {
    return (
      <li className="py-2">
        <form onSubmit={rename} className="flex flex-wrap items-center gap-2">
          <Input
            aria-label={`Name for ${signIn.deviceName}`}
            value={draft}
            onChange={e => setDraft(e.target.value)}
            maxLength={60}
            disabled={busy}
            autoFocus
          />
          <Button type="submit" variant="outline" disabled={busy || !draft.trim()}>
            Save
          </Button>
          <Button type="button" variant="ghost" onClick={() => setDraft(null)} disabled={busy}>
            Cancel
          </Button>
        </form>
      </li>
    );
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <div className="min-w-0">
        <p className="break-words text-sm text-fg-primary">{signIn.deviceName}</p>
        <p className="text-xs text-fg-secondary">
          Last used <FormattedDate value={signIn.lastUsedAt} mode="datetime" />
        </p>
      </div>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="ghost"
          aria-label={`Rename ${signIn.deviceName}`}
          onClick={() => setDraft(signIn.deviceName)}
          disabled={busy}
        >
          Rename
        </Button>
        <Button
          type="button"
          variant="ghost"
          aria-label={`Remove ${signIn.deviceName}`}
          onClick={remove}
          disabled={busy}
        >
          Remove
        </Button>
      </div>
    </li>
  );
}

export function ConnectedAppSignIns({
  appName,
  signIns,
  onChange,
}: {
  appName: string;
  signIns: ConnectedSignIn[];
  /** Applied to the list as it is by then: another row may have changed meanwhile. */
  onChange: (update: (signIns: ConnectedSignIn[]) => ConnectedSignIn[]) => void;
}) {
  if (signIns.length === 0) {
    return null;
  }
  return (
    <section className="basis-full" aria-label={`Where ${appName} is signed in`}>
      <h4 className="text-xs text-fg-secondary">Signed in on</h4>
      <ul className="divide-y divide-subtle">
        {signIns.map(signIn => (
          <SignInRow
            key={signIn.id}
            appName={appName}
            signIn={signIn}
            onRenamed={deviceName =>
              onChange(list => list.map(s => (s.id === signIn.id ? { ...s, deviceName } : s)))
            }
            onRemoved={() => onChange(list => list.filter(s => s.id !== signIn.id))}
          />
        ))}
      </ul>
    </section>
  );
}
