// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { useArticleAutosave } from '@/app/(public)/articles/new/useArticleAutosave';
import type { OpenedArticle } from '@/app/(public)/articles/new/article-work';
import { listLocalDrafts, saveLocalDraft } from '@/services/articles/local-drafts';
import { saveDraft } from '@/services/articles/drafts';
import { dropPendingEdit, savePendingEdit } from '@/services/articles/pending-edits';
import { deleteArticle } from '@/services/articles/update';
import { readLatestWriting } from '@/services/articles/latest';
import { writingMark, type WritingFields } from '@/services/articles/stored';
import type { ArticleResponseRef } from '@/services/articles/types';

vi.mock('@/lib/supabase/browser', () => ({ default: {} }));
vi.mock('@/services/articles/drafts', () => ({ saveDraft: vi.fn() }));
vi.mock('@/services/articles/pending-edits', () => ({
  savePendingEdit: vi.fn(),
  dropPendingEdit: vi.fn(),
}));
vi.mock('@/services/articles/update', () => ({ deleteArticle: vi.fn() }));
vi.mock('@/services/articles/latest', () => ({ readLatestWriting: vi.fn() }));

const blank: WritingFields = {
  title: '',
  excerpt: '',
  coverImage: '',
  body: '',
  visibility: 'public',
};
const live: WritingFields = { ...blank, title: 'Published', body: 'What readers have' };
const publishedArticle: OpenedArticle = {
  id: 'article-1',
  slug: 'published-abc',
  published: true,
  current: live,
  live,
};
const kept = (over: Partial<Parameters<typeof saveLocalDraft>[1]> = {}) => ({
  ...blank,
  id: 'other-draft',
  title: 'Other writing',
  body: 'Previously saved',
  updatedAt: 1,
  ...over,
});

function useDraft(opened?: OpenedArticle, respondTo?: ArticleResponseRef) {
  const [fields, setFields] = useState(opened?.current ?? blank);
  const draft = useArticleAutosave({
    ownerId: 'owner-a',
    opened,
    fields,
    setFields,
    respondTo,
  });
  return {
    ...draft,
    title: fields.title,
    body: fields.body,
    setTitle: (title: string) => setFields(now => ({ ...now, title })),
  };
}
const open = (opened?: OpenedArticle) => renderHook(() => useDraft(opened));
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const saved = () => vi.mocked(saveDraft).mock.calls.map(([, fields]) => fields.title);
const offline = () =>
  vi.mocked(saveDraft).mockResolvedValue({ success: false, problem: 'offline' });
