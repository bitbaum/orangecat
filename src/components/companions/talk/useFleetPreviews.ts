'use client';

/**
 * What each of the fleet's bots said last, for its row in the list.
 *
 * Their chats are kept in this browser (fleet-chat.ts), so the list reads
 * them here: once for every bot when the list loads, and again from an open
 * chat as it goes on. Before this, only an open chat told the list, and a bot
 * you had talked to said "Say hello" until you opened it again (seen live,
 * 2026-12-28).
 */

import { useCallback, useEffect, useState } from 'react';
import { fleetConversationStore, lastFleetLine } from './fleet-chat';

export type FleetPreviews = Record<string, string | null>;

export function useFleetPreviews(
  slugs: readonly string[]
): [FleetPreviews, (slug: string, preview: string | null) => void] {
  const [previews, setPreviews] = useState<FleetPreviews>({});
  const all = slugs.join(' ');

  useEffect(() => {
    let live = true;
    for (const slug of all ? all.split(' ') : []) {
      lastFleetLine(fleetConversationStore(slug))
        .then(line => {
          if (live && line) {
            // An open chat may have told the list something newer already.
            setPreviews(p => (p[slug] === undefined ? { ...p, [slug]: line } : p));
          }
        })
        .catch(() => undefined);
    }
    return () => {
      live = false;
    };
  }, [all]);

  const onPreview = useCallback(
    (slug: string, preview: string | null) =>
      setPreviews(p => (p[slug] === preview ? p : { ...p, [slug]: preview })),
    []
  );
  return [previews, onPreview];
}
