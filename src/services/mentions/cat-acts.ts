/**
 * The Cat in Messages can DO things, not only talk about them.
 *
 * The Cat's morning message says "reply here to change anything" (cat-dm.ts),
 * and the owner did, on 2026-11-16: "reschedule to 7pm". The Cat answered
 * "Done. Visit Anja is now at 7:00 PM Monday." and nothing had moved — the
 * Messages Cat was one model call with no tools at all, so "done" was a
 * sentence, not an outcome. Told so, it said it had "no live path into Loki
 * or the calendar". Both were true of this file's caller and of nothing else:
 * the Cat chat has had these hands for months.
 *
 * Here, in a person's own conversation with the Cat, the newest message runs
 * through a tool loop over the same hands a person's bots are offered
 * (COMPANION_HANDS: their calendar and to-do list, their Loki, their mail
 * and GitHub reads, the things they make for themselves). Every call goes
 * through CatActionExecutor exactly as in the Cat chat — the person's
 * permissions, confirmations, spend caps and the action log — and the reply
 * is written from what actually happened.
 *
 * Only in a direct conversation. In a room with other people a calendar read
 * would be read out to all of them; there the Cat keeps to talking.
 *
 * Identity: the executor runs with the service-role client, so the ONLY thing
 * deciding whose account is touched is `requesterId` — the sender of the
 * message, from the mention queue — never anything the model or thread says.
 * Same rule as cat-post-instruction.ts.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { CAT_ACTIONS } from '@/config/cat-actions';
import { ROUTES } from '@/config/routes';
import { lookupUserActor } from '@/domain/actors';
import { reservePlatformCall } from '@/services/ai/vendor-spend-cap';
import { ACTION_LOOP_TIMEOUT_MS, MAX_ACTION_STEPS } from '@/services/cat/action-loop';
import { runActionAsTool } from '@/services/cat/action-as-tool';
import { actionToolDefinitions } from '@/services/cat/action-schemas';
import { resolveProvider } from '@/services/cat/provider-resolver';
import { observedToolVerdict, toolPlanForModel } from '@/services/cat/tool-capability';
import { postToolStep } from '@/services/cat/tool-transport';
import type { RawToolCall } from '@/services/cat/tool-use-types';
import { todayLine } from '@/services/cat/today-line';
import { handZone } from '@/services/planner/zone';
import { COMPANION_HANDS } from '@/services/companions/hands';
import { logger } from '@/utils/logger';

const LOG = 'CatActsInMessages';

/** What the Cat is told on top of the Messages prompt when it has hands. */
export const ACTING_RULES = [
  'You can act on their account with the tools you are given: their calendar, to-do list, Loki and the things they make.',
  'When they ask you to change something, DO it with a tool. To change a calendar entry, read the calendar first for its entry_id, then use calendar_move (or calendar_remove).',
  'Only say something is done when a tool result said DONE. If a tool failed, was not permitted, or waits for their confirmation, say exactly that.',
  `Something waiting for confirmation is confirmed in the Cat chat: ${ROUTES.DASHBOARD.CAT}`,
].join('\n');

export interface CatActOutcome {
  reply: string;
  /** Actions that ran to completion this turn. */
  done: string[];
  /** Actions called at all (done, failed, denied or waiting). */
  called: string[];
}

/**
 * A reply that claims a change when no tool completed one is the exact
 * failure this file exists for. It is not posted as said.
 */
export function guardUnbackedClaim(reply: string, done: readonly string[]): string {
  if (done.length > 0) {
    return reply;
  }
  if (/^\s*(done|all set|moved|rescheduled|updated|changed|fixed)\b/i.test(reply)) {
    return 'I have not changed anything yet — it did not go through. Tell me again what to change and I will do it, or open your calendar to change it there.';
  }
  return reply;
}

type ToolCallMessage = { role: 'assistant'; content: string | null; tool_calls: RawToolCall[] };

