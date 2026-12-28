import { redirect } from 'next/navigation';
import { ROUTES } from '@/config/routes';

/**
 * /auth/desktop/start — the address Catbot's desktop app catches to open the
 * person's browser (desktop/catbot/src/rules.mjs). Nothing is here: whoever
 * arrives without the app catching it goes to the sign-in page.
 */
export default function DesktopSignInStartPage() {
  redirect(ROUTES.AUTH_LOGIN);
}
