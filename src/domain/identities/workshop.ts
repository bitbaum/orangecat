/**
 * The Workshop: one private room where all of a person's names speak
 * (ADR-0014, "a person holds more than one name").
 *
 * A conversation whose members are the holder and every identity it holds,
 * and nobody else. Whoever of them is signed in may open it and write in it
 * as any of the names. That is the circle's own authority (D3: a session for
 * one member may become a session for any other), used here without the
 * session switch, and only inside this room.
 *
 * Who belongs is the circle as `circleForCaller` gives it, re-read every time
 * the room is opened or written in: an identity that was handed over, or got
 * a way in of its own, is out (a database trigger also removes it at once).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { DATABASE_TABLES } from '@/config/database-tables';
import { createConversation } from '@/features/messaging/lib/conversation-helpers';
import { fromTable } from '@/lib/supabase/untyped';
import { circleForCaller, type Caller, type CircleMember } from './service';

/** What the room is called in each member's list. Nothing in it names the holder. */
export const WORKSHOP_TITLE = 'Workshop';

export interface Workshop {
  conversationId: string;
  /** The names that may speak here: holder first, then identities. */
  members: CircleMember[];
}

async function workshopOf(admin: SupabaseClient, holderId: string): Promise<string | null> {
  const { data } = await fromTable(admin, DATABASE_TABLES.IDENTITY_WORKSHOPS)
    .select('conversation_id')
    .eq('holder_user_id', holderId)
    .maybeSingle();
  return (data as { conversation_id: string } | null)?.conversation_id ?? null;
}

/**
 * The caller's circle's Workshop, made if it has none and brought up to date
 * with who is in the circle now. Null for a person with one name (a room for
 * one is their notes) or a caller whose circle is withheld.
 */
export async function openWorkshop(
  admin: SupabaseClient,
  caller: Caller
): Promise<Workshop | null> {
  const circle = await circleForCaller(admin, caller);
  if (circle.withheld || circle.members.length < 2) {
    return null;
  }
  const ids = circle.members.map(m => m.id);
  let conversationId = await workshopOf(admin, circle.holderId);
  if (!conversationId) {
    conversationId = await createConversation(admin, circle.holderId, ids, {
      isGroup: true,
      title: WORKSHOP_TITLE,
    });
    const { error } = await fromTable(admin, DATABASE_TABLES.IDENTITY_WORKSHOPS).insert({
      holder_user_id: circle.holderId,
      conversation_id: conversationId,
    });
    if (error) {
      // Two openings raced: theirs stands, this conversation goes.
      await fromTable(admin, DATABASE_TABLES.CONVERSATIONS).delete().eq('id', conversationId);
      conversationId = await workshopOf(admin, circle.holderId);
      if (!conversationId) {
        throw new Error(error.message);
      }
    }
  }
  await syncMembers(admin, conversationId, ids);
  return { conversationId, members: circle.members };
}

/** The caller's Workshop if it exists, without making one or changing it. */
export async function findWorkshop(
  admin: SupabaseClient,
  caller: Caller
): Promise<Workshop | null> {
  const circle = await circleForCaller(admin, caller);
  if (circle.withheld || circle.members.length < 2) {
    return null;
  }
  const conversationId = await workshopOf(admin, circle.holderId);
  return conversationId ? { conversationId, members: circle.members } : null;
}

/** Exactly the circle, active: a new identity joins, one no longer held leaves. */
async function syncMembers(
  admin: SupabaseClient,
  conversationId: string,
  ids: readonly string[]
): Promise<void> {
  const { data } = await fromTable(admin, DATABASE_TABLES.CONVERSATION_PARTICIPANTS)
    .select('user_id, is_active')
    .eq('conversation_id', conversationId);
  const rows = (data ?? []) as Array<{ user_id: string; is_active: boolean }>;
  const missing = ids.filter(id => !rows.some(r => r.user_id === id && r.is_active));
  if (missing.length > 0) {
    await fromTable(admin, DATABASE_TABLES.CONVERSATION_PARTICIPANTS).upsert(
      missing.map(user_id => ({ conversation_id: conversationId, user_id, is_active: true })),
      { onConflict: 'conversation_id,user_id' }
    );
  }
  const outsiders = rows.map(r => r.user_id).filter(id => !ids.includes(id));
  if (outsiders.length > 0) {
    await fromTable(admin, DATABASE_TABLES.CONVERSATION_PARTICIPANTS)
      .delete()
      .eq('conversation_id', conversationId)
      .in('user_id', outsiders);
  }
}

/**
 * Whether the caller may write in this conversation as `speakerId`: it is the
 * caller's circle's Workshop, and the speaker is a name in that circle now.
 */
export async function maySpeakAs(
  admin: SupabaseClient,
  caller: Caller,
  conversationId: string,
  speakerId: string
): Promise<boolean> {
  const circle = await circleForCaller(admin, caller);
  if (circle.withheld || !circle.members.some(m => m.id === speakerId)) {
    return false;
  }
  return (await workshopOf(admin, circle.holderId)) === conversationId;
}
