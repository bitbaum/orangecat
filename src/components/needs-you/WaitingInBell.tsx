'use client';

/**
 * The bell's first row while money or a buyer waits for an answer: how many
 * things, and the way to the list on Home. The bell's number counts them
 * until they are settled, so the panel has to say what the number is.
 * Renders nothing when nothing waits.
 */

import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import Link from '@/components/ui/Link';
import { API_ROUTES } from '@/config/api-routes';
import { NEEDS_YOU_COPY } from '@/config/needs-you';
import { ROUTES } from '@/config/routes';

export function WaitingInBell({ onOpen }: { onOpen: () => void }) {
  const [waiting, setWaiting] = useState(0);

  useEffect(() => {
    let live = true;
    const read = async () => {
      try {
        const res = await fetch(API_ROUTES.NOTIFICATIONS.UNREAD);
        const body = res.ok ? await res.json() : null;
        const n = Number(body?.data?.waiting ?? 0);
        if (live && Number.isFinite(n)) {
          setWaiting(n);
        }
      } catch {
        // The row is an extra: without an answer the panel is as it was.
      }
    };
    void read();
    return () => {
      live = false;
    };
  }, []);

  if (waiting <= 0) {
    return null;
  }
  return (
    <Link
      href={`${ROUTES.DASHBOARD.HOME}#dashboard-needs-you`}
      onClick={onOpen}
      className="mb-4 flex min-h-11 items-center justify-between gap-3 rounded-md border border-default bg-surface-raised px-3 py-2 text-sm font-medium text-fg-primary hover:bg-surface-overlay"
    >
      <span className="min-w-0 break-words">{NEEDS_YOU_COPY.bellRow(waiting)}</span>
      <span className="inline-flex shrink-0 items-center gap-1 text-fg-secondary">
        {NEEDS_YOU_COPY.bellOpen}
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </span>
    </Link>
  );
}

export default WaitingInBell;
