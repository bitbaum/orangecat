/**
 * The Cat is told what a person's things cost in the currency they are priced
 * in. Every price used to be printed as bitcoin, so a jar of honey for 20 CHF
 * reached the model as "20 BTC".
 */
import { createFakeSupabase } from '../../../test-utils/fakeSupabase';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { DATABASE_TABLES } from '@/config/database-tables';
import { fetchEntitiesForCat } from '@/services/ai/entity-context-fetcher';
import { renderEntities } from '@/services/ai/context-sections';

const mine = { actor_id: 'actor-1', status: 'active' };

async function told(tables: Record<string, Record<string, unknown>[]>) {
  const { client } = createFakeSupabase({
    [DATABASE_TABLES.ACTORS]: [{ id: 'actor-1', user_id: 'user-1', actor_type: 'user' }],
    ...tables,
  });
  const { entities } = await fetchEntitiesForCat(client, 'user-1');
  return renderEntities(entities) ?? '';
}

describe('prices the Cat is told', () => {
  it('names the row’s own currency', async () => {
    const text = await told({
      [ENTITY_REGISTRY.product.tableName]: [
        { ...mine, id: 'p1', title: 'Honey', price: 20, currency: 'CHF' },
        { ...mine, id: 'p2', title: 'Print', price: 0.001, currency: 'BTC' },
      ],
      [ENTITY_REGISTRY.service.tableName]: [
        { ...mine, id: 's1', title: 'Lessons', hourly_rate: 80, currency: 'EUR' },
      ],
    });
    expect(text).toContain('**Honey** (20 CHF)');
    expect(text).toContain('**Print** (0.001 BTC)');
    expect(text).toContain('**Lessons** (80 EUR per hour)');
  });

  it('claims no price when the currency is missing', async () => {
    const text = await told({
      [ENTITY_REGISTRY.product.tableName]: [{ ...mine, id: 'p1', title: 'Honey', price: 20 }],
    });
    expect(text).toContain('**Honey**');
    expect(text).not.toMatch(/20|BTC/);
  });
});
