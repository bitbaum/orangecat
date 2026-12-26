/**
 * /catbot: Catbot, the one list.
 *
 * Every bot the person made or talks to, the fleet's own bots, every person
 * and every group in one list, newest first, and the open conversation
 * beside it (a wide screen) or in its place (a phone). `?with=<id>` opens a
 * bot, `?with=fleet:<slug>` a fleet bot, `?room=<id>` a group of bots,
 * `?c=<id>` a conversation with people in it.
 *
 * Sign-in is required with a return path.
 */

import { redirect } from 'next/navigation';
import { createServerClient } from '@/lib/supabase/server';
import { OWN_APP_LAUNCH_PARAM } from '@/config/own-apps';
import { ROUTES } from '@/config/routes';
import { TalkHome } from '@/components/companions/talk/TalkHome';

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function CatbotPage({ searchParams }: PageProps) {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    const params = new URLSearchParams();
    const sp = await searchParams;
    // `app` too: the installed app stays the app after signing in.
    for (const key of ['with', 'room', 'c', OWN_APP_LAUNCH_PARAM]) {
      const v = sp[key];
      if (typeof v === 'string') {
        params.set(key, v);
      }
    }
    const back = params.size ? `${ROUTES.AI_ASSISTANTS.TALK}?${params}` : ROUTES.AI_ASSISTANTS.TALK;
    redirect(`${ROUTES.AUTH}?mode=login&from=${encodeURIComponent(back)}`);
  }
  return <TalkHome userId={user.id} />;
}
