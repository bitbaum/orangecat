/**
 * Generic Public Entity Detail Page
 *
 * Renders any entity's public detail page using ENTITY_REGISTRY metadata.
 * Eliminates 95%+ duplication across products/[id], services/[id], causes/[id], events/[id].
 *
 * Each entity page becomes a thin wrapper that passes entityType + optional custom sections.
 */

import { notFound } from 'next/navigation';
import { Tag } from 'lucide-react';
import { createServerClient } from '@/lib/supabase/server';
import { getTableName, getEntityMetadata } from '@/config/entity-registry';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/badge';
import { generateEntityJsonLd, JsonLdScript } from '@/lib/seo/structured-data';
import EntityShare from '@/components/sharing/EntityShare';
import PublicEntityOwnerCard from '@/components/public/PublicEntityOwnerCard';
import PublicEntityHero from '@/components/public/PublicEntityHero';
import PublicEntityGlance, {
  firstLinesBeforePay,
  fitsGlance,
} from '@/components/public/PublicEntityGlance';
import { entityCoverImages } from '@/lib/entities/cover';
import { PublicEntityPaymentSection } from '@/components/payment';
import { resolveSellerReceiveInfo, type SellerReceiveInfo } from '@/domain/payments';
import {
  listPublicPaymentMethods,
  type PublicPaymentMethod,
} from '@/domain/payments/paymentMethodsService';
import { takesOtherWays } from '@/config/payment-flow';
import { resolveContributionBoundsBtc } from '@/domain/payments/contributionTerms';
import type { ContributionBoundsBtc } from '@/config/contribution-terms';
import { fetchEntityOwner } from '@/lib/entities/fetchEntityOwner';
import { inquiryHref } from '@/features/messaging/lib/draft';
import { fetchProfileListingCounts } from '@/services/profile/listingCounts';
import { type WalletVisibility } from '@/config/wallet-visibility';
import { DATABASE_TABLES } from '@/config/database-tables';
import { ROUTES } from '@/config/routes';
import { grantsToAnAccount } from '@/config/account-bound-products';
import { planOf, planStart } from '@/config/plan-products';
import { SITE_URL } from '@/config/brand';
import { Breadcrumb, PUBLIC_BREADCRUMB_ROOT } from '@/components/ui/Breadcrumb';
import { PublicEntityOwnerBar } from './PublicEntityOwnerBar';
import { managesEntity, mayPublishEntity } from './manages-entity';
import MadeWithChip from './MadeWithChip';
import {
  THEME_CLASSES,
  PAGE_SURFACE_CLASSES,
  fetchEntityForMetadata,
  applyVisibility,
  type EntityData,
  type EntityDetailConfig,
} from './public-entity-detail-config';
import { rowForActor } from '@/services/actors/actingRow';
import { MobileStickyCTA } from './PublicEntityStickyCTA';
import LokiBuildCta from '@/components/integrations/LokiBuildCta';
import { isLokiBuildable } from '@/config/loki-buildable';
import SolonGovernCta from '@/components/integrations/SolonGovernCta';
import { chosenName } from '@/utils/byline';

// Re-export config types + metadata helper for back-compat with the many
// entity page/config modules that import them from here.
export { fetchEntityForMetadata };
export type { EntityData, EntityDetailConfig };

/**
 * Main generic entity detail page component
 */
