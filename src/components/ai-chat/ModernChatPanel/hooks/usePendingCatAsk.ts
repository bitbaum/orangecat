'use client';

/**
 * Send words left for the Cat by the page before (lib/chat/cat-send-event,
 * askCatOnOpen) once the chat is ready: the same send path as typing.
 * `sender` returns the send function once the chat is mounted, else null.
 */

import { useEffect, useRef } from 'react';
import { takePendingCatAsk } from '@/lib/chat/cat-send-event';

export function usePendingCatAsk(sender: () => ((text: string) => void) | null): void {
  const senderRef = useRef(sender);
  senderRef.current = sender;
  useEffect(() => {
    const text = takePendingCatAsk();
    if (!text) {
      return;
    }
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      const send = senderRef.current();
      if (send) {
        clearInterval(timer);
        send(text);
      } else if (tries > 40) {
        clearInterval(timer);
      }
    }, 250);
    return () => clearInterval(timer);
  }, []);
}
