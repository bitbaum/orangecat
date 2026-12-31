/**
 * Config + types for the generic public entity detail page. Extracted from
 * PublicEntityDetailPage.tsx to keep that component under 300 lines. This is
 * the SSOT for what each entity's detail page is *configured* with; the page
 * component consumes it. Re-exported from PublicEntityDetailPage for
 * back-compat with existing importers.
 */
import { createServerClient } from '@/lib/supabase/server';
import { applyVisibility, type VisibilityFilter } from '@/lib/entities/visibility';
import { getTableName, type EntityType } from '@/config/entity-registry';
import type { ReactNode } from 'react';

// Color theme → semantic class mapping. The four colorTheme values in
// ENTITY_REGISTRY now all resolve to the same neutral chrome — the
// rebrand commits to monochromatic surfaces, status colors only for
// actual status. Anything that wants a chromatic accent should opt in
// via renderHeaderIcon, not the global icon-box theme.
const NEUTRAL_THEME = { bg: 'bg-surface-raised', icon: 'text-fg-primary', text: 'text-fg-primary' };

export const THEME_CLASSES: Record<string, { bg: string; icon: string; text: string }> = {
  tiffany: NEUTRAL_THEME,
  rose: NEUTRAL_THEME,
  orange: NEUTRAL_THEME,
  green: NEUTRAL_THEME,
};