export default async function PublicEntityDetailPage({
  id,
  config,
}: {
  id: string;
  config: EntityDetailConfig;
}) {
  const meta = getEntityMetadata(config.entityType);
  const theme = THEME_CLASSES[meta.colorTheme] || THEME_CLASSES.tiffany;
  const pageSurface = PAGE_SURFACE_CLASSES[meta.colorTheme] || PAGE_SURFACE_CLASSES.tiffany;
  const Icon = meta.icon;

  const supabase = await createServerClient();
  const table = getTableName(config.entityType);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: publicData } = await applyVisibility(
    supabase.from(table).select('*').eq('id', id),
    config.visibilityFilter
  ).single();

  let entity = publicData as EntityData | null;

  // Not publicly visible (e.g. a draft). Let the OWNER preview it — the dashboard
  // "View public page" link would otherwise hit a bare 404 for unpublished
  // entities. Verify ownership before showing; never leak a draft to anyone else.
  if (!entity && user) {
    const { data: ownData } = await supabase.from(table).select('*').eq('id', id).single();
    const candidate = (ownData ??
      (await rowForActor(table, id, user.id))?.row ??
      null) as EntityData | null;
    const candidateOwner = candidate ? await fetchEntityOwner(supabase, candidate) : null;
    if (
      candidate &&
      (candidateOwner?.user_id === user.id ||
        (await managesEntity(user.id, config.entityType, id, candidate)))
    ) {
      entity = candidate;
    }
  }

  if (!entity) {
    notFound();
  }

  const owner = await fetchEntityOwner(supabase, entity);
  // Provider trust: how many things this person publicly offers. Head-only
  // count queries (see listingCounts.ts) — same filter shape as the profile
  // tabs, so the number matches what clicking through to the profile shows.
  const ownerListingCount = owner?.user_id
    ? (await fetchProfileListingCounts(supabase, owner.user_id)).total
    : 0;
  // The viewer owns this entity (published or draft) → show a manage bar. This is
  // also the owner's dashboard detail view: one layout, buyers see the listing,
  // the owner sees it + Edit (no separate flat-grid dashboard page).
  const isOwner = !!user && !!owner?.user_id && owner.user_id === user.id;
  // A co-manager runs the event without owning it: Edit, never Delete.
  const manages =
    isOwner || (!!user && (await managesEntity(user.id, config.entityType, id, entity)));

  const canPublish =
    manages && !!user && (await mayPublishEntity(user.id, config.entityType, id, entity));

  // Owner-only funding transparency. The toggle governs a wallet the owner
  // explicitly tied to THIS entity (entity_wallets is an optional per-entity
  // override — see walletResolutionService). Without such a link, funding flows
  // to the owner's default wallet and there is nothing entity-scoped to control,
  // so we fetch it only for the owner and render the control only when it exists.
  let fundingLink: { walletId: string; visibility: WalletVisibility } | null = null;
  if (isOwner) {
    const { data: link } = await supabase
      .from(DATABASE_TABLES.ENTITY_WALLETS)
      .select('wallet_id, visibility')
      .eq('entity_type', config.entityType)
      .eq('entity_id', id)
      .eq('is_primary', true)
      .order('created_at')
      .limit(1)
      .maybeSingle();
    if (link) {
      // supabase-js's deep select-type inference degrades to `never` for this
      // dynamic .from().select()…maybeSingle() chain against the large schema
      // (reproduced even selecting a single known column), so narrow explicitly.
      // The shape/types match entity_wallets — visibility is a real typed column.
      const row = link as { wallet_id: string; visibility: string };
      fundingLink = {
        walletId: row.wallet_id,
        visibility: row.visibility as WalletVisibility,
      };
    }
  }
  // SSOT edit convention: entities are edited via their create page in edit
  // mode (?edit=<id>) — see src/config/entities/*.tsx editPath. There is no
  // `${basePath}/${id}/edit` route for most entity types; linking it 404'd.
  const editHref = `${meta.createPath}?edit=${id}`;

  // Resolve the seller's public receiving info + BTC amount server-side so a
  // logged-out visitor can pay direct (permissionless) — no account, no gate.
  // Skipped for entities with no payment section (e.g. loans).
  const price = config.getPrice?.(entity) ?? null;
  const priceAmount = price && price.amount > 0 ? price.amount : undefined;
  let sellerReceive: SellerReceiveInfo | null = null;
  let contributionBounds: ContributionBoundsBtc | null = null;
  // The owner's other ways to be paid (Twint, PayPal, a bank account…): the
  // same list their pay page shows, so a listing is payable by them too.
  let otherMethods: PublicPaymentMethod[] = [];
  const hasPaymentSurface =
    (config.showPaymentSection !== false || meta.canReceiveSupport) &&
    config.paymentSectionFor?.(entity) !== false;
  const statusBadge = config.statusBadge
    ? config.statusBadge(entity, isOwner)
    : (entity.status as string | null);
  if (hasPaymentSurface) {
    sellerReceive = await resolveSellerReceiveInfo(config.entityType, id);
    // An investment's stated minimum and maximum bound what its card takes.
    // No rate → no bounds here; the server still refuses rather than guess.
    contributionBounds = await resolveContributionBoundsBtc(config.entityType, entity).catch(
      () => null
    );
    if (owner?.user_id) {
      otherMethods = await listPublicPaymentMethods(owner.user_id);
    }
  }
  // Payable when a Bitcoin payment can reach the owner, or when this kind of
  // listing can be paid by another way they listed.
  const payable = !!sellerReceive || takesOtherWays(config.entityType, otherMethods.length);
  const plan = config.entityType === 'product' ? planOf(entity.tags, owner?.user_id) : null;
  const showPayment = hasPaymentSurface && (isOwner || payable || !config.paymentNeedsWallet);
  // On a phone the pay form comes right after what the thing is; see the grid below.
  const payEarly = showPayment && !config.payLastOnPhone;
  const glance = firstLinesBeforePay(payEarly, config.entityType);

  const jsonLd = generateEntityJsonLd({
    type: config.entityType,
    id,
    title: entity.title,
    description: entity.description,
    extra: config.getJsonLdExtra?.(entity) || {},
  });

  const viewRoute = config.getViewRoute ? config.getViewRoute(id) : `${meta.publicBasePath}/${id}`;
  // A visitor's message to the owner about this listing — what a loan's
  // "Contact lister" opens. None for the owner, or an owner with no account.
  const contactHref =
    !isOwner && owner?.user_id
      ? inquiryHref(owner.user_id, { title: entity.title, path: viewRoute })
      : null;

  return (
    <>
      <JsonLdScript data={jsonLd} />
      <div className={`min-h-screen oc-mobile-action-stack-padding ${pageSurface}`}>
        {manages && !config.isFixed?.(entity) && (
          <PublicEntityOwnerBar
            canDelete={isOwner}
            canPublish={canPublish}
            row={entity}
            entityName={meta.name}
            editHref={editHref}
            fundingLink={fundingLink}
            entityType={config.entityType}
            entityId={id}
            entityTitle={entity.title}
          />
        )}
        <div className="bg-surface-base border-b border-default">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
            <Breadcrumb
              root={PUBLIC_BREADCRUMB_ROOT}
              items={[{ label: meta.namePlural, href: meta.publicBasePath || ROUTES.DISCOVER }]}
              className="mb-4"
            />
            <div className="flex items-start justify-between">
              <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center">
                {config.renderHeaderIcon?.(entity) ?? (
                  <div
                    className={`h-14 w-14 flex-shrink-0 ${theme.bg} rounded-lg flex items-center justify-center sm:h-16 sm:w-16`}
                  >
                    <Icon className={`h-7 w-7 sm:h-8 sm:w-8 ${theme.icon}`} />
                  </div>
                )}
                <div className="min-w-0">
                  <h1 className="break-words text-2xl font-bold text-fg-primary sm:text-3xl">
                    {entity.title}
                  </h1>
                  <div className="mt-2 flex flex-wrap items-center gap-2 sm:gap-3">
                    {statusBadge && (
                      <Badge variant="default" className="capitalize">
                        {statusBadge}
                      </Badge>
                    )}
                    {entity.category && (
                      <Badge variant="secondary">
                        <Tag className="w-3 h-3 mr-1" />
                        {entity.category}
                      </Badge>
                    )}
                    {config.renderHeaderExtra?.(entity)}
                    <MadeWithChip entityType={config.entityType} entityId={id} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {(() => {
          const coverImages =
            config.getCoverImages?.(entity) ?? entityCoverImages(config.entityType, entity);
          return coverImages.length > 0 ? (
            <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
              <PublicEntityHero images={coverImages} title={entity.title} />
            </div>
          ) : null;
        })()}

        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {/* On a phone the columns dissolve (`contents`) into one list, in this
              order: what leads the page (price, when and where, Talk), the
              first lines and who it is from, then the pay block, then the
              rest. The pay block used to come first, before a word about the
              thing; before that it came last, after every card. The sticky
              bar keeps it one tap away. Desktop is unchanged. */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="contents lg:col-span-2 lg:block lg:space-y-6">
              {config.renderLead && (
                <div className="order-first space-y-6 lg:order-none">
                  {config.renderLead(entity, isOwner, !!user)}
                </div>
              )}
              {glance && <PublicEntityGlance description={entity.description} owner={owner} />}
              {entity.description && (
                <Card
                  // Said whole in the lines above the pay form: not twice on a phone.
                  className={
                    glance && fitsGlance(entity.description) ? 'hidden lg:block' : undefined
                  }
                >
                  <CardHeader>
                    <CardTitle className="text-lg">
                      {config.descriptionTitle || `About this ${meta.name.toLowerCase()}`}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-fg-primary whitespace-pre-wrap">{entity.description}</p>
                  </CardContent>
                </Card>
              )}

              {config.renderDetails?.(entity, payable, isOwner, !!user)}
            </div>

            <div className="contents lg:block lg:space-y-6">
              {owner && (
                <PublicEntityOwnerCard
                  owner={owner}
                  label={config.ownerLabel || 'Owner'}
                  activeListingCount={ownerListingCount}
                  inquiry={isOwner ? undefined : { title: entity.title, path: viewRoute }}
                />
              )}

              <EntityShare
                entityType={config.entityType}
                entityId={id}
                title={entity.title}
                description={entity.description}
              />

              {isOwner && isLokiBuildable(config.entityType) && (
                <LokiBuildCta
                  variant="card"
                  entityType={config.entityType}
                  entityId={id}
                  sourcePath={viewRoute}
                />
              )}

              {isOwner && (config.entityType === 'investment' || config.getSolonDraft) && (
                <SolonGovernCta
                  variant="card"
                  entityType={config.entityType}
                  entityId={id}
                  sourcePath={viewRoute}
                  title={entity.title}
                  draft={config.getSolonDraft?.(entity, `${SITE_URL}${viewRoute}`)}
                />
              )}

              {config.renderSidebarExtra?.(entity, isOwner, !!user, contactHref)}

              {showPayment && (
                <div id="pay" className={payEarly ? 'order-first lg:order-none' : undefined}>
                  <PublicEntityPaymentSection
                    entityType={config.entityType}
                    entityId={id}
                    entityTitle={entity.title}
                    recipientName={owner ? chosenName(owner.name, owner.username) : null}
                    priceAmount={priceAmount}
                    priceCurrency={price?.currency}
                    sellerProfileId={owner?.id ?? null}
                    sellerUserId={owner?.user_id ?? null}
                    sellerReceive={sellerReceive}
                    contributionBounds={contributionBounds}
                    signInRedirect={viewRoute}
                    purchaseNeedsAccount={
                      config.entityType === 'product' && grantsToAnAccount(entity.tags)
                    }
                    plan={plan && { start: planStart(plan) }}
                    supportTitle={config.supportTitle?.(entity)}
                    otherMethods={otherMethods}
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Mobile sticky bottom CTA — keeps the primary action one tap
            away from any scroll position. Hidden on >=md where the
            sidebar payment section is naturally visible. */}
        {!isOwner && (
          <MobileStickyCTA
            config={config}
            entity={entity}
            payable={payable}
            isSignedIn={!!user}
            contactHref={contactHref}
          />
        )}
      </div>
    </>
  );
}
