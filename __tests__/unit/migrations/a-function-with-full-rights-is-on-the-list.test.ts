/**
 * A migration that opens a SECURITY DEFINER function to visitors or signed-in
 * people also puts it on the list the nightly check reads
 * (MAY_RUN_WITH_FULL_RIGHTS in scripts/check-data-invariants.mjs).
 *
 * On 2026-12-27 the nightly check failed in production because
 * people_i_know_dealt_with was opened on purpose and nobody added it. This
 * says so on the pull request instead.
 *
 * It reads the migrations from 20261224165000 on: since then a new function
 * starts closed, so an opening is always a written GRANT. Grants built inside
 * a DO block are not seen here; the nightly check still sees them.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = join(process.cwd(), 'supabase/migrations');
const FIRST = '20261224165000';

const FUNCTION_EVENT = new RegExp(
  [
    // CREATE: everything up to the body's closing dollar quote and the semicolon.
    String.raw`create (?:or replace )?function (?:public\.)?(?<created>\w+)\s?\((?<rest>.*?(?<quote>\$\w*\$).*?\k<quote>[^;]*);`,
    String.raw`(?<verb>grant|revoke) (?:all|execute)(?: privileges)? on function (?<targets>[^;]*?) (?:to|from) (?<roles>[^;()]*);`,
  ].join('|'),
  'gi'
);

/** Names that end up both with full rights and open to anon or authenticated. */
function openWithFullRights(files: string[]): string[] {
  const fullRights = new Map<string, boolean>();
  const openTo = new Map<string, Set<string>>();

  for (const file of files) {
    const sql = file.replace(/--.*$/gm, '').replace(/\s+/g, ' ');
    for (const { groups } of sql.matchAll(FUNCTION_EVENT)) {
      const g = groups!;
      if (g.created) {
        const attributes = g.rest.replace(/(\$\w*\$).*?\1/g, '');
        fullRights.set(g.created, /security definer/i.test(attributes));
        continue;
      }
      const roles = g.roles.toLowerCase().match(/\b(anon|authenticated|public)\b/g) ?? [];
      for (const [, name] of g.targets.matchAll(/(?:public\.)?(\w+)\s?\([^)]*\)/g)) {
        const open = openTo.get(name) ?? new Set<string>();
        roles.forEach(role =>
          g.verb.toLowerCase() === 'grant' ? open.add(role) : open.delete(role)
        );
        openTo.set(name, open);
      }
    }
  }
  return [...fullRights].filter(([n, full]) => full && openTo.get(n)?.size).map(([n]) => n);
}

const script = readFileSync(join(process.cwd(), 'scripts/check-data-invariants.mjs'), 'utf8');
const list = /const MAY_RUN_WITH_FULL_RIGHTS = new Set\(\[(.*?)\]\)/s.exec(script)?.[1] ?? '';
const listed = new Set([...list.matchAll(/^\s*'(\w+)',/gm)].map(m => m[1]));

describe('a function that runs with full rights and is open to people', () => {
  const files = readdirSync(DIR)
    .filter(name => name.endsWith('.sql') && name >= FIRST)
    .sort()
    .map(name => readFileSync(join(DIR, name), 'utf8'));

  it('is on the list the nightly check reads', () => {
    const open = openWithFullRights(files);
    // The reader itself works: this one is known to be open.
    expect(open).toContain('people_i_know_dealt_with');
    expect(
      open.filter(name => !listed.has(name)),
      'read each function: does it answer only for the caller, or tell nothing private? ' +
        'Then add it to MAY_RUN_WITH_FULL_RIGHTS. Otherwise revoke it.'
    ).toEqual([]);
  });

  it('is not one that was closed again, runs as the caller, or is only for the server', () => {
    const make = (name: string, rights: string) =>
      `CREATE FUNCTION public.${name}(a uuid) RETURNS int LANGUAGE sql ${rights} AS $$ SELECT 1; $$;`;
    expect(
      openWithFullRights([
        make('opened', 'SECURITY DEFINER') +
          'GRANT EXECUTE ON FUNCTION public.opened(uuid) TO authenticated, service_role;',
        make('closed_again', 'SECURITY DEFINER') +
          'GRANT EXECUTE ON FUNCTION closed_again(uuid) TO anon;' +
          'REVOKE ALL ON FUNCTION closed_again(uuid) FROM PUBLIC, anon;',
        make('as_caller', '') + 'GRANT EXECUTE ON FUNCTION public.as_caller(uuid) TO anon;',
        make('server_only', 'SECURITY DEFINER') +
          'GRANT EXECUTE ON FUNCTION public.server_only(uuid) TO service_role;',
      ])
    ).toEqual(['opened']);
  });
});
