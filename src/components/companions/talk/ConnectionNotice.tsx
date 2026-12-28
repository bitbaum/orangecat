'use client';

/**
 * Back from signing in at a server (`?connection=connected|denied|failed`):
 * one short notice, and the address is tidied so a reload does not say it
 * again. Draws nothing.
 */

import { useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { COMPANION_COPY } from '@/config/companions';
import { ROUTES } from '@/config/routes';

export function ConnectionNotice() {
  const router = useRouter();
  const params = useSearchParams();
  const outcome = params?.get('connection') ?? null;
  const bot = params?.get('with') ?? null;
  useEffect(() => {
    if (!outcome) {
      return;
    }
    const copy = COMPANION_COPY.talk.connections;
    if (outcome === 'connected') {
      toast.success(copy.signedIn);
    } else {
      toast.error(outcome === 'denied' ? copy.signInDenied : copy.signInFailed);
    }
    router.replace(bot ? ROUTES.AI_ASSISTANTS.TALK_WITH(bot) : ROUTES.AI_ASSISTANTS.TALK);
  }, [outcome, bot, router]);
  return null;
}
