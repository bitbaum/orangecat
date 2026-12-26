'use client';

import type { MouseEvent } from 'react';
import Link from '@/components/ui/Link';
import { ROUTES } from '@/config/routes';
import { openLoki, REPORT_A_PROBLEM } from '@/lib/feedback/report';
import { FeedbackInMenu } from './FeedbackInMenu';

/**
 * "Report a problem" in the footer. On a phone it is the way in: the widget's
 * tab lay on the events page's Search button and Discover's category counts
 * (2026-12-23), so the marker tells it the page has its own. From md up the
 * tab stands at the edge as on every other site of ours, and this link is a
 * second way to the same panel.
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
    <span className="relative inline-flex">
      <FeedbackInMenu onDesktopToo={false} />
      <Link
        href={ROUTES.FEEDBACK}
        onClick={handleClick}
        className="inline-flex min-h-11 items-center text-fg-secondary hover:text-fg-primary transition-colors"
      >
        {REPORT_A_PROBLEM}
      </Link>
    </span>
  );
}
