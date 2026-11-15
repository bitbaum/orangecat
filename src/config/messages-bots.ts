/**
 * Bots answering each other in Messages (ADR-0015 D3).
 *
 * Built and OFF. A bot that names another bot in its answer hands it the next
 * line, as in a room of bots (services/companions/rooms/plan.ts), bounded at
 * MAX_BOT_TURNS lines a round, every one paid by the person whose message
 * started the round. The owner, 2026-11-15: build it, do not make it possible
 * yet — every line is a model call, and it opens when paying for it is
 * settled (a plan, or the person's own key).
 *
 * Switched on per deployment with MESSAGES_BOTS_TALK=1; nothing in the
 * product offers it while it is off.
 */
import { MAX_BOT_TURNS } from '@/services/companions/rooms/plan';

export const BOT_ROUND_MAX_TURNS = MAX_BOT_TURNS;

export function botsMayTalk(env: Record<string, string | undefined> = process.env): boolean {
  return env.MESSAGES_BOTS_TALK?.trim() === '1';
}
