/**
 * The migration that stops private posts and "Only me" drafts leaving through
 * the two feed functions.
 *
 * Both functions ran with their owner's rights, named no audience, took any
 * account's id and were open to signed-out callers. On 2026-12-24 that was
 * shown in production with a throwaway account: signed out, both returned its
 * "Only me" draft article.
 *
 * The file was run against a scratch Postgres 16 (the two tables, the baseline
 * functions, grants and policies verbatim, then this file, then this file
 * again) and probed as `anon`, a follower, a stranger, the author and
 * `service_role`. Before: all of the first three read the author's private row
 * through both functions, and the author could not read their own
 * followers-only row from the table. After: anon is refused; a follower reads
 * the public and the followers-only row; a stranger reads the public row only,
 * whichever id they pass; the author reads all of their own, through the feeds
 * and from the table, and still reads the answer on their own private post.
 * Putting SECURITY DEFINER back, or granting anon again, turns the gate false.
 *
 * These pin those rules against a later edit. Comment-blind, because the
 * migration's prose names every identifier.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

const raw = read('supabase/migrations/20261224100000_private_posts_stay_private_in_the_feeds.sql');
const sql = raw.replace(/^[ \t]*--.*$/gm, '').replace(/\s+/g, ' ');

const FEEDS = ['get_following_feed', 'get_user_timeline_feed'] as const;
const ARGS = '(uuid, integer, integer)';

/** One function's whole definition, from its CREATE to the end of its body. */
const definition = (name: string) => {
  const start = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  expect(start, `${name} is recreated`).toBeGreaterThan(-1);
  const bodyOpens = sql.indexOf('$$', start);
  const bodyCloses = sql.indexOf('$$;', bodyOpens + 2);
  return sql.slice(start, bodyCloses);
};

describe('private posts stay private in the feeds', () => {
  it.each(FEEDS)('%s runs as the reader, never as its owner', name => {
    const fn = definition(name);
    expect(fn).toMatch(/SECURITY INVOKER/);
    expect(fn).not.toMatch(/SECURITY DEFINER/);
    // Same signature and return type, so every caller keeps working.
    expect(fn).toContain(
      'p_user_id uuid, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0 ) RETURNS SETOF public.timeline_events'
    );
  });

  it.each(FEEDS)('%s is closed to signed-out callers and open to signed-in ones', name => {
    expect(sql).toContain(`REVOKE ALL ON FUNCTION public.${name}${ARGS} FROM PUBLIC;`);
    expect(sql).toContain(`REVOKE ALL ON FUNCTION public.${name}${ARGS} FROM anon;`);
    expect(sql).toContain(
      `GRANT EXECUTE ON FUNCTION public.${name}${ARGS} TO authenticated, service_role;`
    );
    expect(sql).not.toMatch(
      new RegExp(`GRANT [A-Z ]+ON FUNCTION public\\.${name}[^;]* TO [^;]*anon`)
    );
  });

  it('keeps one read rule: the feeds carry no copy of the audience rule', () => {
    // The home feed names whose rows, and nothing about who may read them.
    expect(definition('get_following_feed')).not.toMatch(/visibility/);
    // The journey feed mentions visibility once, to INCLUDE public rows.
    expect(definition('get_user_timeline_feed').match(/visibility/g)).toHaveLength(1);
  });

  describe('the read rule on timeline_events', () => {
    const head =
      'CREATE POLICY "Timeline events viewable by visibility rules" ON public.timeline_events';
    const start = sql.indexOf(head);
    const policy = sql.slice(start, sql.indexOf(';', start));

    it('is dropped first, so the file runs twice', () => {
      expect(start).toBeGreaterThan(-1);
      expect(sql).toContain(
        'DROP POLICY IF EXISTS "Timeline events viewable by visibility rules" ON public.timeline_events;'
      );
    });

    it('lets whoever wrote a row read it, whatever its audience', () => {
      expect(policy).toMatch(
        /FOR SELECT USING \( \(NOT is_deleted\) AND \( actor_id = \(SELECT auth\.uid\(\)\) OR/
      );
    });

    it('still shows public rows to everyone and followers-only rows to followers', () => {
      expect(policy).toMatch(/OR visibility = 'public'/);
      expect(policy).toMatch(
        /visibility = 'followers' AND EXISTS \( SELECT 1 FROM follows WHERE follows\.follower_id = \(SELECT auth\.uid\(\)\) AND follows\.following_id = timeline_events\.actor_id \)/
      );
    });

    it('opens a private row to nobody but its author and the owner of its private parent', () => {
      const privateClauses = policy.match(/visibility = 'private'/g) ?? [];
      expect(privateClauses).toHaveLength(1);
      expect(policy).toMatch(
        /visibility = 'private' AND parent_event_id IS NOT NULL AND public\.owns_private_parent_event\(parent_event_id\)/
      );
    });
  });

  describe('the gate', () => {
    const gate = definition('feed_functions_run_as_the_reader');

    it('fails when either function is missing, runs as its owner, or is open to anon', () => {
      expect(gate).toMatch(/count\(\*\) = 2/);
      expect(gate).toMatch(/bool_and\(NOT p\.prosecdef\)/);
      expect(gate).toMatch(/bool_and\(NOT has_function_privilege\('anon', p\.oid, 'EXECUTE'\)\)/);
      for (const name of FEEDS) {
        expect(gate).toContain(`'${name}'`);
      }
    });

    it('answers the server only: how the timeline is guarded is not handed out', () => {
      const fn = 'public.feed_functions_run_as_the_reader()';
      expect(sql).toContain(`REVOKE ALL ON FUNCTION ${fn} FROM PUBLIC;`);
      expect(sql).toContain(`REVOKE ALL ON FUNCTION ${fn} FROM anon, authenticated;`);
      expect(sql).toContain(`GRANT EXECUTE ON FUNCTION ${fn} TO service_role;`);
    });

    it('stops the migration, and so the deploy, when the feeds are still open', () => {
      expect(sql).toMatch(
        /IF NOT public\.feed_functions_run_as_the_reader\(\) THEN RAISE EXCEPTION/
      );
      expect(sql).toMatch(
        /IF NOT public\.timeline_policy_allows_own_thread\(\) THEN RAISE EXCEPTION/
      );
    });

    it('is asked every night', () => {
      const nightly = read('scripts/check-data-invariants.mjs');
      expect(nightly).toContain("rpc('feed_functions_run_as_the_reader')");
      expect(nightly).toMatch(/checkFeedsRunAsTheReader,/);
    });
  });
});
