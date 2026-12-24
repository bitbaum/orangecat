/**
 * Found 2026-12-24: the access rules turned an author's save away, the database
 * answered "no error, no rows", and the editor said the article was saved.
 */
import { updateEvent } from '@/services/timeline/mutations/events';

const answer = vi.hoisted(() => ({ value: {} as { data: unknown; error: unknown } }));
vi.mock('@/lib/supabase/browser', () => ({
  default: {
    from: () => ({
      update: () => ({ eq: () => ({ select: async () => answer.value }) }),
    }),
  },
}));

it('reports a save that changed no row as not saved', async () => {
  answer.value = { data: [], error: null };
  const result = await updateEvent('e1', { title: 'New' });
  expect(result.success).toBe(false);
  expect(result.error).toMatch(/Nothing was saved/);
});

it('reports a save that changed the row as saved', async () => {
  answer.value = { data: [{ id: 'e1' }], error: null };
  expect(await updateEvent('e1', { title: 'New' })).toEqual({ success: true });
});
