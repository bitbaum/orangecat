/**
 * Savings circles, by the hourly timer: on the day of a turn everybody in it is
 * asked to pay, and once more when a payment is late. Each message is recorded
 * before it is sent, so nobody gets it twice. No model is called.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import type { SavingsTurn, SavingsView } from '@/config/savings';
import { isDue, isLate } from './schedule';
import { fromTable } from '@/lib/supabase/untyped';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { formatCurrency } from '@/services/currency/formatting';
import { NotificationDispatcher } from '@/services/notifications/dispatcher';
import { CIRCLE_COLUMNS, viewsOf, type CircleRow } from './circles';
import { groupPath } from './service';

const BATCH = 200;
type Kind = 'due' | 'late';

/** Record it, and say whether this run is the one that recorded it. */
async function claim(admin: AnySupabaseClient, circleId: string, turn: number, kind: Kind) {
  const { error } = (await fromTable(admin, DATABASE_TABLES.SAVINGS_TOLD).insert({
    circle_id: circleId,
    turn,
    kind,
  })) as { error: { code?: string } | null };
  if (error && error.code !== '23505') {
    throw error;
  }
  return !error;
}

async function tell(view: SavingsView, turn: SavingsTurn, kind: Kind, actionUrl: string) {
  const sum = formatCurrency(view.amount, view.currency);
  const open = turn.payments.filter(p => p.state === 'waiting' || p.state === 'late');
  const send = (userId: string, title: string, message: string) =>
    NotificationDispatcher.dispatch({ userId, type: 'savings_turn', title, message, actionUrl });
  await Promise.allSettled([
    ...open.map(p =>
      send(
        p.person.userId,
        kind === 'due' ? `It is ${turn.to.name}’s turn` : `${turn.to.name} is waiting for ${sum}`,
        kind === 'due'
          ? `Pay ${turn.to.name} ${sum} for your savings circle.`
          : `Your payment for the savings circle is late. Everybody in it can see that. If you have paid, say so on the page.`
      )
    ),
    kind === 'due'
      ? send(
          turn.to.userId,
          'It is your turn',
          `Everybody in your savings circle has been asked to pay you ${sum}. Confirm each payment when it arrives.`
        )
      : Promise.resolve(),
  ]);
}

export async function runSavingsSweep(
  admin: AnySupabaseClient,
  now: Date = new Date()
): Promise<{ told: number }> {
  const { data, error } = (await fromTable(admin, DATABASE_TABLES.SAVINGS_CIRCLES)
    .select(CIRCLE_COLUMNS)
    .is('stopped_at', null)
    .lte('first_on', now.toISOString().slice(0, 10))
    .order('started_at', { ascending: false })
    .limit(BATCH)) as { data: CircleRow[] | null; error: unknown };
  if (error) {
    throw error;
  }
  const circles = data ?? [];
  const views = await viewsOf(admin, circles, null, now);
  let told = 0;
  for (const [i, view] of views.entries()) {
    if (view.state !== 'running') {
      continue;
    }
    for (const turn of view.turns) {
      const unpaid = turn.payments.some(p => p.state === 'late' || p.state === 'waiting');
      const kind: Kind | null = !unpaid
        ? null
        : isLate(turn.on, now)
          ? 'late'
          : isDue(turn.on, now)
            ? 'due'
            : null;
      if (kind && (await claim(admin, view.id, turn.turn, kind))) {
        await tell(view, turn, kind, await groupPath(admin, circles[i].group_id));
        told += 1;
      }
    }
  }
  return { told };
}