export const PAGE_SURFACE_CLASSES: Record<string, string> = {
  tiffany: 'bg-surface-page',
  rose: 'bg-surface-page',
  orange: 'bg-surface-page',
  green: 'bg-surface-page',
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a row from any of 15 entity tables, rendered by per-type configs; typing it needs a config generic per type (unknown here = 104 render errors)
export type EntityData = Record<string, any>;

export interface EntityDetailConfig {
  entityType: EntityType;
  /** Label for the owner card (e.g., "Seller", "Provider", "Organizer") */
  ownerLabel?: string;
  /** Label for the timestamps card (e.g., "Listed") */
  createdLabel?: string;
  /** Description card title; defaults to "About this <kind>" from the registry name. */
  descriptionTitle?: string;
  /** Back link text override */
  backText?: string;
  /** Back link href override */
  backHref?: string;
  /** Extra JSON-LD properties derived from entity data */
  getJsonLdExtra?: (entity: EntityData) => Record<string, unknown>;
  /** Override the themed icon box in the header (e.g., a cover image) */
  renderHeaderIcon?: (entity: EntityData) => ReactNode;
  /**
   * Ordered cover image URLs (cover first) for the full-width hero, rendered
   * below the header. Leave it unset: the page reads the kind's cover and
   * gallery from ENTITY_COVER (entityCoverImages). Set it only to opt out
   * (return []) — the page then shows the header icon alone.
   */
  getCoverImages?: (entity: EntityData) => string[];
  /** Header badges/extra info (e.g., date for events, category for products) */
  renderHeaderExtra?: (entity: EntityData) => ReactNode;
  /** Entity-specific detail cards below description */
  /**
   * `payable` is true when the seller has a connected wallet — gate pay CTAs on it.
   * `isOwner` is true when the viewer owns this entity — render management
   * affordances (e.g. add/edit sub-items) instead of the read-only view.
   */
  renderDetails?: (
    entity: EntityData,
    payable: boolean,
    isOwner: boolean,
    isSignedIn: boolean
  ) => ReactNode;
  /**
   * Resolve the entity's price for the payment section, in its OWN currency
   * (NOT BTC — there is no price_btc column). Returns null when the entity has
   * no fixed price (e.g. contribution entities). The buyer is charged the
   * BTC-converted amount server-side; this only drives display.
   */
  getPrice?: (entity: EntityData) => { amount: number; currency: string } | null;
  /**
   * Owner-only: a pre-filled Solon proposal for this entity (e.g. a research
   * milestone vote). Its presence is what shows the Solon card for the type.
   */
  getSolonDraft?: (
    entity: EntityData,
    pageUrl: string
  ) => { title?: string; body: string; category: string };
  /**
   * Extra sidebar cards rendered after EntityShare (e.g., Quick Stats, CTAs).
   * `contactHref` opens a message to the owner about this listing (the owner
   * card's "Ask … about this"); null for the owner, or an owner nobody can
   * message. A loan's visitor action IS that message.
   */
  renderSidebarExtra?: (
    entity: EntityData,
    isOwner: boolean,
    isSignedIn: boolean,
    contactHref: string | null
  ) => ReactNode;
  /** Select columns for metadata query (defaults to 'title, description, price_btc') */
  metadataSelect?: string;
  /** View route for sign-in redirect */
  getViewRoute?: (id: string) => string;
  /**
   * Override default visibility filter. Defaults to `status = active`. An
   * array value means "any of these" — an investment is live as open, funded
   * or active, and a page that only knew `active` 404'd every freshly
   * published offering (publishing sets `open`).
   */
  visibilityFilter?: VisibilityFilter;
  /** True for a row its owner may not change or delete (a debt still open): no owner bar. */
  isFixed?: (entity: EntityData) => boolean;
  /** Whether to show the payment section in the sidebar (default: true) */
  showPaymentSection?: boolean;
  /**
   * Per-entity override of the above: false hides the payment section for
   * THIS entity. A free event has nothing to pay, and the section told its
   * guests "Sign in to buy a ticket" or "hasn't connected a wallet yet".
   */
  paymentSectionFor?: (entity: EntityData) => boolean;
  /**
   * True when the payment section stays where the desktop has it on a phone
   * too: after everything else. For a kind that is not paid for first (a bot
   * is talked to; supporting it is an extra).
   */
  payLastOnPhone?: boolean;
  /**
   * True when a visitor should see no payment section at all unless a wallet
   * can be reached. A support card that only says "hasn't connected a wallet
   * yet" reads as broken on a page whose action is elsewhere (a companion's is
   * Talk). The owner still sees the section, which tells them how to add one.
   */
  paymentNeedsWallet?: boolean;
  /** The support card's title, when the entity itself is what is supported ("Support Mira"). */
  supportTitle?: (entity: EntityData) => string;
  /**
   * What a visitor needs before anything else, rendered first in the main
   * column — above the description. An event's guest arrives from a link in a
   * group chat to learn when, where, and to get in; a paragraph of prose ahead
   * of that pushed all three below the first screen of a phone.
   */
  renderLead?: (entity: EntityData, isOwner: boolean, isSignedIn: boolean) => ReactNode;
  /**
   * The header's status badge. Default: the raw status. Return null to show
   * none — "Published" tells a visitor nothing; "Full" tells them everything.
   */
  statusBadge?: (entity: EntityData, isOwner: boolean) => string | null;
  /**
   * Mobile-only sticky bottom CTA. On <md the page renders a fixed
   * bottom bar so the primary visitor action is one tap from any scroll
   * position. When omitted: defaults to a "Support" button anchored to
   * the payment section (suppressed when showPaymentSection is false).
   * Pass an entity-aware getter for actions that depend on entity data or
   * on the visitor (e.g. loans → a message to the lister, through sign-in
   * when signed out; `contactHref` as for renderSidebarExtra). Returning
   * null suppresses the bar entirely. Never rendered for the owner.
   */
  mobileStickyCTA?:
    | { label: string; href: string }
    | ((
        entity: EntityData,
        isSignedIn: boolean,
        contactHref: string | null
      ) => { label: string; href: string } | null)
    | null;
}

/**
 * Fetch entity data for metadata generation
 */
/**
 * A status only the owner needs: "Active" is the owner's word and tells a buyer
 * nothing (an active listing is simply the listing). For entities whose status
 * never changes a visitor's plans; events say "Full" or "Cancelled" instead.
 */
export const ownerOnlyStatus = (entity: EntityData, isOwner: boolean): string | null =>
  isOwner ? ((entity.status as string | null) ?? null) : null;

export async function fetchEntityForMetadata(
  entityType: EntityType,
  id: string,
  select?: string,
  visibilityFilter?: VisibilityFilter
) {
  const supabase = await createServerClient();
  const query = supabase
    .from(getTableName(entityType))
    .select(select || 'title, description')
    .eq('id', id);
  const { data } = await applyVisibility(query, visibilityFilter).single();
  return data as EntityData | null;
}

export { applyVisibility, type VisibilityFilter };
