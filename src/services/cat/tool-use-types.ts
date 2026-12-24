/**
 * Types for the Cat tool-use pipeline. Extracted verbatim from tool-use.ts (SoC)
 * and re-exported from it so the public surface is unchanged.
 */

import type { OpenRouterMessage } from '@/services/ai/openrouter';
import type { ToolRoutingStep } from './tool-routing-fallback';
import type { EntityType } from '@/config/entity-registry';

/** Standard chat message (system/user/assistant) */
export type { OpenRouterMessage as ChatMessage };

/** Messages that Groq can return/accept when tool-use is active */
export interface ToolCallAssistantMessage {
  role: 'assistant';
  content: string | null;
  tool_calls: Array<{ id: string; type: string; function: { name: string; arguments: string } }>;
}

export interface ToolResultMessage {
  role: 'tool';
  tool_call_id: string;
  content: string;
}

/** Full union of message types that may appear in a Groq tool-augmented conversation */
export type ToolAugmentedMessage = OpenRouterMessage | ToolCallAssistantMessage | ToolResultMessage;

/**
 * A reference to one entity surfaced by a tool call. Carries enough for the UI
 * to render a clickable link (url + type) without re-fetching.
 */
export interface ToolCallResultRef {
  url: string;
  type: string;
  title: string;
  /**
   * The citation handle this source was given for the turn ("F1"), when it has
   * one. Carried explicitly rather than inferred client-side from the order of
   * results: the turn de-duplicates repeated urls while handles do not, so an
   * order-based guess links the wrong source — the exact failure the citation
   * machinery exists to prevent.
   */
  handle?: string;
}

/**
 * Lifecycle event for a single tool invocation. Emitted by maybeEnrichWithSearchResults
 * via the onToolCall callback. The chat route relays these to the client over SSE.
 */
export type ToolCallEvent =
  | {
      id: string;
      name: string;
      status: 'running';
      args?: Record<string, unknown>;
    }
  | {
      id: string;
      name: string;
      status: 'completed';
      resultCount: number;
      results: ToolCallResultRef[];
    }
  | {
      id: string;
      name: string;
      status: 'no_results';
    }
  | {
      id: string;
      name: string;
      status: 'failed';
      error?: string;
    }
  | {
      /** A timed-out call may still finish after the response; its outcome is unknown. */
      id: string;
      name: string;
      status: 'unconfirmed';
    }
  | {
      /**
       * An action that now waits on the confirmation card — not done, not
       * failed. `pendingActionId` is the row the card will confirm, and it is
       * the ONLY thing joining this chip to that card: the chip's own `id` is
       * the provider's tool-call id, which the confirm route has never heard
       * of. Without it the chip could only be matched by action NAME plus
       * recency, which is ambiguous the moment two of the same action are
       * waiting — so it said "needs your confirmation" forever, including
       * after the user had confirmed it.
       */
      id: string;
      name: string;
      status: 'pending_confirmation';
      pendingActionId?: string;
    }
  | {
      /**
       * The user was asked and said no. NOT a failure: nothing broke and
       * nothing is worth retrying. `pending_confirmation` exists because
       * sending a waiting action as 'failed' made the chat read "Action
       * failed" above a card waiting for a tap; collapsing a DECLINE into
       * 'failed' is the same mistake one step later.
       */
      id: string;
      name: string;
      status: 'declined';
    };

export type OnToolCall = (event: ToolCallEvent) => void;

/**
 * Structured draft of an entity form, produced when the Cat calls
 * prefill_entity_form. Surfaces in the UI as a PrefilledFormCard with [Open
 * in form] / [Create] affordances instead of being narrated as prose.
 */
export interface PrefillProposal {
  entityType: EntityType;
  /** Free-text description the user gave, echoed back so the user can see what was drafted from. */
  sourceDescription: string;
  /** Field values keyed by the entity config's field names. */
  data: Record<string, unknown>;
  /** Per-field confidence 0–1 from the prefill service. */
  confidence: Record<string, number>;
  /**
   * The chat photo this draft was made from: its PRIVATE storage path and the
   * form field it belongs in. Published (made public) only when the user acts
   * on the draft — see /api/cat/attachments/publish.
   */
  photo?: { ref: string; field: string };
}

export type OnPrefillProposal = (proposal: PrefillProposal) => void;

/** Raw tool call as returned by the provider's function-calling API. */
export type RawToolCall = {
  id: string;
  type: string;
  function: { name: string; arguments: string };
};

/** Configuration for the existing model/tool routing loop. */
export interface ToolUseOptions {
  timeoutMs?: number;
  toolFallbacks?: ToolRoutingStep[];
  actorId?: string | null;
  /** The zone the person's browser sent, for an action that names a time. */
  zone?: string | null;
  ephemeral?: boolean;
  /**
   * Where to POST the tool loop, and with what, for the ACTIVE model.
   * Supplied by the provider resolver, which is the only place a BYOK key
   * exists in the raw — `aiService` bakes it in and exposes nothing, and
   * `AiService.chatCompletion` drops `tool_calls`, so the loop cannot go
   * through that abstraction either.
   *
   * When absent, NO tools are sent. There is deliberately no env fallback:
   * a guessed endpoint sends a user.s model id to the wrong vendor.
   */
  toolEndpoint?: string | null;
  toolKey?: string | null;
  /** The page the person opened Cat on; handlers still check ownership. */
  currentEntity?: { type: string; ref: string };
  /**
   * Receives the evidence blocks for everything Cat actually read from the
   * web this turn, so the caller's grounding check can verify the reply
   * against them.
   *
   * Evidence is returned only for completed exchanges that reach the model,
   * including partial progress preserved when a later step is interrupted.
   */
  onWebEvidence?: (evidence: string[]) => void;
}
