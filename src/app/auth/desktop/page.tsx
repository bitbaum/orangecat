import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { CATBOT_DESKTOP_COPY } from '@/config/catbot-desktop';
import { ROUTES } from '@/config/routes';
import { createServerClient } from '@/lib/supabase/server';
import { validChallenge } from '@/services/auth/desktop-handover';
import { DesktopGrant } from './DesktopGrant';

export const metadata: Metadata = {
  title: CATBOT_DESKTOP_COPY.signIn.askTitle,
  robots: { index: false },
};
export const dynamic = 'force-dynamic';

/**
 * /auth/desktop — in the person's browser, opened by Catbot's desktop app:
 * "sign the app in as you?" (services/auth/desktop-handover.ts). Whoever is
 * not signed in here signs in first, any way they like, and comes back.
 */
export default async function DesktopSignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const challenge = Array.isArray(sp.challenge) ? sp.challenge[0] : sp.challenge;
  if (!validChallenge(challenge)) {
    redirect(ROUTES.AUTH_LOGIN);
  }
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    const back = `${ROUTES.AUTH_DESKTOP}?challenge=${challenge}`;
    redirect(`${ROUTES.AUTH_LOGIN}&from=${encodeURIComponent(back)}`);
  }
  const { data: profile } = await supabase
    .from('profiles')
    .select('username, name')
    .eq('id', user.id)
    .maybeSingle();
  const row = profile as { username?: string | null; name?: string | null } | null;
  const name = row?.name || (row?.username ? `@${row.username}` : user.email) || '';
  return <DesktopGrant challenge={challenge} name={name} />;
}
