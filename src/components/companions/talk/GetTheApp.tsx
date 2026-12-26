'use client';

/**
 * Under Catbot's list, in a browser on a computer: where the desktop app is.
 * Not on a phone (it installs from the browser there, and the row above
 * says so) and not inside the desktop app itself.
 */

import { useEffect, useState } from 'react';
import Link from '@/components/ui/Link';
import { CATBOT_DESKTOP_COPY } from '@/config/catbot-desktop';
import { ROUTES } from '@/config/routes';
import { inCatbotDesktop } from '@/lib/catbot-desktop';

export function GetTheApp() {
  // Decided after mount: the server cannot know which window this is.
  const [offer, setOffer] = useState(false);
  useEffect(() => setOffer(!inCatbotDesktop()), []);
  if (!offer) {
    return null;
  }
  return (
    <Link
      href={ROUTES.DOWNLOAD}
      className="mt-1 hidden min-h-11 items-center px-4 text-sm text-fg-tertiary hover:text-fg-secondary lg:flex"
    >
      {CATBOT_DESKTOP_COPY.listLink}
    </Link>
  );
}
