/**
 * Public API — GET + PATCH /api/v1/projects/[id]
 *
 * See /api/v1/README.md for the v1 contract.
 *
 * PATCH began as status only, because publishing was one-way: Loki could create
 * a project here and had no way to take it back down. It now also takes the
 * words, links and pictures of the page, so an app the owner gave
 * `project.write` can keep them true. What money, ownership and visibility on
 * the profile need stays with the person: src/domain/projects/content-fields.ts
 * has the list and the reason.
 */

import { NextRequest } from 'next/server';
import { createEntityGetByIdHandler } from '@/lib/api/entityGetByIdHandler';
import { authorizeV1Write } from '@/lib/api/v1WriteAuth';
import { auditLog, AUDIT_ACTIONS } from '@/lib/api/auditLog';
import {
  apiError,
  apiNotFound,
  apiSuccess,
  apiValidationError,
  handleApiError,
  handleSupabaseError,
} from '@/lib/api/standardResponse';
import { validateUUID, getValidationError } from '@/lib/api/validation';
import { clientIpOrUndefined } from '@/lib/client-ip';
import { createAdminClient } from '@/lib/supabase/admin';
import { createServerClient } from '@/lib/supabase/server';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { updateProjectFromApi, type ApiUpdateResult } from '@/domain/projects/api-update';

export const GET = createEntityGetByIdHandler({ entityType: 'project' });

function refusal(result: Extract<ApiUpdateResult, { ok: false }>) {
  switch (result.reason) {
    case 'invalid':
      return apiValidationError(result.message);
    case 'forbidden':
      return apiError(result.message, 'FORBIDDEN', 403);
    case 'not_found':
      return apiNotFound(result.message);
    case 'database':
      return handleSupabaseError(result.error);
  }
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const gate = await authorizeV1Write(request, 'project.write');
  if ('response' in gate) {
    return gate.response;
  }
  const { auth } = gate;
  const { id } = await context.params;
  const idError = getValidationError(validateUUID(id, 'project ID'));
  if (idError) {
    return idError;
  }

  try {
    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return apiValidationError('Send the fields to change as a JSON object.');
    }
    // A bearer caller carries no Supabase session, so a cookie client would run
    // as anon and RLS would hide the row. Ownership is checked in
    // updateProjectFromApi instead, the pattern entityPostHandler documents.
    const supabase = (auth.source === 'session'
      ? await createServerClient()
      : createAdminClient()) as unknown as AnySupabaseClient;
    const result = await updateProjectFromApi(supabase, auth, id, body as Record<string, unknown>);
    if (!result.ok) {
      return refusal(result);
    }

    if (result.changed.length > 0) {
      void auditLog({
        action: AUDIT_ACTIONS.ENTITY_UPDATED,
        userId: auth.userId,
        entityType: 'project',
        entityId: id,
        metadata: { actorId: auth.boundActorId, source: auth.source, fields: result.changed },
        ipAddress: clientIpOrUndefined(request),
        userAgent: request.headers.get('user-agent') || undefined,
      });
    }
    // `changed: false` when the project already stood that way: a publisher
    // retrying an unpublish it already did should not read a failure.
    return apiSuccess({
      ...result.row,
      changed: result.changed.length > 0,
      changed_fields: result.changed,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
