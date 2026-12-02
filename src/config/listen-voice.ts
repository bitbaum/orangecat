/**
 * The voice that reads an answer aloud when someone presses Listen.
 *
 * Listen used only the browser's own voice, so it worked only where the
 * browser has one: with no voice installed (headless Chromium reports zero
 * voices and fails with `synthesis-failed`) the press did nothing and nothing
 * said why (owner, 2026-11-15). Dictation left the browser's speech APIs for
 * the same reason (/api/cat/transcribe). Now the words are spoken on the
 * server, by the same Groq account that transcribes dictation, and the
 * browser's voice is the fallback. Loki's studio voice is the same vendor, model and voice.
 */
export const LISTEN_VOICE = {
  /** The route the browser asks for audio. */
  route: '/api/voice/speak',
  /** Groq's text-to-speech model; English only (German stays on the browser voice). */
  model: 'canopylabs/orpheus-v1-english',
  voice: 'autumn',
  /** The vendor reads about 200 characters a request; longer text is cut. */
  maxChars: 200,
  /** One request's text, at most: a piece, with room to spare. */
  maxRequestChars: 600,
  /** After a refusal, the browser's voice reads for this long before asking again. */
  retryAfterMs: 120_000,
  /** Where an admin accepts Groq's voice terms once, the usual reason it refuses. */
  termsUrl: 'https://console.groq.com/playground?model=canopylabs/orpheus-v1-english',
} as const;
