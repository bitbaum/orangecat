/**
 * Text → WAV for Listen, through Groq's speech endpoint with the platform key
 * that already transcribes dictation. Server-only (the key). Every call takes
 * one from the key's daily allowance (vendor-spend-cap), like every other
 * platform Groq call.
 */
import { LISTEN_VOICE } from '@/config/listen-voice';
import { PROVIDER_BASE_URLS } from '@/config/ai-provider-runtime';
import { reservePlatformCall, VendorCapReached } from '@/services/ai/vendor-spend-cap';
import { classifyListenFailure, type ListenFailureReason } from './listen-failure';

const TIMEOUT_MS = 30_000;

export class ListenVoiceError extends Error {
  constructor(
    readonly reason: ListenFailureReason,
    /** The vendor's status and words, for the server log only. */
    readonly detail: string
  ) {
    super(`listen voice: ${reason} (${detail})`);
    this.name = 'ListenVoiceError';
  }
}

export function listenVoiceConfigured(env: Record<string, string | undefined> = process.env) {
  return Boolean(env.GROQ_API_KEY?.trim());
}

export async function synthesizeListen(text: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  const key = process.env.GROQ_API_KEY?.trim();
  if (!key) {
    throw new ListenVoiceError('no-key', 'GROQ_API_KEY not set');
  }
  try {
    await reservePlatformCall(key);
  } catch (err) {
    if (err instanceof VendorCapReached) {
      throw new ListenVoiceError('limit', err.message);
    }
    throw err;
  }
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const res = await fetch(`${PROVIDER_BASE_URLS.groq}/audio/speech`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: LISTEN_VOICE.model,
      voice: LISTEN_VOICE.voice,
      input: text,
      response_format: 'wav',
    }),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  }).catch((err: unknown) => {
    throw new ListenVoiceError(
      'vendor-down',
      `no answer: ${err instanceof Error ? err.message : String(err)}`
    );
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new ListenVoiceError(
      classifyListenFailure(res.status, body),
      `${res.status} ${body.slice(0, 300)}`
    );
  }
  return res.arrayBuffer();
}
