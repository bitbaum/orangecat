// @vitest-environment jsdom
/** The composer end to end, with the account played by mocks: what each button sends, and where it leads. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import ArticleComposer, { type ArticleInitial } from '@/app/(public)/articles/new/ArticleComposer';
import { publishArticle } from '@/services/articles/create';
import { listAccountDrafts, saveDraft } from '@/services/articles/drafts';
import { dropPendingEdit, savePendingEdit } from '@/services/articles/pending-edits';
import { releaseDraft } from '@/services/articles/release';
import { updateArticle } from '@/services/articles/update';
import { writingMark, type WritingFields } from '@/services/articles/stored';

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
  usePathname: () => '/articles/new',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/supabase/browser', () => ({ default: {} }));
vi.mock('@/services/articles/create', () => ({ publishArticle: vi.fn() }));
vi.mock('@/services/articles/drafts', () => ({ saveDraft: vi.fn(), listAccountDrafts: vi.fn() }));
vi.mock('@/services/articles/pending-edits', () => ({
  savePendingEdit: vi.fn(),
  dropPendingEdit: vi.fn(),
}));
vi.mock('@/services/articles/release', () => ({ releaseDraft: vi.fn() }));
vi.mock('@/services/articles/update', () => ({ updateArticle: vi.fn(), deleteArticle: vi.fn() }));
vi.mock('@/services/timeline/utils/post-composer', () => ({ fetchUserProjects: async () => [] }));
vi.mock('@/app/(public)/articles/new/BylineField', () => ({
  default: () => null,
  useBylinePrompt: () => ({ save: async () => null }),
}));

const text: WritingFields = {
  title: 'A title',
  excerpt: '',
  coverImage: '',
  body: 'Some text.',
  visibility: 'public',
};
const ref = { id: 'row', slug: 'a-title-abc123' };
const open = (over: Partial<ArticleInitial> = {}) =>
  render(
    <ArticleComposer
      user={{ id: 'me' }}
      initial={{ ...ref, published: true, live: text, current: text, ...over }}
    />
  );
const title = () => screen.getByRole('textbox', { name: 'Title' });
const press = (name: string) =>
  act(async () => void fireEvent.click(screen.getByRole('button', { name })));

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.mocked(listAccountDrafts).mockResolvedValue([]);
  vi.mocked(saveDraft).mockImplementation(async (_owner, fields, options) => ({
    success: true,
    ref: options.ref ?? ref,
    mark: writingMark(fields),
  }));
  vi.mocked(savePendingEdit).mockImplementation(async (_owner, article, fields) => ({
    success: true,
    ref: article,
    mark: writingMark(fields),
  }));
  vi.mocked(dropPendingEdit).mockResolvedValue(true);
  vi.mocked(updateArticle).mockResolvedValue({ success: true });
  vi.mocked(releaseDraft).mockResolvedValue({ success: true, slug: 'final-title-abc123' });
  vi.mocked(publishArticle).mockResolvedValue({ success: true, slug: 'new-one' });
});
afterEach(cleanup);

it('Ctrl+S saves from the title field, and the state is in sight', async () => {
  render(<ArticleComposer user={{ id: 'me' }} />);
  expect(screen.getByText('Saves by itself')).toBeVisible();
  fireEvent.change(title(), { target: { value: 'First words' } });
  expect(screen.getByText('Saving')).toBeVisible();
  await act(async () => void fireEvent.keyDown(title(), { key: 's', ctrlKey: true }));
  expect(saveDraft).toHaveBeenCalledOnce();
  expect(screen.getByText('Saved')).toBeVisible();
});

it('offers the last draft back on an empty page', async () => {
  vi.mocked(listAccountDrafts).mockResolvedValue([
    { ...ref, title: 'Half written', updatedAt: new Date().toISOString() },
  ]);
  render(<ArticleComposer user={{ id: 'me' }} />);
  expect(await screen.findByText('You have a draft: Half written')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Go on with it' })).toHaveAttribute(
    'href',
    `/articles/${ref.slug}/edit`
  );
});

it('publishes the draft it saved, and leads to the article', async () => {
  const draft: WritingFields = { ...text, visibility: 'private' };
  open({ published: false, live: draft, current: draft });
  await press('Public');
  await press('Publish');
  expect(releaseDraft).toHaveBeenCalledOnce();
  expect(vi.mocked(releaseDraft).mock.calls[0][1]).toEqual(ref);
  expect(publishArticle).not.toHaveBeenCalled();
  expect(push).toHaveBeenCalledWith('/articles/final-title-abc123');
});

it('sends changes of a published article only on Update', async () => {
  open({ current: { ...text, title: 'A better title' } });
  expect(screen.getByText('You have changes that readers do not see yet.')).toBeVisible();
  expect(updateArticle).not.toHaveBeenCalled();
  await press('Update');
  expect(vi.mocked(updateArticle).mock.calls[0][1].title).toBe('A better title');
  expect(dropPendingEdit).toHaveBeenCalledWith('me', 'row', expect.any(Array));
  expect(push).toHaveBeenCalledWith(`/articles/${ref.slug}`);
});

it('stays, and says why, when the update did not go through', async () => {
  vi.mocked(updateArticle).mockResolvedValue({ success: false, error: 'Nothing was saved.' });
  open();
  await press('Update');
  expect(screen.getByText('Nothing was saved.')).toBeVisible();
  expect(push).not.toHaveBeenCalled();
});
