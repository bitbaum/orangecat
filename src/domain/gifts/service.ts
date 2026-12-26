/** Giving something away: offering it, asking for it, choosing who gets it, a thank-you. */

import { DATABASE_TABLES } from '@/config/database-tables';
import { GIFTS, type GiftLists, type GiftStep, type GiftView, type NewGift } from '@/config/gifts';
import { ROUTES } from '@/config/routes';
import { shownPeople } from '@/domain/profile/shownPeople';
import { DONE, refuse, type ActResult } from '@/lib/act-result';
import { callRpc, fromTable } from '@/lib/supabase/untyped';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { NotificationDispatcher } from '@/services/notifications/dispatcher';

const COLUMNS =
  'id, giver_id, what, details, place, given_to, given_at, closed_at, thanks, thanked_at';
const NOT_FOUND = refuse(404, 'Gift not found');
const GONE = refuse(409, 'This has already gone to somebody.');

interface GiftRow {
  id: string;
  giver_id: string;
  what: string;
  details: string | null;
  place: string | null;
  given_to: string | null;
  given_at: string | null;
  closed_at: string | null;
  thanks: string | null;
  thanked_at: string | null;
}
interface AskRow {
  gift_id: string;
  user_id: string;
  note: string | null;
}
type Rows<T> = { data: T[] | null; error: unknown };

const tell = (userId: string, title: string, message: string) =>
  NotificationDispatcher.dispatch({
    userId,
    type: 'gift',
    title,
    message,
    actionUrl: ROUTES.GIFTS,
  });

const isOpen = (g: GiftRow) => !g.given_at && !g.closed_at;

function must<T>({ data, error }: Rows<T>): T[] {
  if (error) {
    throw error;
  }
  return data ?? [];
}

export async function giftLists(admin: AnySupabaseClient, userId: string): Promise<GiftLists> {
  const gifts = () => fromTable(admin, DATABASE_TABLES.GIFTS).select(COLUMNS);
  const [open, mine, toMe] = await Promise.all([
    gifts()
      .is('given_at', null)
      .is('closed_at', null)
      .neq('giver_id', userId)
      .order('created_at', { ascending: false })
      .limit(GIFTS.LIST),
    gifts()
      .eq('giver_id', userId)
      .is('closed_at', null)
      .order('created_at', { ascending: false })
      .limit(GIFTS.LIST),
    gifts().eq('given_to', userId).order('given_at', { ascending: false }).limit(GIFTS.LIST),
  ]).then(all => all.map(r => must(r as Rows<GiftRow>)));

  // Everybody's asks on my gifts, and only my own on theirs.
  const none = { data: [], error: null };
  const [onMine, byMe] = await Promise.all([
    mine.length
      ? fromTable(admin, DATABASE_TABLES.GIFT_ASKS)
          .select('gift_id, user_id, note')
          .in(
            'gift_id',
            mine.map(g => g.id)
          )
          .order('created_at', { ascending: true })
      : none,
    fromTable(admin, DATABASE_TABLES.GIFT_ASKS)
      .select('gift_id, user_id, note')
      .eq('user_id', userId),
  ]).then(all => all.map(r => must(r as Rows<AskRow>)));

  const person = await shownPeople(admin, [
    ...[...open, ...mine, ...toMe].flatMap(g => [g.giver_id, g.given_to]),
    ...onMine.map(a => a.user_id),
  ]);
  const asked = new Set(byMe.map(a => a.gift_id));
  const view = (g: GiftRow): GiftView => {
    const isMine = g.giver_id === userId;
    const between = isMine || g.given_to === userId;
    return {
      id: g.id,
      what: g.what,
      details: g.details,
      place: g.place,
      giver: person(g.giver_id),
      given: !!g.given_at,
      mine: isMine,
      asked: asked.has(g.id),
      asks: isMine
        ? onMine.filter(a => a.gift_id === g.id).map(a => ({ ...person(a.user_id), note: a.note }))
        : [],
      givenTo: between && g.given_to ? person(g.given_to) : null,
      thanks: between ? g.thanks : null,
    };
  };
  return { open: open.map(view), mine: mine.map(view), toMe: toMe.map(view) };
}

