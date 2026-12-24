/**
 * The rules of 20261224160000 as the last word on their subject.
 *
 * Whether they hold was proven on a real Postgres with every migration applied
 * (each hole tried as a visitor and as an unrelated person, then each thing an
 * owner does). What a test here can keep is that no LATER migration quietly
 * writes one of them back.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = join(process.cwd(), 'supabase/migrations');
const files = readdirSync(dir)
  .filter(f => f.endsWith('.sql'))
  .sort();
const all = files.map(f => readFileSync(join(dir, f), 'utf8')).join('\n');

/** The last definition of a policy, or null when it was dropped after it. */
function lastPolicy(name: string, table: string): string | null {
  const made = all.lastIndexOf(`CREATE POLICY ${name} ON public.${table}`);
  const dropped = all.lastIndexOf(`DROP POLICY IF EXISTS ${name} ON public.${table}`);
  return made > dropped ? all.slice(made, all.indexOf(';', made)) : null;
}

/** Whether a function was opened to visitors again after it was closed. */
function reopened(name: string): boolean {
  const closed = all.lastIndexOf(`'${name}'`);
  return new RegExp(`GRANT (ALL|EXECUTE) ON FUNCTION public\\.${name}\\([^;]*(anon|PUBLIC)`).test(
    all.slice(closed)
  );
}

describe('a row carries the name of who wrote it', () => {
  it('links a wallet only for who runs the thing', () => {
    for (const p of ['"Wallet owners can create links"', '"Wallet owners can update links"']) {
      expect(lastPolicy(p, 'entity_wallets')).toContain('i_run_entity(entity_type, entity_id)');
    }
  });

  it('seats nobody in a conversation from a browser', () => {
    expect(lastPolicy('conv_participants_insert_own', 'conversation_participants')).toBeNull();
    expect(lastPolicy('conv_participants_update_own', 'conversation_participants')).toBeNull();
  });

  it('lets no invitation be rewritten by who received it', () => {
    expect(lastPolicy('"Users can respond to their invitations"', 'group_invitations')).toBeNull();
  });

  it('takes a post, a vote and a group only in the own name', () => {
    expect(lastPolicy('"Users can create timeline events"', 'timeline_events')).not.toContain(
      'system'
    );
    expect(lastPolicy('"Members can vote"', 'group_votes')).toMatch(
      /voter_id = .*voting_power = 1/
    );
    expect(lastPolicy('"Authenticated users can create groups"', 'groups')).toContain(
      'created_by ='
    );
  });

  it('shows a comment only where its post shows', () => {
    expect(
      lastPolicy('"Timeline comments viewable if not deleted or own"', 'timeline_comments')
    ).toContain('EXISTS (SELECT 1 FROM public.timeline_events');
  });

  it.each([
    'cat_credit_append',
    'transfer_between_wallets',
    'send_message',
    'get_user_conversations',
    'get_or_create_user_ai_preferences',
    'share_timeline_event',
    'create_loan_offer',
    'decrement_inventory',
    'search_projects_fts',
    'add_timeline_comment',
  ])('%s stays closed to visitors', name => {
    expect(reopened(name)).toBe(false);
  });
});
