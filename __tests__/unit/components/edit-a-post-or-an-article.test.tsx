// @vitest-environment jsdom
/**
 * Found 2026-12-24: "Edit post" on an article's card opened the short-post box
 * filled with the article's summary, and saving wrote that over the headline.
 * The same box knew two audiences out of three, so a followers-only post was
 * drawn as private and one press made it public.
 */
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { EditPostModal } from '@/components/timeline/EditPostModal';
import { PostHeader } from '@/components/timeline/PostHeader';
import { usePostCardActions } from '@/components/timeline/usePostCardActions';
import type { TimelineDisplayEvent } from '@/types/timeline';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/services/timeline', () => ({ timelineService: {} }));
vi.mock('@/hooks/usePostInteractions', () => ({ usePostInteractions: () => ({}) }));
vi.mock('@/components/timeline/postCardReplyAction', () => ({ submitReplyAction: vi.fn() }));

const post = (extra: Partial<TimelineDisplayEvent> = {}) =>
  ({
    id: 'e1',
    title: 'A headline',
    description: 'A summary',
    visibility: 'followers',
    actor: { id: 'me', name: 'Me', username: 'me', type: 'user' },
    eventTimestamp: new Date().toISOString(),
    ...extra,
  }) as unknown as TimelineDisplayEvent;
const article = post({ metadata: { is_article: true, article: { slug: 'a-headline-x1' } } });

const actionsFor = (event: TimelineDisplayEvent) =>
  renderHook(() =>
    usePostCardActions({
      event,
      user: { id: 'me' } as never,
      profile: null,
      onUpdate: vi.fn(),
    })
  );

afterEach(() => {
  cleanup();
  push.mockReset();
});

it('opens the article editor for an article, never the short-post box', () => {
  const { result } = actionsFor(article);
  act(() => result.current.handleEditClick());
  expect(push).toHaveBeenCalledWith('/articles/a-headline-x1/edit');
  expect(result.current.showEditModal).toBe(false);
});

it('still opens the short-post box for a short post', () => {
  const { result } = actionsFor(post());
  act(() => result.current.handleEditClick());
  expect(push).not.toHaveBeenCalled();
  expect(result.current.showEditModal).toBe(true);
});

it('names what the menu edits', () => {
  render(<PostHeader event={article} canEdit isArticle showMenu onMenuToggle={vi.fn()} />);
  expect(screen.getByRole('menuitem', { name: 'Edit article' })).toBeTruthy();
});

it('shows a followers-only post as such and saves the audience chosen', async () => {
  const onSave = vi.fn().mockResolvedValue(undefined);
  render(<EditPostModal isOpen onClose={vi.fn()} event={post()} onSave={onSave} />);
  const pressed = (name: string) =>
    screen.getByRole('button', { name }).getAttribute('aria-pressed') === 'true';
  expect(['Public', 'Followers', 'Only me'].map(pressed)).toEqual([false, true, false]);
  fireEvent.click(screen.getByRole('button', { name: 'Only me' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ visibility: 'private' }))
  );
});
