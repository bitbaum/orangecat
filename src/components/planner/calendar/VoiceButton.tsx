'use client';

/**
 * The calendar's microphone: tap, say "dentist Monday at nine at Chur", tap
 * again. What was said is handed back as words; the calendar reads them and
 * adds the entry at once, with Undo. It sits in the calendar's own toolbar,
 * beside Add. It used to float bottom right, where on a wide screen it lay
 * exactly on the Cat's button (both pinned to that corner): two round
 * buttons in one place, and only the top one could be pressed.
 */

import { SpeakButton } from '@/components/ui/SpeakButton';
import { CALENDAR_COPY } from './copy';

export function VoiceButton({ onSpoken }: { onSpoken: (words: string) => void }) {
  return <SpeakButton copy={CALENDAR_COPY} onSpoken={onSpoken} />;
}
