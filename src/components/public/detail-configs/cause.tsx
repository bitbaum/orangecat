import { Badge } from '@/components/ui/badge';
import EntityFunding from '@/components/public/EntityFunding';
import EntityCauseLedger from '@/components/public/EntityCauseLedger';
import type { EntityDetailConfig } from '@/components/public/PublicEntityDetailPage';
import { ownerOnlyStatus } from '@/components/public/public-entity-detail-config';
import { ROUTES } from '@/config/routes';

// user_causes stores goal_amount in its chosen `currency` (causes can be BTC OR CHF),
// and the raised total is column `total_raised` — NOT `raised_amount`. Read
// total_raised + currency, format with formatCurrency. See decision_currency_convention.
const causeFunding = (entity: Record<string, unknown>) => ({
  goal: Number(entity.goal_amount ?? 0),
  raised: Number(entity.total_raised ?? 0),
  currency: (entity.currency as string) || 'BTC',
});

/** SSOT for the cause detail page — shared by the public + owner dashboard routes. */
export const causeDetailConfig: EntityDetailConfig = {
  entityType: 'cause',
  ownerLabel: 'Organized By',
  statusBadge: ownerOnlyStatus,
  metadataSelect: 'title, description',
  getViewRoute: id => ROUTES.CAUSES.VIEW(id),
  // What the cause is for ("Education", "Animal Welfare"). Discover's old
  // cards were the only place it showed; the cause's own page is where it belongs.
  renderHeaderExtra: entity =>
    entity.cause_category ? (
      <Badge variant="outline">{entity.cause_category as string}</Badge>
    ) : null,
  getJsonLdExtra: entity => {
    const { goal, currency } = causeFunding(entity);
    return goal > 0
      ? {
          funding: {
            '@type': 'MonetaryGrant',
            amount: { '@type': 'MonetaryAmount', value: goal, currency },
          },
        }
      : {};
  },
  renderDetails: entity => {
    const { goal, raised, currency } = causeFunding(entity);
    // Always render — a cause with no goal set must still show an inviting
    // funding state, never a blank page. EntityFunding takes "raised" from
    // settled payments whenever the owner has made the total public.
    return (
      <div className="space-y-4">
        <EntityFunding
          entityType="cause"
          entityId={String(entity.id)}
          goal={goal}
          currency={currency}
          storedRaised={raised}
        />
        <EntityCauseLedger
          entityType="cause"
          entityId={String(entity.id)}
          entityTitle={String(entity.title ?? '')}
        />
      </div>
    );
  },
};
