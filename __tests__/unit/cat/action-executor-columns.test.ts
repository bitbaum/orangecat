/**
 * Cat action executor — forbidden / required column names.
 *
 * April 2026: handlers wrote price_btc, goal_btc, hourly_rate_btc, etc. Every
 * create failed at runtime. This file pins that class of bug in ONE table, not
 * ninety-four cases that restated every default. Edge-case behaviour of each
 * create path belongs next to the handler, not here.
 */

import { CatActionExecutor } from '@/services/cat/action-executor';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { DATABASE_TABLES } from '@/config/database-tables';
import { tableStore } from './helpers/table-store';

vi.mock('@/services/cat/permission-service', () => ({
  CatPermissionService: vi.fn().mockImplementation(function () {
    return {
      checkPermission: vi.fn().mockResolvedValue({ allowed: true, requiresConfirmation: false }),
      checkSpendCaps: vi.fn().mockResolvedValue({ allowed: true }),
    };
  }),
}));

vi.mock('@/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

let supabase: ReturnType<typeof tableStore>;
vi.mock('@/services/actors', () => ({ checkOwnership: async () => true }));
// Some of the form's create services write with the service key; same rows here.
vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: () => supabase,
  createAdminClient: () => supabase,
}));

beforeEach(() => {
  supabase = tableStore({
    [DATABASE_TABLES.PROFILES]: [{ id: 'user-123', username: 'ada' }],
    [ENTITY_REGISTRY.product.tableName]: [
      { id: 'mock-id', title: 'mock', actor_id: 'actor-456', status: 'active' },
    ],
  });
});

const USER_ID = 'user-123';
const ACTOR_ID = 'actor-456';

async function run(actionId: string, parameters: Record<string, unknown>) {
  return new CatActionExecutor(supabase as never).executeAction(USER_ID, ACTOR_ID, {
    actionId,
    parameters,
  });
}

function firstWrite(tableName: string, kind: 'insert' | 'update'): Record<string, unknown> {
  const row = supabase.writes.find(w => w.table === tableName && w.kind === kind)?.values;
  expect(row, `expected ${kind} on ${tableName}`).toBeDefined();
  return row!;
}

