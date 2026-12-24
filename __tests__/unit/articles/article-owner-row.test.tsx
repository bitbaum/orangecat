/** @vitest-environment jsdom */
/**
 * The author finds Edit, who can read it, and Publish above their article, and
 * a list says which articles not everyone can read. The article itself takes
 * speech: into the title, and into the text where the cursor was.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import ArticleOwnerRow from '@/app/(public)/articles/[slug]/ArticleOwnerRow';
import ComposerEditor from '@/app/(public)/articles/new/ComposerEditor';
import ArticleList from '@/components/articles/ArticleList';
import type { VisualEditorHandle } from '@/components/articles/useVisualEditor';
import type { Article } from '@/services/articles/types';

const nav = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }));
const store = vi.hoisted(() => ({ read: vi.fn(), release: vi.fn() }));
const mic = vi.hoisted(() => ({ say: (_words: string) => {} }));

vi.mock('next/navigation', () => ({ useRouter: () => nav, usePathname: () => '/' }));
vi.mock('@/services/articles/update', () => ({ deleteArticle: vi.fn() }));
vi.mock('@/services/articles/browser-store', () => ({ browserArticles: { read: store.read } }));
vi.mock('@/services/articles/article-service', () => ({ releaseArticle: store.release }));
vi.mock('@/services/articles/inline-picture', () => ({ uploadInlinePicture: vi.fn() }));
vi.mock('@/components/articles/ArticlePile', () => ({ default: () => null }));
vi.mock('@/components/articles/ArticleWritingTools', () => ({ default: () => null }));
vi.mock('@/components/articles/CoverImageUpload', () => ({ default: () => null }));
vi.mock('@/components/images/ImageSuggestPicker', () => ({ default: () => null }));
vi.mock('@/components/ui/SpeakButton', () => ({
  SpeakButton: ({ onSpoken }: { onSpoken: (words: string) => void }) => {
    mic.say = onSpoken;
    return null;
  },
}));

const article = (over: Partial<Article> = {}): Article => ({
  id: 'a1',
  slug: 'my-draft-abc123',
  title: 'My draft',
  excerpt: '',
  body: 'What the page was opened with.',
  readingTime: 1,
  visibility: 'private',
  publishedAt: '2026-12-24T10:00:00Z',
  author: { id: 'me', name: 'Me' },
  authorProfileId: 'me',
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  store.read.mockResolvedValue({
    article: { title: 'My draft', body: 'Saved since.', excerpt: '', coverImage: '' },
  });
  store.release.mockResolvedValue({ success: true, slug: 'a-new-address-abc123' });
});

describe('the author’s row', () => {
  it('publishes the draft as it is saved now, for whom they press', async () => {
    render(<ArticleOwnerRow article={article()} />);
    expect(screen.getByText('A draft. Only you can see it.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(store.release).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Followers' }));
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/articles/a-new-address-abc123'));
    expect(store.release).toHaveBeenCalledWith(
      expect.anything(),
      { id: 'me' },
      { id: 'a1', slug: 'my-draft-abc123' },
      expect.objectContaining({ body: 'Saved since.', visibility: 'followers' })
    );
  });

  it('says what to do when the draft has no title', async () => {
    store.read.mockResolvedValue({ article: { title: 'Untitled', body: 'x' } });
    render(<ArticleOwnerRow article={article()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    fireEvent.click(screen.getByRole('button', { name: 'Everyone' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/no title yet/);
    expect(store.release).not.toHaveBeenCalled();
  });

  it('offers Edit and no Publish on a published article', () => {
    render(<ArticleOwnerRow article={article({ visibility: 'public' })} />);
    expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      '/articles/my-draft-abc123/edit'
    );
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
  });
});

it('a list marks a draft and a followers article, and nothing else', () => {
  render(
    <ArticleList
      articles={[
        article(),
        article({ id: 'a2', visibility: 'followers' }),
        article({ id: 'a3', visibility: 'public' }),
      ]}
    />
  );
  expect(screen.getAllByText('Draft')).toHaveLength(1);
  expect(screen.getAllByText('Followers')).toHaveLength(1);
});

describe('speaking an article', () => {
  const setup = (body: string) => {
    const md = {
      getSelection: () => ({ start: 5, end: 5, text: '' }),
      insertAtCursor: vi.fn(),
    };
    const setBody = vi.fn();
    const setTitle = vi.fn();
    const none = vi.fn();
    render(
      <ComposerEditor
        title="T"
        setTitle={setTitle}
        excerpt=""
        setExcerpt={none}
        coverImage=""
        setCoverImage={none}
        body={body}
        setBody={setBody}
        publishing={false}
        userId="me"
        md={md as never}
        bodyRef={createRef<HTMLTextAreaElement>()}
        visualRef={createRef<VisualEditorHandle>()}
        imagePicker={null}
        setImagePicker={none}
        onPickImage={none}
        onBodyKeyDown={none}
        onApplied={none}
        draftKey="d"
        onBusyChange={none}
        onFindPicture={none}
        onInsertChart={none}
      />
    );
    return { md, setBody, setTitle };
  };

  it('adds a paragraph in the visual editor', async () => {
    const { setBody } = setup('First.');
    mic.say('Second, spoken.');
    await waitFor(() =>
      expect(setBody).toHaveBeenLastCalledWith(
        expect.stringMatching(/^First\.\n\nSecond, spoken\.\s*$/)
      )
    );
  });

  it('goes in at the cursor in the Markdown editor, a space apart', async () => {
    const { md } = setup('Hello world');
    fireEvent.click(screen.getByText('Markdown'));
    await screen.findByRole('textbox', { name: 'Article body' });
    mic.say('dear');
    expect(md.insertAtCursor).toHaveBeenCalledWith(' dear');
  });

  it('keeps the title one line that can be typed', () => {
    const { setTitle } = setup('x');
    const title = screen.getByRole('textbox', { name: 'Title' });
    expect(title.tagName).toBe('INPUT');
    fireEvent.change(title, { target: { value: 'New' } });
    expect(setTitle).toHaveBeenCalledWith('New');
  });
});
