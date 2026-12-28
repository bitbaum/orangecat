/**
 * Opening a live call with a person's own bot, on the person's own key.
 *
 * The browser gets a ticket (chatkit's `createLiveVoiceTicket`): a token that
 * opens one call at the provider and is dead two minutes later, and the
 * session the call starts with. The key itself goes to the provider and
 * nowhere else. The provider bills the person for the call; nothing is
 * counted or charged here.
 *
 * The voice has the bot's instructions, what it remembers of this person and
 * the owner's rules (so it knows the day and the zone). It does not have the
 * bot's hands: what a bot does with the calendar, the mail or a connection,
 * it does in a typed or turn-taking chat, where each step is shown and can
 * be refused.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  LiveVoiceTicketError,
  createLiveVoiceTicket,
  pickLiveVoiceModel,
  type LiveVoiceTicket,
} from '@bitbaum/chatkit';
import { createApiKeyService } from '@/services/ai/api-key-service';
import { fetchAssistant } from '@/services/ai/sendMessage-internals';
import { listCompanionMemories } from '@/services/companions/memory';
import { getBotSettings, rulesSection } from '@/services/companions/rules';
import { buildCompanionSystemPrompt } from '@/services/companions/system-prompt';
import { handZone } from '@/services/planner/zone';
import { logger } from '@/utils/logger';
import {
  liveCallOffer,
  pickLiveCallKey,
  type LiveCallKey,
  type LiveCallOffer,
} from './live-call-key';

/** Why there is no call. Each has its own sentence on the screen. */
export type LiveCallRefusal =
  /** The bot does not exist, or cannot be read by this person. */
  | 'not-found'
  /** Somebody else's bot: a call would run on the caller's key with another person's instructions. */
  | 'not-yours'
  /** No xAI or OpenAI key saved here. */
  | 'no-key'
  /** The provider does not take the key. */
  | 'key'
  /** The key is fine and the account has no credit or quota left. */
  | 'funds'
  /** The provider did not answer, or said no for another reason. */
  | 'failed';

export type LiveCall =
  | { ticket: LiveVoiceTicket; offer: LiveCallOffer }
  | { refused: LiveCallRefusal; offer: LiveCallOffer };

/** The newest things remembered go with the call; the rest stays in the typed chat. */
const CALL_MEMORIES = 20;
const MODELS_TIMEOUT_MS = 4_000;

/**
 * The speech model, from the provider's own list for this key. Reading the
 * list calls no model and costs nothing. Any failure leaves the choice to
 * the package's default: a call is not refused over a list.
 */
export async function liveCallModel(
  key: LiveCallKey,
  fetcher: typeof fetch = fetch
): Promise<string | undefined> {
  try {
    const res = await fetcher(`${key.baseUrl}/models`, {
      headers: { Authorization: `Bearer ${key.key}` },
      signal: AbortSignal.timeout(MODELS_TIMEOUT_MS),
    });
    if (!res.ok) {
      return undefined;
    }
    const body = (await res.json()) as { data?: { id?: unknown }[] };
    const ids = Array.isArray(body.data) ? body.data.map(m => m?.id) : [];
    return pickLiveVoiceModel(key.provider, ids) ?? undefined;
  } catch {
    return undefined;
  }
}

export async function openLiveCall(
  supabase: SupabaseClient,
  userId: string,
  assistantId: string,
  options: { language?: string; fetcher?: typeof fetch } = {}
): Promise<LiveCall> {
  const fetcher = options.fetcher ?? fetch;
  const found = await fetchAssistant(supabase, assistantId);
  if ('error' in found) {
    return { refused: 'not-found', offer: liveCallOffer(null) };
  }
  const assistant = found.assistant;
  const key = pickLiveCallKey(await createApiKeyService(supabase).listDecryptedKeysOrdered(userId));
  const offer = liveCallOffer(key);
  if (assistant.user_id !== userId) {
    return { refused: 'not-yours', offer };
  }
  if (!key) {
    return { refused: 'no-key', offer };
  }

  const [memories, settings, model] = await Promise.all([
    listCompanionMemories(supabase, { assistantId, userId }),
    getBotSettings(supabase, userId),
    liveCallModel(key, fetcher),
  ]);
  const zone = settings ? (settings.timeZone ?? (await handZone(supabase, userId))) : undefined;
  const instructions =
    buildCompanionSystemPrompt({
      definition: assistant.system_prompt,
      memories: memories.slice(0, CALL_MEMORIES).map(m => m.content),
      rules: settings && zone ? rulesSection({ ...settings, timeZone: zone }) : undefined,
    }) ?? `You are ${assistant.title}.`;

  try {
    const ticket = await createLiveVoiceTicket({
      provider: key.provider,
      apiKey: key.key,
      baseUrl: key.baseUrl,
      model,
      instructions,
      language: options.language,
      fetch: fetcher,
    });
    return { ticket, offer };
  } catch (error) {
    const problem = error instanceof LiveVoiceTicketError ? error.problem : 'refused';
    // The reason and the provider's status; never the key, which the error does not hold.
    logger.warn(
      'live call refused',
      {
        provider: key.provider,
        problem,
        status: error instanceof LiveVoiceTicketError ? error.status : null,
      },
      'LiveCall'
    );
    return {
      refused: problem === 'key' ? 'key' : problem === 'funds' ? 'funds' : 'failed',
      offer,
    };
  }
}
