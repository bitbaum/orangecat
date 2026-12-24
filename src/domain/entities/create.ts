/**
 * Making a new thing for a caller that is not the form: the same schema, the
 * same create service, the same defaults. Everything starts as a draft and is
 * published, when asked, by the one road for that (./status.ts), so a new thing
 * is never announced as live while only its owner can open it.
 */

import type { z } from 'zod';
import { researchEntitySchema } from '@/config/entity-configs/research-config';
import { ENTITY_STATUS } from '@/config/database-constants';
import type { EntityType } from '@/config/entity-registry';
import { createAsset } from '@/domain/assets/service';
import { createEntity, withResolvedActor } from '@/domain/base/entityService';
import { createCause, createProduct, createService } from '@/domain/commerce/service';
import { isKeptPrivate } from '@/domain/entities/reach';
import { changeEntityStatus, type StatusChangeResult } from '@/domain/entities/status';
import { fieldWord } from '@/domain/entities/update';
import { createInvestment } from '@/domain/investments/service';
import { createLoan } from '@/domain/loans/service';
import { createProject } from '@/domain/projects/service';
import { insertResearch, RESEARCH_LIMIT_MESSAGE } from '@/domain/research/createResearch';
import { createWishlist } from '@/domain/wishlists/service';
import { fixableWriteError } from '@/lib/api/insertError';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import {
  aiAssistantSchema,
  assetSchema,
  circleSchema,
  investmentSchema,
  loanSchema,
  projectSchema,
  userCauseSchema,
  userProductSchema,
  userServiceSchema,
  wishlistSchema,
} from '@/lib/validation';
import { createAssistant } from '@/services/ai/assistant-service';
import type { ResearchEntityCreate } from '@/types/research';
import { logger } from '@/utils/logger';

type Row = Record<string, unknown>;

/** Events have their own road (a place, a crew, a cover); groups, wallets and documents too. */
export type CreatableType = Exclude<EntityType, 'event' | 'group' | 'wallet' | 'document'>;

interface Maker {
  supabase: AnySupabaseClient;
  userId: string;
  /** Who it belongs to: the person, or the organization they are acting for. */
  actorId: string;
}

/** The person can act on this message; anything else thrown is ours to fix. */
class CreateRefusal extends Error {}

/** One type's schema and service, joined so that each keeps its own types. */
function maker<S extends z.ZodType>(
  schema: S,
  insert: (by: Maker, data: z.output<S> & { _resolved_actor_id: string }) => Promise<unknown>
) {
  return async (by: Maker, input: Row): Promise<Row> => {
    const parsed = schema.safeParse(input);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const field = String(issue?.path[0] ?? '');
      throw new CreateRefusal(
        field && input[field] === undefined
          ? `The ${fieldWord(field)} is missing. Say what it should be.`
          : `The ${fieldWord(field) || 'form'} is not accepted: ${issue?.message ?? 'check it'}`
      );
    }
    const data = Object.assign({}, parsed.data, {
      _resolved_actor_id: by.actorId,
    }) as z.output<S> & { _resolved_actor_id: string };
    return (await insert(by, data)) as Row;
  };
}

/** The services name narrower types than their schemas give, as their routes do. */
const as = <T>(data: unknown): T => data as T;

const MAKERS: Record<CreatableType, (by: Maker, input: Row) => Promise<Row>> = {
  product: maker(userProductSchema, (by, data) =>
    createProduct(by.userId, as<Parameters<typeof createProduct>[1]>(data))
  ),
  service: maker(userServiceSchema, (by, data) =>
    createService(by.userId, as<Parameters<typeof createService>[1]>(data))
  ),
  cause: maker(userCauseSchema, (by, data) =>
    createCause(by.userId, as<Parameters<typeof createCause>[1]>(data))
  ),
  project: maker(projectSchema, (by, data) =>
    createProject(by.userId, as<Parameters<typeof createProject>[1]>(data), by.supabase)
  ),
  asset: maker(assetSchema, (by, data) =>
    createAsset(by.userId, as<Parameters<typeof createAsset>[1]>(data), by.supabase)
  ),
  investment: maker(investmentSchema, (by, data) =>
    createInvestment(
      by.userId,
      as<Parameters<typeof createInvestment>[1]>(data),
      as<Parameters<typeof createInvestment>[2]>(by.supabase)
    )
  ),
  loan: maker(loanSchema, (by, data) =>
    createLoan(
      by.userId,
      as<Parameters<typeof createLoan>[1]>(data),
      as<Parameters<typeof createLoan>[2]>(by.supabase)
    )
  ),
  wishlist: maker(wishlistSchema, (by, data) =>
    createWishlist(by.userId, as<Parameters<typeof createWishlist>[1]>(data), by.supabase)
  ),
  // The form's route inserts what its schema parsed; there is no service between.
  // The form also makes it live at once, which here has to be asked for.
  circle: maker(circleSchema, (by, data) =>
    createEntity(
      'circle',
      by.userId,
      withResolvedActor(data, { ...data, status: ENTITY_STATUS.DRAFT }),
      { client: by.supabase }
    )
  ),
  research: maker(researchEntitySchema, async (by, data) => {
    const row = await insertResearch(
      as<Parameters<typeof insertResearch>[0]>(by.supabase),
      by.userId,
      as<ResearchEntityCreate>(data),
      by.actorId
    );
    if (!row) {
      throw new CreateRefusal(RESEARCH_LIMIT_MESSAGE);
    }
    return row;
  }),
  // A new bot is active and private: its owner can talk to it at once.
  ai_assistant: maker(aiAssistantSchema, async (by, data) => {
    const result = await createAssistant(by.supabase, by.userId, data, { actorId: by.actorId });
    if (!result.ok) {
      throw result.dbError;
    }
    return result.data;
  }),
};

type CreateResult =
  | { ok: true; row: Row; notPublished?: Extract<StatusChangeResult, { ok: false }> }
  | { ok: false; message: string };

export async function createEntityDraft(
  by: Maker & { entityType: CreatableType; input: Row; publish?: boolean }
): Promise<CreateResult> {
  const { supabase, userId, entityType, publish } = by;
  // Empty is "not said": the schemas' optional fields and defaults want absence.
  const input = Object.fromEntries(
    Object.entries(by.input).filter(([, v]) => v !== undefined && v !== null && v !== '')
  );
  let row: Row;
  try {
    row = await MAKERS[entityType](by, input);
  } catch (error) {
    if (error instanceof CreateRefusal) {
      return { ok: false, message: `Nothing was saved. ${error.message}` };
    }
    logger.error(`Creating a ${entityType} failed`, { userId, error });
    const fixable = fixableWriteError(error);
    return {
      ok: false,
      message: fixable
        ? `Nothing was saved. ${fixable.message}`
        : 'Nothing was saved. Try again in a moment.',
    };
  }
  if (!publish) {
    return { ok: true, row };
  }
  const published = await changeEntityStatus({
    supabase,
    userId,
    entityType,
    id: String(row.id),
    status: ENTITY_STATUS.ACTIVE,
    open: !isKeptPrivate(entityType, row),
  });
  return published.ok
    ? { ok: true, row: published.row }
    : { ok: true, row, notPublished: published };
}
