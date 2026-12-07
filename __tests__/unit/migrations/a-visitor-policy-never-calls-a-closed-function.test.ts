/**
 * A policy a visitor is subject to must not call a function a visitor cannot run.
 *
 * Postgres evaluates every permissive policy of a command. A policy created
 * without `TO authenticated` applies to anon too, and if it calls a function
 * whose EXECUTE was revoked from anon, every signed-out read of that table
 * fails with "permission denied for function ..." instead of returning the
 * rows the other policies allow. That took down /api/events/nearby (500 for
 * every visitor) after 20261203230000 added is_event_co_manager() policies on
 * events; 20261207220000 scoped them, and the task-table ones, to
 * authenticated.
 *
 * This replays every migration in filename order and tracks, per policy, its
 * roles and body as of the last CREATE / ALTER / DROP, and per function
 * whether anon's EXECUTE is currently revoked. Comment-blind.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = join(process.cwd(), 'supabase/migrations');

const NAME = String.raw`(?:"[^"]+"|[\w.]+)`;
const STATEMENT = new RegExp(
  [
    String.raw`CREATE\s+POLICY\s+(?<cName>${NAME})\s+ON\s+(?<cTable>${NAME})(?<cRest>[\s\S]*?);`,
    String.raw`ALTER\s+POLICY\s+(?<aName>${NAME})\s+ON\s+(?<aTable>${NAME})\s+TO\s+(?<aRoles>[\w\s,]+?);`,
    String.raw`DROP\s+POLICY\s+(?:IF\s+EXISTS\s+)?(?<dName>${NAME})\s+ON\s+(?<dTable>${NAME})`,
    String.raw`REVOKE\s+[\w\s,]*?ON\s+FUNCTION\s+(?<rFn>[\w.]+)\s*\([^)]*\)\s+FROM\s+(?<rRoles>[\w\s,]+?);`,
    String.raw`GRANT\s+[\w\s,]*?ON\s+FUNCTION\s+(?<gFn>[\w.]+)\s*\([^)]*\)\s+TO\s+(?<gRoles>[\w\s,]+?);`,
    String.raw`DROP\s+FUNCTION\s+(?:IF\s+EXISTS\s+)?(?<xFn>[\w.]+)`,
  ].join('|'),
  'gi'
);

const bare = (s: string) =>
  s
    .replace(/"/g, '')
    .replace(/^public\./i, '')
    .toLowerCase();

interface Policy {
  file: string;
  roles: string;
  body: string;
}

function replay() {
  const closedToAnon = new Set<string>();
  const policies = new Map<string, Policy>();
  const files = readdirSync(DIR)
    .filter(f => f.endsWith('.sql'))
    .sort();
  for (const file of files) {
    const sql = readFileSync(join(DIR, file), 'utf8').replace(/--.*$/gm, '');
    for (const m of sql.matchAll(STATEMENT)) {
      const g = m.groups ?? {};
      if (g.cName) {
        const to = g.cRest.match(/\bTO\s+([\w\s,]+?)(?=\s+USING\b|\s+WITH\b|\s*$)/i);
        policies.set(`${bare(g.cTable)}.${bare(g.cName)}`, {
          file,
          roles: (to?.[1] ?? 'public').toLowerCase(),
          body: g.cRest,
        });
      } else if (g.aName) {
        const key = `${bare(g.aTable)}.${bare(g.aName)}`;
        const p = policies.get(key);
        if (p) policies.set(key, { ...p, file, roles: g.aRoles.toLowerCase() });
      } else if (g.dName) {
        policies.delete(`${bare(g.dTable)}.${bare(g.dName)}`);
      } else if (g.rFn) {
        if (/\banon\b/i.test(g.rRoles)) closedToAnon.add(bare(g.rFn));
      } else if (g.gFn) {
        if (/\b(anon|public)\b/i.test(g.gRoles)) closedToAnon.delete(bare(g.gFn));
      } else if (g.xFn) {
        closedToAnon.delete(bare(g.xFn));
      }
    }
  }
  return { closedToAnon, policies };
}

describe('a policy a visitor is subject to never calls a function closed to visitors', () => {
  const { closedToAnon, policies } = replay();

  it('reads the migrations (the replay is not vacuous)', () => {
    expect(closedToAnon.has('is_event_co_manager')).toBe(true);
    expect(policies.get('events.events_co_managers_select')?.roles).toBe('authenticated');
  });

  it('has no such policy', () => {
    const offenders: string[] = [];
    for (const [key, p] of policies) {
      if (!/\b(public|anon)\b/.test(p.roles)) {
        continue;
      }
      for (const fn of closedToAnon) {
        if (new RegExp(String.raw`\b${fn}\s*\(`, 'i').test(p.body)) {
          offenders.push(`${key} calls ${fn}() (last set in ${p.file})`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
