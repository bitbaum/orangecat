/**
 * The rules of 20261224165000 as the last word on their subject.
 *
 * Whether they hold was proven on a real Postgres with every migration applied:
 * each opening tried before and after, then each thing the owner does. What a
 * test here can keep is that no LATER migration quietly undoes one of them.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const FILE = '20261224165000_what_the_server_says_is_the_servers.sql';
const dir = join(process.cwd(), 'supabase/migrations');
const read = (f: string) => readFileSync(join(dir, f), 'utf8').replace(/^\s*--.*$/gm, '');
const sql = read(FILE);
const later = readdirSync(dir)
  .filter(f => f.endsWith('.sql') && f > FILE)
  .map(f => ({ name: f, text: read(f) }));

/** The later migrations in which a pattern appears. */
const laterWith = (pattern: RegExp) => later.filter(f => pattern.test(f.text)).map(f => f.name);

// ── 1
describe('answering a post', () => {
  it('needs a post you can read, on every table that holds an answer', () => {
    for (const table of [
      'timeline_comments',
      'timeline_likes',
      'timeline_dislikes',
      'timeline_interactions',
      'timeline_shares',
      'timeline_events',
    ]) {
      expect(sql).toMatch(
        new RegExp(`\\('${table}', '(event_id|original_event_id|parent_event_id)'`)
      );
    }
    expect(laterWith(/DROP TRIGGER [^;]*an_answer_needs_a_post/)).toEqual([]);
  });

  it('asks the same as the read rule, so a change to one is a change to both', () => {
    const changed = laterWith(/"Timeline events viewable by visibility rules"/);
    expect(changed.filter(f => !/FUNCTION public\.can_read_post/.test(read(f)))).toEqual([]);
  });
});

// ── 2
describe('a guest ticket', () => {
  it('is claimed by the server, after the page counted the visitor', () => {
    expect(sql).toContain(
      'REVOKE ALL ON FUNCTION public.claim_guest_ticket(uuid, text) FROM PUBLIC, anon, authenticated;'
    );
    expect(laterWith(/GRANT[^;]*claim_guest_ticket[^;]*(anon|authenticated|PUBLIC)/)).toEqual([]);
  });
});
