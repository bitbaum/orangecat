'use client';

/**
 * The organizer's side of "Co-managers": people who help run the event. Add one
 * by username, or by a name for someone with no account yet ("JD"), which makes
 * a profile for them and shows its claim link to copy: nothing is sent, the
 * organizer passes it on. Remove one at any time.
 */

import { useState } from 'react';
import { Check, Copy, Handshake } from 'lucide-react';
import Link from '@/components/ui/Link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import { API_ROUTES } from '@/config/api-routes';
import { ROUTES } from '@/config/routes';
import { SITE_URL } from '@/config/brand';
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard';
import type { EventCoManager } from '@/domain/events/co-managers';

interface Props {
  eventId: string;
  initialManagers: EventCoManager[];
}

function ClaimLink({ path }: { path: string }) {
  const { copied, copy } = useCopyToClipboard();
  return (
    <button
      type="button"
      onClick={() => void copy(`${SITE_URL}${path}`)}
      className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium underline underline-offset-4"
    >
      {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
      {copied ? 'Link copied: send it yourself' : 'Copy the claim link'}
    </button>
  );
}

export default function EventCoManagersEditor({ eventId, initialManagers }: Props) {
  const [managers, setManagers] = useState(initialManagers);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function call(init: RequestInit) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(API_ROUTES.EVENTS.MANAGERS(eventId), {
        ...init,
        headers: { 'Content-Type': 'application/json' },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error?.message || json?.error || 'Something went wrong');
      }
      return json?.data ?? json;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function add(event: React.FormEvent) {
    event.preventDefault();
    const value = draft.trim();
    if (!value) {
      return;
    }
    // "@maria" is a username; anything else is a name for someone new.
    const body = value.startsWith('@') ? { username: value } : { name: value };
    const data = await call({ method: 'POST', body: JSON.stringify(body) });
    if (data?.manager) {
      setManagers(prev => [...prev, data.manager as EventCoManager]);
      setDraft('');
    }
  }

  async function remove(manager: EventCoManager) {
    const data = await call({ method: 'DELETE', body: JSON.stringify({ managerId: manager.id }) });
    if (data) {
      setManagers(prev => prev.filter(m => m.id !== manager.id));
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Handshake className="h-5 w-5" />
          Co-managers
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-fg-secondary">
          People who help run this event can edit it, change its status and work the crew and the
          door. Only you can delete it, refund, take payouts or change this list.
        </p>
        {managers.length > 0 && (
          <ul className="divide-y divide-default">
            {managers.map(m => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  {m.pageHandle ? (
                    <Link href={ROUTES.PROFILES.VIEW(m.pageHandle)} className="font-medium">
                      {m.name}
                    </Link>
                  ) : (
                    <span className="font-medium">{m.name}</span>
                  )}
                  {m.pending && (
                    <span className="ml-2 text-xs text-fg-tertiary">no account yet</span>
                  )}
                  {m.claimPath && (
                    <div>
                      <ClaimLink path={m.claimPath} />
                    </div>
                  )}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => void remove(m)}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={add} className="flex flex-wrap gap-2">
          <input
            value={draft}
            onChange={e => setDraft(e.target.value)}
            placeholder="@username, or a name like JD"
            aria-label="Username, or a name for someone new"
            className="min-h-11 min-w-0 flex-1 rounded-md border border-default bg-surface px-3 text-sm"
          />
          <Button type="submit" disabled={busy || !draft.trim()}>
            Add
          </Button>
        </form>
        <p className="text-xs text-fg-tertiary">
          A name with no @ makes a profile for them and a link they claim it with. Nothing is sent:
          you pass the link on.
        </p>
        {error && <p className="text-sm text-fg-danger">{error}</p>}
      </CardContent>
    </Card>
  );
}
