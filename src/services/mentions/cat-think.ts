/**
 * The Cat thinks on the asker's account.
 *
 * In Messages the Cat used the shared free chain only, whoever asked: a
 * person who had saved their own key (any of the providers Settings → AI
 * takes) still had the Cat answered by the free pool, and the free pool was
 * not counted against anybody's allowance. Now it is the bots' rule
 * (services/companions/answer.ts): the asker's own key first, in their saved
 * order; otherwise their daily free allowance, counted once the answer
 * exists. Model-agnostic: which model answers is whatever key the person has.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { CAT_DISPLAY_NAME } from '@/config/cat-identity';
import { createApiKeyService } from '@/services/ai/api-key-service';
import { readOwnKey } from '@/services/ai/own-key';
import { generateReply } from '@/services/ai/sendMessage-internals';
import type { AssistantRecord } from '@/services/ai/sendMessage-types';
import type { ChatImage } from '@/services/cat/chat-images';
import { sharedLokiOwnKeys } from '@/services/loki/shared-keys';

/** Room for a chat answer, not an essay: the prompt asks for two or three sentences. */
const CAT_MESSAGES_MAX_TOKENS = 700;

export const CAT_LIMIT_REPLY =
  'You have used today’s free AI allowance, so I cannot answer until tomorrow. Add your own key in Settings → AI and I answer on it, without a limit.';

/** The Cat as the record a bot turn is given; nothing about it is stored. */
export function catRecord(catId: string): AssistantRecord {
  return {
    id: 'cat',
    title: CAT_DISPLAY_NAME,
    system_prompt: null,
    welcome_message: null,
    pricing_model: 'free',
    price_per_message: null,
    price_per_1k_tokens: null,
    user_id: catId,
    model_preference: null,
    allowed_models: null,
    min_model_tier: null,
    temperature: 0.6,
    max_tokens_per_response: CAT_MESSAGES_MAX_TOKENS,
    free_messages_per_day: null,
  };
}

/** `{"reply": "…"}` from a model that answered in the old shape anyway. */
export function plainReply(raw: string): string {
  const text = raw.trim();
  if (text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text) as { reply?: unknown };
      if (typeof parsed.reply === 'string') {
        return parsed.reply.trim();
      }
    } catch {
      // Not JSON after all: it is the answer.
    }
  }
  return text;
}

export async function catThinks(
  admin: SupabaseClient,
  params: {
    requesterId: string;
    catId: string;
    systemPrompt: string;
    prompt: string;
    images?: ChatImage[];
  }
): Promise<{ reply: string } | { refusal: string }> {
  const { requesterId } = params;
  const keys = createApiKeyService(admin);
  const { hasByok, userKey, directKey } = await readOwnKey(keys, requesterId, () =>
    sharedLokiOwnKeys(admin, requesterId)
  );
  if (!hasByok) {
    const usage = await keys.checkPlatformUsage(requesterId);
    if (!usage.can_use_platform) {
      return { refusal: CAT_LIMIT_REPLY };
    }
  }
  const result = await generateReply({
    hasByok,
    userKey,
    directKey,
    requestedModel: undefined,
    assistant: catRecord(params.catId),
    systemPrompt: params.systemPrompt,
    history: [],
    content: params.prompt,
    images: params.images && params.images.length > 0 ? params.images : undefined,
  });
  if ('error' in result) {
    const error = result.error;
    return { refusal: 'message' in error && error.message ? error.message : '' };
  }
  if (!hasByok) {
    await keys.incrementPlatformUsage(requesterId, 1, result.response.totalTokens);
  }
  return { reply: plainReply(result.response.content) };
}
