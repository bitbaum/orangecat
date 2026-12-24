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

// ── 3
describe('who is on the crew', () => {
  it.each(['is_event_co_manager', 'can_check_in_at'])('%s answers only about the caller', name => {
    const files = [FILE, ...laterWith(new RegExp(`FUNCTION public\\.${name}\\(p_event_id`))];
    const last = read(files[files.length - 1]);
    const body = last.slice(last.lastIndexOf(`CREATE OR REPLACE FUNCTION public.${name}(`));
    expect(body.slice(0, body.indexOf('$$;'))).toContain('SELECT public.may_act_as(p_user_id) AND');
  });
});

// ── 4
describe('a comparison with nobody', () => {
  it('is never written again: NULL is not "no objection"', () => {
    expect(laterWith(/auth\.uid\(\)\s*(<>|!=)|(<>|!=)\s*auth\.uid\(\)/)).toEqual([]);
  });
});

// ── 5
describe('a new function', () => {
  it('starts closed', () => {
    expect(sql).toMatch(/ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;/);
    expect(
      laterWith(
        /ALTER DEFAULT PRIVILEGES[^;]*GRANT[^;]*(FUNCTIONS|ROUTINES)[^;]*(PUBLIC|anon|authenticated)/
      )
    ).toEqual([]);
  });

  it('says who may call it, or nobody but the server can', () => {
    const silent = later.flatMap(({ name, text }) =>
      [...text.matchAll(/CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?(\w+)\s*\(([\s\S]*?)\$\$/gi)]
        .filter(m => !/RETURNS\s+trigger/i.test(m[2]))
        .filter(m => !new RegExp(`(GRANT|REVOKE)[^;]*\\b${m[1]}\\b`, 'i').test(text))
        .map(m => `${name}: ${m[1]}`)
    );
    expect(silent).toEqual([]);
  });
});

// ── 6
describe('what the server counts', () => {
  it('cannot be written by the person whose row it is', () => {
    for (const column of [
      'raised_amount',
      'bitcoin_balance_btc@bitcoin_address',
      'balance_btc@address_or_xpub',
      'current_balance_btc@bitcoin_address',
      'funded_amount_btc',
      'total_revenue',
      'current_attendees',
      'is_verified',
    ]) {
      expect(sql).toContain(`'${column}'`);
    }
    expect(laterWith(/DROP TRIGGER [^;]*the_server_counts/)).toEqual([]);
  });

  // Each of these once wrote with the person's own client.
  it.each([
    [
      'src/app/api/projects/[id]/refresh-balance/route.ts',
      /await fromTable\(getAdminClient\(\), getTableName\('project'\)\)/,
    ],
    ['src/app/api/wallets/[id]/transactions/route.ts', /await getAdminClient\(\)\s+\.from/],
    ['src/app/api/wallets/[id]/refresh/route.ts', /refreshWalletBalance\(\s*getAdminClient\(\)/],
    [
      'src/services/groups/mutations/treasury.ts',
      /fromTable\(server, DATABASE_TABLES\.GROUP_WALLETS/,
    ],
  ])('%s stores a balance with the server client', (file, writes) => {
    expect(readFileSync(join(process.cwd(), file), 'utf8')).toMatch(writes);
  });
});

// ── 7
describe('both ends of a link', () => {
  it('belong to who writes it', () => {
    expect(sql).toMatch(/"Users can create contracts"[\s\S]*?party_a_actor_id IN \(SELECT a\.id/);
    expect(sql).toMatch(/"Members can create proposals"[\s\S]*?proposer_id = \(SELECT auth\.uid/);
    expect(sql).toMatch(/REVOKE INSERT, UPDATE, DELETE ON public\.integration_keys/);
  });

  // Every table whose own rules ask who typed the row and not whose it is.
  it.each([
    'projects',
    'user_products',
    'user_services',
    'events',
    'loans',
    'ai_assistants',
    'research_entities',
    'assets',
  ])('a row in %s carries a name you may use', table => {
    const list = sql.match(
      /FOREACH t IN ARRAY ARRAY\[([^\]]*)\] LOOP\s+EXECUTE format\('DROP TRIGGER IF EXISTS a_name_is_yours_to_use/
    );
    expect(list?.[1]).toContain(`'${table}'`);
    expect(laterWith(/DROP TRIGGER [^;]*a_name_is_yours_to_use/)).toEqual([]);
  });

  it('who liked a post is as visible as the post, and presence is your own', () => {
    for (const table of ['timeline_likes', 'timeline_dislikes', 'timeline_interactions']) {
      expect(sql).toMatch(
        new RegExp(`ON public\\.${table} FOR SELECT USING \\([^;]*e\\.id = ${table}\\.event_id`)
      );
    }
    expect(sql).toMatch(/ON public\.user_presence FOR SELECT TO authenticated/);
    expect(
      laterWith(/ON public\.(timeline_likes|timeline_dislikes|user_presence) [^;]*USING \(true\)/)
    ).toEqual([]);
  });

  it('nobody in a conversation rewrites who started it', () => {
    expect(sql).toMatch(/REVOKE UPDATE ON public\.conversations FROM PUBLIC, anon, authenticated/);
    expect(laterWith(/GRANT[^;]*UPDATE[^;]*ON public\.conversations /)).toEqual([]);
  });
});

// ── 8
describe('files', () => {
  it('sent to the assistant or put on a to-do are never public', () => {
    expect(sql).toMatch(
      /UPDATE storage\.buckets SET public = false WHERE id IN \('documents', 'message-attachments'\)/
    );
    expect(laterWith(/'documents'[^;]*public\s*=\s*true/)).toEqual([]);
  });
});
