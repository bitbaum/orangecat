/**
 * Who has an account and what they do, for the Numbers screen
 * (@bitbaum/adminkit/numbers). Counted from rows OrangeCat keeps for its own
 * work: no tracker, and never a word of what somebody wrote.
 */
import type { UsageFacts } from '@bitbaum/adminkit/numbers';
import { isNamedOwner } from '@bitbaum/accountkit/auth/managers';
import { DATABASE_TABLES } from '@/config/database-tables';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { getAdminClient } from '@/lib/supabase/admin';
import { fromTable } from '@/lib/supabase/untyped';
import { team } from './access';

const DAY = 24 * 60 * 60 * 1000;
const PAGE = 1000;

/** The day in Zürich, as adminkit counts them. */
const dayOf = (at: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Zurich' }).format(new Date(at));

interface Act {
  table: string;
  /** The column with who did it: an account, or the actor that belongs to one. */
  by: string;
  what: string;
  only?: [column: string, value: string];
}

const named = Object.values(ENTITY_REGISTRY).map((entity): Act => ({
  table: entity.tableName,
  by: entity.userIdField,
  what: `Added to ${entity.namePlural}`,
}));

/** What a person can do here that leaves a row with their name on it. */
export const ACTS: readonly Act[] = [
  {
    table: DATABASE_TABLES.CAT_MESSAGES,
    by: 'user_id',
    what: 'Asked the Cat',
    only: ['role', 'user'],
  },
  { table: DATABASE_TABLES.MESSAGES, by: 'sender_id', what: 'Sent a message' },
  {
    table: DATABASE_TABLES.TIMELINE_EVENTS,
    by: 'actor_id',
    what: 'Posted, or changed something others can see',
    only: ['actor_type', 'user'],
  },
  ...named.filter((act, i) => named.findIndex(other => other.table === act.table) === i),
];

type Row = Record<string, string | null>;

/** Every row, a page at a time: the API answers with a limited number at once. */
async function all(table: string, columns: string, act?: Act, since?: string): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    let query = fromTable(getAdminClient(), table).select(columns, { count: 'exact' });
    if (since) {
      query = query.gt('created_at', since);
    }
    if (act?.only) {
      query = query.eq(...act.only);
    }
    const { data, error, count } = await query
      .order('id', { ascending: true })
      .range(rows.length, rows.length + PAGE - 1);
    if (error || !data) {
      throw new Error(`${table} not readable: ${error?.message}`);
    }
    rows.push(...(data as unknown as Row[]));
    if (data.length === 0 || rows.length >= (count ?? 0)) {
      return rows;
    }
  }
}

async function accounts() {
  const people = [];
  for (let page = 1; ; page += 1) {
    const { data, error } = await getAdminClient().auth.admin.listUsers({ page, perPage: PAGE });
    if (error) {
      throw new Error(`accounts not readable: ${error.message}`);
    }
    people.push(...data.users);
    if (data.users.length < PAGE) {
      return people;
    }
  }
}

const WAYS: Readonly<Record<string, string>> = {
  email: 'Email',
  google: 'Google',
  github: 'GitHub',
};

export async function usageFacts(now = new Date()): Promise<UsageFacts> {
  const since = new Date(now.getTime() - 91 * DAY).toISOString();
  const [users, profiles, actors, group, ...done] = await Promise.all([
    accounts(),
    all(DATABASE_TABLES.PROFILES, 'id, name, username'),
    all(DATABASE_TABLES.ACTORS, 'id, user_id'),
    team(),
    ...ACTS.map(act => all(act.table, `created_at, ${act.by}`, act, since)),
  ]);
  const profile = new Map(profiles.map(p => [p.id, p.name || p.username]));
  const account = new Map(actors.map(a => [a.id, a.user_id]));
  const ids = new Set(users.map(user => user.id));
  const accountOf = (by: string | null) => (by && ids.has(by) ? by : (account.get(by) ?? null));
  const members = new Set(group?.members.map(m => m.userId));
  return {
    people: users.map(user => {
      const way = user.app_metadata?.provider ?? 'email';
      return {
        id: user.id,
        joined: new Date(user.created_at),
        lastSeen: user.last_sign_in_at ? new Date(user.last_sign_in_at) : null,
        via: WAYS[way] ?? way,
        name: profile.get(user.id) ?? null,
        email: user.email ?? null,
      };
    }),
    use: ACTS.flatMap((act, i) =>
      done[i].flatMap(row => {
        return row.created_at
          ? [
              {
                actor: accountOf(row[act.by]),
                day: dayOf(row.created_at),
                what: act.what,
              },
            ]
          : [];
      })
    ),
    team: users
      .filter(
        user =>
          members.has(user.id) ||
          isNamedOwner({
            id: user.id,
            email: user.email ?? null,
            emailVerified: Boolean(user.email_confirmed_at),
          })
      )
      .map(user => user.id),
  };
}
