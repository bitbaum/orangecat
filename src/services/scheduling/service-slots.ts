/**
 * A service's free times on one day, and the same question asked of one
 * time: is it still free? One body for the booking dialog (what to offer)
 * and the booking write (what to accept), so they cannot disagree.
 */

import { addDays, DEFAULT_HOURS, todayIn } from '@bitbaum/whenkit';
import type { ISODate, WallTime } from '@bitbaum/whenkit';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { serviceBookingShape } from '@/domain/bookings/shape';
import {
  BOOK_AHEAD_DAYS_MAX,
  freeStarts,
  isTaken,
  NOTICE_MINUTES_DEFAULT,
  SLOT_STEP_MINUTES,
  type Busy,
} from '@/domain/scheduling/free';
import { getAdminClient } from '@/lib/supabase/admin';
import { fromTable } from '@/lib/supabase/untyped';
import { isValidTimeZone, wallTimeToUtc } from '@/utils/timezone';
import { busyForProvider } from './busy';

const DAY_MS = 86_400_000;
/** Statuses a stranger may see and book. */
const BOOKABLE_STATUSES = ['active'];

export interface ServiceFreeTimes {
  day: ISODate;
  /** The zone the times are written in. */
  zone: string;
  lengthMinutes: number;
  stepMinutes: number;
  /** Start times that fit, "HH:MM". Empty: closed that day, or full. */
  times: WallTime[];
}

interface ServiceRow {
  id: string;
  actor_id: string;
  status: string;
  availability_schedule: unknown;
  duration_minutes: number | null;
}

async function serviceRow(serviceId: string): Promise<ServiceRow | null> {
  const { data } = await fromTable(getAdminClient(), ENTITY_REGISTRY.service.tableName)
    .select('id, actor_id, status, availability_schedule, duration_minutes')
    .eq('id', serviceId)
    .maybeSingle();
  const row = data as unknown as ServiceRow | null;
  return row && BOOKABLE_STATUSES.includes(row.status) ? row : null;
}

export async function freeTimesForService(
  serviceId: string,
  day: ISODate,
  opts: {
    minutes?: number;
    /** The asker's zone, used when the listing names none (as the dialog does). */
    offeredZone?: string | null;
    now?: Date;
    busy?: typeof busyForProvider;
  } = {}
): Promise<ServiceFreeTimes | null> {
  const service = await serviceRow(serviceId);
  if (!service) {
    return null;
  }
  const shape = serviceBookingShape(service);
  const zone = shape.zone ?? (isValidTimeZone(opts.offeredZone) ? opts.offeredZone : 'UTC');
  const lengthMinutes = shape.lengths?.[0] ?? opts.minutes ?? 60;
  const now = opts.now ?? new Date();
  const answer = (times: WallTime[]): ServiceFreeTimes => ({
    day,
    zone,
    lengthMinutes,
    stepMinutes: SLOT_STEP_MINUTES,
    times,
  });
  const today = todayIn(zone, now);
  if (day < today || day > addDays(today, BOOK_AHEAD_DAYS_MAX)) {
    return answer([]);
  }
  const dayStart = wallTimeToUtc(`${day}T00:00`, zone);
  if (!dayStart) {
    return answer([]);
  }
  const from = new Date(Date.parse(dayStart));
  // A day can be 25 hours long; an hour more than needed costs nothing.
  const busy = await (opts.busy ?? busyForProvider)(
    service.actor_id,
    from,
    new Date(from.getTime() + DAY_MS + 3_600_000)
  );
  return answer(
    freeStarts({
      day,
      zone,
      hours: shape.hours ?? DEFAULT_HOURS,
      openWeekdays: shape.openWeekdays,
      lengthMinutes,
      busy,
      nowMs: now.getTime(),
      noticeMinutes: NOTICE_MINUTES_DEFAULT,
    })
  );
}

/**
 * Is a requested stretch already taken in the provider's calendar? Asked at
 * the moment a booking is written: the dialog's list can be minutes old, and
 * two people can be looking at the same free hour.
 */
export async function isProviderTaken(
  providerActorId: string,
  startsAt: string,
  endsAt: string,
  busy: (actorId: string, from: Date, until: Date) => Promise<Busy[]> = busyForProvider
): Promise<boolean> {
  const start = Date.parse(startsAt);
  const end = Date.parse(endsAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return false;
  }
  return isTaken(start, end, await busy(providerActorId, new Date(start), new Date(end)));
}

/**
 * A service is one person's time: a slot is refused when anything in the
 * provider's calendar already holds it (another service's booking, their own
 * entry, a linked calendar), not only a booking of this same service. A
 * flexible request spans its whole day and is the provider's to place, and
 * an asset is not a person. Left open when the calendar cannot be read: the
 * provider still confirms.
 */
export async function isServiceSlotTaken(
  input: { bookable_type: string; starts_at: string; ends_at: string },
  providerActorId: string
): Promise<boolean> {
  const span = Date.parse(input.ends_at) - Date.parse(input.starts_at);
  if (input.bookable_type !== 'service' || !(span < DAY_MS)) {
    return false;
  }
  return isProviderTaken(providerActorId, input.starts_at, input.ends_at).catch(() => false);
}