/**
 * Run the newest message through the Cat's hands.
 *
 * @returns null when this turn cannot use tools (no tool-capable model on the
 *   person's chain, no actor, a metered model, the free allowance spent): the
 *   caller then answers without tools, as before, and that answer is told it
 *   cannot act.
 */
export async function catActs(
  admin: SupabaseClient,
  params: { requesterId: string; systemPrompt: string; prompt: string; message: string }
): Promise<CatActOutcome | null> {
  const { requesterId } = params;
  const resolved = await resolveProvider(admin, requesterId, new Headers(), {
    message: params.message,
  }).catch(error => {
    logger.warn('No provider for the Messages Cat', { error: String(error) }, LOG);
    return null;
  });
  if (!resolved || resolved instanceof Response || resolved.metered) {
    return null;
  }
  const step = [
    {
      modelToUse: resolved.modelToUse,
      toolEndpoint: resolved.toolEndpoint,
      toolKey: resolved.toolKey,
    },
    ...resolved.fallbacks,
  ].find(
    s =>
      s.toolEndpoint &&
      s.toolKey &&
      toolPlanForModel(s.modelToUse, observedToolVerdict(s.modelToUse, s.toolKey)).sendTools
  );
  if (!step?.toolEndpoint || !step.toolKey) {
    return null;
  }
  const actor = await lookupUserActor(admin, requesterId);
  if (!actor.ok || !actor.actorId) {
    return null;
  }

  const tools = actionToolDefinitions(COMPANION_HANDS);
  // It writes calendar entries and to-dos, and was never told what day it is.
  const today = todayLine(new Date(), await handZone(admin, requesterId));
  const messages: unknown[] = [
    { role: 'system', content: `${params.systemPrompt}\n\n${today}\n\n${ACTING_RULES}` },
    { role: 'user', content: params.prompt },
  ];
  const done: string[] = [];
  const called: string[] = [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ACTION_LOOP_TIMEOUT_MS);
  let reply = '';
  try {
    for (let i = 0; i < MAX_ACTION_STEPS; i++) {
      await reservePlatformCall(step.toolKey);
      const res = await postToolStep({
        toolEndpoint: step.toolEndpoint,
        toolKey: step.toolKey,
        model: step.modelToUse,
        messages,
        tools,
        maxTokens: 900,
        signal: controller.signal,
      });
      if (!res.ok) {
        logger.warn('Messages Cat tool step refused', { status: res.status }, LOG);
        // Nothing ran yet: let the caller answer without tools. Something
        // ran: say what, rather than nothing.
        if (called.length === 0) {
          return null;
        }
        break;
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a provider's chat-completions answer, read field by field
      const choice = (res.data as any)?.choices?.[0];
      const calls: RawToolCall[] = choice?.message?.tool_calls ?? [];
      if (calls.length === 0) {
        reply = typeof choice?.message?.content === 'string' ? choice.message.content.trim() : '';
        break;
      }
      const assistant: ToolCallMessage = {
        role: 'assistant',
        content: choice.message.content ?? null,
        tool_calls: calls,
      };
      messages.push(assistant);
      for (const call of calls) {
        const name = call.function?.name ?? '';
        called.push(name);
        const summary = await runActionAsTool(admin, requesterId, actor.actorId, call);
        if (/: DONE\./.test(summary)) {
          done.push(name);
        }
        messages.push({ role: 'tool', tool_call_id: call.id, content: summary });
      }
    }
  } catch (error) {
    logger.warn(
      'Messages Cat tool loop stopped',
      { error: error instanceof Error ? error.message : String(error), called },
      LOG
    );
    if (called.length === 0) {
      return null;
    }
  } finally {
    clearTimeout(timer);
  }

  if (!resolved.hasByok) {
    await resolved.keyService.incrementPlatformUsage(requesterId, 1, 0).catch(() => undefined);
  }
  if (!reply) {
    reply =
      done.length > 0
        ? `Done: ${done.map(id => CAT_ACTIONS[id]?.name ?? id).join(', ')}.`
        : 'I could not finish that just now. Nothing was changed.';
  }
  return { reply: guardUnbackedClaim(reply, done), done, called };
}
