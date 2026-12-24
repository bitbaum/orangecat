'use client';

/**
 * A microphone on its own: tap, speak, tap again, and what was said is handed
 * back as words. For a place that is not one text box, where the box's own
 * microphone (Textarea) cannot be: the calendar, the visual article editor.
 */

import { Loader2, Mic, Square } from 'lucide-react';
import { toast } from 'sonner';
import { API_ROUTES } from '@/config/api-routes';
import { useDictation } from '@/hooks/useDictation';

/** What the button says, in the words of the screen it is on. */
export interface SpeakCopy {
  speak: string;
  listening: string;
  transcribing: string;
  notHeard: string;
  micBlocked: string;
}

export function SpeakButton({
  copy,
  disabled,
  onSpoken,
}: {
  copy: SpeakCopy;
  disabled?: boolean;
  onSpoken: (words: string) => void;
}) {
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
          ? copy.micBlocked
          : error === 'no_speech'
            ? copy.notHeard
            : (extra.detail ?? copy.notHeard);
      toast.error(message, extra.retry ? { action: { label: 'Retry', onClick: extra.retry } } : {});
    },
  });

  if (!d.supported) {
    return null;
  }
  const busy = d.isTranscribing;
  const status = d.isRecording ? copy.listening : busy ? copy.transcribing : null;

  return (
    <>
      <button
        type="button"
        aria-label={d.isRecording ? copy.listening : copy.speak}
        title={copy.speak}
        aria-pressed={d.isRecording}
        disabled={disabled || busy}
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
