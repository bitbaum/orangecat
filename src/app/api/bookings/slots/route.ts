/**
 * GET /api/bookings/slots?bookable_id=<service>&day=YYYY-MM-DD[&minutes=60][&zone=…]
 *
 * The start times a service can really be booked at on one day: inside its
 * opening hours, clear of everything already in the provider's calendar, and
 * not sooner than the notice it needs. Public, like the service page: the
 * answer is a list of free times and says nothing of what the taken ones are.
 */
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import {
  apiBadRequest,
  apiError,
  apiNotFound,
  apiRateLimited,
  apiSuccess,
} from '@/lib/api/standardResponse';
import { rateLimit, retryAfterSeconds } from '@/lib/rate-limit';
import { freeTimesForService } from '@/services/scheduling/service-slots';
import { logger } from '@/utils/logger';

const query = z.object({
  bookable_id: z.string().uuid(),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  minutes: z.coerce.number().int().min(15).max(480).optional(),
  zone: z.string().max(64).optional(),
});

export async function GET(request: NextRequest) {
  const rl = await rateLimit(request);
  if (!rl.success) {
    return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl));
  }
  const parsed = query.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) {
    return apiBadRequest('Ask with a service and a day (YYYY-MM-DD).');
  }
  try {
    const free = await freeTimesForService(parsed.data.bookable_id, parsed.data.day, {
      minutes: parsed.data.minutes,
      offeredZone: parsed.data.zone,
    });
    return free
      ? apiSuccess(free, { headers: { 'Cache-Control': 'private, no-store' } })
      : apiNotFound('Service not found');
  } catch (error) {
    logger.error('free times failed', error, 'BookingSlotsAPI');
    return apiError('Free times could not be worked out just now', 'SLOTS_FAILED', 500);
  }
}
