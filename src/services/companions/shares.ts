/**
 * A private bot, shared by an invite link.
 *
 * Its owner makes a link; whoever opens it while signed in and says yes gets
 * the bot in their own list. They talk to it in chats of their own and may
 * copy it. They cannot change it, its owner cannot read their chats, and it
 * has its owner's abilities only when its owner talks to it (the hands are
 * offered to the owner alone, see services/ai/sendMessage.ts).
 *
 * The link carries the bot's id and a token. The token is kept sealed
 * (bot_share_links), so the owner can be shown the link again. A new link
 * replaces the token: the old one stops working, the people stay.
 *
 * The two tables are written only here, with the service-role client, after
 * the caller is checked. Who may READ a shared bot is the database's rule
 * (the bots' select policy reads bot_shares).
 */

import { randomBytes, timingSafeEqual } from 'crypto';
import { DATABASE_TABLES, PUBLIC_PROFILES_VIEW } from '@/config/database-tables';
import { decryptWebhookSecret, encryptWebhookSecret } from '@/lib/crypto/webhookSecretCipher';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';

/** The most people one bot is shared with. */
export const SHARE_LIMIT = 50;

const seal = (v: string) => encryptWebhookSecret(v).toString('base64');
const unseal = (v: string) => decryptWebhookSecret(Buffer.from(v, 'base64'));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** What the link carries after `?join=`: the bot and the token. */
export const inviteCode = (assistantId: string, token: string) => `${assistantId}.${token}`;

export function readInviteCode(code: string): { assistantId: string; token: string } | null {
  const dot = code.indexOf('.');
  const assistantId = code.slice(0, dot);
  const token = code.slice(dot + 1);
  if (dot < 0 || !UUID.test(assistantId) || !/^[A-Za-z0-9_-]{20,100}$/.test(token)) {
    return null;
  }
  return { assistantId, token };
}

