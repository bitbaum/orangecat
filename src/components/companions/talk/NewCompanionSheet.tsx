'use client';

/**
 * A new bot: the fleet's specialists first (Diplodoctor, Causius: no account
 * needed, and each a door to its own product, so nobody builds a weaker
 * copy), then the shelf (a job, a first line, one tap), then a blank
 * one from a name and a picture (its disc, a variation, an upload or one
 * made from words), whose job is the first thing it asks. The full form (definition, price, visibility) stays on the edit page
 * for whoever wants it.
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Sheet } from '@bitbaum/chatkit/react';
import { API_ROUTES } from '@/config/api-routes';
import {
  COMPANION_COPY,
  COMPANION_SHELF,
  ownedShelfBot,
  type ShelfEntry,
} from '@/config/companions';
import { ROUTES } from '@/config/routes';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import type { CompanionRow } from '@/services/companions/talk-home';
import type { FleetBot } from '@/services/companions/rooms/fleet';
import { logger } from '@/utils/logger';
import { Face } from './CompanionFace';
import { PicturePicker } from './PicturePicker';
import type { PictureChoice } from './picture-choice';
import { previewUrl } from './picture-choice';

export function NewCompanionSheet({
  open,
  onClose,
  companions = [],
  fleet = [],
}: {
  open: boolean;
  onClose: () => void;
  /** The list's bots, so a shelf entry the person already has opens it. */
  companions?: readonly CompanionRow[];
  /** The fleet's specialists, offered before anything is built. */
  fleet?: readonly FleetBot[];
}) {
  const router = useRouter();
  const copy = COMPANION_COPY.talk.create;
  const [name, setName] = useState('');
  const [picture, setPicture] = useState<PictureChoice | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create(entry?: ShelfEntry) {
    const title = entry ? entry.name : name.trim();
    if (!title || busy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(API_ROUTES.AI_ASSISTANTS.TALK, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          entry ? { title, starter: entry.id } : { title, ...(picture ? { picture } : {}) }
        ),
      });
      const json = (await res.json()) as { data?: { id: string }; error?: { message?: string } };
      if (!res.ok || !json.data?.id) {
        throw new Error(json.error?.message || copy.failed);
      }
      onClose();
      setName('');
      setPicture(null);
      router.push(ROUTES.AI_ASSISTANTS.TALK_WITH(json.data.id));
    } catch (err) {
      logger.error('companion quick create failed', err, 'NewCompanionSheet');
      setError(err instanceof Error ? err.message : copy.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={copy.title} closeLabel={COMPANION_COPY.talk.close}>
      {fleet.length > 0 && (
        <div className="flex flex-col gap-1 px-4 pt-4">
          <p className="mb-0 text-xs uppercase tracking-wide text-fg-tertiary">{copy.fleet}</p>
          <ul>
            {fleet.map(bot => (
              <li key={bot.slug}>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    router.push(ROUTES.AI_ASSISTANTS.TALK_FLEET(bot.slug));
                  }}
                  className="flex min-h-[56px] w-full items-center gap-3 rounded-2xl px-2 text-left hover:bg-surface-hover"
                >
                  <Face name={bot.name} avatarUrl={bot.mark} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base text-fg-primary">{bot.name}</span>
                    <span className="block truncate text-sm text-fg-secondary">{bot.job}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mb-0 px-2 text-sm text-fg-secondary">{copy.fleetNote}</p>
        </div>
      )}
      <div className="flex flex-col gap-1 px-4 pt-4">
        <p className="mb-0 text-xs uppercase tracking-wide text-fg-tertiary">{copy.shelf}</p>
        <ul>
          {COMPANION_SHELF.map(entry => {
            const owned = ownedShelfBot(entry, companions);
            return (
              <li key={entry.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (owned) {
                      onClose();
                      router.push(ROUTES.AI_ASSISTANTS.TALK_WITH(owned.id));
                      return;
                    }
                    void create(entry);
                  }}
                  className="flex min-h-[56px] w-full items-center gap-3 rounded-2xl px-2 text-left hover:bg-surface-hover"
                >
                  <Face name={entry.name} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base text-fg-primary">{entry.name}</span>
                    <span className="block truncate text-sm text-fg-secondary">{entry.job}</span>
                  </span>
                  {owned && (
                    <span className="shrink-0 text-sm text-fg-tertiary">{copy.openYours}</span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <form
        className="flex flex-col gap-5 p-4"
        onSubmit={e => {
          e.preventDefault();
          void create();
        }}
      >
        <p className="mb-0 text-xs uppercase tracking-wide text-fg-tertiary">{copy.blank}</p>
        <div className="flex justify-center">
          <Face name={name || '?'} avatarUrl={previewUrl(picture)} size={128} />
        </div>
        <Input
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder={copy.name}
          aria-label={copy.name}
          maxLength={100}
          autoFocus
        />
        <PicturePicker name={name} value={picture} onChange={setPicture} />
        {error && <p className="mb-0 text-sm text-status-negative">{error}</p>}
        <Button type="submit" variant="primary" size="lg" disabled={!name.trim() || busy}>
          {busy ? copy.creating : copy.submit}
        </Button>
      </form>
    </Sheet>
  );
}
