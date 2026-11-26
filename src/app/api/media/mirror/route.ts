/**
 * POST { bucket, path } → { url }: copy a picture the browser has just
 * uploaded to a public bucket into the public media bucket, and say what
 * address to store for it. `url` is null when it was not copied (no media
 * bucket configured, a private bucket, a failure); the caller then keeps the
 * Supabase address, exactly as before. See src/lib/media/.
 *
 * Only objects of public buckets are copied, so this publishes nothing that
 * was not already readable by anyone with its URL.
 */

import { z } from 'zod';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { apiRateLimited, apiSuccess, apiValidationError } from '@/lib/api/standardResponse';
import { isPublicMediaBucket, isSafeObjectPath } from '@/lib/media/keys';
import { mirrorPublicObject } from '@/lib/media/mirror';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { getAdminClient } from '@/lib/supabase/admin';

const bodySchema = z.object({
  bucket: z.string().refine(isPublicMediaBucket, 'Not a public bucket'),
  path: z.string().max(1024).refine(isSafeObjectPath, 'Not an object path'),
});

export const POST = withAuth(async (req: AuthenticatedRequest) => {
  const rl = await rateLimitWriteAsync(req.user.id);
  if (!rl.success) {
    return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl));
  }
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return apiValidationError('Not a public picture', parsed.error.flatten());
  }
  const url = await mirrorPublicObject(parsed.data, { storage: getAdminClient().storage });
  return apiSuccess({ url });
});
