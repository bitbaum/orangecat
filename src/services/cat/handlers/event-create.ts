/**
 * The Cat's create_event — one sentence in, one complete event out.
 *
 * "A party at Langstrasse 120 on Saturday at 10, house and disco, I need a DJ
 * and two bartenders, 20 CHF" arrives as parameters; this puts the place on
 * the map, states the music and vibe, prices it in a real currency, and posts
 * the crew as open roles on the event. Split from entities-create.ts (500-line
 * service limit) because it is the one create that writes two tables.
 */

import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { ROUTES } from '@/config/routes';
import { STATUS } from '@/config/database-constants';
import { EVENT_TYPES } from '@/config/events';
import { MAX_VIBE_LENGTH, normalizeGenres, parseCrewRoles } from '@/config/event-crew';
import { addEventRoles, describeCrew, type EventRole } from '@/domain/events/crew';
import { venueFromText } from '@/domain/events/venue';
import { formatEventShort, resolveEventTimes } from '@/domain/events/time';
import { listPlacesICanListAt, matchVenueByName } from '@/domain/events/venue-page';
import { resolveEventCover } from '@/domain/events/cover';
import { fixableWriteError } from '@/lib/api/insertError';
import { isValidTimeZone } from '@/utils/timezone';
import { logger } from '@/utils/logger';
import { readCurrency } from '../action-money';
import { storedNow } from '../entity-outcome';
import { parseEventWords } from '../event-draft';
import type { ActionHandler } from './types';

