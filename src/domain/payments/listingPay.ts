/**
 * How a listing can be paid, resolved on the server for its public page:
 * whether a Bitcoin payment can reach the owner, and the other ways to be
 * paid (Twint, PayPal, a bank account…) the owner shows. Spread into the
 * page's props, so both always travel together.
 */

import type { EntityType } from '@/config/entity-registry';
import { listPublicPaymentMethods, type PublicPaymentMethod } from './paymentMethodsService';
import { resolveSellerReceiveInfo, type SellerReceiveInfo } from './walletResolutionService';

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
