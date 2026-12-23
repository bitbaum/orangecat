/** The Numbers screen's facts: whose act it was, however the row names them. */
const { tables, asked } = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, string | null>[]>,
  asked: [] as string[],
}));

vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: () => ({
    auth: {
      admin: {
        listUsers: async () => ({
          data: {
            users: [
              {
                id: 'boss',
                email: 'boss@example.org',
                email_confirmed_at: '2026-01-01T00:00:00Z',
                created_at: '2026-01-01T00:00:00Z',
                app_metadata: { provider: 'email' },
              },
              {
                id: 'ada',
                email: 'ada@example.org',
                created_at: '2026-12-01T00:00:00Z',
                last_sign_in_at: '2026-12-20T00:00:00Z',
                app_metadata: { provider: 'google' },
              },
            ],
          },
          error: null,
        }),
      },
    },
  }),
}));
vi.mock('@/lib/supabase/untyped', () => ({
  fromTable: (_db: unknown, table: string) => {
    const query = {
      select: (columns: string) => {
        asked.push(`${table}: ${columns}`);
        return query;
      },
      gt: () => query,
      eq: () => query,
      order: () => query,
      // Two at a time, whatever was asked for: the server may answer with fewer.
      range: async (from: number) => ({
        data: (tables[table] ?? []).slice(from, from + 2),
        count: (tables[table] ?? []).length,
        error: null,
      }),
    };
    return query;
  },
}));
vi.mock('@/lib/manage/access', () => ({ team: async () => null }));

import { usageFacts } from '@/lib/manage/usage';

it('counts an act for the account behind it, reads every page and leaves the owner to the team', async () => {
  process.env.OWNER_EMAILS = 'boss@example.org';
  tables.profiles = [{ id: 'ada', name: 'Ada', username: 'ada' }];
  tables.actors = [{ id: 'actor-of-ada', user_id: 'ada' }];
  tables.cat_messages = ['1', '2', '3'].map(() => ({
    created_at: '2026-12-20T23:30:00Z',
    user_id: 'ada',
  }));
  tables.projects = [{ created_at: '2026-12-10T10:00:00Z', actor_id: 'actor-of-ada' }];
  tables.user_products = [{ created_at: '2026-12-10T10:00:00Z', actor_id: 'gone' }];

  const facts = await usageFacts(new Date('2026-12-23T12:00:00Z'));
  expect(facts.team).toEqual(['boss']);
  expect(facts.people[1]).toMatchObject({ id: 'ada', via: 'Google', name: 'Ada' });
  // Half past midnight in Zürich: the next day.
  expect(facts.use.filter(u => u.what === 'Asked the Cat')).toEqual(
    Array(3).fill({ actor: 'ada', day: '2026-12-21', what: 'Asked the Cat' })
  );
  expect(facts.use.filter(u => u.what !== 'Asked the Cat').map(u => u.actor)).toEqual([
    'ada',
    null,
  ]);
  // Never a word of what somebody wrote.
  expect(asked.join('\n')).not.toMatch(/content|message,|description/);
});