function sameToken(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export interface SharedPerson {
  id: string;
  username: string | null;
  name: string | null;
  avatarUrl: string | null;
}

export interface BotSharing {
  /** What goes after `?join=`, or null when no link was ever made. */
  code: string | null;
  /** False when the owner stopped new people from joining. */
  accepting: boolean;
  people: SharedPerson[];
}

interface LinkRow {
  assistant_id: string;
  owner_id: string;
  token_encrypted: string;
  accepting: boolean;
}

interface BotRow {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  avatar_url: string | null;
}

async function ownBot(
  admin: AnySupabaseClient,
  ownerId: string,
  assistantId: string
): Promise<BotRow | null> {
  const { data } = await fromTable(admin, DATABASE_TABLES.AI_ASSISTANTS)
    .select('id, user_id, title, description, avatar_url')
    .eq('id', assistantId)
    .eq('user_id', ownerId)
    .maybeSingle();
  return (data as BotRow | null) ?? null;
}

async function linkOf(admin: AnySupabaseClient, assistantId: string): Promise<LinkRow | null> {
  const { data } = await fromTable(admin, DATABASE_TABLES.BOT_SHARE_LINKS)
    .select('assistant_id, owner_id, token_encrypted, accepting')
    .eq('assistant_id', assistantId)
    .maybeSingle();
  return (data as LinkRow | null) ?? null;
}

async function peopleOf(admin: AnySupabaseClient, assistantId: string): Promise<SharedPerson[]> {
  const { data } = await fromTable(admin, DATABASE_TABLES.BOT_SHARES)
    .select('user_id, created_at')
    .eq('assistant_id', assistantId)
    .order('created_at', { ascending: true });
  const ids = ((data ?? []) as { user_id: string }[]).map(r => r.user_id);
  if (ids.length === 0) {
    return [];
  }
  const { data: profiles } = await fromTable(admin, PUBLIC_PROFILES_VIEW)
    .select('id, username, name, avatar_url')
    .in('id', ids);
  const byId = new Map(
    (
      (profiles ?? []) as {
        id: string;
        username: string | null;
        name: string | null;
        avatar_url: string | null;
      }[]
    ).map(p => [p.id, p])
  );
  return ids.map(id => {
    const p = byId.get(id);
    return {
      id,
      username: p?.username ?? null,
      name: p?.name ?? null,
      avatarUrl: p?.avatar_url ?? null,
    };
  });
}

/** The owner's view: the link and who took it. Null when the bot is not theirs. */
export async function sharingOf(
  admin: AnySupabaseClient,
  ownerId: string,
  assistantId: string
): Promise<BotSharing | null> {
  if (!(await ownBot(admin, ownerId, assistantId))) {
    return null;
  }
  const [link, people] = await Promise.all([
    linkOf(admin, assistantId),
    peopleOf(admin, assistantId),
  ]);
  return {
    code: link ? inviteCode(assistantId, unseal(link.token_encrypted)) : null,
    accepting: link?.accepting ?? false,
    people,
  };
}

export type LinkChange = 'make' | 'renew' | 'stop';

/**
 * Make the link (the same one again if there is one), replace it, or stop
 * new people from taking it. Null when the bot is not the caller's.
 */
export async function changeLink(
  admin: AnySupabaseClient,
  ownerId: string,
  assistantId: string,
  change: LinkChange
): Promise<BotSharing | null> {
  if (!(await ownBot(admin, ownerId, assistantId))) {
    return null;
  }
  const link = await linkOf(admin, assistantId);
  if (change === 'stop') {
    if (link) {
      const { error } = await fromTable(admin, DATABASE_TABLES.BOT_SHARE_LINKS)
        .update({ accepting: false })
        .eq('assistant_id', assistantId);
      if (error) {
        throw error;
      }
    }
  } else if (!link || change === 'renew') {
    const { error } = await fromTable(admin, DATABASE_TABLES.BOT_SHARE_LINKS).upsert(
      {
        assistant_id: assistantId,
        owner_id: ownerId,
        token_encrypted: seal(randomBytes(24).toString('base64url')),
        accepting: true,
        renewed_at: new Date().toISOString(),
      },
      { onConflict: 'assistant_id' }
    );
    if (error) {
      throw error;
    }
  } else if (!link.accepting) {
    const { error } = await fromTable(admin, DATABASE_TABLES.BOT_SHARE_LINKS)
      .update({ accepting: true })
      .eq('assistant_id', assistantId);
    if (error) {
      throw error;
    }
  }
  return sharingOf(admin, ownerId, assistantId);
}

export interface Invitation {
  id: string;
  title: string;
  description: string | null;
  avatarUrl: string | null;
  /** The owner, by the name on their public profile. */
  owner: string | null;
  /** True when the caller made this bot, or has it already. */
  mine: boolean;
  joined: boolean;
}

/**
 * What an invite code leads to, for the person who opened it. Null for a
 * code that is wrong, replaced or stopped: all three read the same, so a
 * code cannot be used to ask whether a bot exists.
 */
export async function readInvitation(
  admin: AnySupabaseClient,
  userId: string,
  code: string
): Promise<Invitation | null> {
  const asked = readInviteCode(code);
  if (!asked) {
    return null;
  }
  const link = await linkOf(admin, asked.assistantId);
  if (!link || !link.accepting || !sameToken(unseal(link.token_encrypted), asked.token)) {
    return null;
  }
  const bot = await ownBot(admin, link.owner_id, asked.assistantId);
  if (!bot) {
    return null;
  }
  const [{ data: owner }, { data: share }] = await Promise.all([
    fromTable(admin, PUBLIC_PROFILES_VIEW)
      .select('id, username, name')
      .eq('id', bot.user_id)
      .maybeSingle(),
    fromTable(admin, DATABASE_TABLES.BOT_SHARES)
      .select('assistant_id, user_id')
      .eq('assistant_id', bot.id)
      .eq('user_id', userId)
      .maybeSingle(),
  ]);
  const profile = owner as { username: string | null; name: string | null } | null;
  return {
    id: bot.id,
    title: bot.title,
    description: bot.description,
    avatarUrl: bot.avatar_url,
    owner: profile?.name || (profile?.username ? `@${profile.username}` : null),
    mine: bot.user_id === userId,
    joined: Boolean(share),
  };
}

export type Joined = { ok: true; id: string } | { ok: false; reason: 'gone' | 'full' };

/** Take an invitation. Taking it twice, or taking your own bot's, changes nothing. */
export async function takeInvitation(
  admin: AnySupabaseClient,
  userId: string,
  code: string
): Promise<Joined> {
  const invitation = await readInvitation(admin, userId, code);
  if (!invitation) {
    return { ok: false, reason: 'gone' };
  }
  if (invitation.mine || invitation.joined) {
    return { ok: true, id: invitation.id };
  }
  const { count } = await fromTable(admin, DATABASE_TABLES.BOT_SHARES)
    .select('user_id', { count: 'exact', head: true })
    .eq('assistant_id', invitation.id);
  if ((count ?? 0) >= SHARE_LIMIT) {
    return { ok: false, reason: 'full' };
  }
  const link = await linkOf(admin, invitation.id);
  if (!link) {
    return { ok: false, reason: 'gone' };
  }
  const { error } = await fromTable(admin, DATABASE_TABLES.BOT_SHARES).upsert(
    { assistant_id: invitation.id, user_id: userId, owner_id: link.owner_id },
    { onConflict: 'assistant_id,user_id' }
  );
  if (error) {
    throw error;
  }
  return { ok: true, id: invitation.id };
}

/**
 * Take a person off a bot: its owner removes anybody, anybody removes
 * themselves. False when the caller may do neither.
 */
export async function endShare(
  admin: AnySupabaseClient,
  callerId: string,
  assistantId: string,
  personId: string
): Promise<boolean> {
  if (callerId !== personId && !(await ownBot(admin, callerId, assistantId))) {
    return false;
  }
  const { error } = await fromTable(admin, DATABASE_TABLES.BOT_SHARES)
    .delete()
    .eq('assistant_id', assistantId)
    .eq('user_id', personId);
  if (error) {
    throw error;
  }
  return true;
}

/** Is this bot shared with this person? Read as that person, under the database's rule. */
export async function isSharedWith(
  supabase: AnySupabaseClient,
  assistantId: string,
  userId: string
): Promise<boolean> {
  const { data } = await fromTable(supabase, DATABASE_TABLES.BOT_SHARES)
    .select('assistant_id, user_id')
    .eq('assistant_id', assistantId)
    .eq('user_id', userId)
    .maybeSingle();
  return Boolean(data);
}

/** The bots shared with this person, newest first. Read as that person. */
export async function sharedWith(supabase: AnySupabaseClient, userId: string): Promise<string[]> {
  const { data } = await fromTable(supabase, DATABASE_TABLES.BOT_SHARES)
    .select('assistant_id, user_id, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  return ((data ?? []) as { assistant_id: string }[]).map(r => r.assistant_id);
}
