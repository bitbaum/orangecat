'use client';

/**
 * The calendar's microphone: tap, say "dentist Monday at nine at Chur", tap
 * again. What was said is handed back as words; the calendar reads them and
 * adds the entry at once, with Undo. It sits in the calendar's own toolbar,
 * beside Add. It used to float bottom right, where on a wide screen it lay
 * exactly on the Cat's button (both pinned to that corner): two round
 * buttons in one place, and only the top one could be pressed.
 */

import { Loader2, Mic, Square } from 'lucide-react';
import { toast } from 'sonner';
import { API_ROUTES } from '@/config/api-routes';
import { useDictation } from '@/hooks/useDictation';
import { CALENDAR_COPY } from './copy';

export function VoiceButton({ onSpoken }: { onSpoken: (words: string) => void }) {
  const d = useDictation({
    endpoint: API_ROUTES.CAT.TRANSCRIBE,
    onTranscript: text => {
      if (text.trim()) {
        onSpoken(text.trim());
      }
    },
    onError: (error, extra) => {
      const message =
        error === 'permission_denied' || error === 'no_microphone'
          ? CALENDAR_COPY.micBlocked
          : error === 'no_speech'
            ? CALENDAR_COPY.notHeard
            : (extra.detail ?? CALENDAR_COPY.notHeard);
      toast.error(message, extra.retry ? { action: { label: 'Retry', onClick: extra.retry } } : {});
    },
  });

  if (!d.supported) {
    return null;
  }
  const busy = d.isTranscribing;
  const status = d.isRecording ? CALENDAR_COPY.listening : busy ? CALENDAR_COPY.transcribing : null;

  return (
    <>
      <button
        type="button"
        aria-label={d.isRecording ? CALENDAR_COPY.listening : CALENDAR_COPY.speak}
        title={CALENDAR_COPY.speak}
        aria-pressed={d.isRecording}
        disabled={busy}
        onClick={() => d.toggle()}
        className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border ${
          d.isRecording
            ? 'border-transparent bg-status-negative text-fg-inverted'
            : 'border-default text-fg-primary hover:bg-surface-raised'
        }`}
      >
        {d.isRecording && (
          <span
            className="absolute inset-0 animate-ping rounded-full bg-status-negative opacity-30"
            aria-hidden="true"
          />
        )}
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : d.isRecording ? (
          <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
        ) : (
          <Mic className="h-4 w-4" aria-hidden="true" />
        )}
      </button>
      {/* Said out loud for a screen reader, and shown at the top where no
          corner button can cover it. */}
      {status && (
        <span
          role="status"
          className="pointer-events-none fixed left-1/2 top-20 z-40 -translate-x-1/2 rounded-full bg-surface-overlay px-4 py-2 text-sm text-fg-primary shadow-lg"
        >
          {status}
        </span>
      )}
    </>
  );
}
