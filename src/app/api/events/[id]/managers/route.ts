/**
 * An event's co-managers.
 *
 * GET    /api/events/[id]/managers                  — the list (organizer and co-managers)
 * POST   /api/events/[id]/managers { username | name } — add one (organizer only)
 * DELETE /api/events/[id]/managers { managerId }    — remove one (organizer only)
 *
 * A `name` with no account makes a profile claim and returns its link, to the
 * organizer only. Nothing is sent to anyone.
 */
import { NextRequest } from 'next/server';
import { apiSuccess, apiError, apiRateLimited } from '@/lib/api/standardResponse';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { getAuthenticatedUserId } from '@/lib/api/authHelpers';
import { createServerClient } from '@/lib/supabase/server';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { eventManagementRole, isEventOrganizer } from '@/domain/events/managers';
import {
  addEventCoManager,
  listEventCoManagers,
  removeEventCoManager,
} from '@/domain/events/co-managers';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { logger } from '@/utils/logger';

type Ctx = { params: Promise<{ id: string }> };

async function loadEvent(id: string) {
  const supabase = (await createServerClient()) as unknown as AnySupabaseClient;
  const { data } = await supabase
    .from(ENTITY_REGISTRY.event.tableName)
    .select('id, user_id, actor_id')
    .eq('id', id)
    .maybeSingle();
  return {
    supabase,
    event: data as { id: string; user_id: string | null; actor_id: string | null } | null,
  };
}

export async function GET(_request: NextRequest, { params }: Ctx) {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return apiError('Unauthorized', 'UNAUTHORIZED', 401);
  }
  try {
    const { id } = await params;
    const { supabase, event } = await loadEvent(id);
    if (!event) {
      return apiError('Event not found', 'NOT_FOUND', 404);
    }
    const role = await eventManagementRole(userId, event, supabase);
    if (!role) {
      return apiError(
        'Only the people who run this event can see its co-managers',
        'FORBIDDEN',
        403
      );
    }
    const managers = await listEventCoManagers(id);
    // The claim link is the organizer's to hand on.
    return apiSuccess({
      managers: role === 'organizer' ? managers : managers.map(m => ({ ...m, claimPath: null })),
    });
  } catch (error) {
    logger.error('Failed to list event co-managers', error, 'EventManagers');
    return apiError('Failed to load the co-managers', 'EVENT_MANAGERS_LIST_FAILED', 500);
  }
}

async function organizerGate(request: NextRequest, params: Ctx['params']) {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return { response: apiError('Unauthorized', 'UNAUTHORIZED', 401) };
  }
  const rl = await rateLimitWriteAsync(userId);
  if (!rl.success) {
    return {
      response: apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl)),
    };
  }
  const { id } = await params;
  const { supabase, event } = await loadEvent(id);
  if (!event) {
    return { response: apiError('Event not found', 'NOT_FOUND', 404) };
  }
  if (!(await isEventOrganizer(userId, event, supabase))) {
    return {
      response: apiError('Only the organizer can change the co-managers', 'FORBIDDEN', 403),
    };
  }
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  return { userId, event, body };
}

export async function POST(request: NextRequest, { params }: Ctx) {
  const gate = await organizerGate(request, params);
  if ('response' in gate) {
    return gate.response;
  }
  try {
    const { userId, event, body } = gate;
    const result = await addEventCoManager({
      eventId: event.id,
      addedBy: userId,
      organizerUserId: event.user_id,
      username: typeof body.username === 'string' ? body.username : undefined,
      personName: typeof body.name === 'string' ? body.name : undefined,
    });
    if (!result.ok) {
      const status = result.code === 'failed' ? 500 : result.code === 'not_found' ? 404 : 400;
      return apiError(result.message, `EVENT_MANAGER_${result.code.toUpperCase()}`, status);
    }
    return apiSuccess({ manager: result.manager }, { status: 201 });
  } catch (error) {
    logger.error('Failed to add event co-manager', error, 'EventManagers');
    return apiError('Failed to add the co-manager', 'EVENT_MANAGERS_CREATE_FAILED', 500);
  }
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  const gate = await organizerGate(request, params);
  if ('response' in gate) {
    return gate.response;
  }
  try {
    const { event, body } = gate;
    const result = await removeEventCoManager({
      eventId: event.id,
      managerId: typeof body.managerId === 'string' ? body.managerId : undefined,
    });
    if (!result.ok) {
      return apiError(result.message ?? 'Not a co-manager', 'NOT_FOUND', 404);
    }
    return apiSuccess({ removed: true });
  } catch (error) {
    logger.error('Failed to remove event co-manager', error, 'EventManagers');
    return apiError('Failed to remove the co-manager', 'EVENT_MANAGERS_DELETE_FAILED', 500);
  }
}
