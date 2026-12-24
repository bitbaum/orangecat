/**
 * The planner's tables in memory, for behaviour tests: rows are really
 * filtered, sorted, counted and paged, so a query that forgets whose rows it
 * wants hands over somebody else's and the test fails.
 *
 * finish_task and unfinish_task are the database's own functions. The SQL is
 * migration 20261224170000; what is here says the same in as few lines as the
 * app's side needs.
 */
type Row = Record<string, unknown>;

const OPEN = ['pending', 'accepted'];
/** What the database fills in when a row does not say. */
const DEFAULTS: Record<string, Row> = {
  tasks: { is_completed: false, completed_at: null, is_archived: false, is_reminder: false },
  calendar_share_tokens: { include_todos: false },
};

export function createPlannerDb(seed: Record<string, Row[]> = {}) {
  const tables: Record<string, Row[]> = Object.fromEntries(
    Object.entries(seed).map(([name, rows]) => [name, rows.map(r => ({ ...r }))])
  );
  const table = (name: string) => (tables[name] ??= []);
  let made = 0;
  let clock = Date.parse('2026-12-24T10:00:00Z');
  const tick = () => new Date((clock += 1000)).toISOString();
  const newId = () => `00000000-0000-4000-8000-${String(++made).padStart(12, '0')}`;
  const comparable = (v: unknown) =>
    typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) ? Date.parse(v) : v;
  const compare = (a: unknown, b: unknown) => {
    const [x, y] = [comparable(a) as number, comparable(b) as number];
    return x === y ? 0 : x < y ? -1 : 1;
  };

  function from(name: string) {
    const filters: Array<(r: Row) => boolean> = [];
    const orders: Array<{ col: string; up: boolean }> = [];
    let write: { kind: 'insert' | 'update' | 'delete'; values: Row } | null = null;
    let span: [number, number] | null = null;
    const run = () => {
      if (write?.kind === 'insert') {
        const at = tick();
        const row = {
          id: newId(),
          created_at: at,
          updated_at: at,
          ...DEFAULTS[name],
          ...write.values,
        };
        table(name).push(row);
        return { data: [{ ...row }], error: null, count: 1 };
      }
      const hit = table(name).filter(r => filters.every(f => f(r)));
      if (write?.kind === 'delete') {
        tables[name] = table(name).filter(r => !hit.includes(r));
      } else if (write) {
        const values = write.values;
        hit.forEach(r => Object.assign(r, values, { updated_at: tick() }));
      }
      // Empty last, either way, as every query here asks for or does not mind.
      const sorted = [...hit].sort((a, b) => {
        for (const { col, up } of orders) {
          const [x, y] = [a[col] ?? null, b[col] ?? null];
          if (x === null || y === null) {
            if (x !== y) {
              return x === null ? 1 : -1;
            }
            continue;
          }
          const c = compare(x, y);
          if (c) {
            return up ? c : -c;
          }
        }
        return 0;
      });
      const page = span ? sorted.slice(span[0], span[1] + 1) : sorted;
      return { data: page.map(r => ({ ...r })), error: null, count: hit.length };
    };
    const one = async () => {
      const { data } = run();
      return { data: data[0] ?? null, error: null };
    };
    const where = (f: (r: Row) => boolean) => (filters.push(f), q);
    const known = (r: Row, col: string) => (r[col] ?? null) !== null;
    const q: Row = {
      select: () => q,
      eq: (c: string, v: unknown) => where(r => r[c] === v),
      neq: (c: string, v: unknown) => where(r => r[c] !== v),
      is: (c: string, v: unknown) => where(r => (r[c] ?? null) === v),
      not: (c: string, _is: string, v: unknown) => where(r => (r[c] ?? null) !== v),
      in: (c: string, v: unknown[]) => where(r => v.includes(r[c])),
      gte: (c: string, v: unknown) => where(r => known(r, c) && compare(r[c], v) >= 0),
      gt: (c: string, v: unknown) => where(r => known(r, c) && compare(r[c], v) > 0),
      lte: (c: string, v: unknown) => where(r => known(r, c) && compare(r[c], v) <= 0),
      lt: (c: string, v: unknown) => where(r => known(r, c) && compare(r[c], v) < 0),
      // "created_by.eq.u1,id.in.(a,b)" and "ends_at.gte.<instant>"
      or: (text: string) => {
        const terms = text.match(/[a-z_]+\.(?:eq|gte)\.[^,]+|[a-z_]+\.in\.\([^)]*\)/g) ?? [];
        return where(r =>
          terms.some(term => {
            const [, col = '', op, value = ''] = /^([a-z_]+)\.(eq|gte|in)\.(.*)$/.exec(term) ?? [];
            return op === 'in'
              ? value.slice(1, -1).split(',').includes(String(r[col]))
              : op === 'gte'
                ? known(r, col) && compare(r[col], value) >= 0
                : String(r[col]) === value;
          })
        );
      },
      order: (col: string, o?: { ascending?: boolean }) => (
        orders.push({ col, up: o?.ascending !== false }),
        q
      ),
      limit: (n: number) => ((span = [0, n - 1]), q),
      range: (a: number, b: number) => ((span = [a, b]), q),
      insert: (values: Row) => ((write = { kind: 'insert', values }), q),
      upsert: (values: Row) => ((write = { kind: 'insert', values }), q),
      update: (values: Row) => ((write = { kind: 'update', values }), q),
      delete: () => ((write = { kind: 'delete', values: {} }), q),
      single: one,
      maybeSingle: one,
      then: (yes: (v: unknown) => unknown, no?: (e: unknown) => unknown) =>
        Promise.resolve(run()).then(yes, no),
    };
    return q;
  }

  /** The to-do, when this person made it or was asked to do it. */
  const theirs = (task: unknown, by: unknown) =>
    table('tasks').find(
      t =>
        t.id === task &&
        t.is_archived !== true &&
        (t.created_by === by ||
          table('task_requests').some(
            r => r.task_id === task && r.requested_user_id === by && r.status !== 'declined'
          ))
    );
  const lastTick = (task: unknown) =>
    table('task_completions')
      .filter(c => c.task_id === task)
      .pop();

  function finish(a: Row): Row {
    const t = theirs(a.p_task, a.p_by);
    if (!t) {
      return { outcome: 'not_found' };
    }
    const last = lastTick(a.p_task);
    if (t.is_completed || (t.repeat_rule && !a.p_named && last?.completed_by === a.p_by)) {
      return { outcome: 'already', completion_id: last?.id ?? null };
    }
    if (t.repeat_rule && (compare(t.due_date, a.p_due_seen) || !a.p_next_due)) {
      return { outcome: 'changed' };
    }
    const id = newId();
    const requests = table('task_requests').filter(
      r => r.task_id === t.id && OPEN.includes(String(r.status))
    );
    table('task_completions').push({
      id,
      task_id: t.id,
      completed_by: a.p_by,
      notes: a.p_notes,
      was: { ...t, requests: requests.map(r => ({ ...r })) },
    });
    if (t.repeat_rule) {
      Object.assign(t, { due_date: a.p_next_due, reminded_at: null, updated_at: tick() });
    } else {
      Object.assign(t, { is_completed: true, completed_at: tick(), completed_by: a.p_by });
      requests.forEach(r => Object.assign(r, { status: 'completed' }));
    }
    return { outcome: 'done', completion_id: id };
  }

  function unfinish(a: Row): Row {
    const t = theirs(a.p_task, a.p_by);
    if (!t) {
      return { outcome: 'not_found' };
    }
    const c = lastTick(a.p_task);
    if (a.p_completion && c?.id !== a.p_completion) {
      const known = table('task_completions').some(x => x.id === a.p_completion);
      return { outcome: known ? 'done_again' : 'already' };
    }
    if (!c) {
      return { outcome: 'already' };
    }
    if (c.completed_by !== a.p_by && t.created_by !== a.p_by) {
      return { outcome: 'not_yours' };
    }
    const { requests, ...was } = c.was as Row & { requests: Row[] };
    Object.assign(t, was, { updated_at: tick() });
    requests.forEach(r =>
      Object.assign(table('task_requests').find(x => x.id === r.id) ?? {}, { status: r.status })
    );
    tables.task_completions = table('task_completions').filter(x => x !== c);
    return { outcome: 'open' };
  }

  const rpc = async (name: string, args: Row) => ({
    data: name === 'finish_task' ? finish(args) : name === 'unfinish_task' ? unfinish(args) : null,
    error: null,
  });
  return { client: { from, rpc } as never, tables, table };
}
