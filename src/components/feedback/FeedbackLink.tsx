'use client';

import type { MouseEvent } from 'react';
import Link from '@/components/ui/Link';
import { ROUTES } from '@/config/routes';
import { openLoki, REPORT_A_PROBLEM } from '@/lib/feedback/report';

/**
 * The feedback launcher, drawn by the page instead of floating over it.
 *
 * On a 390px screen the widget's floating tab lay on the events page's Search
 * button and Discover's category counts (2026-12-23). `data-fc-place="host"`
 * (loki widget/README.md, "The host contract") tells the widget the page draws
 * the launcher, so nothing floats while the footer is rendered.
 *
 * A real link to /feedback: when the widget is absent or still booting, the
 * click goes there instead of doing nothing.
 */
export function FeedbackLink() {
  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (openLoki()) {
      e.preventDefault();
    }
  };

  return (
    <Link
      href={ROUTES.FEEDBACK}
      data-fc-place="host"
      onClick={handleClick}
      className="inline-flex min-h-11 items-center text-fg-secondary hover:text-fg-primary transition-colors"
    >
      {REPORT_A_PROBLEM}
    </Link>
  );
}
