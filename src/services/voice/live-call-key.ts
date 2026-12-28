/**
 * Whose key a live call runs on.
 *
 * A live call (chatkit's LiveVoice) hands the sound to a speech model at a
 * provider, and the provider bills it by the minute. Nothing of that is paid
 * from the shared pool: a call runs on the person's OWN key at xAI or OpenAI,
 * the two providers that speak the protocol, and without one the Talk button
 * opens the turn-taking voice as before, which costs next to nothing.
 *
 * A plan that includes calls would be a second answer of this file (the
 * platform's key, the minutes counted against the plan); there is none yet,
 * and the price of such a plan is the owner's decision.
 *
 * This file only LOOKS a key up. A page load reads it (is there a call to
 * offer?), and no GET may be able to reach a model. The call itself is opened
 * in live-call.ts, by a person's press alone.
 */
import { LIVE_VOICE_PROVIDERS, type LiveVoiceProvider } from '@bitbaum/chatkit';
import { PROVIDER_BASE_URLS } from '@/config/ai-provider-runtime';
import type { OwnKey } from '@/services/ai/own-key';

export interface LiveCallKey {
  provider: LiveVoiceProvider;
  key: string;
  baseUrl: string;
}

const BASE: Record<LiveVoiceProvider, string> = {
  xai: PROVIDER_BASE_URLS.xai,
  openai: PROVIDER_BASE_URLS.openai,
};

/** The provider's name as a person knows it. */
export const LIVE_CALL_PROVIDER_NAMES: Record<LiveVoiceProvider, string> = {
  xai: 'xAI',
  openai: 'OpenAI',
};

function isLiveProvider(provider: string): provider is LiveVoiceProvider {
  return provider === 'xai' || provider === 'openai';
}

/**
 * Pure: the first of the person's keys, in the order they saved them, that
 * can hold a call. A key that stays on Loki cannot: there is no secret here
 * to trade for a call.
 */
export function pickLiveCallKey(keys: ReadonlyArray<OwnKey>): LiveCallKey | null {
  for (const k of keys) {
    if (k.key && !k.lokiActorId && isLiveProvider(k.provider)) {
      return { provider: k.provider, key: k.key, baseUrl: BASE[k.provider] };
    }
  }
  return null;
}

/** What a page may know about the call on offer. Never the key. */
export interface LiveCallOffer {
  available: boolean;
  provider: LiveVoiceProvider | null;
  /** The provider's name, for the line under the call. */
  providerName: string | null;
  /** US cents a minute where the provider has one price; null where it bills by use. */
  centsPerMinute: number | null;
}

export function liveCallOffer(key: LiveCallKey | null): LiveCallOffer {
  if (!key) {
    return { available: false, provider: null, providerName: null, centsPerMinute: null };
  }
  return {
    available: true,
    provider: key.provider,
    providerName: LIVE_CALL_PROVIDER_NAMES[key.provider],
    centsPerMinute: LIVE_VOICE_PROVIDERS[key.provider].centsPerMinute,
  };
}
