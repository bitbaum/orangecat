'use client';

/**
 * The last step before a bot gets a task: what this bot may do alone and what
 * it asks about, in one line; one switch for the two things that are only the
 * person's own; and the button that hands it over.
 */

import { useEffect, useState } from 'react';
import { API_ROUTES } from '@/config/api-routes';

export const HAND_TO_COPY = {
  reading: 'Reading what it may do…',
  unknown: 'What it may do could not be read. It asks you before anything it was not allowed.',
  alone: 'Let it change my to-dos and calendar without asking',
  aloneHint: 'Only you see these, and a change can be undone.',
  notSaved: 'That did not save. Try again.',
  hand: (bot: string) => `Hand it to ${bot}`,
  handAll: (n: number, bot: string) => (n === 1 ? `Hand it to ${bot}` : `Hand all ${n} to ${bot}`),
  handing: 'Handing over…',
} as const;

interface MayDo {
  /** One line: alone, and what it asks about. */
  summary: string;
  /** To-dos and calendar without asking. */
  planner: boolean;
}

interface Envelope {
  data?: MayDo;
  error?: { message?: string };
}

export function HandOverTo({
  bot,
  busy,
  onHand,
  label,
}: {
  bot: { id: string; title: string };
  busy: boolean;
  onHand: () => void;
  /** The button's words when it is more than one task. */
  label?: string;
}) {
  const [may, setMay] = useState<MayDo | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    setMay(null);
    setFailed(null);
    fetch(API_ROUTES.AI_ASSISTANTS.HANDS(bot.id))
      .then(async res => (res.ok ? ((await res.json()) as Envelope).data : undefined))
      .catch(() => undefined)
      .then(data => {
        if (!live) {
          return;
        }
        if (data?.summary) {
          setMay(data);
        } else {
          setFailed(HAND_TO_COPY.unknown);
        }
      });
    return () => {
      live = false;
    };
  }, [bot.id]);

  async function alone(planner: boolean) {
    setSaving(true);
    setFailed(null);
    const res = await fetch(API_ROUTES.AI_ASSISTANTS.HANDS(bot.id), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ planner }),
    }).catch(() => null);
    const json = (await res?.json().catch(() => null)) as Envelope | null | undefined;
    setSaving(false);
    if (res?.ok && json?.data) {
      // What was stored, not what was tapped.
      setMay(json.data);
    } else {
      setFailed(json?.error?.message ?? HAND_TO_COPY.notSaved);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="mb-0 text-sm text-fg-secondary" aria-live="polite">
        {may ? may.summary : (failed ?? HAND_TO_COPY.reading)}
      </p>
      {may && (
        <label className="flex min-h-11 items-center gap-3 text-sm text-fg-primary">
          <input
            type="checkbox"
            role="switch"
            checked={may.planner}
            disabled={saving}
            onChange={e => void alone(e.target.checked)}
            className="h-5 w-5 shrink-0"
          />
          <span>
            {HAND_TO_COPY.alone}
            <span className="block text-fg-secondary">{HAND_TO_COPY.aloneHint}</span>
          </span>
        </label>
      )}
      {may && failed && (
        <p role="alert" className="mb-0 text-sm text-status-negative">
          {failed}
        </p>
      )}
      <button
        type="button"
        disabled={busy || saving}
        onClick={onHand}
        className="min-h-11 w-fit rounded-full bg-fg-primary px-5 text-sm font-medium text-fg-inverted disabled:opacity-60"
      >
        {busy ? HAND_TO_COPY.handing : (label ?? HAND_TO_COPY.hand(bot.title))}
      </button>
    </div>
  );
}
