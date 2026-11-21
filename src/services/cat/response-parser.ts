/**
 * Cat Response Parser
 *
 * Parses AI responses to extract embedded action blocks.
 * Actions are encoded as ```action JSON blocks in the response text.
 *
 * Created: 2026-02-09
 * Last Modified: 2026-02-19
 * Last Modified Summary: Added suggest_wallet action parsing
 */

import { extractReplies } from '@bitbaum/chatkit';
import {
  CAT_CREATABLE_ENTITY_TYPES,
  type SuggestedAction,
  type UpdateEntityAction,
  type PublishEntityAction,
  type SuggestedWalletAction,
  type ExecAction,
  type CatAction,
} from '@/types/cat';
import { WALLET_CATEGORIES } from '@/types/wallet';
import type { ToolCallEvent } from '@/services/cat/tool-use-types';

const VALID_WALLET_CATEGORIES = Object.keys(WALLET_CATEGORIES);
const VALID_BEHAVIOR_TYPES = ['general', 'recurring_budget', 'one_time_goal'];

interface ParsedResponse {
  /** The response text with action and quick_replies blocks removed */
  message: string;
  /** Any valid action blocks found in the response */
  actions: CatAction[];
  /** Tappable answer chips the user can tap to reply in one click. */
  quickReplies?: string[];
}

/**
 * Suggested replies ("quick replies") are chatkit's format now — the fence, the
 * parser and the streaming-safe hiding all live in `@bitbaum/chatkit`'s
 * `extractReplies`, the one place every product reads them from. This file
 * used to carry its own regex; two parsers for one fence is how they drift.
 * The Cat's limits stay its own: four chips, forty characters.
 */
export const CAT_REPLY_LIMITS = { max: 4, maxLength: 40 } as const;

/**
 * Parse action blocks from AI response.
 * Actions are embedded as ```action or ```exec_action JSON blocks in the response content.
 * Supports: create_entity, update_entity, publish_entity, suggest_wallet, exec_action.
 * Invalid blocks (bad JSON, unknown types, missing required fields) are silently skipped.
 */
export function parseActionsFromResponse(content: string): ParsedResponse {
  const actions: CatAction[] = [];

  // Match ```action ... ``` and ```exec_action ... ``` blocks
  const actionBlockRegex = /```(?:action|exec_action)\s*([\s\S]*?)```/g;
  let match;
  let cleanedMessage = content;

  while ((match = actionBlockRegex.exec(content)) !== null) {
    try {
      const actionJson = match[1].trim();
      const raw = JSON.parse(actionJson);
      const entityTypes = CAT_CREATABLE_ENTITY_TYPES as readonly string[];

      if (
        raw.type === 'create_entity' &&
        entityTypes.includes(raw.entityType) &&
        (raw.prefill?.title || raw.prefill?.name)
      ) {
        // Groups (and any future entities) use `name` as the primary label field.
        // Normalise name→title so the UI always has action.prefill.title to display.
        if (!raw.prefill.title && raw.prefill.name) {
          raw.prefill.title = raw.prefill.name;
        }
        actions.push(raw as SuggestedAction);
      } else if (
        raw.type === 'update_entity' &&
        entityTypes.includes(raw.entityType) &&
        raw.entityId &&
        raw.updates &&
        typeof raw.updates === 'object'
      ) {
        actions.push(raw as UpdateEntityAction);
      } else if (
        raw.type === 'publish_entity' &&
        entityTypes.includes(raw.entityType) &&
        raw.entityId
      ) {
        actions.push(raw as PublishEntityAction);
      } else if (raw.type === 'suggest_wallet' && raw.prefill?.label) {
        // Validate wallet-specific fields
        const wallet = raw as SuggestedWalletAction;
        if (wallet.prefill.category && !VALID_WALLET_CATEGORIES.includes(wallet.prefill.category)) {
          wallet.prefill.category = 'general';
        }
        if (
          wallet.prefill.behavior_type &&
          !VALID_BEHAVIOR_TYPES.includes(wallet.prefill.behavior_type)
        ) {
          wallet.prefill.behavior_type = 'general';
        }
        actions.push(wallet);
      } else if (
        raw.type === 'exec_action' &&
        typeof raw.actionId === 'string' &&
        raw.actionId.length > 0 &&
        raw.parameters &&
        typeof raw.parameters === 'object'
      ) {
        actions.push(raw as ExecAction);
      }
    } catch {
      // Invalid JSON, skip this block
    }

    // Remove the action block from the message
    cleanedMessage = cleanedMessage.replace(match[0], '').trim();
  }

  cleanedMessage = stripLeakedToolCall(cleanedMessage);

  // Quick replies are parsed + stripped after action blocks (the action regex
  // never matches `quick_replies`, so the block survives the loop above).
  const extracted = extractReplies(cleanedMessage, CAT_REPLY_LIMITS);
  const quickReplies = extracted.replies;
  cleanedMessage = extracted.text.trim();

  return {
    message: cleanedMessage,
    actions,
    quickReplies: quickReplies.length > 0 ? quickReplies : undefined,
  };
}

