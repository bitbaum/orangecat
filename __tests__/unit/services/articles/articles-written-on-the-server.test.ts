/**
 * The Cat writes articles through the same rules as the editor, with a client
 * that no access rule may be holding back. So the server's own desk has to say
 * no to somebody else's article, and publishing has to count from today.
 */
import { changeArticle, createArticle, releaseArticle } from '@/services/articles/article-service';
import { serverArticles } from '@/services/articles/server-store';
import type { AnySupabaseClient } from '@/lib/supabase/types';

type Row = Record<string, unknown>;
const calls = { rpc: [] as Row[], update: [] as Row[], filters: [] as unknown[][] };
let row: Row | null;

function table(name: string) {
  let changes: Row | null = null;
  const chain = {
    select: () => (changes ? Promise.resolve({ data: [{ id: 'row' }], error: null }) : chain),
    eq: (...filter: unknown[]) => {
      calls.filters.push(filter);
      return chain;
    },
    update: (next: Row) => {
      changes = next;
      calls.update.push(next);
      return chain;
    },
    upsert: async () => ({ error: null }),
    insert: async () => ({ error: null }),
    maybeSingle: async () => ({ data: name === 'timeline_events' ? row : null, error: null }),
    single: async () => ({ data: { id: 'new-row', title: 'T' }, error: null }),
  };
  return chain;
}
const client = {
  from: table,
  rpc: async (_name: string, args: Row) => {
    calls.rpc.push(args);
    return { data: { success: true, post_id: 'new-row' }, error: null };
  },
} as unknown as AnySupabaseClient;

const draftOf = (actor: string): Row => ({
  actor_id: actor,
  title: 'First words',
  description: '',
  visibility: 'private',
  metadata: { article: { slug: 'first-words-abc123', body: 'Old text', address_open: true } },
});
const input = { title: 'The real title', body: 'New text', visibility: 'public' as const };
const draft = { id: 'row', slug: 'first-words-abc123' };

beforeEach(() => {
  calls.rpc = [];
  calls.update = [];
  calls.filters = [];
  row = draftOf('me');
});

it('begins a draft as the person, readable by them alone', async () => {
  const result = await createArticle(
    serverArticles(client, 'me'),
    { id: 'me' },
    { ...input, visibility: 'private' }
  );
  expect(result).toMatchObject({ success: true, id: 'new-row' });
  expect(calls.rpc[0]).toMatchObject({
    p_actor_id: 'me',
    p_event_type: 'status_update',
    p_visibility: 'private',
    p_metadata: { is_user_post: true, is_article: true },
    p_timeline_contexts: [{ timeline_type: 'profile', timeline_owner_id: 'me' }],
  });
});

it('publishes a draft from today, so it is not buried under a month of posts', async () => {
  const result = await releaseArticle(serverArticles(client, 'me'), { id: 'me' }, draft, input);
  expect(result).toEqual({ success: true, slug: 'the-real-title-abc123' });
  const saved = calls.update[0];
  expect(saved.created_at).toBeTruthy();
  expect(saved.created_at).toBe(saved.event_timestamp);
  expect(calls.filters).toContainEqual(['actor_id', 'me']);
});

it('does not publish an article that is somebody else’s', async () => {
  row = draftOf('someone-else');
  const result = await releaseArticle(serverArticles(client, 'me'), { id: 'me' }, draft, input);
  expect(result.success).toBe(false);
  expect(calls.update).toHaveLength(0);
});

it('keeps the date and the address when an article is only changed', async () => {
  await changeArticle(serverArticles(client, 'me'), draft, input);
  expect(calls.update[0]).not.toHaveProperty('created_at');
  expect(calls.update[0]).toMatchObject({ metadata: { article: { slug: draft.slug } } });
});
