'use client';

import { useEffect, useState } from 'react';
import { COMPANION_COPY } from '@/config/companions';
import { ROUTES } from '@/config/routes';
import type { LiveCallOffer } from '@/services/voice/live-call-key';
import { DetailRow } from './TalkDetailsSheet';
import { liveCallNote, readLiveCallOffer } from './live-call';

/**
 * On a bot's own page: what a live call runs on and costs, or the way to
 * one. Nothing while that is not known, so the row never says the wrong thing.
 */
export function LiveCallRow() {
  const copy = COMPANION_COPY.talk.live;
  const [offer, setOffer] = useState<LiveCallOffer | null>(null);
  useEffect(() => {
    let live = true;
    void readLiveCallOffer().then(read => live && setOffer(read));
    return () => {
      live = false;
    };
  }, []);
  if (!offer) {
    return null;
  }
  return (
    <DetailRow href={ROUTES.SETTINGS_AI}>
      <span className="flex flex-col py-2">
        <span>{offer.available ? copy.rowOn : copy.rowOff}</span>
        <span className="text-sm text-fg-secondary">
          {offer.available ? liveCallNote(offer) : copy.rowOffHint}
        </span>
      </span>
    </DetailRow>
  );
}
