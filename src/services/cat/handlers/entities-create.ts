/**
 * Entity CREATE handlers — one per creatable entity type.
 *
 * Split from entities.ts (which exceeded the 500-line service limit) along the
 * natural seam: making new things here, changing existing ones in
 * entities-manage.ts. Both are re-exported by entities.ts as one map. The rules
 * and the defaults are the form's: src/domain/entities/create.ts.
 */

import { isAssetType } from '@/config/assets';
import { toCauseCategory } from '@/config/causes';
import { DATABASE_TABLES } from '@/config/database-tables';
import { toServiceCategory } from '@/config/service-categories';
import { getUserActorId } from '@/domain/actors';
import { createEntityDraft, type CreatableType } from '@/domain/entities/create';
import { createResearchReview, reviewInputSchema } from '@/domain/research/reviews';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { readMoney } from '@/services/cat/action-money';
import { savedEntity, statusRefusal, storedNow } from '@/services/cat/entity-outcome';
import { createEvent } from './event-create';
import type { ActionHandler } from './types';
import { createVenue } from './venue-create';

type Row = Record<string, unknown>;

/**
 * The Cat reviews through the same domain call as the page, so self-review,
 * unlisted outputs and thin bodies are refused with the same words.
 */
const reviewResearch: ActionHandler = async (supabase, userId, _actorId, params) => {
  const parsed = reviewInputSchema.safeParse({
    verdict: params.verdict,
    body: params.body,
    output_link: params.output_link ?? null,
  });
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues.map(i => i.message).join('; ') };
  }
  // A review is signed by the PERSON, even when the Cat is acting in a group's
  // context: the insert policy only accepts the caller's own actor.
  const reviewerActorId = await getUserActorId(supabase, userId);
  if (!reviewerActorId) {
    return { success: false, error: 'No profile to sign the review with' };
  }
  const researchId = String(params.research_id ?? '');
  const result = await createResearchReview(
    supabase,
    researchId,
    userId,
    reviewerActorId,
    parsed.data
  );
  if (!result.ok) {
    return { success: false, error: result.message };
  }
  return {
    success: true,
    data: { ...result.review, displayMessage: `The review is posted: ${parsed.data.verdict}.` },
  };
};

/** Who the research names when the person did not say: their own name here. */
async function ownName(supabase: AnySupabaseClient, userId: string): Promise<string | undefined> {
  const { data } = await supabase
    .from(DATABASE_TABLES.PROFILES)
    .select('name, username')
    .eq('id', userId)
    .maybeSingle();
  return data?.name || data?.username || undefined;
}

type InputFrom = (
  params: Row,
  by: { supabase: AnySupabaseClient; userId: string }
) => Row | Promise<Row>;

/**
 * One create action: what the person said becomes the form's fields. Amounts
 * and their currency are read in one place (action-money.ts), so no action can
 * take francs for bitcoin again.
 */
function createAction(type: CreatableType, inputFrom: InputFrom): ActionHandler {
  return async (supabase, userId, actorId, params) => {
    const money = await readMoney(supabase, userId, type, params);
    if ('problem' in money) {
      return { success: false, error: `Nothing was saved. ${money.problem}` };
    }
    const result = await createEntityDraft({
      supabase,
      userId,
      actorId,
      entityType: type,
      input: {
        title: params.title,
        description: params.description,
        ...money.columns,
        ...(await inputFrom(params, { supabase, userId })),
      },
      publish: params.publish === true,
    });
    if (!result.ok) {
      return { success: false, error: result.message };
    }
    const { row, notPublished } = result;
    const problem = notPublished ? ` It was not published. ${statusRefusal(notPublished)}` : '';
    return { success: true, data: savedEntity(type, row, storedNow(type, row) + problem) };
  };
}

export const entityCreateHandlers: Record<string, ActionHandler> = {
  review_research: reviewResearch,
  create_event: createEvent,
  create_venue: createVenue,

  create_product: createAction('product', params => ({
    category: params.category,
    product_type: params.product_type,
  })),

  create_service: createAction('service', params => ({
    category: toServiceCategory(params.category),
    duration_minutes: params.duration_minutes,
  })),

  create_project: createAction('project', params => ({
    // The form asks for one; a person who only named the project has said this much.
    description: params.description || params.title,
    category: params.category,
  })),

  create_cause: createAction('cause', params => ({
    cause_category: toCauseCategory(params.cause_category ?? params.category),
  })),

  create_asset: createAction('asset', params => ({
    type: isAssetType(params.asset_type) ? params.asset_type : 'other',
    location: params.location,
  })),

  create_investment: createAction('investment', params => ({
    investment_type: params.investment_type,
  })),

  create_loan: createAction('loan', params => ({
    loan_type: params.loan_type,
    interest_rate: params.interest_rate,
  })),

  create_wishlist: createAction('wishlist', params => ({
    type: params.type,
    visibility: params.visibility,
    event_date: params.event_date,
  })),

  create_circle: createAction('circle', params => ({
    category: params.category,
    visibility: params.visibility,
  })),

  create_ai_assistant: createAction('ai_assistant', params => ({
    system_prompt: params.system_prompt,
    category: params.category,
    pricing_model: params.pricing_model,
  })),

  create_research: createAction('research', async (params, { supabase, userId }) => {
    const description = params.description || params.title;
    return {
      description,
      // The form asks for all of these; what was not said gets the usual answer.
      field: params.field || 'other',
      methodology: params.methodology || 'experimental',
      expected_outcome: params.expected_outcome || String(description ?? '').slice(0, 1000),
      timeline: params.timeline || 'medium_term',
      funding_model: params.funding_model || 'donation',
      progress_frequency: params.progress_frequency || 'monthly',
      transparency_level: params.transparency_level || 'progress',
      lead_researcher: params.lead_researcher || (await ownName(supabase, userId)),
      license: params.license || 'CC-BY-4.0',
      output_links: params.output_links,
      preregistration: params.preregistration,
    };
  }),
};
