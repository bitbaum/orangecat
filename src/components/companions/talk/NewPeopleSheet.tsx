'use client';

/**
 * Write to a person, or start a group with people in it: pick one or more
 * people, and any of your bots to sit with them, and go. The conversation is
 * one of Messages' own (ADR-0015), so the people in it find it there too.
 *
 * A bot picked alone opens its own chat: that is where its routines and what
 * it may do live.
 */

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check } from 'lucide-react';
import { Sheet } from '@bitbaum/chatkit/react';
import type { MessengerPerson, MessengerTransport } from '@bitbaum/chatkit/messenger';
import Button from '@/components/ui/Button';
import { COMPANION_COPY } from '@/config/companions';
import { ROUTES } from '@/config/routes';
import { BOT_PERSON_PREFIX } from '@/features/messaging/messenger-transport';
import { logger } from '@/utils/logger';
import { Face } from './CompanionFace';
import { PeopleFaces } from './PersonFace';

const isBot = (p: MessengerPerson) => p.kind === 'agent';
/** Time between the last key and the search. */
const SEARCH_AFTER_MS = 250;

export function NewPeopleSheet({
  open,
  transport,
  onClose,
  onOpened,
}: {
  open: boolean;
  transport: MessengerTransport;
  onClose: () => void;
  /** A conversation was made or found: the list should read itself again. */
  onOpened: () => void;
}) {
  const router = useRouter();
  const copy = COMPANION_COPY.talk.people;
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<MessengerPerson[]>([]);
  const [chosen, setChosen] = useState<MessengerPerson[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const controller = new AbortController();
    const asked = query.trim();
    const timer = setTimeout(
      () => {
        const ask = asked
          ? transport.people?.(asked, { signal: controller.signal })
          : transport.suggestions?.({ signal: controller.signal });
        (ask ?? Promise.resolve([])).then(
          people => setFound(people),
          () => undefined
        );
      },
      asked ? SEARCH_AFTER_MS : 0
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, query, transport]);

  const picked = (p: MessengerPerson) => chosen.some(c => c.id === p.id);
  const toggle = (p: MessengerPerson) =>
    setChosen(prev => (picked(p) ? prev.filter(c => c.id !== p.id) : [...prev, p]));
  const people = chosen.filter(p => !isBot(p));
  const oneBot = chosen.length === 1 && isBot(chosen[0]) ? chosen[0] : null;
  const ready = people.length > 0 || !!oneBot;
  // Picked first, so a choice stays in sight when the search changes.
  const shown = [...chosen, ...found.filter(p => !picked(p))];

  function done() {
    setChosen([]);
    setQuery('');
    setError(null);
    onClose();
  }

  async function start() {
    if (!ready || busy) {
      return;
    }
    if (oneBot) {
      done();
      router.push(ROUTES.AI_ASSISTANTS.TALK_WITH(oneBot.id.slice(BOT_PERSON_PREFIX.length)));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const conversation = await transport.open?.(chosen.map(p => p.id));
      if (!conversation) {
        throw new Error(copy.failed);
      }
      onOpened();
      done();
      router.push(ROUTES.AI_ASSISTANTS.TALK_PEOPLE(conversation.id));
    } catch (err) {
      logger.error('catbot: conversation did not open', err, 'NewPeopleSheet');
      setError(err instanceof Error && err.message ? err.message : copy.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={done}
      title={copy.sheetTitle}
      closeLabel={COMPANION_COPY.talk.close}
    >
      <div className="flex flex-col gap-3 p-4">
        <label className="flex h-11 items-center gap-2 rounded-full bg-surface-raised px-4">
          <span className="text-base text-fg-tertiary">{copy.to}</span>
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={copy.search}
            aria-label={copy.search}
            className="min-w-0 flex-1 bg-transparent text-base text-fg-primary outline-none placeholder:text-fg-tertiary"
          />
        </label>
        <ul className="max-h-[50vh] overflow-y-auto">
          {shown.map(p => {
            const on = picked(p);
            return (
              <li key={p.id}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => toggle(p)}
                  className="flex min-h-[56px] w-full items-center gap-3 rounded-2xl px-2 text-left hover:bg-surface-hover"
                >
                  {isBot(p) ? (
                    <Face name={p.name} avatarUrl={p.avatarUrl} size={40} />
                  ) : (
                    <PeopleFaces
                      faces={[{ name: p.name, avatarUrl: p.avatarUrl ?? null }]}
                      size={40}
                    />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base text-fg-primary">{p.name}</span>
                    <span className="block truncate text-sm text-fg-secondary">
                      {isBot(p) ? copy.bot : p.handle ? `@${p.handle}` : ''}
                    </span>
                  </span>
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                      on ? 'border-fg-primary bg-fg-primary text-fg-inverted' : 'border-subtle'
                    }`}
                    aria-hidden="true"
                  >
                    {on && <Check className="h-4 w-4" />}
                  </span>
                </button>
              </li>
            );
          })}
          {shown.length === 0 && query.trim() && (
            <li className="px-2 py-6 text-center text-sm text-fg-secondary">{copy.nobody}</li>
          )}
        </ul>
        <p className="mb-0 text-sm text-fg-secondary">{error ?? copy.pickOne}</p>
        <Button
          type="button"
          variant="primary"
          size="lg"
          disabled={!ready || busy}
          onClick={() => void start()}
        >
          {busy ? copy.starting : copy.start}
        </Button>
      </div>
    </Sheet>
  );
}
