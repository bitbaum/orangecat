import type { EntityType } from '@/config/entity-registry';
import { STATUS } from '@/config/database-constants';
import { EVENT_PUBLIC_STATUSES } from '@/config/events';
import { INVESTMENT_PUBLIC_STATUSES } from '@/config/investments';
import { PROJECT_PUBLICLY_VISIBLE_STATUSES } from '@/config/project-statuses';
import type { VisibilityFilter } from '@/lib/entities/visibility';

/**
 * Which rows of an entity type a STRANGER may see — the one rule shared by the
 * public detail page (PublicEntityDetailPage) and the sitemap.
 *
 * Types not listed here are public when `status` is active. The ones listed
 * have their own switch: a companion or a loan can be active and still
 * private. The sitemap used to apply the status rule to every type, so it
 * handed search engines private companions whose pages answer 404 to anyone
 * but their owner (found on orangecat.ch, 2026-10-03: /companions/0af443fc…).
 *
 * A loan's switch is added to the status rule, not swapped for it: with
 * `is_public` alone, cancelled loans stayed open to strangers and listed in the
 * sitemap while search and Discover hid them (orangecat.ch, 2026-11-12).
 */
export const PUBLIC_VISIBILITY: Partial<Record<EntityType, VisibilityFilter>> = {
  ai_assistant: [
    { column: 'is_public', value: true },
    { column: 'status', value: STATUS.AI_ASSISTANTS.ACTIVE },
  ],
  loan: [
    { column: 'is_public', value: true },
    { column: 'status', value: STATUS.LOANS.ACTIVE },
  ],
};

const ACTIVE = { column: 'status', value: STATUS.PRODUCTS.ACTIVE } as const;

/**
 * What a row must look like before somebody who does not own it can open its
 * page, for EVERY type: the page's own filter and the database's read policy
 * together. The page filter alone is not enough. An investment that is open
 * but not `is_public`, or a circle that is active but unlisted, passes its
 * page's filter and is still refused by the database, so a stranger gets a 404.
 *
 * Null: no public page at all (/documents/<id> sends its owner to their
 * dashboard).
 */
export const STRANGER_VISIBILITY: Record<EntityType, VisibilityFilter | null> = {
  wallet: { column: 'is_active', value: true },
  project: { column: 'status', value: PROJECT_PUBLICLY_VISIBLE_STATUSES },
  product: ACTIVE,
  service: ACTIVE,
  cause: ACTIVE,
  ai_assistant: PUBLIC_VISIBILITY.ai_assistant!,
  group: { column: 'is_public', value: true },
  circle: [ACTIVE, { column: 'visibility', value: 'public' }],
  asset: ACTIVE,
  loan: PUBLIC_VISIBILITY.loan!,
  investment: [
    { column: 'is_public', value: true },
    { column: 'status', value: INVESTMENT_PUBLIC_STATUSES },
  ],
  event: { column: 'status', value: EVENT_PUBLIC_STATUSES },
  research: [ACTIVE, { column: 'is_public', value: true }],
  wishlist: [
    { column: 'is_active', value: true },
    { column: 'visibility', value: ['public', 'unlisted'] },
  ],
  document: null,
};

/**
 * The rule above, in words — what /faq ("Who can see my activity?") and /docs
 * ("Visibility control") tell a reader. Both used to promise every entity a
 * public / followers-only / private setting; listings only have "Show on
 * Public Profile", and that three-way choice belongs to posts and articles
 * (TIMELINE_VISIBILITY_OPTIONS). content/faq.md takes it as
 * {{ENTITY_VISIBILITY_SUMMARY}}.
 */
export const ENTITY_VISIBILITY_SUMMARY =
  'While a project, product, service or other listing is a draft, only you can see it. Once you publish it, it is public: anyone can open it, and you choose whether it also appears on your profile. Some kinds, such as loans, bots, wishlists, circles and organizations, have their own visibility setting. Posts and articles can be public, followers-only or private.';
