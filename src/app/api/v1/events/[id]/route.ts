/**
 * Public API — GET, PUT and PATCH /api/v1/events/[id]
 *
 * See /api/v1/README.md for the v1 contract. GET uses the shared by-id
 * handler factory (integration-key auth + scopes + is_test filtering live
 * there).
 *
 * PUT and PATCH change an event. Both need the `event.write` scope and the
 * right to manage THIS event; both validate with the schema and write with the
 * field builder the web app's own PUT uses (src/domain/events/update-payload),
 * so the two cannot drift. PUT takes a whole event. PATCH takes just the
 * fields to change and lays them over the event as it stands.
 *
 * A bearer caller carries no Supabase session, so RLS would see anon: the
 * right to manage the event is checked here, then the write goes through the
 * admin client — the pattern entityPostHandler documents.
 */

import { NextRequest } from 'next/server';
import { ZodError } from 'zod';
import { createEntityGetByIdHandler } from '@/lib/api/entityGetByIdHandler';
import { authorizeV1Write } from '@/lib/api/v1WriteAuth';
import {
  apiError,
  apiNotFound,
  apiSuccess,
  apiValidationError,
  handleApiError,
  handleSupabaseError,
} from '@/lib/api/standardResponse';
import { validateUUID, getValidationError } from '@/lib/api/validation';
import { fromTable } from '@/lib/supabase/untyped';
import { createAdminClient } from '@/lib/supabase/admin';
import { createServerClient } from '@/lib/supabase/server';
import { getTableName } from '@/config/entity-registry';
import { eventSchema } from '@/lib/validation';
import { buildEventUpdatePayload, refineEventUpdate } from '@/domain/events/update-payload';
import { mergeEventPatch } from '@/domain/events/patch';
import { eventManagementRole, mayChangeEventStatus } from '@/domain/events/managers';
import type { AnySupabaseClient } from '@/lib/supabase/types';

export const GET = createEntityGetByIdHandler({ entityType: 'event' });

const EVENT_WRITE_SCOPE = 'event.write';

async function updateEvent(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
  partial: boolean
) {
  const gate = await authorizeV1Write(request, EVENT_WRITE_SCOPE);
  if ('response' in gate) {
    return gate.response;
  }
  const { auth } = gate;
  const { id } = await context.params;
  const idError = getValidationError(validateUUID(id, 'event ID'));
  if (idError) {
    return idError;
  }

  try {
    const supabase = (auth.source === 'session'
      ? await createServerClient()
      : createAdminClient()) as unknown as AnySupabaseClient;
    const table = getTableName('event');
    const { data } = await fromTable(supabase, table).select('*').eq('id', id).maybeSingle();
    const existing = data as Record<string, unknown> | null;
    if (!existing) {
      return apiNotFound('Event not found');
    }
    const role = await eventManagementRole(
      auth.userId,
      existing as { id: string; user_id?: string | null; actor_id?: string | null },
      supabase
    );
    if (!role) {
      return apiError('You can only update events you organize or co-manage', 'FORBIDDEN', 403);
    }

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return apiValidationError('Send the event as a JSON object.');
    }
    const validated = eventSchema.parse(partial ? mergeEventPatch(existing, body) : body);
    const payload = await refineEventUpdate(
      buildEventUpdatePayload(validated as Record<string, unknown>),
      existing
    );
    // Publishing is the organizer's: a co-manager's edit keeps the status as it is.
    if (!mayChangeEventStatus(role)) {
      delete payload.status;
    }

    const { data: updated, error } = await fromTable(supabase, table)
      .update({ ...payload, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .single();
    if (error) {
      return handleSupabaseError(error);
    }
    return apiSuccess(updated);
  } catch (error) {
    if (error instanceof ZodError) {
      return apiValidationError('Invalid event data', { details: error.issues });
    }
    return handleApiError(error);
  }
}

export const PUT = (request: NextRequest, context: { params: Promise<{ id: string }> }) =>
  updateEvent(request, context, false);
export const PATCH = (request: NextRequest, context: { params: Promise<{ id: string }> }) =>
  updateEvent(request, context, true);
