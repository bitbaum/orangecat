/**
 * My Cat — Home API
 *
 * GET /api/cat/suggestions — what the Cat opens an empty chat with for THIS
 * user: ranked openers in the Cat's voice (each with its replies) and a few
 * personal chips. Generated from their real state and what the Cat remembers.
 *
 * Contract: @/config/cat-prompts. Rules: services/cat/prompt-suggestions.ts.
 */

import { apiSuccess } from '@/lib/api/standardResponse';
import { withOptionalAuth } from '@/lib/api/withAuth';
import { fetchFullContextForCat } from '@/services/ai/document-context';
import { generateCatHome } from '@/services/cat/prompt-suggestions';
import { listMemories } from '@/services/cat/memory';
import { STARTER_HOME } from '@/config/cat-prompts';
import { logger } from '@/utils/logger';
import { needsYou } from '@/domain/needs-you/read';
import type { NeedsYouKind } from '@/config/needs-you';
import { createAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';

/** The kinds the today lines can show (services/cat/today-lines.ts). */
const TODAY_KINDS: NeedsYouKind[] = [
  'claim',
  'order',
  'booking_request',
  'event',
  'ticket',
  'booking',
];

export const GET = withOptionalAuth(async request => {
  try {
    const { user, supabase } = request;

    if (!user) {
      return apiSuccess(STARTER_HOME);
    }

    // The viewer's own zone, from their browser: "this morning" is theirs,
    // not the server's. Validated downstream; the profile's zone is the fallback.
    const zone = new URL(request.url).searchParams.get('tz');
    const [context, memories, needs] = await Promise.all([
      fetchFullContextForCat(supabase, user.id),
      listMemories(supabase, user.id),
      // What waits for them, from the one list Home shows too. Stored rows
      // only; a list that cannot be read leaves the lines as they were.
      needsYou(createAdminClient() as unknown as AnySupabaseClient, user.id, {
        kinds: TODAY_KINDS,
        zone,
      }).catch(() => []),
    ]);
    const home = await generateCatHome(
      user.id,
      context,
      memories.map(m => m.content),
      { zone, needs }
    );

    return apiSuccess(home);
  } catch (error) {
    logger.error('Cat home error', error, 'CatSuggestionsAPI');
    return apiSuccess(STARTER_HOME);
  }
});
