/**
 * The voice behind every Listen button (chatkit's `Speaker`): the server
 * voice, with the browser's own as the fallback.
 *
 * The audio context is made on the first press, inside the tap, or a phone
 * keeps it muted; chatkit calls `speak` from the button itself. Pieces are
 * fetched one ahead of the one playing. Any refusal hands the rest of the
 * text to the browser's voice and stops asking the server for a while, so a
 * server without a key costs one hiccup and not a silence. German text goes
 * straight to the browser's voice: the server voice speaks English only.
 *
 * Client-only (audio APIs), no React.
 */
import { createSynthSpeaker, guessSpeechLang, type Speaker } from '@bitbaum/chatkit';
import { LISTEN_VOICE } from '@/config/listen-voice';
import { splitForSpeech } from './speech-pieces';

const silent: Speaker = { speak: () => Promise.resolve(), cancel: () => {} };

export function createListenSpeaker(opts: { fetchImpl?: typeof fetch } = {}): Speaker {
  const doFetch = opts.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  let synth: Speaker | null = null;
  let ctx: AudioContext | null = null;
  let token = 0;
  let source: AudioBufferSourceNode | null = null;
  let abort: AbortController | null = null;
  let brokenUntil = 0;

  const fallback = (): Speaker => (synth ??= createSynthSpeaker() ?? silent);

  const audio = (): AudioContext | null => {
    if (!ctx) {
      const Ctor =
        typeof window === 'undefined'
          ? undefined
          : (window.AudioContext ??
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
      if (!Ctor) {
        return null;
      }
      ctx = new Ctor();
    }
    // A context left suspended by the browser starts again on this press.
    void ctx.resume().catch(() => {});
    return ctx;
  };

  const fetchPiece = async (
    context: AudioContext,
    text: string,
    signal: AbortSignal
  ): Promise<AudioBuffer> => {
    const res = await doFetch(LISTEN_VOICE.route, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal,
    });
    if (!res.ok) {
      throw new Error(`listen voice refused: ${res.status}`);
    }
    return context.decodeAudioData(await res.arrayBuffer());
  };

  const play = (context: AudioContext, buffer: AudioBuffer, my: number) =>
    new Promise<void>(resolve => {
      if (my !== token) {
        return resolve();
      }
      const s = context.createBufferSource();
      s.buffer = buffer;
      s.connect(context.destination);
      s.onended = () => {
        if (source === s) {
          source = null;
        }
        resolve();
      };
      source = s;
      s.start();
    });

  return {
    async speak(text) {
      const my = ++token;
      const context =
        Date.now() < brokenUntil || guessSpeechLang(text, 'en') !== 'en' ? null : audio();
      if (!context) {
        return fallback().speak(text);
      }
      const pieces = splitForSpeech(text, LISTEN_VOICE.maxChars);
      abort = new AbortController();
      const { signal } = abort;
      let next: Promise<AudioBuffer> | null = pieces.length
        ? fetchPiece(context, pieces[0], signal)
        : null;
      for (let i = 0; i < pieces.length; i++) {
        if (my !== token) {
          return;
        }
        let buffer: AudioBuffer;
        try {
          buffer = await (next as Promise<AudioBuffer>);
        } catch {
          if (my !== token) {
            return;
          }
          brokenUntil = Date.now() + LISTEN_VOICE.retryAfterMs;
          return fallback().speak(pieces.slice(i).join(' '));
        }
        next = i + 1 < pieces.length ? fetchPiece(context, pieces[i + 1], signal) : null;
        next?.catch(() => {});
        await play(context, buffer, my);
      }
    },
    cancel() {
      token++;
      abort?.abort();
      abort = null;
      try {
        source?.stop();
      } catch {
        // already ended
      }
      source = null;
      synth?.cancel();
    },
  };
}
