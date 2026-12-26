/**
 * Cat prompt preparation — the ONE place a chat exchange's message array is
 * assembled (context fetch + memory recall + custom instructions + system
 * prompt + history). Shared by:
 *   - the server chat pipeline (/api/cat/chat), which follows it with a
 *     provider call, and
 *   - /api/cat/prepare, which returns the prepared messages to the browser
 *     so a LOCAL model (Ollama / LM Studio on the user's machine) answers
 *     with exactly the same brain — same context, same memories, same page
 *     awareness — just different inference hardware.
 */

import { handZone } from '@/services/planner/zone';
import { todayLine } from './today-line';
import {
  buildCatSystemPrompt,
  buildStandingInstructionsBlock,
  type ActionsVia,
} from '@/services/cat/system-prompt';
import {
  fitOrSendWhole,
  type BudgetReport,
  type CatPromptParts,
} from '@/services/cat/prompt-budget';
import { buildTurnDescriptor } from '@/services/cat/turn-descriptor';
import { getCustomInstructions } from '@/services/cat/custom-instructions';
import { proactivityEnabled } from '@/services/cat/proactivity';
import { buildReplyLanguageDirective } from '@/services/cat/reply-language';
import { RICH_ANSWERS_INSTRUCTION, REPLIES_INSTRUCTION } from '@bitbaum/chatkit';
import { getCatFewShotExamplesText } from '@/services/cat/few-shot-examples';
import {
  resolveConversationIdOrDefault,
  getMessagesForContext,
  isEphemeralConversation,
} from '@/services/cat/conversation-history';
import { recallMemories } from '@/services/cat/memory';
import { fetchFullContextForCat, buildFullContextString } from '@/services/ai/document-context';
import { buildPlatformNavigationContext } from './platform-navigation';
import { MISSING_EVIDENCE_GUIDANCE, UNVERIFIED_ACCOUNT_DETAIL } from './missing-evidence';
import { NO_BASIS, buildAssistantRules } from '@bitbaum/ai-kit/grounding';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { getAdminClient } from '@/lib/supabase/admin';
import { connectionsSection } from '@/services/connections/prompt';
import { listConnections } from '@/services/connections/store';

export interface CatChatPrepareOpts {
  message: string;
  /** The zone the browser reports; the person's own setting wins (planner/zone). */
  timeZone?: string | null;
  requestedConversationId?: string;
  preferredCurrency?: string;
  locale?: string;
  lastVisitedPath?: string;
  currentPath?: string;
  currentEntity?: { type: string; ref: string };
  pageExcerpt?: string;
  /**
   * Whether the model that will answer can actually act, and how. Passed
   * straight to buildCatSystemPrompt. Omitted = 'prose', the behaviour every
   * caller had before this existed.
   */
  actionsVia?: ActionsVia;
  /**
   * When the answering link has a per-request token cap (the free Groq pool:
   * 8 000 tokens per minute, reply reserve included), the prompt is shrunk to
   * fit it — see prompt-budget.ts for what is given up, in which order.
   * Omitted = the whole prompt, for links without such a cap.
   */
  tokenBudget?: number;
  /**
   * When even the shrunk prompt cannot fit `tokenBudget`, send the WHOLE
   * prompt instead. Set when the chain holds a link without that cap: the
   * capped link is skipped for an overflowing prompt anyway (preflight in
   * chat-orchestrator), so shrinking only took the turn's own instructions
   * away from the model that does answer. Measured 2026-10-07: "Throw a party
   * on Saturday" in prose mode lost twelve sections — its own event playbook
   * among them — still did not fit, and Gemini answered from what was left.
   */
  wholePromptIfItCannotFit?: boolean;
}