export async function offerGift(
  admin: AnySupabaseClient,
  userId: string,
  gift: NewGift
): Promise<ActResult> {
  const running = must(
    (await fromTable(admin, DATABASE_TABLES.GIFTS)
      .select('id')
      .eq('giver_id', userId)
      .is('given_at', null)
      .is('closed_at', null)
      .limit(GIFTS.MAX_OPEN)) as Rows<{ id: string }>
  );
  if (running.length >= GIFTS.MAX_OPEN) {
    return refuse(409, `You already give away ${GIFTS.MAX_OPEN} things. Give one of them first.`);
  }
  const { error } = await fromTable(admin, DATABASE_TABLES.GIFTS).insert({
    giver_id: userId,
    ...gift,
  });
  if (error) {
    throw error;
  }
  return DONE;
}

export async function stepGift(
  admin: AnySupabaseClient,
  input: { id: string; userId: string; step: GiftStep },
  now: Date = new Date()
): Promise<ActResult> {
  const { id, userId, step } = input;
  const { data: gift } = (await fromTable(admin, DATABASE_TABLES.GIFTS)
    .select(COLUMNS)
    .eq('id', id)
    .maybeSingle()) as { data: GiftRow | null };
  if (!gift) {
    return NOT_FOUND;
  }
  const isGiver = gift.giver_id === userId;
  const nameOf = async (whose: string) => (await shownPeople(admin, [whose]))(whose).name;

  switch (step.do) {
    case 'ask': {
      if (isGiver || !isOpen(gift)) {
        return isGiver ? NOT_FOUND : GONE;
      }
      const { data: before } = await fromTable(admin, DATABASE_TABLES.GIFT_ASKS)
        .select('user_id')
        .eq('gift_id', id)
        .eq('user_id', userId)
        .maybeSingle();
      const { error } = await fromTable(admin, DATABASE_TABLES.GIFT_ASKS).upsert(
        { gift_id: id, user_id: userId, note: step.note },
        { onConflict: 'gift_id,user_id' }
      );
      if (error) {
        throw error;
      }
      if (!before) {
        await tell(
          gift.giver_id,
          `${await nameOf(userId)} would like it: ${gift.what}`,
          step.note ?? 'You choose who gets it, and there is no hurry.'
        );
      }
      return DONE;
    }
    case 'unask': {
      const { error } = await fromTable(admin, DATABASE_TABLES.GIFT_ASKS)
        .delete()
        .eq('gift_id', id)
        .eq('user_id', userId);
      if (error) {
        throw error;
      }
      return DONE;
    }
    case 'give': {
      if (!isGiver) {
        return NOT_FOUND;
      }
      const { data, error } = await callRpc(admin, 'gift_give', {
        p_gift_id: id,
        p_giver_id: userId,
        p_to: step.user_id,
      });
      if (error) {
        throw error;
      }
      if (!data) {
        return refuse(409, 'This has changed in the meantime. Look again.');
      }
      await tell(
        step.user_id,
        `It is yours: ${gift.what}`,
        `${await nameOf(userId)} gives it to you. Write to each other about how you get it.`
      );
      return DONE;
    }
    case 'close': {
      if (!isGiver) {
        return NOT_FOUND;
      }
      const closed = must(
        (await fromTable(admin, DATABASE_TABLES.GIFTS)
          .update({ closed_at: now.toISOString() })
          .eq('id', id)
          .is('given_at', null)
          .is('closed_at', null)
          .select('id')) as Rows<{ id: string }>
      );
      return closed.length ? DONE : GONE;
    }
    case 'thank': {
      if (gift.given_to !== userId) {
        return NOT_FOUND;
      }
      const thanked = must(
        (await fromTable(admin, DATABASE_TABLES.GIFTS)
          .update({ thanks: step.words, thanked_at: now.toISOString() })
          .eq('id', id)
          .is('thanked_at', null)
          .select('id')) as Rows<{ id: string }>
      );
      if (thanked.length) {
        await tell(gift.giver_id, `${await nameOf(userId)} says thank you`, step.words);
      }
      return DONE;
    }
  }
}
