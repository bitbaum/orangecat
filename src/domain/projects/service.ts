import { coverColumn } from '@/lib/entities/cover';
import { listEntityPage, createEntity, withResolvedActor } from '@/domain/base/entityService';
import { PROJECT_STATUS } from '@/config/project-statuses';
import { STATUS } from '@/config/database-constants';
import type { ProjectData } from '@/lib/validation';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { PLATFORM_DEFAULT_CURRENCY } from '@/config/currencies';
import { normalizeDate } from '@/lib/api/helpers';
import { createServerClient } from '@/lib/supabase/server';
import { enrichProjectsWithSettledFunding } from '@/services/wallets/project-funding';

export async function listProjectsPage(
  limit: number,
  offset: number,
  userId?: string,
  /**
   * Whether to include the requester's drafts. Must be derived from
   * `shouldIncludeDrafts(requestedUserId, authenticatedUserId)` at the
   * API-route layer — never trust the raw `?user_id=` query param.
   * Default false so callers that forget the check don't leak drafts.
   */
  includeOwnDrafts = false
) {
  // Plain '*' — no profile join. The `projects` table has no FK on user_id
  // (only actor_id → actors), so the embedded `profiles:user_id(...)` syntax
  // produced a 500. Detail-view (GET /api/projects/[id]) fetches the profile
  // in a separate query; list-view cards don't read profile fields.
  const result = await listEntityPage('project', {
    limit,
    offset,
    userId,
    includeOwnDrafts,
    publicStatuses: [PROJECT_STATUS.ACTIVE],
  });

  // Honest funding figures from the settled ledger — the raised_amount column
  // is dead (nothing writes it), so lists fed by this service would show 0
  // regardless of real funding.
  const supabase = (await createServerClient()) as unknown as AnySupabaseClient;
  const items = await enrichProjectsWithSettledFunding(
    supabase,
    result.items as Array<{ id: string; currency?: string | null }>
  );

  return { items, total: result.total };
}

export async function createProject(
  userId: string,
  payload: ProjectData,
  // Optional client override — the API layer passes the service-role client for
  // bearer-authenticated callers (no Supabase session → RLS would block the
  // insert). Omitted for session-auth callers, which fall back to the RLS-scoped
  // server client. Authorization is enforced at the API layer before this runs.
  client?: AnySupabaseClient
) {
  return createEntity(
    'project',
    userId,
    withResolvedActor(payload, {
      user_id: userId,
      title: payload.title,
      description: payload.description,
      goal_amount: payload.goal_amount ?? null,
      currency: payload.currency ?? PLATFORM_DEFAULT_CURRENCY,
      funding_purpose: payload.funding_purpose ?? null,
      work_status: payload.work_status ?? null,
      bitcoin_address: payload.bitcoin_address ?? null,
      lightning_address: payload.lightning_address ?? null,
      website_url: payload.website_url ?? null,
      source_url: payload.source_url || null,
      logo_url: payload.logo_url || null,
      ...coverColumn('project', payload),
      category: payload.category ?? null,
      tags: payload.tags ?? [],
      // The create wizard asks for both; only the edit route used to save them.
      start_date: normalizeDate(payload.start_date),
      target_completion: normalizeDate(payload.target_completion),
      status: payload.status ?? STATUS.PROJECTS.DRAFT,
      // Respect the form's profile-visibility toggle; DB default (true) would
      // otherwise always win and ignore an unchecked box.
      show_on_profile: payload.show_on_profile ?? true,
    }),
    client ? { client } : undefined
  );
}

/**
 * The PostgREST filter for "projects this account owns".
 *
 * Ownership is the actor (`actor_id`), not the creating account (`user_id`):
 * a page set up for someone else is created by the steward and owned by the
 * person once she claims it (ADR-0005), and a group's project is created by a
 * member. Two profile surfaces filtered by `user_id` and showed a freshly
 * claimed owner "Projects 0" (walked live 2026-09-11). Rows from before actors
 * existed carry no actor and fall back to the creator.
 */
export function ownedProjectsFilter(actorId: string, userId: string): string {
  return `actor_id.eq.${actorId},and(actor_id.is.null,user_id.eq.${userId})`;
}
