/**
 * How a listing can be paid, resolved on the server for its public page:
 * whether a Bitcoin payment can reach the owner, and the other ways to be
 * paid (Twint, PayPal, a bank account…) the owner shows. Spread into the
 * page's props, so both always travel together.
 */

import type { EntityType } from '@/config/entity-registry';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { listPublicPaymentMethods, type PublicPaymentMethod } from './paymentMethodsService';
import {
  getSellerUserId,
  resolveSellerReceiveInfo,
  type SellerReceiveInfo,
} from './walletResolutionService';

export interface ListingPay {
  sellerReceive: SellerReceiveInfo | null;
  otherMethods: PublicPaymentMethod[];
}

export async function resolveListingPay(
  entityType: EntityType,
  entityId: string,
  ownerUserId: string | null | undefined
): Promise<ListingPay> {
  const [sellerReceive, otherMethods] = await Promise.all([
    resolveSellerReceiveInfo(entityType, entityId),
    ownerUserId ? listPublicPaymentMethods(ownerUserId) : Promise.resolve([]),
  ]);
  return { sellerReceive, otherMethods };
}

export interface ProjectPay extends ListingPay {
  /** The account a payment on this page is for. Null: nobody can be paid here. */
  payeeUserId: string | null;
}

/**
 * Who a project's page offers to pay, and how.
 *
 * The account is the one the server records a payment for (getSellerUserId:
 * the owning actor's), never `projects.user_id`: that column names whoever
 * created the row, and for a page set up for somebody else it stays that
 * person after the owner takes over. Reading the ways to be paid from it put
 * a helper's Twint on another person's project.
 *
 * A page its owner has not taken over receives nothing (ADR-0005), and says
 * so in its band. It gets no way to pay at all.
 */
export async function resolveProjectPay(
  supabase: AnySupabaseClient,
  projectId: string,
  unclaimed: boolean
): Promise<ProjectPay> {
  const payeeUserId = unclaimed
    ? null
    : await getSellerUserId(
        supabase as Parameters<typeof getSellerUserId>[0],
        'project',
        projectId
      );
  if (!payeeUserId) {
    return { payeeUserId: null, sellerReceive: null, otherMethods: [] };
  }
  return { payeeUserId, ...(await resolveListingPay('project', projectId, payeeUserId)) };
}
