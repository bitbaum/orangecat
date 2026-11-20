/**
 * Who a message sent to the Workshop is from: the sender, or another of the
 * sender's names they chose to speak as (./workshop.ts, maySpeakAs). For the
 * send route, which stays thin.
 */
import type { AuthenticatedRequest } from '@/lib/api/withAuth';
import { sessionMethods } from '@/lib/auth/session-methods';
import { createAdminClient } from '@/lib/supabase/admin';
import { maySpeakAs } from './workshop';

/** The other name to write as; undefined for the sender; false when not allowed. */
export async function workshopSpeaker(
  req: AuthenticatedRequest,
  conversationId: string,
  speakAs: string | undefined
): Promise<string | undefined | false> {
  if (!speakAs || speakAs === req.user.id) {
    return undefined;
  }
  const caller = { userId: req.user.id, sessionMethods: await sessionMethods(req.supabase) };
  return (await maySpeakAs(createAdminClient(), caller, conversationId, speakAs)) ? speakAs : false;
}