const online = () =>
  vi.mocked(saveDraft).mockImplementation(async (_owner, fields, { ref }) => ({
    success: true,
    ref: ref ?? { id: `row-${fields.title}`, slug: 'a-draft' },
    mark: writingMark(fields),
  }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  localStorage.clear();
  online();
  vi.mocked(savePendingEdit).mockImplementation(async (_owner, article, fields) => ({
    success: true,
    ref: article,
    mark: writingMark(fields),
  }));
  vi.mocked(dropPendingEdit).mockResolvedValue(true);
  vi.mocked(readLatestWriting).mockResolvedValue(null);
  vi.mocked(deleteArticle).mockResolvedValue({ success: true });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('on the account, by itself', () => {
  it('saves after a pause, says so, and saves the next words into the same draft', async () => {
    const { result } = open();
    expect(result.current.status.state).toBe('idle');
    act(() => result.current.setTitle('First'));
    expect(result.current.status.state).toBe('saving');
    await wait(1500);
    expect(result.current.status.state).toBe('saved');
    expect(listLocalDrafts('owner-a')).toEqual([]);
    act(() => result.current.setTitle('First words'));
    await wait(1500);
    expect(saved()).toEqual(['First', 'First words']);
    expect(vi.mocked(saveDraft).mock.calls[1][2]).toMatchObject({
      ref: { id: 'row-First' },
      base: writingMark({ ...blank, title: 'First' }),
    });
  });

  it('saves somebody who types without a pause', async () => {
    const { result } = open();
    for (let i = 0; i < 20; i += 1) {
      act(() => result.current.setTitle(`Word ${i}`));
      await wait(1000);
    }
    expect(vi.mocked(saveDraft).mock.calls.length).toBeGreaterThan(0);
  });

  it('saves words that were typed while a save was on its way', async () => {
    const { result } = open();
    act(() => result.current.setTitle('One'));
    let arrive = () => {};
    vi.mocked(saveDraft).mockImplementationOnce(
      (_owner, fields) =>
        new Promise(resolve => {
          arrive = () =>
            resolve({
              success: true,
              ref: { id: 'row', slug: 'a-draft' },
              mark: writingMark(fields),
            });
        })
    );
    await wait(1500);
    act(() => result.current.setTitle('One two'));
    await wait(1500);
    expect(saved()).toEqual(['One']);
    await act(async () => arrive());
    await wait(1500);
    expect(saved()).toEqual(['One', 'One two']);
    expect(result.current.status.state).toBe('saved');
  });

  it('does not create an empty draft when opening and leaving a fresh composer', async () => {
    const { unmount } = open();
    await wait(2000);
    unmount();
    expect(saveDraft).not.toHaveBeenCalled();
    expect(listLocalDrafts('owner-a')).toEqual([]);
  });

  it('keeps an emptied draft empty', async () => {
    const { result } = open();
    act(() => result.current.setTitle('Remove this text'));
    await wait(1500);
    act(() => result.current.setTitle(''));
    await wait(1500);
    expect(saved()).toEqual(['Remove this text', '']);
  });
});

describe('without a connection', () => {
  it('says so, keeps a copy here, and sends it when the connection is back', async () => {
    offline();
    const { result } = open();
    act(() => result.current.setTitle('On the train'));
    await wait(1500);
    expect(result.current.status).toEqual({ state: 'offline', onDevice: true });
    expect(listLocalDrafts('owner-a')[0].title).toBe('On the train');
    expect(result.current.warnsBeforeLeaving()).toBe(true);
    online();
    await act(async () => window.dispatchEvent(new Event('online')));
    expect(result.current.status.state).toBe('saved');
    expect(result.current.warnsBeforeLeaving()).toBe(false);
    expect(listLocalDrafts('owner-a')).toEqual([]);
  });

  it('does not claim a copy when the device has no room for one', async () => {
    offline();
    const { result } = open();
    vi.mocked(localStorage.setItem).mockImplementationOnce(() => {
      throw new Error('Quota exceeded');
    });
    act(() => result.current.setTitle('Keep my writing'));
    await wait(1500);
    expect(result.current.status).toEqual({ state: 'offline', onDevice: false });
  });

  it('offers the writing back the next time, and sends the other drafts as well', async () => {
    saveLocalDraft('owner-a', kept());
    saveLocalDraft('owner-a', kept({ id: 'latest', title: 'Latest writing', updatedAt: 2 }));
    const { result } = open();
    expect(result.current.title).toBe('Latest writing');
    await wait(1500);
    expect(saved().sort()).toEqual(['Latest writing', 'Other writing']);
    expect(listLocalDrafts('owner-a')).toEqual([]);
  });
});

describe('leaving', () => {
  it('keeps the latest edit here first, before the autosave delay, and sends it', async () => {
    const { result, unmount } = open();
    act(() => result.current.setTitle('Latest change'));
    expect(listLocalDrafts('owner-a')).toEqual([]);
    unmount();
    expect(listLocalDrafts('owner-a')[0].title).toBe('Latest change');
    await wait(0);
    expect(saved()).toEqual(['Latest change']);
    expect(listLocalDrafts('owner-a')).toEqual([]);
  });

  it('keeps it on pagehide, before a reload can lose the edit', () => {
    const { result } = open();
    act(() => result.current.setTitle('Before reload'));
    act(() => void window.dispatchEvent(new Event('pagehide')));
    expect(listLocalDrafts('owner-a')[0].title).toBe('Before reload');
  });

  it('warns only when something is not saved', async () => {
    const { result } = open();
    const leave = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(leave()).toBe(false);
    act(() => result.current.setTitle('Words'));
    expect(leave()).toBe(true);
    await wait(1500);
    expect(leave()).toBe(false);
  });
});

describe('finishing and switching', () => {
  it('does not save again while it is published, nor bring it back after', async () => {
    const { result, unmount } = open();
    act(() => result.current.setTitle('Finished'));
    await act(async () => void (await result.current.hold()));
    await wait(5000);
    expect(saveDraft).not.toHaveBeenCalled();
    act(() => result.current.completeDraft());
    unmount();
    await wait(5000);
    expect(saveDraft).not.toHaveBeenCalled();
    expect(listLocalDrafts('owner-a')).toEqual([]);
  });

  it('goes on saving when publishing did not work', async () => {
    const { result } = open();
    act(() => result.current.setTitle('Not yet'));
    await act(async () => void (await result.current.hold()));
    await act(async () => result.current.release());
    expect(saved()).toEqual(['Not yet']);
  });

  it('throws a draft away on the account and here', async () => {
    const { result, unmount } = open();
    act(() => result.current.setTitle('Discard me'));
    await wait(1500);
    await act(async () => void (await result.current.discardCurrentDraft()));
    expect(deleteArticle).toHaveBeenCalledWith('row-Discard me');
    expect(result.current.title).toBe('');
    unmount();
    expect(listLocalDrafts('owner-a')).toEqual([]);
  });

  it('keeps the writing on the screen when the account would not delete it', async () => {
    vi.mocked(deleteArticle).mockResolvedValue({ success: false, error: 'No' });
    const { result } = open();
    act(() => result.current.setTitle('Still here'));
    await wait(1500);
    await act(async () => void (await result.current.discardCurrentDraft()));
    expect(result.current.title).toBe('Still here');
  });

  it('starts another draft while the current writing is saved', async () => {
    const { result } = open();
    act(() => result.current.setTitle('First piece'));
    const firstId = result.current.draftId;
    act(() => {
      expect(result.current.startNewDraft()).toBe(true);
    });
    expect(result.current.title).toBe('');
    expect(result.current.draftId).not.toBe(firstId);
    act(() => result.current.setTitle('Second piece'));
    await wait(1500);
    expect(saved()).toEqual(['First piece', 'Second piece']);
    expect(vi.mocked(saveDraft).mock.calls[1][2].ref).toBeNull();
  });

  it('keeps current writing when switching cannot keep it, then allows retry', async () => {
    offline();
    const { result } = open();
    act(() => result.current.setTitle('Unsaved current writing'));
    saveLocalDraft('owner-a', kept());
    const currentId = result.current.draftId;
    const refuse = () =>
      vi.mocked(localStorage.setItem).mockImplementationOnce(() => {
        throw new Error('Quota exceeded');
      });
    refuse();
    act(() => {
      expect(result.current.loadDraft(kept())).toBe(false);
    });
    refuse();
    act(() => {
      expect(result.current.startNewDraft()).toBe(false);
    });
    refuse();
    act(() => {
      expect(result.current.discardCurrentDraft()).toBe(false);
    });
    expect(result.current.title).toBe('Unsaved current writing');
    expect(result.current.draftId).toBe(currentId);
    expect(result.current.status).toEqual({ state: 'failed', onDevice: false });
    act(() => {
      expect(result.current.loadDraft(kept())).toBe(true);
    });
    expect(result.current.title).toBe('Other writing');
    expect(listLocalDrafts('owner-a').find(d => d.id === currentId)?.title).toBe(
      'Unsaved current writing'
    );
  });
});

describe('a published article', () => {
  it('keeps changes apart until Update and forgets them when they are undone', async () => {
    const { result } = open(publishedArticle);
    expect(result.current.pending).toBe(false);
    act(() => result.current.setTitle('Better title'));
    await wait(1500);
    expect(saveDraft).not.toHaveBeenCalled();
    expect(savePendingEdit).toHaveBeenCalledOnce();
    expect(result.current.pending).toBe(true);
    act(() => result.current.dropChanges());
    await wait(1500);
    expect(vi.mocked(dropPendingEdit).mock.calls[0].slice(0, 2)).toEqual(['owner-a', 'article-1']);
    expect(result.current.title).toBe('Published');
    expect(result.current.pending).toBe(false);
  });

  it('brings back changes that never left this device', () => {
    const article = { id: 'article-1', slug: 'published-abc', published: true };
    saveLocalDraft(
      'owner-a',
      kept({ title: 'From the train', article: { ...article, base: writingMark(live) } })
    );
    expect(open(publishedArticle).result.current.title).toBe('From the train');
  });

  it('asks when the text was changed somewhere else since', () => {
    const article = { id: 'article-1', slug: 'published-abc', published: true };
    saveLocalDraft('owner-a', kept({ title: 'Old copy', article: { ...article, base: 'older' } }));
    const { result } = open(publishedArticle);
    expect(result.current.title).toBe('Published');
    expect(result.current.otherCopy?.title).toBe('Old copy');
    act(() => result.current.takeOtherCopy());
    expect(result.current.title).toBe('Old copy');
    expect(result.current.otherCopy).toBeNull();
  });
});

describe('words that could have been lost', () => {
  const article = { id: 'article-1', slug: 'published-abc', published: true };

  it('does not delete another copy of the article when its own save arrives', async () => {
    saveLocalDraft('owner-a', kept({ title: 'Old copy', article: { ...article, base: 'older' } }));
    const { result } = open(publishedArticle);
    act(() => result.current.setTitle('Typed now'));
    await wait(1500);
    expect(result.current.status.state).toBe('saved');
    expect(listLocalDrafts('owner-a').map(d => d.title)).toEqual(['Old copy']);
  });

  it('keeps two tabs apart on the device', async () => {
    vi.mocked(savePendingEdit).mockResolvedValue({ success: false, problem: 'offline' });
    const [one, two] = [open(publishedArticle), open(publishedArticle)];
    act(() => one.result.current.setTitle('First tab'));
    act(() => two.result.current.setTitle('Second tab'));
    await wait(1500);
    expect(
      listLocalDrafts('owner-a')
        .map(d => d.title)
        .sort()
    ).toEqual(['First tab', 'Second tab']);
  });

  it('keeps what the account had when the copy from the device takes its place', async () => {
    saveLocalDraft('owner-a', kept({ title: 'Old copy', article: { ...article, base: 'older' } }));
    const { result } = open(publishedArticle);
    act(() => result.current.takeOtherCopy());
    await wait(1500);
    // Nothing counts as seen, so the changes that waited go with the earlier versions.
    expect(vi.mocked(savePendingEdit).mock.calls[0][3]).toEqual([]);
  });

  it('says which saves were begun, so one that arrived unheard is recognised', async () => {
    offline();
    const { result, unmount } = open();
    act(() => result.current.setTitle('One'));
    await wait(1500);
    act(() => result.current.setTitle('One two'));
    unmount();
    await wait(0);
    const first = vi.mocked(saveDraft).mock.calls[0][2];
    online();
    open();
    await wait(1500);
    const again = vi.mocked(saveDraft).mock.calls.at(-1)![2];
    expect(again.token).toBe(first.token);
    expect(again.tried).toEqual(
      expect.arrayContaining(['One', 'One two'].map(title => writingMark({ ...blank, title })))
    );
  });

  it('keeps which article a response answers, and gives it to no other draft', async () => {
    const answered = { slug: 'asked-abc', title: 'Asked', author: 'Ann' };
    offline();
    const { result, unmount } = renderHook(() => useDraft(undefined, answered));
    act(() => result.current.setTitle('My answer'));
    unmount();
    await wait(0);
    expect(listLocalDrafts('owner-a')[0].respondTo).toEqual(answered);
    online();
    open();
    await wait(1500);
    expect(vi.mocked(saveDraft).mock.calls.at(-1)![2].respondTo).toEqual(answered);

    saveLocalDraft('owner-a', kept());
    renderHook(() => useDraft(undefined, answered));
    await wait(1500);
    expect(saved().at(-1)).toBe('Other writing');
    expect(vi.mocked(saveDraft).mock.calls.at(-1)![2].respondTo).toBeUndefined();
  });

  it('saves changes to an article that was taken back meanwhile as a draft', async () => {
    vi.mocked(savePendingEdit).mockResolvedValue({ withdrawn: true });
    const { result } = open(publishedArticle);
    act(() => result.current.setTitle('Still typing'));
    await wait(1500);
    expect(saved()).toEqual(['Still typing']);
    expect(vi.mocked(saveDraft).mock.calls[0][2].base).toBe(writingMark(live));
    expect(result.current.status.state).toBe('saved');
  });

  it('shows the newest text when the Back button brings an old page', async () => {
    const newer = { ...live, body: 'Written after the page was first opened' };
    vi.mocked(readLatestWriting).mockResolvedValue({ live: newer, current: newer });
    const { result } = open(publishedArticle);
    await wait(0);
    expect(result.current.body).toBe(newer.body);
    expect(result.current.pending).toBe(false);
  });

  it('leaves alone what was typed before the newest text was read', async () => {
    const newer = { ...live, body: 'Newer' };
    vi.mocked(readLatestWriting).mockResolvedValue({ live: newer, current: newer });
    const { result } = open(publishedArticle);
    act(() => result.current.setTitle('Quick'));
    await wait(0);
    expect(result.current.title).toBe('Quick');
    expect(result.current.body).toBe(live.body);
  });
});
