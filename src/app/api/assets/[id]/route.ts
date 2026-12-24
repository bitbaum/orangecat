/**
 * Asset CRUD API Routes
 *
 * Uses generic entity handler from lib/api/entityCrudHandler.ts
 * Entity metadata comes from entity-registry (Single Source of Truth)
 *
 * Note: Assets use actor_id for ownership via useActorOwnership pattern
 *
 * Before refactoring: 214 lines
 * After refactoring: ~45 lines (79% reduction)
 */

import { coverFieldMapping } from '@/lib/entities/cover';
import { assetSchema } from '@/lib/validation';
import { createEntityCrudHandlers } from '@/lib/api/entityCrudHandler';
import {
  createUpdatePayloadBuilder,
  commonFieldMappings,
  entityTransforms,
} from '@/lib/api/buildUpdatePayload';

// Build update payload from validated asset data
//
// No status here. An edit used to work it out from the for-sale and for-rent
// boxes, so saving any change unpublished an asset its owner had published.
// Whether it is published belongs to /api/entities/asset/{id}/status alone.
const buildAssetUpdatePayload = createUpdatePayloadBuilder([
  { from: 'title' },
  { from: 'type' },
  { from: 'description', transform: entityTransforms.emptyStringToNull },
  { from: 'location', transform: entityTransforms.emptyStringToNull },
  commonFieldMappings.nullableNumber('estimated_value'),
  // Currency: only include if explicitly provided (don't override existing value)
  // Currency is for display/input only - all transactions are in BTC
  { from: 'currency' },
  commonFieldMappings.arrayField('documents', []), // Normalize null to empty array
  ...coverFieldMapping('asset'),
  // Sale / rental / deposit config — collected by the form and backed by real
  // `assets` columns, but previously dropped on both create and update (the form
  // silently didn't work). Now persisted. (Caught by the update-builder guard.)
  { from: 'is_for_sale' },
  commonFieldMappings.nullableNumber('sale_price_btc'),
  { from: 'is_for_rent' },
  commonFieldMappings.nullableNumber('rental_price_btc'),
  { from: 'rental_period_type' },
  { from: 'min_rental_period' },
  commonFieldMappings.nullableNumber('max_rental_period'),
  { from: 'requires_deposit' },
  commonFieldMappings.nullableNumber('deposit_amount_btc'),
  { from: 'show_on_profile' },
]);

// Create handlers using generic factory
const { GET, PUT, DELETE } = createEntityCrudHandlers({
  entityType: 'asset',
  schema: assetSchema,
  buildUpdatePayload: buildAssetUpdatePayload,
  ownershipField: 'actor_id',
  useActorOwnership: true,
  requireAuthForGet: true, // Assets require auth to view
  requireActiveStatus: false, // Assets don't filter by status='active'
});

export { GET, PUT, DELETE };
