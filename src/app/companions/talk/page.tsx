/**
 * /companions/talk: Catbot's old address.
 *
 * The list lives at /catbot now. Kept because this address is in messages
 * bots already sent, in notifications and in people's history: it forwards
 * with whatever was open.
 */

import { redirect } from 'next/navigation';
import { ROUTES } from '@/config/routes';

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function CompanionsTalkPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const params = new URLSearchParams();
  for (const key of ['with', 'room', 'new']) {
    const v = sp[key];
    if (typeof v === 'string') {
      params.set(key, v);
    }
  }
  redirect(params.size ? `${ROUTES.AI_ASSISTANTS.TALK}?${params}` : ROUTES.AI_ASSISTANTS.TALK);
}
