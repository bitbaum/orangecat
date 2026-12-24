/**
 * The oauth_* tables, in memory, for tests about WHICH call wins.
 *
 * `fakeSupabase.ts` answers most tests. These need three things it leaves out:
 * an update that matched nothing answers null to `.maybeSingle()` (that null is
 * how a lost race is known), the defaults and the one-token-per-turn index the
 * migration gives the tables, and a pause before every answer, so two calls at
 * once really interleave the way two requests do.
 */
export type OAuthRow = Record<string, unknown>;

const DEFAULTS: Record<string, OAuthRow> = {
  oauth_sign_ins: { turn: 0, ended_at: null },
  oauth_refresh_tokens: {
    sign_in_id: null,
    turn: null,
    revoked_at: null,
    last_used_at: null,
    resource: null,
    resources: [],
  },
  oauth_auth_codes: { consumed_at: null, resource: null, resources: [], device_name: null },
};

export class FakeOAuthDb {
  tables: Record<string, OAuthRow[]> = {};
  /** Every write, in order, as `update oauth_sign_ins`. */
  writes: string[] = [];
  /** Answers an error for a matching `<operation> <table>`, while set. */
  failing: string | null = null;
  private ids = 0;

  rows(table: string): OAuthRow[] {
    return (this.tables[table] ??= []);
  }

  auth = { admin: { getUserById: async () => ({ data: { user: null } }) } };

  from = (table: string) => {
    const filters: Array<(row: OAuthRow) => boolean> = [];
    let operation: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select';
    let values: OAuthRow = {};
    let limit = Infinity;

    const run = async (): Promise<{ data: OAuthRow[] | null; error: OAuthRow | null }> => {
      await new Promise(resolve => setTimeout(resolve, 0));
      if (operation !== 'select') {
        this.writes.push(`${operation} ${table}`);
      }
      if (this.failing === `${operation} ${table}`) {
        return { data: null, error: { message: 'the database is away' } };
      }
      if (operation === 'insert') {
        const row: OAuthRow = { ...DEFAULTS[table], id: `${table}-${++this.ids}`, ...values };
        const sameTurn = (r: OAuthRow) => r.sign_in_id === row.sign_in_id && r.turn === row.turn;
        if (table === 'oauth_refresh_tokens' && row.sign_in_id && this.rows(table).some(sameTurn)) {
          return { data: null, error: { message: 'oauth_refresh_tokens_one_per_turn' } };
        }
        this.rows(table).push(row);
        return { data: [{ ...row }], error: null };
      }
      if (operation === 'upsert') {
        const same = this.rows(table).find(
          r => r.user_id === values.user_id && r.client_id === values.client_id
        );
        if (same) {
          Object.assign(same, values);
        } else {
          this.rows(table).push({ ...values });
        }
        return { data: null, error: null };
      }
      const hit = this.rows(table).filter(r => filters.every(f => f(r)));
      if (operation === 'update') {
        hit.forEach(r => Object.assign(r, values));
      }
      if (operation === 'delete') {
        this.tables[table] = this.rows(table).filter(r => !hit.includes(r));
      }
      return { data: hit.slice(0, limit).map(r => ({ ...r })), error: null };
    };
    const first = async () => {
      const { data, error } = await run();
      return { data: data?.[0] ?? null, error };
    };

    const chain: Record<string, unknown> = {};
    const where = (test: (value: unknown, given: unknown) => boolean) => {
      return (column: string, given: unknown) => {
        filters.push(row => test(row[column] ?? null, given));
        return chain;
      };
    };
    const act = (name: typeof operation) => (given?: OAuthRow) => {
      operation = name;
      values = given ?? {};
      return chain;
    };
    return Object.assign(chain, {
      select: () => chain,
      order: () => chain,
      limit: (n: number) => ((limit = n), chain),
      eq: where((v, g) => v === g),
      is: where((v, g) => v === g),
      in: where((v, g) => (g as unknown[]).includes(v)),
      gt: where((v, g) => v !== null && (v as number) > (g as number)),
      lte: where((v, g) => v !== null && (v as number) <= (g as number)),
      not: (column: string, _is: 'is', given: unknown) => where((v, g) => v !== g)(column, given),
      insert: act('insert'),
      update: act('update'),
      upsert: act('upsert'),
      delete: act('delete'),
      single: first,
      maybeSingle: first,
      then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
        run().then(resolve, reject),
    });
  };
}
