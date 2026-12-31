/**
 * For tests: a few tables in memory behind the query calls the code makes
 * (`from().select().eq()…`, insert, update), with real filtering, so a test
 * can ask "what is in the table now" instead of "which calls were made".
 * A table may be given unique rules; breaking one answers Postgres's 23505.
 */

export type Row = Record<string, unknown>;

export interface FakeTables {
  tables: Record<string, Row[]>;
  /** A client over these tables. `rpc` is the given function, when the code calls one. */
  client: (rpc?: (name: string, args: Row) => { data?: unknown; error: unknown }) => never;
  /** Make the next insert into this table fail with a plain database error. */
  failNextInsert: (table: string) => void;
}

/** `unique[table]` says whether two rows collide. */
export function fakeTables(
  seed: Record<string, Row[]>,
  unique: Record<string, (a: Row, b: Row) => boolean> = {}
): FakeTables {
  const tables: Record<string, Row[]> = {};
  for (const [name, rows] of Object.entries(seed)) {
    tables[name] = rows.map(row => ({ ...row }));
  }
  const failing = new Set<string>();
  let tick = 0;
  // Each written row is a second later than the last, from a fixed start.
  const stamp = () => new Date(Date.UTC(2026, 11, 31, 12, 0, tick++)).toISOString();

  function query(table: string) {
    const rows = () => (tables[table] ??= []);
    const filters: Array<(row: Row) => boolean> = [];
    let action: 'select' | 'insert' | 'update' = 'select';
    let payload: Row = {};
    let sort: { column: string; ascending: boolean } | null = null;
    let take: number | null = null;

    function run(): { data: Row[]; error: { code?: string; message: string } | null } {
      if (action === 'insert') {
        if (failing.delete(table)) {
          return { data: [], error: { message: 'connection lost' } };
        }
        const row: Row = { id: `${table}-${rows().length + 1}`, created_at: stamp(), ...payload };
        const collides = unique[table];
        if (collides && rows().some(existing => collides(existing, row))) {
          return {
            data: [],
            error: { code: '23505', message: 'duplicate key value violates unique constraint' },
          };
        }
        rows().push(row);
        return { data: [{ ...row }], error: null };
      }
      let found = rows().filter(row => filters.every(test => test(row)));
      if (action === 'update') {
        found.forEach(row => Object.assign(row, payload));
        return { data: found.map(row => ({ ...row })), error: null };
      }
      if (sort) {
        const { column, ascending } = sort;
        found = [...found].sort(
          (a, b) => String(a[column]).localeCompare(String(b[column])) * (ascending ? 1 : -1)
        );
      }
      if (take !== null) {
        found = found.slice(0, take);
      }
      return { data: found.map(row => ({ ...row })), error: null };
    }

    const chain = {
      select: () => chain,
      insert: (row: Row) => {
        action = 'insert';
        payload = row;
        return chain;
      },
      update: (patch: Row) => {
        action = 'update';
        payload = patch;
        return chain;
      },
      eq: (column: string, value: unknown) => {
        filters.push(row => row[column] === value);
        return chain;
      },
      neq: (column: string, value: unknown) => {
        filters.push(row => row[column] !== value);
        return chain;
      },
      is: (column: string, value: unknown) => {
        filters.push(row => (row[column] ?? null) === value);
        return chain;
      },
      in: (column: string, values: unknown[]) => {
        filters.push(row => values.includes(row[column]));
        return chain;
      },
      order: (column: string, opts: { ascending?: boolean } = {}) => {
        sort = { column, ascending: opts.ascending ?? true };
        return chain;
      },
      limit: (count: number) => {
        take = count;
        return chain;
      },
      maybeSingle: async () => {
        const { data, error } = run();
        return { data: data[0] ?? null, error };
      },
      single: async () => {
        const { data, error } = run();
        return data[0]
          ? { data: data[0], error: null }
          : { data: null, error: error ?? { message: 'no rows' } };
      },
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
        Promise.resolve(run()).then(resolve, reject),
    };
    return chain;
  }

  return {
    tables,
    client: rpc =>
      ({
        from: (table: string) => query(table),
        rpc: async (name: string, args: Row) => {
          const answer = rpc ? rpc(name, args) : { error: null };
          return { data: answer.data ?? null, error: answer.error };
        },
      }) as never,
    failNextInsert: table => failing.add(table),
  };
}
