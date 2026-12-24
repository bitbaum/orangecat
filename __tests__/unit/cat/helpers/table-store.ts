/** A small in-memory stand-in for the database client: rows per table, eq filters, insert and update. */
type Row = Record<string, unknown>;

export function tableStore(tables: Record<string, Row[]> = {}) {
  const writes: { table: string; kind: 'insert' | 'update'; values: Row }[] = [];
  let made = 0;

  const from = (table: string) => {
    const rows = (tables[table] ??= []);
    const filters: [string, unknown][] = [];
    let pending: Row | null = null;
    let inserted: Row | null = null;

    const settle = (): Row[] => {
      if (inserted) {
        return [inserted];
      }
      const found = rows.filter(r => filters.every(([k, v]) => r[k] === v));
      if (pending) {
        found.forEach(r => Object.assign(r, pending));
      }
      return found.map(r => ({ ...r }));
    };
    const q: Record<string, unknown> = {
      insert: (values: Row | Row[]) => {
        const one = Array.isArray(values) ? values[0] : values;
        inserted = { id: `new-${++made}`, ...one };
        rows.push(inserted);
        writes.push({ table, kind: 'insert', values: one });
        return q;
      },
      update: (values: Row) => {
        pending = values;
        writes.push({ table, kind: 'update', values });
        return q;
      },
      eq: (key: string, value: unknown) => {
        filters.push([key, value]);
        return q;
      },
      maybeSingle: async () => ({ data: settle()[0] ?? null, error: null }),
      single: async () => {
        const row = settle()[0];
        return row
          ? { data: { ...row }, error: null }
          : { data: null, error: { code: 'PGRST116', message: 'no rows' } };
      },
      then: (done: (r: unknown) => unknown) => {
        const data = settle();
        return Promise.resolve({ data, error: null, count: data.length }).then(done);
      },
    };
    for (const same of [
      'select',
      'neq',
      'or',
      'in',
      'not',
      'order',
      'limit',
      'is',
      'gte',
      'ilike',
    ]) {
      q[same] = () => q;
    }
    return q;
  };

  return {
    from,
    rpc: async () => ({ data: null, error: null }),
    auth: { getUser: async () => ({ data: { user: { id: 'me' } }, error: null }) },
    tables,
    writes,
  };
}