/** The regressions that burned production: wrong money / ownership columns. */
const CASES: Array<{
  actionId: string;
  table: string;
  parameters: Record<string, unknown>;
  expect: Record<string, unknown>;
  forbid: string[];
}> = [
  {
    actionId: 'create_product',
    table: ENTITY_REGISTRY.product.tableName,
    parameters: { title: 'Widget', price_btc: 0.001, category: 'electronics' },
    expect: { price: 0.001, currency: 'BTC', actor_id: ACTOR_ID, user_id: USER_ID },
    forbid: ['price_btc'],
  },
  {
    actionId: 'create_product',
    table: ENTITY_REGISTRY.product.tableName,
    parameters: { title: 'Widget', price: 20 },
    // The person's own currency; CHF when their profile names none.
    expect: { price: 20, currency: 'CHF' },
    forbid: ['price_btc'],
  },
  {
    actionId: 'create_service',
    table: ENTITY_REGISTRY.service.tableName,
    parameters: { title: 'Consulting', hourly_rate_btc: 0.0005 },
    expect: { hourly_rate: 0.0005, currency: 'BTC' },
    forbid: ['hourly_rate_btc'],
  },
  {
    actionId: 'create_service',
    table: ENTITY_REGISTRY.service.tableName,
    parameters: { title: 'Fixed', fixed_price_btc: 0.01 },
    expect: { fixed_price: 0.01 },
    forbid: ['fixed_price_btc'],
  },
  {
    actionId: 'create_project',
    table: ENTITY_REGISTRY.project.tableName,
    parameters: { title: 'Space', goal_btc: 1.5 },
    expect: { goal_amount: 1.5, currency: 'BTC' },
    forbid: ['goal_btc'],
  },
  {
    actionId: 'create_cause',
    table: ENTITY_REGISTRY.cause.tableName,
    parameters: { title: 'Cause', goal_btc: 10, category: 'environment' },
    // user_causes has goal_amount. target_amount, pinned here before, is not a
    // column of it, so every cause the Cat made was refused.
    expect: { goal_amount: 10, currency: 'BTC', cause_category: 'Environment' },
    forbid: ['goal_btc', 'category', 'target_amount'],
  },
  {
    actionId: 'create_investment',
    table: ENTITY_REGISTRY.investment.tableName,
    parameters: {
      title: 'Fund',
      description: 'Tools for the workshop.',
      target_amount_btc: 1.5,
      minimum_investment_btc: 0.001,
    },
    expect: { target_amount: 1.5, minimum_investment: 0.001 },
    forbid: ['target_amount_btc', 'minimum_investment_btc'],
  },
  {
    actionId: 'create_loan',
    table: ENTITY_REGISTRY.loan.tableName,
    parameters: { title: 'Loan', amount_btc: 0.05 },
    expect: { original_amount: 0.05 },
    forbid: ['amount_btc', 'amount_sats'],
  },
  {
    // `events` has no `location` column, and its 'SATS' currency default fails
    // the table's own CHECK — so every Cat-created event used to be refused.
    actionId: 'create_event',
    table: ENTITY_REGISTRY.event.tableName,
    parameters: {
      title: 'Housewarming',
      start_date: '2026-10-10T19:00:00Z',
      location: 'Seefeldstrasse 1, Zürich',
      event_type: 'party',
    },
    expect: {
      venue_address: 'Seefeldstrasse 1, Zürich',
      event_type: 'party',
      // Not the 'SATS' default the CHECK rejects: the person's own currency
      // (CHF when their profile names none).
      currency: 'CHF',
      is_free: true,
      actor_id: ACTOR_ID,
    },
    forbid: ['location'],
  },
  {
    actionId: 'create_event',
    table: ENTITY_REGISTRY.event.tableName,
    parameters: {
      title: 'Bitcoin Basel',
      start_date: '2026-11-14T09:00:00Z',
      event_type: 'conference',
      ticket_price: 0.0005,
      currency: 'BTC',
    },
    expect: { ticket_price: 0.0005, is_free: false, currency: 'BTC', venue_address: null },
    forbid: ['location', 'ticket_price_btc'],
  },
  {
    actionId: 'create_organization',
    table: ENTITY_REGISTRY.group.tableName,
    parameters: { name: 'Circle', type: 'circle' },
    expect: { label: 'circle' },
    forbid: ['type'],
  },
  {
    actionId: 'create_task',
    table: DATABASE_TABLES.TASKS,
    parameters: { title: 'Do it', priority: 'medium' },
    expect: { current_status: 'idle', priority: 'normal' },
    forbid: ['status'],
  },
  {
    actionId: 'create_research',
    table: ENTITY_REGISTRY.research.tableName,
    parameters: { title: 'Paper', funding_goal_btc: 0.5 },
    // actor_id is NOT NULL on research_entities.
    expect: { user_id: USER_ID, actor_id: ACTOR_ID, funding_goal_btc: 0.5 },
    forbid: ['goal_btc', 'funding_goal_sats'],
  },
];

describe('Cat action-executor — column contract', () => {
  it.each(CASES)(
    '$actionId writes the live columns and never the retired ones',
    async ({ actionId, table, parameters, expect: want, forbid }) => {
      const result = await run(actionId, parameters);
      expect(result.status).toBe('completed');
      const insert = firstWrite(table, 'insert');
      for (const [key, value] of Object.entries(want)) {
        expect(insert[key], key).toEqual(value);
      }
      for (const key of forbid) {
        expect(insert[key], `forbidden ${key}`).toBeUndefined();
      }
    }
  );

  it('archive_entity writes a status the products table allows', async () => {
    const result = await run('archive_entity', { entity_type: 'product', entity_id: 'mock-id' });
    expect(result.status).toBe('completed');
    // Its CHECK knows no 'archived': that value, pinned here before, was refused.
    expect(firstWrite(ENTITY_REGISTRY.product.tableName, 'update').status).toBe('draft');
  });
});