export interface PreparedCatChat {
  systemPrompt: string;
  /** system + history + the user's message — ready for any chat-completions API. */
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  conversationId: string | null;
  /** A temporary chat: nothing learned from it is kept (memory is skipped). */
  ephemeral: boolean;
  /** What the token budget cost this turn; null when no budget applied. */
  budget: BudgetReport | null;
  /**
   * The unshrunk system prompt, when `messages` carries one shrunk to the
   * free-Groq cap; null when nothing was shrunk. A link without that cap is
   * given this instead — a 429 from Groq must not hand Gemini the leftovers.
   */
  wholeSystemPrompt: string | null;
  /**
   * Everything Cat was legitimately shown this turn, for the groundedness check
   * on the way back out. Prompting alone is not a control — a weak model under
   * format pressure trades rules away, which is exactly how the sibling
   * assistant invented a contact's employer. The rules make the right answer
   * cheap; this makes the wrong one detectable.
   */
  grounding: {
    /** The rendered context — the corpus a claim about the user must trace to. */
    evidence: string[];
    /** Names of the user's own records, scoping the check to attribution. */
    subjects: string[];
  };
}

/**
 * Names of the user's own records, so the verifier can tell a claim ABOUT THEM
 * ("Elena works at X") from general economic explanation ("Lightning is fast").
 *
 * Best-effort and duck-typed: this reads across several context sub-objects
 * whose shapes evolve, and a missing name costs one unchecked sentence, whereas
 * a throw here would cost the whole turn.
 */
function collectSubjects(ctx: unknown): string[] {
  const names = new Set<string>();
  const visit = (value: unknown, depth: number) => {
    if (depth > 3 || value === null || typeof value !== 'object') {
      return;
    }
    if (Array.isArray(value)) {
      for (const v of value.slice(0, 100)) {
        visit(v, depth + 1);
      }
      return;
    }
    for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
      if (typeof v === 'string' && /^(title|name|display_name|username|full_name)$/.test(key)) {
        const trimmed = v.trim();
        if (trimmed.length > 2) {
          names.add(trimmed);
        }
      } else if (typeof v === 'object') {
        visit(v, depth + 1);
      }
    }
  };
  visit(ctx, 0);
  return [...names];
}

/**
 * The servers the person connected themselves, as the Cat is told of them:
 * which there are and the tools left switched on (the same section a bot
 * gets). The Cat could always propose `use_connection`, but was never told
 * which connections exist, so only the bots could use one. Best effort: a
 * turn is never lost over this list.
 */
async function ownConnectionsSection(userId: string): Promise<string | undefined> {
  try {
    const own = await listConnections(getAdminClient() as unknown as AnySupabaseClient, userId);
    return connectionsSection(own);
  } catch {
    return undefined;
  }
}

