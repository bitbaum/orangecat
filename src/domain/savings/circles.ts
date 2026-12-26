/** Reading savings circles: the rows, and what a member of the group may see. */

import { DATABASE_TABLES } from '@/config/database-tables';
import type { SavingsPerson, SavingsView } from '@/config/savings';
import {
  currentTurn,
  savingsState,
  turnsOf,
  type CircleDates,
  type PaymentDates,
} from './schedule';
import { fromTable } from '@/lib/supabase/untyped';
import type { AnySupabaseClient } from '@/lib/supabase/types';

export interface CircleRow extends CircleDates {
  id: string;
  group_id: string;
  created_by: string | null;
  amount: string | number;
  currency: string;
}
interface SeatRow {
  circle_id: string;
  user_id: string;
  turn: number | null;
}
type PaymentRow = PaymentDates & { circle_id: string };

export const CIRCLE_COLUMNS =
  'id, group_id, created_by, amount, currency, every, first_on, started_at, stopped_at';

export async function circleById(admin: AnySupabaseClient, id: string): Promise<CircleRow | null> {
  const { data } = (await fromTable(admin, DATABASE_TABLES.SAVINGS_CIRCLES)
    .select(CIRCLE_COLUMNS)
    .eq('id', id)
    .maybeSingle()) as { data: CircleRow | null };
  return data;
}

async function peopleBy(admin: AnySupabaseClient, ids: string[]) {
  const { data } = (await fromTable(admin, DATABASE_TABLES.PROFILES)
    .select('id, name, username')
    .in('id', [...new Set(ids)])) as {
    data: Array<{ id: string; name: string | null; username: string | null }> | null;
  };
  const found = new Map((data ?? []).map(p => [p.id, p]));
  return (id: string): SavingsPerson => {
    const p = found.get(id);
    return { userId: id, name: p?.name || p?.username || 'Someone', username: p?.username ?? null };
  };
}

/** These circles as one reader sees them. The caller has checked they may. */
export async function viewsOf(
  admin: AnySupabaseClient,
  circles: CircleRow[],
  readerId: string | null,
  now: Date = new Date()
): Promise<SavingsView[]> {
  if (circles.length === 0) {
    return [];
  }
  const ids = circles.map(c => c.id);
  const [{ data: seatRows }, { data: paymentRows }] = (await Promise.all([
    fromTable(admin, DATABASE_TABLES.SAVINGS_SEATS)
      .select('circle_id, user_id, turn')
      .in('circle_id', ids)
      .order('turn', { ascending: true })
      .order('joined_at', { ascending: true }),
    fromTable(admin, DATABASE_TABLES.SAVINGS_PAYMENTS)
      .select('circle_id, turn, user_id, received_at')
      .in('circle_id', ids),
  ])) as [{ data: SeatRow[] | null }, { data: PaymentRow[] | null }];
  const seats = seatRows ?? [];
  const person = await peopleBy(
    admin,
    seats.map(s => s.user_id)
  );
  return circles.map(circle => {
    const people = seats.filter(s => s.circle_id === circle.id).map(s => person(s.user_id));
    const payments = (paymentRows ?? []).filter(p => p.circle_id === circle.id);
    const turns = turnsOf(circle, people, payments, now);
    return {
      id: circle.id,
      amount: Number(circle.amount),
      currency: circle.currency,
      every: circle.every,
      state: savingsState(circle, turns),
      mine: !!readerId && circle.created_by === readerId,
      joined: people.some(p => p.userId === readerId),
      people,
      turns,
      now: currentTurn(turns, now),
    };
  });
}

export async function circlesOfGroup(
  admin: AnySupabaseClient,
  groupId: string,
  readerId: string
): Promise<SavingsView[]> {
  const { data, error } = (await fromTable(admin, DATABASE_TABLES.SAVINGS_CIRCLES)
    .select(CIRCLE_COLUMNS)
    .eq('group_id', groupId)
    .order('created_at', { ascending: false })
    .limit(20)) as { data: CircleRow[] | null; error: unknown };
  if (error) {
    throw error;
  }
  return viewsOf(admin, data ?? [], readerId);
}
