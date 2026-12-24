/**
 * What an event update writes, and how it is refined — shared by the internal
 * PUT (/api/events/[id]) and the public one (/api/v1/events/[id]) so the two
 * cannot disagree about a field.
 */

import { coverFieldMapping } from '@/lib/entities/cover';
import {
  createUpdatePayloadBuilder,
  commonFieldMappings,
  entityTransforms,
} from '@/lib/api/buildUpdatePayload';
import { repinIfMoved } from '@/domain/events/venue';
import { resolveEventTimes } from '@/domain/events/time';

// Build update payload from validated event data
export const buildEventUpdatePayload = createUpdatePayloadBuilder([
  { from: 'title' },
  { from: 'description', transform: entityTransforms.emptyStringToNull },
  { from: 'category', transform: entityTransforms.emptyStringToNull },
  { from: 'event_type' },
  commonFieldMappings.arrayField('tags', []),
  commonFieldMappings.arrayField('music_genres', []),
  { from: 'vibe', transform: entityTransforms.emptyStringToNull },
  commonFieldMappings.dateField('start_date'),
  commonFieldMappings.dateField('end_date'),
  { from: 'timezone', default: 'UTC' },
  { from: 'is_all_day', default: false },
  { from: 'is_recurring', default: false },
  { from: 'recurrence_pattern' },
  { from: 'venue_name', transform: entityTransforms.emptyStringToNull },
  { from: 'venue_address', transform: entityTransforms.emptyStringToNull },
  { from: 'venue_city', transform: entityTransforms.emptyStringToNull },
  { from: 'venue_country', transform: entityTransforms.emptyStringToNull },
  { from: 'venue_postal_code', transform: entityTransforms.emptyStringToNull },
  commonFieldMappings.nullableNumber('latitude'),
  commonFieldMappings.nullableNumber('longitude'),
  { from: 'is_online' },
  commonFieldMappings.urlField('online_url'),
  commonFieldMappings.uuidField('asset_id'),
  commonFieldMappings.nullableNumber('max_attendees'),
  { from: 'requires_rsvp' },
  commonFieldMappings.dateField('rsvp_deadline'),
  // Amounts stored in user's currency (not satoshis)
  commonFieldMappings.nullableNumber('ticket_price'),
  // Currency: only include if explicitly provided (don't override existing value)
  { from: 'currency' },
  { from: 'is_free' },
  commonFieldMappings.nullableNumber('funding_goal'),
  { from: 'bitcoin_address', transform: entityTransforms.emptyStringToNull },
  { from: 'lightning_address', transform: entityTransforms.emptyStringToNull },
  commonFieldMappings.arrayField('images', []),
  commonFieldMappings.urlField('thumbnail_url'),
  ...coverFieldMapping('event'),
  commonFieldMappings.urlField('video_url'),
  // status omitted intentionally — UPDATE that drops the field should keep
  // the existing row's status. Previous default:'draft' silently
  // unpublished active events on any partial PUT. Status transitions go
  // through /api/entities/event/{id}/status, not this builder.
  { from: 'status' },
  { from: 'show_on_profile' },
]);

/**
 * Async last step on the built payload, given the row as it stands: a changed
 * address moves the pin (and the zone); times without an offset are wall-clock
 * times in the event's zone.
 */
export async function refineEventUpdate(
  payload: Record<string, unknown>,
  existing: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const pinned = await repinIfMoved(payload, existing);
  return resolveEventTimes({ ...pinned, timezone: pinned.timezone ?? existing.timezone });
}
