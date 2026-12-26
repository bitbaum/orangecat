'use client';

/**
 * Somebody opened an invite link to a bot (`?join=<code>`): who the bot is
 * and whose, and one tap to put it on their list. Nothing is added by
 * opening the link alone.
 */

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { API_ROUTES } from '@/config/api-routes';
import { COMPANION_COPY } from '@/config/companions';
import { ROUTES } from '@/config/routes';
import Button from '@/components/ui/Button';
import type { Invitation } from '@/services/companions/shares';
import { Face } from './CompanionFace';
import { TalkDetailsSheet } from './TalkDetailsSheet';

interface Envelope<T> {
  data?: T;
  error?: { message?: string };
}

export function JoinSheet({ onJoined }: { onJoined: () => void }) {
  const copy = COMPANION_COPY.talk.share.join;
  const router = useRouter();
  const code = useSearchParams()?.get('join') ?? null;
  // undefined = still asking; null = the invitation does not work.
  const [invitation, setInvitation] = useState<Invitation | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!code) {
      return;
    }
    let live = true;
    setInvitation(undefined);
    fetch(`${API_ROUTES.AI_ASSISTANTS.JOIN}?code=${encodeURIComponent(code)}`)
      .then(async res => ((await res.json()) as Envelope<Invitation>).data ?? null)
      .catch(() => null)
      .then(found => live && setInvitation(found));
    return () => {
      live = false;
    };
  }, [code]);

  if (!code || invitation === undefined) {
    return null;
  }
  const close = () => router.replace(ROUTES.AI_ASSISTANTS.TALK);
  const open = (id: string) => router.replace(ROUTES.AI_ASSISTANTS.TALK_WITH(id));

  async function take() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(API_ROUTES.AI_ASSISTANTS.JOIN, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const json = (await res.json()) as Envelope<{ id: string }>;
      if (!res.ok || !json.data) {
        throw new Error(json.error?.message || COMPANION_COPY.talk.share.failed);
      }
      onJoined();
      open(json.data.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : COMPANION_COPY.talk.share.failed);
    } finally {
      setBusy(false);
    }
  }

  if (!invitation) {
    return (
      <TalkDetailsSheet open onClose={close} title={copy.gone} face={null} lines={[]}>
        <div className="flex px-4">
          <Button type="button" variant="outline" onClick={close}>
            {copy.no}
          </Button>
        </div>
      </TalkDetailsSheet>
    );
  }
  const has = invitation.mine || invitation.joined;
  return (
    <TalkDetailsSheet
      open
      onClose={close}
      title={has ? invitation.title : copy.title(invitation.title)}
      face={<Face name={invitation.title} avatarUrl={invitation.avatarUrl} size={96} />}
      lines={[
        invitation.description,
        invitation.mine ? copy.yours : invitation.owner ? copy.from(invitation.owner) : null,
        has ? null : copy.what,
      ]}
    >
      <div className="flex flex-col gap-2 px-4">
        <div className="flex flex-wrap gap-2">
          {has ? (
            <Button type="button" onClick={() => open(invitation.id)}>
              {COMPANION_COPY.talk.page.back}
            </Button>
          ) : (
            <Button type="button" disabled={busy} onClick={() => void take()}>
              {copy.take}
            </Button>
          )}
          {!has && (
            <Button type="button" variant="outline" onClick={close}>
              {copy.no}
            </Button>
          )}
        </div>
        {error && <p className="mb-0 text-sm text-status-negative">{error}</p>}
      </div>
    </TalkDetailsSheet>
  );
}
