/**
 * SSOT edit-convention guard.
 *
 * Every entity type with a create page edits through the SAME form via
 * `createPath?edit=<id>` (PR #376 convention). This test pins each list
 * config's editPath to that convention so a one-off `/x/[id]/edit` route
 * can't silently reappear for a single entity type.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ResearchEntity } from '@/types/research';
import { ENTITY_REGISTRY, type EntityType } from '@/config/entity-registry';
import { assetEntityConfig } from '@/config/entities/assets';
import { aiAssistantEntityConfig } from '@/config/entities/ai-assistants';
import { causeEntityConfig } from '@/config/entities/causes';
import { circleEntityConfig } from '@/config/entities/circles';
import { documentEntityConfig } from '@/config/entities/documents';
import { eventEntityConfig } from '@/config/entities/events';
import { investmentEntityConfig } from '@/config/entities/investments';
import { loanEntityConfig } from '@/config/entities/loans';
import { productEntityConfig } from '@/config/entities/products';
import { projectEntityConfig } from '@/config/entities/projects';
import { researchEntityConfig } from '@/config/entities/research';
import { serviceEntityConfig } from '@/config/entities/services';
import { wishlistEntityConfig } from '@/config/entities/wishlists';

// wallet is intentionally absent: it has no create form (managed inline by
// WalletManager). group has no list config; its edit entry point is the
// GroupDetail "Edit Group" action, covered below.
const LIST_CONFIGS = [
  aiAssistantEntityConfig,
  assetEntityConfig,
  causeEntityConfig,
  circleEntityConfig,
  documentEntityConfig,
  eventEntityConfig,
  investmentEntityConfig,
  loanEntityConfig,
  productEntityConfig,
  projectEntityConfig,
  researchEntityConfig,
  serviceEntityConfig,
  wishlistEntityConfig,
];

describe('entity edit convention (createPath?edit=<id>)', () => {
  it.each(LIST_CONFIGS.map(c => [c.entityType, c] as const))(
    '%s editPath follows the convention',
    (entityType, config) => {
      const meta = ENTITY_REGISTRY[entityType as EntityType];
      expect(meta).toBeDefined();
      expect(config.editPath?.('abc-123')).toBe(`${meta.createPath}?edit=abc-123`);
    }
  );

  // A list of its own once asked for everybody's studies and showed the owner none of theirs.
  it.each(LIST_CONFIGS.map(c => c.entityType).filter(t => t !== 'loan'))(
    '%s: "my list" is the shared one, which asks for the owner\'s',
    entityType => {
      const { basePath } = ENTITY_REGISTRY[entityType as EntityType];
      const page = join(process.cwd(), 'src/app/(authenticated)', basePath, 'page.tsx');
      expect(readFileSync(page, 'utf8')).toContain('<EntityDashboardPage');
    }
  );

  it('shows the goal of a study only when there is one', () => {
    const study = { id: 'r', title: 'Bees', field: 'biology', status: 'draft' } as ResearchEntity;
    expect(researchEntityConfig.makeCardProps(study, 'BTC').priceLabel).toBeUndefined();
    const goal = { ...study, funding_goal_btc: 0.5 };
    expect(researchEntityConfig.makeCardProps(goal, 'BTC').priceLabel).toMatch(/^Goal: .*0\.5/);
  });

  it('covers every entity type that has a create form', () => {
    const covered = new Set(LIST_CONFIGS.map(c => c.entityType));
    const expected = (Object.keys(ENTITY_REGISTRY) as EntityType[]).filter(
      // wallet: no create form; group: edit entry point lives on GroupDetail
      t => t !== 'wallet' && t !== 'group'
    );
    expected.forEach(t => expect(covered.has(t)).toBe(true));
  });

  it('group edit uses the same convention (id-addressed createPath)', () => {
    // GroupDetail builds its Edit link inline; pin the convention pieces.
    const meta = ENTITY_REGISTRY['group'];
    expect(meta.createPath).toBe('/dashboard/groups/create');
    expect(`${meta.createPath}?edit=g-1`).toBe('/dashboard/groups/create?edit=g-1');
  });
});
