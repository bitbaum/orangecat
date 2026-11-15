/**
 * Which bots a message names.
 *
 * In a conversation of more than two, a bot answers when it is named
 * (ADR-0015 D3). The matching is the bot rooms' own (`@Name`, case- and
 * accent-insensitive, spaces optional, longest name first, and a name that
 * opens a sentence before a colon or comma), so `@LegalEagle` means the same
 * bot in a room and in Messages. Pure: the server uses it to decide who
 * answers and the browser to show who is writing.
 */

import { parseMentions } from '@/services/companions/rooms/mentions';
import { handleOf } from '@/services/companions/rooms/mentions';
import type { RoomMember } from '@/services/companions/rooms/types';
import type { MentionSuggestion } from '@/domain/mentions/rank';

/** How many bots one message can call on. Every answer is a model call. */
export const MAX_BOTS_PER_MESSAGE = 3;

export function namedBots<T extends { name: string }>(text: string, bots: readonly T[]): T[] {
  if (!text.trim() || bots.length === 0) {
    return [];
  }
  // parseMentions reads only `name`, and hands back the objects it was given.
  const found = parseMentions(text, bots as unknown as RoomMember[]).members;
  return (found as unknown as T[]).slice(0, MAX_BOTS_PER_MESSAGE);
}

/** Words a person says before a name when they call on someone out loud. */
const CALLING_WORDS = new Set(['hey', 'hi', 'hello', 'ok', 'okay', 'hallo', 'salut', 'ciao', 'yo']);

function foldWords(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/**
 * Whom a voice message is spoken to: the names it OPENS with ("Harrison,
 * what do you think", "Hey Cat …"). Only the opening counts, because a
 * name said in passing ("I told Harrison") is talking about someone, not to
 * them, and every answer is a model call. Longest name first. Pure.
 */
export function spokenTo<T extends { name: string }>(transcript: string, named: readonly T[]): T[] {
  let words = foldWords(transcript);
  if (words.length > 0 && CALLING_WORDS.has(words[0])) {
    words = words.slice(1);
  }
  if (words.length === 0) {
    return [];
  }
  const byLength = [...named].sort((a, b) => b.name.length - a.name.length);
  for (const candidate of byLength) {
    const name = foldWords(candidate.name);
    if (name.length > 0 && name.every((word, i) => words[i] === word)) {
      return [candidate];
    }
  }
  return [];
}

/**
 * The bots a message calls in: those picked from the @ menu whose `@Handle`
 * is still in the words being sent (one deleted before sending is not
 * called). Pure; the companion ids are what the send carries.
 */
export function calledIn(picked: ReadonlyMap<string, string>, body: string): string[] {
  const text = body.toLowerCase();
  const ids: string[] = [];
  for (const [handle, assistantId] of picked) {
    const at = `@${handle.toLowerCase()}`;
    let from = text.indexOf(at);
    while (from !== -1) {
      const next = text.charAt(from + at.length);
      if (!/[\p{L}\p{N}_]/u.test(next)) {
        if (!ids.includes(assistantId)) {
          ids.push(assistantId);
        }
        break;
      }
      from = text.indexOf(at, from + 1);
    }
  }
  return ids.slice(0, MAX_BOTS_PER_MESSAGE);
}

/**
 * The members of a conversation the @ menu offers for what was typed: never
 * the viewer, never the Cat (it has its own row), a bot by its name as it is
 * named in a message. Pure.
 */
export function memberSuggestions(
  members: ReadonlyArray<{
    user_id: string;
    username: string | null;
    name: string | null;
    avatar_url: string | null;
    is_active?: boolean;
    is_agent?: boolean;
  }>,
  viewerId: string,
  query: string,
  isCat: (username: string | null) => boolean
): MentionSuggestion[] {
  const asked = query.trim().toLowerCase();
  const rows: MentionSuggestion[] = [];
  for (const m of members) {
    if (m.user_id === viewerId || m.is_active === false || isCat(m.username)) {
      continue;
    }
    const name = m.name?.trim() || m.username || '';
    // A bot's seat has a hidden handle; it is named by its name (namedBots).
    const username = m.is_agent ? handleOf(name) : (m.username ?? '');
    if (!username) {
      continue;
    }
    const hay = `${name} ${username}`.toLowerCase();
    if (asked && !hay.includes(asked)) {
      continue;
    }
    rows.push({
      id: m.user_id,
      username,
      name: name || username,
      avatarUrl: m.avatar_url,
      isCat: false,
      isAnonymous: !m.name?.trim(),
      isAgent: m.is_agent === true,
    });
  }
  return rows;
}
