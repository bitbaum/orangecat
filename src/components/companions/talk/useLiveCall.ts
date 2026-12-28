'use client';

import { useEffect, useMemo, useState } from 'react';
import type { LiveCallOffer } from '@/services/voice/live-call-key';
import { liveCallConnect, liveCallNote, readLiveCallOffer } from './live-call';

/**
 * The live call a bot's chat offers, for chatkit's `talk.live`: null while
 * unknown and where there is none (the Talk button then opens the
 * turn-taking voice). Asked once per chat; `assistantId` is null for a bot
 * that is not the person's own.
 */
export function useLiveCall(assistantId: string | null) {
  const [offer, setOffer] = useState<LiveCallOffer | null>(null);
  useEffect(() => {
    setOffer(null);
    if (!assistantId) {
      return;
    }
    let live = true;
    void readLiveCallOffer().then(read => live && setOffer(read));
    return () => {
      live = false;
    };
  }, [assistantId]);

  return useMemo(
    () =>
      assistantId && offer?.available
        ? { connect: liveCallConnect(assistantId), note: liveCallNote(offer) }
        : null,
    [assistantId, offer]
  );
}
