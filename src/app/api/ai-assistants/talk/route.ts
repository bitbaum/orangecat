/**
 * GET  /api/ai-assistants/talk — the talk home: companions, group chats and
 *      the fleet's bots in one list, newest activity first.
 * POST /api/ai-assistants/talk — make a companion in a minute: a name and a
 *      face. Its job is not typed into a form; it is said in the first chat
 *      and remembered (companion memory), the way the person would tell a new
 *      colleague what they are for.
 */

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import {
  apiBadRequest,
  apiCreated,
  apiInternalError,
  apiRateLimited,
  apiSuccess,
} from '@/lib/api/standardResponse';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import {
  BORN_MAX_TOKENS,
  ownersGreeting,
  COMPANION_SHELF,
  shelfDefinition,
  shelfEntry,
  starterDefinition,
  starterGreeting,
} from '@/config/companions';
import { SITE_ORIGIN } from '@/config/site-origin';
import { aiAssistantSchema } from '@/lib/validation';
import { createAssistant } from '@/services/ai/assistant-service';
import { setPlannerAlone } from '@/services/companions/hand-grants';
import { loadTalkHome } from '@/services/companions/talk-home';
import { pictureChoiceSchema, pictureUrlFor } from '@/lib/companions/picture';
import { logger } from '@/utils/logger';

const quickCreateSchema = z.object({
  title: z.string().trim().min(1).max(100),
  /** The picture its maker chose; none = the disc its name draws. */
  picture: pictureChoiceSchema.optional(),
  /** Before the discs: a shape and a colour, kept as the disc they key. */
  shape: z.string().max(20).optional(),
  hue: z.string().max(20).optional(),
  /** A bot from the shelf: it comes with its job and its first line. */
  starter: z.enum(COMPANION_SHELF.map(e => e.id) as [string, ...string[]]).optional(),
});

/**
 * A new bot starts with the owner's to-dos and calendar open to it. True only
 * when that was stored whole; otherwise it starts by asking for everything.
 */
async function letItPlan(request: AuthenticatedRequest, botId: string): Promise<boolean> {
  const { user, supabase } = request;
  try {
    await setPlannerAlone(supabase, user.id, botId, true);
    return true;
  } catch (error) {
    logger.warn('new bot starts by asking for everything', { error, id: botId }, 'TalkHomeAPI');
    await setPlannerAlone(supabase, user.id, botId, false).catch(() => undefined);
    return false;
  }
}

export const GET = withAuth(async (request: AuthenticatedRequest) => {
  try {
    return apiSuccess(await loadTalkHome(request.supabase, request.user.id));
  } catch (error) {
    logger.error('talk home failed', error, 'TalkHomeAPI');
    return apiInternalError('Failed to load your bots');
  }
});

export const POST = withAuth(async (request: AuthenticatedRequest) => {
  const { user, supabase } = request;
  try {
    const rl = await rateLimitWriteAsync(user.id);
    if (!rl.success) {
      return apiRateLimited('Too many creation requests. Please slow down.', retryAfterSeconds(rl));
    }
    const parsed = quickCreateSchema.safeParse(await (request as NextRequest).json());
    if (!parsed.success) {
      return apiBadRequest(parsed.error.issues[0]?.message || 'Invalid request data');
    }
    const { title, shape, hue } = parsed.data;
    const picture = parsed.data.picture ?? (shape && hue ? { shape, hue } : undefined);
    const shelf = shelfEntry(parsed.data.starter);
    // The first line is written here, at creation, not asked of a model when
    // the chat opens: the chat is never empty, and the person cannot type
    // before the bot has said what it is for (seen live 2026-10-31).
    const input = aiAssistantSchema.safeParse({
      title,
      description: shelf?.job,
      system_prompt: shelf ? shelfDefinition(shelf) : starterDefinition(title),
      welcome_message: shelf ? shelf.firstLine : starterGreeting(title),
      avatar_url: picture ? pictureUrlFor(picture, SITE_ORIGIN) : undefined,
      pricing_model: 'free',
      max_tokens_per_response: BORN_MAX_TOKENS,
    });
    if (!input.success) {
      return apiBadRequest(input.error.issues[0]?.message || 'Invalid request data');
    }
    const result = await createAssistant(supabase, user.id, input.data);
    if (!result.ok) {
      logger.error('quick create failed', result.dbError, 'TalkHomeAPI');
      return apiInternalError('Failed to create the bot');
    }
    const plansAlone = await letItPlan(request, String(result.data.id));
    return apiCreated({
      ...result.data,
      welcome_message: ownersGreeting(input.data.welcome_message ?? null, plansAlone),
    });
  } catch (error) {
    logger.error('quick create crashed', error, 'TalkHomeAPI');
    return apiInternalError('Failed to create the bot');
  }
});