export async function prepareCatChat(
  supabase: AnySupabaseClient,
  userId: string,
  opts: CatChatPrepareOpts
): Promise<PreparedCatChat> {
  const { message, requestedConversationId, timeZone, ...hints } = opts;

  // Memory recall (an embedding round-trip + pgvector query) is INDEPENDENT
  // of the context fetch, so run all three concurrently — recall just has to
  // beat the (already parallel) context fetchers. Recall is best-effort: []
  // if memory is unavailable.
  const [userContext, memories, customInstructions, proactivity, zone, connections] =
    await Promise.all([
      fetchFullContextForCat(supabase, userId, hints),
      recallMemories(supabase, userId, message),
      getCustomInstructions(supabase, userId),
      // One indexed lookup on a row we are already reading for this user. It
      // rides the same Promise.all rather than adding a round-trip to the turn.
      proactivityEnabled(supabase, userId),
      // The same clock its hands write in: told the day in UTC, a person in
      // Zurich who saved no zone was a day behind from midnight on.
      handZone(supabase, userId, timeZone),
      ownConnectionsSection(userId),
    ]);
  userContext.memories = memories;
  const contextString = buildFullContextString(userContext);

  // Grounding rules ride between the brief and the examples.
  //
  // Placement is deliberate: AFTER the context (so "the context above" resolves)
  // and BEFORE the few-shot examples (so the examples are read as illustrations
  // of a constrained assistant rather than licence to match their confidence).
  //
  // Added only when there IS context. With nothing fetched there is nothing to
  // be grounded in, and a rule pointing at an empty block teaches a weak model
  // that the rules are decorative.
  //
  // Rule 5 explicitly protects general economic knowledge — Cat must still be
  // able to explain Lightning or Twint. The restriction is on inventing facts
  // about THIS user's people and entities, which is the failure that actually
  // costs trust. See @bitbaum/ai-kit/grounding (the packaged harness).
  const platformNavigation = buildPlatformNavigationContext(userContext.entities);
  const groundingRules = contextString
    ? `\n\n${buildAssistantRules({ subjectNoun: 'profile, entities, contacts and transactions' }).replaceAll(NO_BASIS, UNVERIFIED_ACCOUNT_DETAIL)}`
    : '';

  // Examples are appended as labeled text (not injected as fake conversation
  // turns) so weaker models can't mistake the example people for the real
  // user. The per-turn reply-language directive goes DEAD LAST: weak models
  // weight the prompt tail most, and burying the language rule mid-prompt
  // let them default to the browser locale's language.
  // History is resolved BEFORE the brief is built: whether this is the first
  // message of the conversation is an input to section selection (the
  // orientation sections fire on `first-message`), and it must be a fact read
  // from the conversation, not inferred from the wording.
  let conversationId: string | null = null;
  // Skip optional learning until the owned conversation's privacy is known.
  let ephemeral = true;
  let historyMessages: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  try {
    conversationId = await resolveConversationIdOrDefault(
      supabase,
      userId,
      requestedConversationId
    );
    [historyMessages, ephemeral] = await Promise.all([
      getMessagesForContext(supabase, userId, conversationId),
      isEphemeralConversation(supabase, userId, conversationId),
    ]);
  } catch {
    /* Non-fatal — continue without history */
  }

  const turnDescriptor = buildTurnDescriptor({
    message,
    historyLength: historyMessages.length,
    currentPath: hints.currentPath,
    currentEntity: hints.currentEntity,
  });

  const parts: CatPromptParts = {
    // The replies under every answer are chatkit's contract: the model
    // writes 2–4 of them, best first, in the same turn. In the base, not the
    // few-shot block, so a tight budget never drops the thing that makes the
    // chat usable with a thumb.
    base: `${todayLine(new Date(), zone)}\n\n${buildCatSystemPrompt({ actionsVia: opts.actionsVia, turnDescriptor, proactivity })}\n\n${RICH_ANSWERS_INSTRUCTION}\n\nCreative work: /studio turns a feeling into an instrumental sketch, lyrics, poetry, fiction, visual direction or a film treatment. Images use the person's own provider key. It does not yet generate vocal recordings or rendered films. Offer this link when relevant; never invent playable song URLs.\n\n${MISSING_EVIDENCE_GUIDANCE}\n\n${REPLIES_INSTRUCTION}${connections ? `\n\n${connections}` : ''}`,
    standingInstructions: buildStandingInstructionsBlock(customInstructions),
    userContext: contextString,
    groundingRules,
    platformNavigation,
    fewShot: getCatFewShotExamplesText(),
    languageDirective: buildReplyLanguageDirective(message),
    history: historyMessages,
    message,
  };
  const fitted = fitOrSendWhole(parts, opts.tokenBudget, !!opts.wholePromptIfItCannotFit);
  const systemPrompt = fitted.messages[0]?.content ?? '';

  return {
    systemPrompt,
    messages: fitted.messages,
    budget: fitted.report,
    wholeSystemPrompt: fitted.wholeSystemPrompt,
    conversationId,
    ephemeral,
    grounding: {
      // History counts as evidence: a name Cat established two turns ago is
      // fair to reuse, and treating it as novel would flag every follow-up.
      evidence: [platformNavigation, contextString, ...historyMessages.map(m => m.content)].filter(
        Boolean
      ),
      subjects: collectSubjects(userContext),
    },
  };
}
