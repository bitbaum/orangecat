import { EntityConfig } from '@/types/entity';
import { ResearchEntity } from '@/types/research';
import { PLATFORM_DEFAULT_CURRENCY } from '@/config/currencies';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { getStatusBadge } from '@/config/entity-status';
import { RESEARCH_FIELDS } from '@/config/research';
import { convert, formatCurrency } from '@/services/currency';
import type { Currency } from '@/types/settings';

export const researchEntityConfig: EntityConfig<ResearchEntity> = {
  name: ENTITY_REGISTRY['research'].name,
  namePlural: ENTITY_REGISTRY['research'].namePlural,
  colorTheme: ENTITY_REGISTRY['research'].colorTheme,

  listPath: ENTITY_REGISTRY['research'].basePath,
  detailPath: id => `${ENTITY_REGISTRY['research'].basePath}/${id}`,
  createPath: ENTITY_REGISTRY['research'].createPath,
  editPath: id => `${ENTITY_REGISTRY['research'].createPath}?edit=${id}`,

  entityType: ENTITY_REGISTRY['research'].type,
  apiEndpoint: ENTITY_REGISTRY['research'].apiEndpoint,

  makeHref: entity => `${ENTITY_REGISTRY['research'].basePath}/${entity.id}`,

  makeCardProps: (entity, userCurrency?: string) => {
    const badge = getStatusBadge('research', entity.status);
    const currency = (userCurrency || PLATFORM_DEFAULT_CURRENCY) as Currency;
    const field = RESEARCH_FIELDS.find(f => f.value === entity.field)?.label;
    return {
      // The goal is kept in Bitcoin; nobody has to have named one.
      priceLabel: entity.funding_goal_btc
        ? `Goal: ${formatCurrency(convert(entity.funding_goal_btc, 'BTC', currency), currency)}`
        : undefined,
      badge: badge?.label,
      badgeVariant: badge?.variant,
      metadata: field ? <span className="text-xs text-fg-secondary">{field}</span> : undefined,
      showEditButton: true,
      editHref: `${ENTITY_REGISTRY['research'].createPath}?edit=${entity.id}`,
    };
  },

  emptyState: {
    title: 'No research yet',
    description: 'Write down a question you want answered, and let people fund the work.',
  },

  gridCols: { mobile: 1, tablet: 2, desktop: 3 },
};
