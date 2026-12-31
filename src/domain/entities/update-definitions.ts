/**
 * What an edit may change, for every type the entity form edits: the schema
 * that checks the values and the builder that turns them into columns. The PUT
 * routes and the Cat's update_entity both read this, so the Cat can change
 * exactly what the form can, by the same rules.
 *
 * No builder gives `status` a default: an edit that leaves it out used to
 * unpublish a live thing. Going live and coming back belong to ./status.ts.
 */

import type { z } from 'zod';
import type { EntityType } from '@/config/entity-registry';
import { buildEventUpdatePayload } from '@/domain/events/update-payload';
import {
  commonFieldMappings,
  createUpdatePayloadBuilder,
  entityTransforms,
} from '@/lib/api/buildUpdatePayload';
import { coverFieldMapping } from '@/lib/entities/cover';
import {
  aiAssistantSchema,
  assetSchema,
  circleSchema,
  eventSchema,
  investmentSchema,
  loanSchema,
  projectSchema,
  userCauseSchema,
  userProductSchema,
  userServiceSchema,
  wishlistUpdateSchema,
} from '@/lib/validation';

interface EntityUpdateDefinition {
  schema: z.ZodObject;
  buildUpdatePayload: ReturnType<typeof createUpdatePayloadBuilder>;
}

/**
 * Types whose edit goes another way: wallets and organizations have rules of
 * their own, research and documents a service of their own.
 */
type OwnUpdatePath = 'wallet' | 'group' | 'research' | 'document';

export type FormEditedType = Exclude<EntityType, OwnUpdatePath>;

