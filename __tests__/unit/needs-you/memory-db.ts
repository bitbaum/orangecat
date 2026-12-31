/**
 * A small database in memory, speaking the part of the Supabase query builder
 * the needs-you list uses. Filters are really applied, so a test can show that
 * a query names the person, and a unique key really refuses a second row, so
 * a test can show that something is recorded once.
 */

type Row = Record<string, unknown>;
type Test = (row: Row) => boolean;

const cmp = (a: unknown, b: unknown): number => {
  if (a === b) {
    return 0;
  }
  if (a === null || a === undefined) {
    return -1;
  }
  if (b === null || b === undefined) {
    return 1;
  }
  return a < b ? -1 : 1;
};

/** `a.is.null,b.lt."2026-01-01T00:00:00.000Z"`: the two shapes the code writes. */
function orTest(expression: string): Test {
  const tests = expression.split(',').map((part): Test => {
    const [column, op, ...rest] = part.split('.');
    const value = rest.join('.').replace(/^"|"$/g, '');
    if (op === 'is' && value === 'null') {
      return row => row[column] === null || row[column] === undefined;
    }
    if (op === 'lt') {
      return row =>
        row[column] !== null && row[column] !== undefined && cmp(row[column], value) < 0;
    }
    throw new Error(`memory-db: unsupported or() part: ${part}`);
  });
  return row => tests.some(test => test(row));
}

interface Answer {
  data: unknown;
  error: unknown;
  /** As a count query answers it: the rows that matched. */
  count?: number;
}

class Query implements PromiseLike<Answer> {
  private tests: Test[] = [];
  private sorts: Array<{ column: string; ascending: boolean }> = [];
  private max: number | null = null;
  private single = false;
  private patch: Row | null = null;
  private returning = false;

  constructor(
    private db: MemoryDb,
    private table: string
  ) {}

  select(): this {
    this.returning = true;
    return this;
  }
  update(values: Row): this {
    this.patch = values;
    this.returning = false;
    return this;
  }
  eq(column: string, value: unknown): this {
    this.tests.push(row => row[column] === value);
    return this;
  }
  neq(column: string, value: unknown): this {
    this.tests.push(row => row[column] !== value);
    return this;
  }
  in(column: string, values: unknown[]): this {
    this.tests.push(row => values.includes(row[column]));
    return this;
  }
  is(column: string, value: unknown): this {
    this.tests.push(row => (row[column] ?? null) === value);
    return this;
  }
  not(column: string, op: string, value: unknown): this {
    if (op !== 'is') {
      throw new Error(`memory-db: unsupported not(${op})`);
    }
    this.tests.push(row => (row[column] ?? null) !== value);
    return this;
  }
  gte(column: string, value: unknown): this {
    this.tests.push(row => row[column] != null && cmp(row[column], value) >= 0);
    return this;
  }
  gt(column: string, value: unknown): this {
    this.tests.push(row => row[column] != null && cmp(row[column], value) > 0);
    return this;
  }
  lte(column: string, value: unknown): this {
    this.tests.push(row => row[column] != null && cmp(row[column], value) <= 0);
    return this;
  }
  lt(column: string, value: unknown): this {
    this.tests.push(row => row[column] != null && cmp(row[column], value) < 0);
    return this;
  }
  or(expression: string): this {
    this.tests.push(orTest(expression));
    return this;
  }
  order(column: string, options: { ascending?: boolean } = {}): this {
    this.sorts.push({ column, ascending: options.ascending !== false });
    return this;
  }
  limit(n: number): this {
    this.max = n;
    return this;
  }
  maybeSingle(): this {
    this.single = true;
    return this;
  }

  private run(): Answer {
    if (this.db.broken.has(this.table)) {
      return { data: null, error: { message: `${this.table} is down` } };
    }
    this.db.reads.push(this.table);
    const all = this.db.tables[this.table] ?? [];
    let rows = all.filter(row => this.tests.every(test => test(row)));
    if (this.patch) {
      for (const row of rows) {
        Object.assign(row, this.patch);
      }
      return { data: this.returning ? rows.map(r => ({ ...r })) : null, error: null };
    }
    for (const sort of [...this.sorts].reverse()) {
      rows = [...rows].sort(
        (a, b) => cmp(a[sort.column], b[sort.column]) * (sort.ascending ? 1 : -1)
      );
    }
    if (this.max !== null) {
      rows = rows.slice(0, this.max);
    }
    const copies = rows.map(r => ({ ...r }));
    return {
      data: this.single ? (copies[0] ?? null) : copies,
      error: null,
      count: copies.length,
    };
  }

  then<A = Answer, B = never>(
    resolve?: ((value: Answer) => A | PromiseLike<A>) | null,
    reject?: ((reason: unknown) => B | PromiseLike<B>) | null
  ): PromiseLike<A | B> {
    return Promise.resolve()
      .then(() => this.run())
      .then(resolve, reject);
  }
}

export class MemoryDb {
  tables: Record<string, Row[]> = {};
  /** Tables whose every query fails. */
  broken = new Set<string>();
  /** Columns that together may hold a value once, per table. */
  unique: Record<string, string[]> = {};
  /** Every table read or changed, in order. */
  reads: string[] = [];

  from(table: string) {
    const db = this;
    return {
      select: () => new Query(db, table).select(),
      update: (values: Row) => new Query(db, table).update(values),
      insert: async (row: Row) => {
        if (db.broken.has(table)) {
          return { error: { message: `${table} is down` } };
        }
        const rows = (db.tables[table] ??= []);
        const key = db.unique[table];
        if (key && rows.some(existing => key.every(column => existing[column] === row[column]))) {
          return { error: { code: '23505', message: 'duplicate key' } };
        }
        rows.push({ ...row });
        return { error: null };
      },
    };
  }

  rows(table: string): Row[] {
    return this.tables[table] ?? [];
  }
}

/** The client the code under test is handed. */
export const clientOf = (db: MemoryDb) => db as never;
