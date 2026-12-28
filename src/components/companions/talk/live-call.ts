/**
 * A live call with a person's own bot, from the browser's side: is there one
 * to offer, how it is opened, and the sentence for each way it is not.
 *
 * The call itself is chatkit's (`LiveVoice`, opened by the chat's Talk
 * button). It runs on the person's own xAI or OpenAI key, billed to them by
 * the provider; without one the Talk button opens the turn-taking voice as
 * before. The server side is services/voice/live-call.ts.
 */
import type { LiveVoiceTicket } from '@bitbaum/chatkit';
import { LiveVoiceUnavailable } from '@bitbaum/chatkit/react';
import { API_ROUTES } from '@/config/api-routes';
import { COMPANION_COPY } from '@/config/companions';
import type { LiveCallOffer } from '@/services/voice/live-call-key';
import type { LiveCallRefusal } from '@/services/voice/live-call';

interface Envelope<T> {
  success?: boolean;
  data?: T;
  error?: { code?: string; message?: string; details?: { reason?: string; provider?: string } };
}

/** Is there a call to offer this person? Null when that could not be read. */
export async function readLiveCallOffer(
  fetcher: typeof fetch = fetch
): Promise<LiveCallOffer | null> {
  try {
    const res = await fetcher(API_ROUTES.VOICE.LIVE);
    const json = (await res.json().catch(() => ({}))) as Envelope<LiveCallOffer>;
    return res.ok && json.data ? json.data : null;
  } catch {
    return null;
  }
}

/** The line under a call: whose key pays, and about how much. */
export function liveCallNote(offer: LiveCallOffer): string {
  const copy = COMPANION_COPY.talk.live;
  const provider = offer.providerName ?? '';
  return offer.centsPerMinute === null
    ? copy.noteByUse(provider)
    : copy.notePerMinute(provider, offer.centsPerMinute);
}

/** Why there is no call, in the person's words. */
export function liveCallRefusal(reason: string | undefined, provider: string | undefined): string {
  const copy = COMPANION_COPY.talk.live;
  const name = provider || copy.theProvider;
  switch (reason as LiveCallRefusal | undefined) {
    case 'no-key':
      return copy.noKey;
    case 'key':
      return copy.keyRefused(name);
    case 'funds':
      return copy.noFunds(name);
    case 'not-yours':
      return copy.notYours;
    default:
      return copy.failed;
  }
}

/**
 * chatkit's `connect`: ask the server for a ticket. Every refusal is thrown
 * as `LiveVoiceUnavailable` with its own sentence, which the call's screen
 * shows as it is.
 */
export function liveCallConnect(
  assistantId: string,
  fetcher: typeof fetch = fetch
): (signal: AbortSignal) => Promise<LiveVoiceTicket> {
  return async signal => {
    let res: Response;
    try {
      res = await fetcher(API_ROUTES.AI_ASSISTANTS.LIVE_CALL(assistantId), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          typeof navigator !== 'undefined' && navigator.language
            ? { language: navigator.language }
            : {}
        ),
        signal,
      });
    } catch {
      throw new LiveVoiceUnavailable(COMPANION_COPY.talk.live.failed);
    }
    const json = (await res.json().catch(() => ({}))) as Envelope<{ ticket?: LiveVoiceTicket }>;
    if (res.ok && json.data?.ticket) {
      return json.data.ticket;
    }
    throw new LiveVoiceUnavailable(
      liveCallRefusal(json.error?.details?.reason, json.error?.details?.provider)
    );
  };
}