export const ENTITY_UPDATES: Record<FormEditedType, EntityUpdateDefinition> = {
  product: {
    schema: userProductSchema,
    buildUpdatePayload: createUpdatePayloadBuilder([
      { from: 'title' },
      { from: 'description', transform: entityTransforms.emptyStringToNull },
      { from: 'price' },
      // Currency: only include if explicitly provided (don't override existing value)
      // Currency is for display/input only - all transactions are in BTC
      { from: 'currency' },
      { from: 'product_type', default: 'physical' },
      commonFieldMappings.arrayField('images', []),
      ...coverFieldMapping('product'),
      { from: 'inventory_count', default: -1 },
      { from: 'fulfillment_type', default: 'manual' },
      { from: 'category', transform: entityTransforms.emptyStringToNull },
      commonFieldMappings.arrayField('tags', []),
      // No default: a partial PUT that omits `status` must keep the row's existing
      // status. A `default: 'draft'` silently unpublished active entities on edit
      // (same bug the events builder already fixed). Status transitions go through
      // the dedicated /api/entities/[type]/[id]/status endpoint, not this builder.
      { from: 'status' },
      { from: 'is_featured', default: false },
      { from: 'show_on_profile' },
    ]),
  },

  service: {
    schema: userServiceSchema,
    buildUpdatePayload: createUpdatePayloadBuilder([
      { from: 'title' },
      { from: 'description', transform: entityTransforms.emptyStringToNull },
      { from: 'category' },
      commonFieldMappings.nullableNumber('hourly_rate'),
      commonFieldMappings.nullableNumber('fixed_price'),
      // Currency: only include if explicitly provided (don't override existing value)
      // Currency is for display/input only - all transactions are in BTC
      { from: 'currency' },
      commonFieldMappings.nullableNumber('duration_minutes'),
      { from: 'availability_schedule' },
      { from: 'service_location_type' },
      { from: 'service_area', transform: entityTransforms.emptyStringToNull },
      commonFieldMappings.arrayField('images', []),
      ...coverFieldMapping('service'),
      commonFieldMappings.arrayField('portfolio_links', []),
      { from: 'show_on_profile' },
      // Status omitted intentionally — UPDATE that drops the field should keep
      // the existing row's status. Previous default:'draft' did the opposite of
      // its own comment: it silently unpublished active services on partial PUT.
      // Status transitions go through /api/entities/service/{id}/status.
      { from: 'status' },
    ]),
  },

  cause: {
    schema: userCauseSchema,
    buildUpdatePayload: createUpdatePayloadBuilder([
      { from: 'title' },
      { from: 'description', transform: entityTransforms.emptyStringToNull },
      { from: 'cause_category' },
      commonFieldMappings.nullableNumber('goal_amount'),
      // Currency: only include if explicitly provided (don't override existing value)
      // Currency is for display/input only - all transactions are in BTC
      { from: 'currency' },
      { from: 'bitcoin_address', transform: entityTransforms.emptyStringToNull },
      { from: 'lightning_address', transform: entityTransforms.emptyStringToNull },
      { from: 'distribution_rules' },
      commonFieldMappings.arrayField('beneficiaries', []),
      ...coverFieldMapping('cause'),
      // No default — see the product's note: a status default unpublishes on partial PUT.
      { from: 'status' },
      { from: 'show_on_profile' },
    ]),
  },

  project: {
    schema: projectSchema,
    buildUpdatePayload: createUpdatePayloadBuilder([
      { from: 'title' },
      { from: 'description', transform: entityTransforms.emptyStringToNull },
      commonFieldMappings.nullableNumber('goal_amount'),
      // Currency (display/input only): written only when provided, never defaulted.
      { from: 'currency' },
      { from: 'funding_purpose', transform: entityTransforms.emptyStringToNull },
      { from: 'work_status', transform: entityTransforms.emptyStringToNull },
      { from: 'bitcoin_address', transform: entityTransforms.emptyStringToNull },
      { from: 'lightning_address', transform: entityTransforms.emptyStringToNull },
      commonFieldMappings.urlField('website_url'),
      commonFieldMappings.urlField('source_url'),
      commonFieldMappings.urlField('logo_url'),
      ...coverFieldMapping('project'),
      { from: 'category', transform: entityTransforms.emptyStringToNull },
      commonFieldMappings.arrayField('tags', []),
      commonFieldMappings.dateField('start_date'), // Normalize date fields
      commonFieldMappings.dateField('target_completion'),
      { from: 'show_on_profile' },
    ]),
  },

  // No status here. An edit used to work it out from the for-sale and for-rent
  // boxes, so saving any change unpublished an asset its owner had published.
  // Whether it is published belongs to /api/entities/asset/{id}/status alone.
  asset: {
    schema: assetSchema,
    buildUpdatePayload: createUpdatePayloadBuilder([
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
    ]),
  },

  ai_assistant: {
    schema: aiAssistantSchema,
    buildUpdatePayload: createUpdatePayloadBuilder([
      // Basic Info
      { from: 'title' },
      { from: 'description', transform: entityTransforms.emptyStringToNull },
      { from: 'category', transform: entityTransforms.emptyStringToNull },
      commonFieldMappings.arrayField('tags', []),
      ...coverFieldMapping('ai_assistant'),
      // AI Configuration
      { from: 'system_prompt' },
      { from: 'welcome_message', transform: entityTransforms.emptyStringToNull },
      commonFieldMappings.arrayField('personality_traits', []),
      // knowledge_base_urls intentionally not mapped — see lib/validation/ai.ts.
      // Model Preferences
      { from: 'model_preference', default: 'any' },
      { from: 'max_tokens_per_response', default: 1000 },
      { from: 'temperature', default: 0.7 },
      // Compute Configuration
      { from: 'compute_provider_type', default: 'api' },
      commonFieldMappings.uuidField('compute_provider_id'), // UUID field - normalize empty strings
      { from: 'api_provider', transform: entityTransforms.emptyStringToNull },
      // Pricing
      { from: 'pricing_model', default: 'per_message' },
      { from: 'price_per_message', default: 0 },
      { from: 'price_per_1k_tokens', default: 0 },
      { from: 'subscription_price', default: 0 },
      { from: 'free_messages_per_day', default: 0 },
      // Visibility & Status
      // No default — see the product's note: a status default unpublishes on partial PUT.
      { from: 'status' },
      // Same rule for visibility: a title-only PUT must not turn a public companion private.
      { from: 'is_public' },
      { from: 'is_featured', default: false },
      // Bitcoin Payment Info
      { from: 'lightning_address', transform: entityTransforms.emptyStringToNull },
      { from: 'bitcoin_address', transform: entityTransforms.emptyStringToNull },
    ]),
  },

  circle: {
    schema: circleSchema,
    buildUpdatePayload: createUpdatePayloadBuilder([
      { from: 'title' },
      { from: 'description', transform: entityTransforms.emptyStringToNull },
      { from: 'category', transform: entityTransforms.emptyStringToNull },
      { from: 'visibility' },
      ...coverFieldMapping('circle'),
      commonFieldMappings.arrayField('tags', []),
      // No default — see the product's note. Here a `default: 'active'` was the
      // opposite hazard: a partial PUT could silently re-activate a paused circle.
      { from: 'status' },
    ]),
  },

  loan: {
    schema: loanSchema,
    buildUpdatePayload: createUpdatePayloadBuilder([
      { from: 'title' },
      { from: 'description', transform: entityTransforms.emptyStringToNull },
      commonFieldMappings.uuidField('loan_category_id'), // UUID field - normalize empty strings
      { from: 'original_amount' },
      // Not clearable: the column is NOT NULL, and a loan always owes something.
      { from: 'remaining_balance' },
      commonFieldMappings.nullableNumber('interest_rate'),
      { from: 'bitcoin_address', transform: entityTransforms.emptyStringToNull },
      { from: 'lightning_address', transform: entityTransforms.emptyStringToNull },
      // Currency: only include if explicitly provided (don't override existing value)
      // Currency is for display/input only - all transactions are in BTC
      { from: 'currency' },
      { from: 'fulfillment_type' },
      { from: 'loan_type' },
      ...coverFieldMapping('loan'),
      // Refinancing fields (existing_refinance loans). createLoan persists these, but
      // the update builder omitted them — so editing a refinance loan silently dropped
      // its lender/rate details. (Caught by entity-update-builder-coverage guard.)
      { from: 'current_lender', transform: entityTransforms.emptyStringToNull },
      commonFieldMappings.nullableNumber('current_interest_rate'),
      commonFieldMappings.nullableNumber('desired_rate'),
      // Loan-specific fields
      { from: 'lender_name', transform: entityTransforms.emptyStringToNull },
      { from: 'loan_number', transform: entityTransforms.emptyStringToNull },
      commonFieldMappings.dateField('origination_date'), // Normalize date if present
      commonFieldMappings.dateField('maturity_date'), // Normalize date if present
      commonFieldMappings.nullableNumber('monthly_payment'),
      commonFieldMappings.nullableNumber('minimum_offer_amount'),
      { from: 'preferred_terms', transform: entityTransforms.emptyStringToNull },
      // UPDATE never re-applies create defaults — same fix as 4bf52070 on
      // wishlists. Earlier `default: true` here silently flipped private/
      // non-negotiable loans back to public+negotiable on partial PUT.
      { from: 'is_public' },
      { from: 'is_negotiable' },
      { from: 'show_on_profile' },
      { from: 'contact_method' },
    ]),
  },

  investment: {
    schema: investmentSchema,
    buildUpdatePayload: createUpdatePayloadBuilder([
      { from: 'title' },
      { from: 'description', transform: entityTransforms.emptyStringToNull },
      { from: 'investment_type' },
      { from: 'target_amount' },
      { from: 'minimum_investment' },
      commonFieldMappings.nullableNumber('maximum_investment'),
      commonFieldMappings.nullableNumber('expected_return_rate'),
      { from: 'return_frequency' },
      commonFieldMappings.nullableNumber('term_months'),
      commonFieldMappings.dateField('end_date'),
      { from: 'risk_level' },
      { from: 'terms', transform: entityTransforms.emptyStringToNull },
      ...coverFieldMapping('investment'),
      { from: 'bitcoin_address', transform: entityTransforms.emptyStringToNull },
      { from: 'lightning_address', transform: entityTransforms.emptyStringToNull },
      { from: 'currency' },
      { from: 'is_public', default: false },
      // No default — see the product's note: a status default unpublishes on partial PUT.
      { from: 'status' },
    ]),
  },

  // UPDATE never re-applies defaults — that's CREATE's job. Earlier this
  // builder hardcoded `visibility:'public'` and `is_active:true`, which
  // silently flipped private/draft wishlists back to public+active on any
  // partial PUT (form omits a field, partial REST update, etc.). Same bug
  // class as the create-path privacy bug fixed in c9897f9a, on the edit
  // path. Omitted fields now keep their existing DB value, which is what
  // every other PUT route should also do.
  wishlist: {
    schema: wishlistUpdateSchema,
    buildUpdatePayload: createUpdatePayloadBuilder([
      { from: 'title' },
      { from: 'description', transform: entityTransforms.emptyStringToNull },
      { from: 'type' },
      { from: 'visibility' },
      commonFieldMappings.dateField('event_date'),
      ...coverFieldMapping('wishlist'),
      { from: 'is_active' },
    ]),
  },

  event: { schema: eventSchema, buildUpdatePayload: buildEventUpdatePayload },
};

export function isFormEdited(type: EntityType): type is FormEditedType {
  return type in ENTITY_UPDATES;
}