export const createEvent: ActionHandler = async (supabase, userId, actorId, params) => {
  // One sentence in, one complete event out: the place is put on the map,
  // the music and vibe are stated, the crew it needs is posted with it.
  // When the user names a place they run (a bar's page), the event is listed
  // there and takes the place's address; otherwise the location they said is
  // geocoded as it stands. The place list is the database's own rule, so the
  // Cat never names a place the events trigger would then refuse.
  const venueName = typeof params.venue === 'string' ? params.venue.trim() : '';
  const place = venueName
    ? matchVenueByName(await listPlacesICanListAt(supabase).catch(() => []), venueName)
    : null;
  const where = place?.location
    ? `${place.title}, ${place.location}`
    : String(params.location ?? '');
  const venue = await venueFromText(where);
  if (place) {
    venue.venue_name = place.title;
  }
  // The model says times the way the user did — wall-clock at the venue — and
  // they become instants in the venue's zone here. Its own clock is UTC, so
  // leaving this to the model moved every non-UTC night by hours.
  // A weak model sometimes passes the words through ("today 7pm") despite
  // being asked for ISO. They are read here, in the venue's zone, instead of
  // reaching the timestamp column as text (event-draft.ts).
  const wordsZone = isValidTimeZone(venue.timezone) ? venue.timezone : 'UTC';
  const startWords = typeof params.start_date === 'string' ? params.start_date : '';
  const start = parseEventWords(startWords, { now: new Date(), zone: wordsZone });
  if (!start) {
    return {
      success: false,
      error: startWords
        ? `I couldn't read "${startWords}" as a date and time. Say it like "today 19:00" or "Friday 8pm".`
        : 'When is it? Give a day and a time, like "today 19:00".',
    };
  }
  const endWords = typeof params.end_date === 'string' ? params.end_date : '';
  const times = resolveEventTimes({
    start_date: start,
    end_date: endWords
      ? (parseEventWords(endWords, { now: new Date(), zone: wordsZone }) ?? null)
      : null,
    timezone: venue.timezone,
  });
  // A price in any currency: "20 CHF", or "0.0005 BTC" with currency BTC.
  const ticketPrice = Number(params.ticket_price);
  // A price wins over is_free, which the executor defaults to true.
  const isPaid = Number.isFinite(ticketPrice) && ticketPrice > 0;
  const money = await readCurrency(supabase, userId, params.currency);
  if ('problem' in money) {
    return { success: false, error: `The event was not saved. ${money.problem}` };
  }
  const eventType = EVENT_TYPES.some(t => t.value === params.event_type)
    ? (params.event_type as string)
    : 'meetup';
  const maxAttendees = Number(params.max_attendees);
  const vibe = typeof params.vibe === 'string' ? params.vibe.trim().slice(0, MAX_VIBE_LENGTH) : '';

  const { data, error } = await supabase
    .from(ENTITY_REGISTRY.event.tableName)
    .insert({
      user_id: userId,
      actor_id: actorId,
      title: params.title,
      description: params.description || null,
      start_date: times.start_date,
      end_date: times.end_date,
      timezone: times.timezone,
      event_type: eventType,
      max_attendees: Number.isInteger(maxAttendees) && maxAttendees > 0 ? maxAttendees : null,
      ...venue,
      asset_id: place?.id ?? null,
      music_genres: normalizeGenres(params.music_genres),
      vibe: vibe || null,
      is_free: !isPaid,
      ticket_price: isPaid ? ticketPrice : null,
      currency: money.currency,
      status: params.publish ? STATUS.EVENTS.PUBLISHED : STATUS.EVENTS.DRAFT,
    })
    .select()
    .single();

  if (error) {
    logger.error('The Cat could not create an event', { userId, error });
    const why = fixableWriteError(error)?.message ?? 'Try again in a moment.';
    return { success: false, error: `The event was not saved. ${why}` };
  }

  const title = params.title as string;
  const lines = [storedNow('event', data)];
  if (place) {
    lines.push(`Listed on ${place.title}'s page.`);
  } else if (venueName) {
    lines.push(
      `You have no page for ${venueName} yet. Say "make a page for ${venueName}, <address>" and its events will show there.`
    );
  }
  if (!where.trim()) {
    lines.push(
      'It has no place yet. Add it when it is known, and the event shows up on the map then.'
    );
  } else if (venue.latitude === null) {
    lines.push(
      'The address could not be placed on the map. Add the city or the street, so people nearby find it.'
    );
  }
  if (times.timezone === 'UTC') {
    lines.push(
      "Times are in UTC, because the venue's time zone is not known. Check them on the page."
    );
  } else {
    lines.push(
      `Starts ${formatEventShort(times.start_date as string, times.timezone)} (${times.timezone}).`
    );
  }

  // The cover comes after the event exists too: generating one can take a
  // while and can fail, and neither may cost the person their event.
  const cover = await resolveEventCover(supabase, userId, params.cover, {
    title,
    genres: (data.music_genres as string[] | null) ?? [],
    vibe: (data.vibe as string | null) ?? null,
    place: place?.title ?? (typeof venue.venue_name === 'string' ? venue.venue_name : null),
  }).catch(() => ({
    banner_url: null,
    note: 'The cover could not be added. Add one from the event page.',
  }));
  if (cover.banner_url) {
    const { error: coverError } = await supabase
      .from(ENTITY_REGISTRY.event.tableName)
      .update({ banner_url: cover.banner_url })
      .eq('id', data.id);
    lines.push(
      coverError ? 'The cover could not be saved. Add one from the event page.' : cover.note
    );
  } else {
    lines.push(cover.note);
  }

  // The crew is posted after the event exists (it references it). A failure
  // here must not hide the event that was made, so it is reported, not thrown.
  const crew = parseCrewRoles(params.crew);
  let roles: EventRole[] = [];
  if (crew.length > 0) {
    try {
      roles = await addEventRoles(supabase, data.id, crew);
      lines.push(`Crew wanted: ${describeCrew(roles)}`);
    } catch (crewError) {
      logger.warn('The crew of a new event could not be posted', { userId, crewError });
      lines.push('The crew could not be posted. Add it from the event page.');
    }
  }

  return {
    success: true,
    // The page, so the outcome line can offer Open (a bot's "Do it?" card
    // showed "Event created" with nowhere to go, 2026-11-01).
    data: { ...data, roles, displayMessage: lines.join('\n'), url: ROUTES.EVENTS.VIEW(data.id) },
  };
};
