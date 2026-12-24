'use client';

/**
 * "Give my list to <bot>": the bot reads the open list and says which to-dos
 * it can take and which it cannot; one yes hands it those, and it takes them
 * one by one.
 */

import { useState } from 'react';
import { ListChecks } from 'lucide-react';
import { Sheet } from '@bitbaum/chatkit/react';
import { API_ROUTES } from '@/config/api-routes';
import type { ListOffered, OfferedTodo } from '@/services/planner/offer-list';
import { waitingActions } from '@/stores/waiting';
import { browserTimeZone } from '@/utils/timezone';
import { readBots, type Bot, type MyBots } from './HandOver';
import { YesOrNo } from './YesOrNo';

export const GIVE_LIST_COPY = {
  give: (bot: string) => `Give my list to ${bot}`,
  giveSome: 'Give my list to a bot',
  which: 'Which bot?',
  reading: (bot: string) => `${bot} is reading your list. This can take a minute.`,
  can: (n: number) => `It can take ${n}`,
  cannot: (n: number) => `It leaves ${n} to you`,
  none: 'It can take none of these.',
  notAsked: (n: number) =>
    n === 1 ? '1 more was not asked about.' : `${n} more were not asked about.`,
  failed: 'Your list could not be given. Nothing was handed over. Try again.',
  close: 'Close',
} as const;

type Offer = Extract<ListOffered, { ok: true }>;

function Rows({ title, rows }: { title: string; rows: readonly OfferedTodo[] }) {
  if (rows.length === 0) {
    return null;
  }
  return (
    <section aria-label={title}>
      <h3 className="mb-1 text-sm font-semibold text-fg-primary">{title}</h3>
      <ul className="m-0 list-none p-0">
        {rows.map(row => (
          <li key={row.id} className="border-b border-subtle py-2 last:border-b-0">
            <span className="block text-base text-fg-primary">{row.title}</span>
            {row.why && <span className="block text-sm text-fg-secondary">{row.why}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function GiveMyList({ bots: mine, onChanged }: { bots: MyBots; onChanged: () => unknown }) {
  const bots = readBots(mine);
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState<Bot | null>(null);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  if (!bots || bots.length === 0) {
    return null;
  }
  const only = bots.length === 1 ? bots[0] : null;

  async function ask(bot: Bot) {
    setAsking(bot);
    setOffer(null);
    setFailed(null);
    const res = await fetch(API_ROUTES.PLANNER_TASKS.OFFER, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ assistantId: bot.id, zone: browserTimeZone() }),
    }).catch(() => null);
    const json = (await res?.json().catch(() => null)) as {
      data?: Offer;
      error?: { message?: string };
    } | null;
    setAsking(null);
    if (res?.ok && json?.data) {
      setOffer(json.data);
      void waitingActions.refresh();
    } else {
      setFailed(json?.error?.message ?? GIVE_LIST_COPY.failed);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setOffer(null);
          setFailed(null);
          if (only) {
            void ask(only);
          }
        }}
        disabled={asking !== null}
        className="inline-flex min-h-11 w-fit min-w-0 items-center gap-2 rounded-full border border-default px-4 text-sm text-fg-primary hover:bg-surface-raised disabled:opacity-60"
      >
        <ListChecks className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="truncate">
          {only ? GIVE_LIST_COPY.give(only.title) : GIVE_LIST_COPY.giveSome}
        </span>
      </button>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={only ? GIVE_LIST_COPY.give(only.title) : GIVE_LIST_COPY.giveSome}
        closeLabel={GIVE_LIST_COPY.close}
      >
        <div className="flex flex-col gap-4 p-4">
          {!only && !offer && !asking && (
            <section aria-label={GIVE_LIST_COPY.which}>
              <h3 className="mb-2 text-sm font-medium text-fg-primary">{GIVE_LIST_COPY.which}</h3>
              <div className="flex flex-wrap gap-2">
                {bots.map(bot => (
                  <button
                    key={bot.id}
                    type="button"
                    onClick={() => void ask(bot)}
                    className="min-h-11 rounded-full border border-default px-4 text-sm text-fg-primary hover:bg-surface-raised"
                  >
                    {bot.title}
                  </button>
                ))}
              </div>
            </section>
          )}
          {asking && (
            <p role="status" className="mb-0 text-sm text-fg-secondary">
              {GIVE_LIST_COPY.reading(asking.title)}
            </p>
          )}
          {failed && (
            <p role="alert" className="mb-0 text-sm text-status-negative">
              {failed}
            </p>
          )}
          {offer && (
            <>
              {offer.can.length === 0 && (
                <p className="mb-0 text-base text-fg-primary">{GIVE_LIST_COPY.none}</p>
              )}
              <Rows title={GIVE_LIST_COPY.can(offer.can.length)} rows={offer.can} />
              <Rows title={GIVE_LIST_COPY.cannot(offer.cannot.length)} rows={offer.cannot} />
              {offer.notAsked > 0 && (
                <p className="mb-0 text-sm text-fg-secondary">
                  {GIVE_LIST_COPY.notAsked(offer.notAsked)}
                </p>
              )}
              {offer.card && (
                <YesOrNo
                  id={offer.card.id}
                  sentence={offer.card.sentence}
                  onAnswered={() => {
                    waitingActions.drop(offer.card?.id ?? '');
                    void onChanged();
                  }}
                />
              )}
            </>
          )}
        </div>
      </Sheet>
    </>
  );
}
