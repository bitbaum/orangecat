/**
 * The person's own calendar.
 *
 * GET  /api/calendar?days=30&zone=Europe/Zurich — the coming days: own entries,
 *      tasks and reminders that fall due, and a connected Google calendar
 * GET  /api/calendar?from=2026-11-01&to=2026-12-06&zone=… — the same for a span of
 *      days, past included (a month or a week view), at most 45 days
 * POST /api/calendar — add an entry: { title, start, minutes? | end?, all_day?, where?, notes?,
 *      repeats?, zone? }; made_by and text_from put back what a removed one had
 *
 * `zone` is the browser's, used only when the person has not set their own
 * (Settings → bot rules): a time typed with no offset is their wall clock.
 */

import type { NextRequest } from 'next/server';
import { createPlannerRoute, plannerRefused } from '@/lib/api/plannerRoute';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { apiInternalError, apiSuccess } from '@/lib/api/standardResponse';
import { entryAddSchema } from '@/lib/schemas/planner';
import { daySpan, readAgenda, readAgendaBetween } from '@/services/planner/calendar';
import { agendaForPage } from '@/services/planner/calendar-page';
import { addEntry } from '@/services/planner/entry-write';
import { withMakerNames } from '@/services/planner/makers';
import { handZone } from '@/services/planner/zone';
import { logger } from '@/utils/logger';

export const GET = withAuth(async (request: AuthenticatedRequest) => {
  try {
    const params = new URL((request as NextRequest).url).searchParams;
    const zone = await handZone(request.supabase, request.user.id, params.get('zone'));
    const from = params.get('from');
    const to = params.get('to');
    const span = from && to ? daySpan(from, to, zone) : null;
    const agenda = span
      ? await readAgendaBetween(request.supabase, request.user.id, span.from, span.until, { zone })
      : await readAgenda(request.supabase, request.user.id, params.get('days') ?? 30, new Date(), {
          zone,
        });
    const items = await withMakerNames(agenda.items);
    return apiSuccess(agendaForPage({ ...agenda, items }, zone), {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    logger.error('calendar load failed', error, 'CalendarAPI');
    return apiInternalError('Your calendar could not be loaded');
  }
});

export const POST = createPlannerRoute({
  schema: entryAddSchema,
  failure: 'That could not be added to your calendar',
  handler: async ({ supabase, userId, zone, data }) => {
    const { zone: _zone, location, made_by: madeBy, text_from: wordsFrom, ...fields } = data;
    const added = await addEntry(
      supabase,
      userId,
      { ...fields, where: fields.where === undefined ? location : fields.where },
      { zone, madeBy, wordsFrom }
    );
    return added.ok
      ? apiSuccess(
          { id: added.entry.id, entry: added.entry, undo: added.undo, already: added.already },
          { status: added.already ? 200 : 201 }
        )
      : plannerRefused(added);
  },
});
