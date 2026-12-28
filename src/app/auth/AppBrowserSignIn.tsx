'use client';

/**
 * In Catbot's desktop app: sign in through the browser the person already
 * uses. Google refuses a sign-in page inside an app window and a passkey
 * lives in the browser, so the app sends the person there and is signed in
 * by what comes back (services/auth/desktop-handover.ts).
 *
 * The button only moves the window to a fixed address. The app catches that
 * move, keeps this page, and opens the browser itself.
 */
import { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import Button from '@/components/ui/Button';
import { CATBOT_DESKTOP_COPY } from '@/config/catbot-desktop';
import { ROUTES } from '@/config/routes';
import { desktopSignsInByBrowser } from '@/lib/catbot-desktop';

/** True in an app that can do it; false in a browser and in an older app. */
export function useAppBrowserSignIn(): boolean {
  const [can, setCan] = useState(false);
  useEffect(() => {
    setCan(desktopSignsInByBrowser(navigator.userAgent));
  }, []);
  return can;
}

export function AppBrowserSignIn({ disabled }: { disabled?: boolean }) {
  const copy = CATBOT_DESKTOP_COPY.signIn;
  const [waiting, setWaiting] = useState(false);
  return (
    <div className="mt-6 max-[359px]:mt-3">
      <Button
        type="button"
        variant="outline"
        disabled={disabled}
        onClick={() => {
          setWaiting(true);
          window.location.assign(ROUTES.AUTH_DESKTOP_START);
        }}
        className="h-12 w-full border-default hover:border-strong hover:bg-surface-raised/60"
      >
        <ExternalLink className="h-5 w-5" aria-hidden="true" />
        <span className="ml-2 text-sm font-medium">{copy.button}</span>
      </Button>
      <p role="status" className="mb-0 mt-2 text-center text-sm text-fg-secondary">
        {waiting ? copy.waiting : copy.why}
      </p>
    </div>
  );
}
