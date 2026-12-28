import type { Metadata } from 'next';
import { CATBOT_DESKTOP_COPY } from '@/config/catbot-desktop';
import { DesktopFinish } from './DesktopFinish';

export const metadata: Metadata = {
  title: CATBOT_DESKTOP_COPY.signIn.finishing,
  robots: { index: false },
};

/**
 * /auth/desktop/finish — inside Catbot's desktop app: the code the browser
 * handed over is exchanged and this window is signed in
 * (services/auth/desktop-handover.ts). The code comes after the `#`, which
 * is never sent to a server by itself; the app's secret never reaches this
 * page at all.
 */
export default function DesktopSignInFinishPage() {
  return <DesktopFinish />;
}
