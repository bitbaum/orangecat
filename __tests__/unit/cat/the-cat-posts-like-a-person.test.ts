/**
 * The Cat's posts went into the table on their own: no limit, no check for a
 * repeat, not counted as the person's own post, and a promoted product with no
 * link to it. They go through the composer's writer now.
 */
import { communicationHandlers } from '@/services/cat/handlers/communication';
import { promotedPageUrl } from '@/lib/unfurl/promoted-page';
import { SITE_URL } from '@/config/brand';
import type { AnySupabaseClient } from '@/lib/supabase/types';

const card = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('@/services/timeline/promoted-entity.server', () => ({ loadPromotedCard: card.load }));

const rpc = vi.fn();
const client = {
  rpc,
  from: () => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      single: async () => ({ data: { id: 'post-1' }, error: null }),
    };
    return chain;
  },
} as unknown as AnySupabaseClient;
const post = (params: Record<string, unknown>) =>
  communicationHandlers.post_to_timeline(client, 'me', 'my-actor', params);

beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: { success: true, post_id: 'post-1' }, error: null });
  card.load.mockReset().mockResolvedValue({ title: 'Clay bowl', href: '/products/p1' });
});

it('writes a post the way the composer does', async () => {
  const result = await post({ content: ' Open studio on Friday ', visibility: 'followers' });
  expect(result.success).toBe(true);
  expect(rpc).toHaveBeenCalledWith(
    'create_post_with_visibility',
    expect.objectContaining({
      p_event_type: 'status_update',
      p_actor_id: 'me',
      p_description: 'Open studio on Friday',
      p_visibility: 'followers',
      p_metadata: { is_user_post: true },
      p_timeline_contexts: [{ timeline_type: 'profile', timeline_owner_id: 'me' }],
    }),
    undefined
  );
});

it('passes on a refusal in the words the writer gave', async () => {
  rpc.mockResolvedValue({ data: { success: false, error: 'You just posted this.' }, error: null });
  expect(await post({ content: 'Again' })).toEqual({
    success: false,
    error: 'You just posted this.',
  });
});

it.each([
  ['nothing', { content: '  ' }],
  ['more than a post holds', { content: 'x'.repeat(501) }],
  ['an audience that does not exist', { content: 'Hi', visibility: 'friends' }],
])('does not post %s', async (_what, params) => {
  expect((await post(params)).success).toBe(false);
  expect(rpc).not.toHaveBeenCalled();
});

it('links what it promotes, whatever kind of thing it is', async () => {
  await post({ content: 'New glaze', entity_type: 'product', entity_id: 'p1' });
  const written = rpc.mock.calls[0][1];
  expect(written).toMatchObject({ p_subject_type: 'product', p_subject_id: 'p1' });
  expect(promotedPageUrl({ metadata: written.p_metadata })).toBe(`${SITE_URL}/products/p1`);
});

it('does not promote a page nobody can open', async () => {
  card.load.mockResolvedValue(null);
  const result = await post({ content: 'Soon', entity_type: 'product', entity_id: 'p1' });
  expect(result.error).toMatch(/Nothing was posted/);
  expect(rpc).not.toHaveBeenCalled();
});

describe('the page a post promotes', () => {
  it('is found on the posts written before, by their subject', () => {
    const old = { subjectType: 'event', subjectId: 'e1', metadata: null };
    expect(promotedPageUrl(old)).toBe(`${SITE_URL}/events/e1`);
    expect(promotedPageUrl({ ...old, parentEventId: 'above' })).toBeNull();
  });

  it('never leaves this site', () => {
    const away = { linked_entity: { type: 'product', id: 'p1', href: '//example.com/x' } };
    expect(promotedPageUrl({ metadata: away })).toBe(`${SITE_URL}/products/p1`);
  });

  it('is nothing for a post on a project’s own wall', () => {
    const onWall = { subjectType: 'project', subjectId: 'x', metadata: { is_user_post: true } };
    expect(promotedPageUrl(onWall)).toBeNull();
  });
});