/** A tool call that made (or is waiting to make) the thing it was asked for. */
const DID_ITS_WORK = new Set<ToolCallEvent['status']>([
  'completed',
  'pending_confirmation',
  'unconfirmed',
]);

/**
 * The `create_entity` cards a tool in the same turn already took care of.
 * `create_project_for_person` (or `create_event`, `create_product`, …) makes
 * the thing itself; a card for the same kind beside it offers to make it a
 * SECOND time — and, for someone else's page, owned by the asker, which is
 * exactly the mistake the tool exists to avoid. Live 2026-11-20: a fallback
 * model asked to set up a friend's page proposed the claimable page AND wrote
 * a "Create Project" card under it.
 */
export function withoutCardsToolsDid(
  actions: CatAction[],
  toolCalls: readonly ToolCallEvent[]
): CatAction[] {
  const made = new Set(
    toolCalls
      .filter(call => DID_ITS_WORK.has(call.status))
      .map(call => /^create_([a-z]+)(?:_for_person)?$/.exec(call.name)?.[1])
      .filter((kind): kind is string => Boolean(kind))
  );
  if (made.size === 0) {
    return actions;
  }
  return actions.filter(a => !(a.type === 'create_entity' && made.has(a.entityType)));
}

/**
 * A weak model sometimes opens its reply with the tool call it meant to make,
 * unfenced and often unclosed — seen live 2026-09-10:
 *
 *   {
 *     "type": "suggest_offers",
 *     "parameters": {}
 *   С радостью помогу …
 *
 * It is a tool call, not prose; it never belongs on screen. Drop it when the
 * reply STARTS with a `{ "type": … }` object: everything up to the object's
 * closing brace or, if it never closes, up to the first line that reads as
 * text (does not start with `{`, `}`, `"` or whitespace).
 */
export function stripLeakedToolCall(content: string): string {
  // The XML form some models write instead of calling the tool, anywhere in
  // the reply and often unclosed at the end (dogfooded 2026-11-15:
  // "<tool_call> <function=web_search> <parameter=query> …").
  content = content
    .replace(/<tool_call>[\s\S]*?(<\/tool_call>|$)/gi, '')
    .replace(/<function=[a-z_]+>[\s\S]*?(<\/function>|$)/gi, '')
    .trim();
  const head = /^\s*\{\s*"type"\s*:\s*"[a-z_]+"/i;
  if (!head.test(content)) {
    return content;
  }
  const lines = content.split('\n');
  let depth = 0;
  let cut = lines.length;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (i > 0 && !/^\s*["{}\[\]]/.test(line) && line.trim() !== '') {
      // Prose resumed without the object ever closing.
      cut = i;
      break;
    }
    depth += (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length;
    if (i > 0 && depth <= 0) {
      cut = i + 1;
      break;
    }
  }
  return lines.slice(cut).join('\n').trim();
}
