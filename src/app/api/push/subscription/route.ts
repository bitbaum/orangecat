/**
 * /api/push/subscription: this device and web push.
 *
 * GET    the key a browser subscribes with (this site's public VAPID key).
 * POST   this device wants to be told: keep its address and keys.
 * DELETE this device no longer does.
 *
 * The tables are service role only, so each handler says whose row it is.
 */
import { z } from 'zod';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import {
  apiRateLimited,
  apiSuccess,
  apiValidationError,
  handleApiError,
} from '@/lib/api/standardResponse';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { createAdminClient } from '@/lib/supabase/admin';
import { isPushServiceEndpoint, PUSH_ENDPOINT_MAX_CHARS } from '@/config/push';
import { pushIdentity } from '@/services/push/identity';
import { forgetDevice, keepDevice } from '@/services/push/devices';

const endpoint = z
  .string()
  .max(PUSH_ENDPOINT_MAX_CHARS)
  .refine(isPushServiceEndpoint, 'Not a browser push service');

const subscribeSchema = z.object({
  endpoint,
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});
const unsubscribeSchema = z.object({ endpoint });

export const GET = withAuth(async () => {
  try {
    const { publicKey } = await pushIdentity(createAdminClient());
    return apiSuccess({ publicKey });
  } catch (error) {
    return handleApiError(error);
  }
});

export const POST = withAuth(async (req: AuthenticatedRequest) => {
  try {
    const rl = await rateLimitWriteAsync(req.user.id);
    if (!rl.success) {
      return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl));
    }
    const parsed = subscribeSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return apiValidationError('That is not a push subscription', parsed.error.issues);
    }
    await keepDevice(createAdminClient(), req.user.id, {
      endpoint: parsed.data.endpoint,
      p256dh: parsed.data.keys.p256dh,
      auth: parsed.data.keys.auth,
      userAgent: req.headers.get('user-agent'),
    });
    return apiSuccess({ on: true });
  } catch (error) {
    return handleApiError(error);
  }
});

export const DELETE = withAuth(async (req: AuthenticatedRequest) => {
  try {
    const parsed = unsubscribeSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return apiValidationError('That is not a push subscription', parsed.error.issues);
    }
    await forgetDevice(createAdminClient(), req.user.id, parsed.data.endpoint);
    return apiSuccess({ on: false });
  } catch (error) {
    return handleApiError(error);
  }
});
