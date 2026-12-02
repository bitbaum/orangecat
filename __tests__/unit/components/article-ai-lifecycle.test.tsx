// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import { useArticleAi } from '@/components/articles/useArticleAi';
import {
  fetchArticleDraft,
  fetchWritingTopics,
  planArticleMedia,
  reviseArticleText,
  suggestArticleHeadline,
  suggestArticleTitles,
} from '@/services/articles/ai-client';
vi.mock('@/services/articles/ai-client', () => ({
  fetchArticleDraft: vi.fn(),
  fetchWritingTopics: vi.fn(),
  reviseArticleText: vi.fn(),
  suggestArticleTitles: vi.fn(),
  suggestArticleHeadline: vi.fn(),
  planArticleMedia: vi.fn(),
  generateArticleExcerpt: vi.fn(),
}));
const md = { getSelection: () => ({ start: 0, end: 4, text: 'Body' }) } as never;
function useWriter() {
  const [title, setTitle] = useState('Original title');
  const [body, setBody] = useState('Body text');
  const [excerpt, setExcerpt] = useState('Original summary');
  const ai = useArticleAi({ title, body, excerpt, md, setTitle, setBody, setExcerpt });
  return { ai, title, body, excerpt, setTitle, setBody };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(r => {
    resolve = r;
  });
  return { promise, resolve };
}
const draft = { title: 'Generated title', body: 'Generated body', excerpt: 'Generated summary' };
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
it('proposes a complete draft, applies it only on Use this, and Undo restores the writing', async () => {
  vi.mocked(fetchArticleDraft).mockResolvedValue(draft);
  const { result } = renderHook(useWriter);
  await act(async () => result.current.ai.writeDraft('A topic'));
  expect(result.current.body).toBe('Body text');
  expect(result.current.ai.proposal?.suggestion.after).toBe('Generated body');
  act(() => result.current.ai.acceptProposal());
  expect(result.current).toMatchObject(draft);
  expect(result.current.ai.canUndo).toBe(true);
  act(() => result.current.ai.undoChange());
  expect(result.current).toMatchObject({
    title: 'Original title',
    body: 'Body text',
    excerpt: 'Original summary',
  });
});
it('can generate after Strict Mode replays the editor lifecycle', async () => {
  vi.mocked(fetchArticleDraft).mockResolvedValue(draft);
  const { result } = renderHook(useWriter, { wrapper: StrictMode });
  await act(async () => result.current.ai.writeDraft('A topic'));
  act(() => result.current.ai.acceptProposal());
  expect(result.current).toMatchObject(draft);
  expect(result.current.ai.busy).toBeNull();
  expect(result.current.ai.canUndo).toBe(true);
});
it('does not apply an answer over text edited while a request is running', async () => {
  const response = deferred<typeof draft>();
  vi.mocked(fetchArticleDraft).mockReturnValue(response.promise);
  const { result } = renderHook(useWriter);
  act(() => result.current.ai.writeDraft('A topic'));
  act(() => result.current.setBody('My newer words'));
  await act(async () => response.resolve(draft));
  expect(result.current.body).toBe('My newer words');
  expect(result.current.title).toBe('Original title');
  expect(result.current.ai.error).toMatch(/Your edits were kept/);
  expect(result.current.ai.canUndo).toBe(false);
});
it('invalidates a response even if the author changes text and then restores it', async () => {
  const response = deferred<typeof draft>();
  vi.mocked(fetchArticleDraft).mockReturnValue(response.promise);
  const { result } = renderHook(useWriter);
  act(() => result.current.ai.writeDraft('Topic'));
  act(() => result.current.setBody('Different'));
  act(() => result.current.setBody('Body text'));
  await act(async () => response.resolve(draft));
  expect(result.current.body).toBe('Body text');
  expect(result.current.ai.error).toMatch(/Your edits were kept/);
});
it('serializes generation and edits through the same request owner', async () => {
  const response = deferred<typeof draft>();
  vi.mocked(fetchArticleDraft).mockReturnValue(response.promise);
  const { result } = renderHook(useWriter);
  act(() => {
    result.current.ai.writeDraft('Topic');
    result.current.ai.transform('improve');
    result.current.ai.suggestTopics();
  });
  expect(fetchArticleDraft).toHaveBeenCalledTimes(1);
  expect(reviseArticleText).not.toHaveBeenCalled();
  expect(fetchWritingTopics).not.toHaveBeenCalled();
  await act(async () => response.resolve(draft));
});
it('aborts disposed draft requests and cannot write into a replacement draft', async () => {
  const response = deferred<typeof draft>();
  vi.mocked(fetchArticleDraft).mockReturnValue(response.promise);
  const first = renderHook(useWriter);
  act(() => first.result.current.ai.writeDraft('Topic'));
  const signal = vi.mocked(fetchArticleDraft).mock.calls[0][1]!;
  first.unmount();
  const replacement = renderHook(useWriter);
  expect(signal.aborted).toBe(true);
  await act(async () => response.resolve(draft));
  expect(replacement.result.current.body).toBe('Body text');
  expect(replacement.result.current.ai.canUndo).toBe(false);
});
it('cancelled answers cannot clear or overwrite a later request', async () => {
  const old = deferred<typeof draft>(),
    next = deferred<typeof draft>();
  vi.mocked(fetchArticleDraft).mockReturnValueOnce(old.promise).mockReturnValueOnce(next.promise);
  const { result } = renderHook(useWriter);
  act(() => result.current.ai.writeDraft('Old'));
  act(() => result.current.ai.cancel());
  act(() => result.current.ai.writeDraft('New'));
  await act(async () => old.resolve(draft));
  expect(result.current.ai.busy).toBe('draft');
  expect(result.current.body).toBe('Body text');
  await act(async () => next.resolve({ ...draft, body: 'New answer' }));
  expect(result.current.ai.proposal?.suggestion.after).toBe('New answer');
});
it('does not undo manual edits made after an AI result', async () => {
  vi.mocked(fetchArticleDraft).mockResolvedValue(draft);
  const { result } = renderHook(useWriter);
  await act(async () => result.current.ai.writeDraft());
  act(() => result.current.ai.acceptProposal());
  act(() => result.current.setBody('My edits after generation'));
  act(() => result.current.ai.undoChange());
  expect(result.current.body).toBe('My edits after generation');
  expect(result.current.ai.canUndo).toBe(false);
});
it('does not apply stale title suggestions over a manually changed title', async () => {
  vi.mocked(suggestArticleTitles).mockResolvedValue(['Suggested title', 'Other']);
  const { result } = renderHook(useWriter);
  await act(async () => result.current.ai.suggestTitles());
  expect(result.current.ai.proposal?.suggestion.options).toEqual(['Suggested title', 'Other']);
  act(() => result.current.setTitle('My new title'));
  act(() => result.current.ai.acceptProposal('Other'));
  expect(result.current.title).toBe('My new title');
  expect(result.current.ai.error).toMatch(/Your edits were kept/);
});
it('Keep mine drops a suggestion and leaves the draft as it was', async () => {
  vi.mocked(reviseArticleText).mockResolvedValue('Clearer body text');
  const { result } = renderHook(useWriter);
  await act(async () => result.current.ai.transform('clarify'));
  expect(result.current.ai.proposal?.suggestion).toMatchObject({
    label: 'Make it clearer',
    after: 'Clearer body text',
  });
  act(() => result.current.ai.rejectProposal());
  expect(result.current.ai.proposal).toBeNull();
  expect(result.current.body).toBe('Body text');
  expect(result.current.ai.canUndo).toBe(false);
});
it('a selection suggestion replaces only the selection', async () => {
  vi.mocked(reviseArticleText).mockResolvedValue('Prose');
  const { result } = renderHook(useWriter);
  act(() => result.current.ai.captureSelection()); // "Body" (0–4)
  await act(async () => result.current.ai.transform('tighten'));
  act(() => result.current.ai.acceptProposal());
  expect(result.current.body).toBe('Prose text');
});
it('suggests a title and the summary together; the chosen title and the summary land', async () => {
  vi.mocked(suggestArticleHeadline).mockResolvedValue({
    suggestions: ['First', 'Second'],
    excerpt: 'A one-line dek',
  });
  const { result } = renderHook(useWriter);
  await act(async () => result.current.ai.suggestHeadline());
  expect(result.current.title).toBe('Original title');
  act(() => result.current.ai.acceptProposal('Second'));
  expect(result.current.title).toBe('Second');
  expect(result.current.excerpt).toBe('A one-line dek');
});
it('a chart of the writer’s numbers is proposed at its paragraph, drawn only on Use this', async () => {
  vi.mocked(planArticleMedia).mockResolvedValue({
    kind: 'chart',
    at: 4,
    near: 'Body',
    chart: { kind: 'bar', title: 'Sold', series: [{ name: 'Boxes', points: [['2024', 1]] }] },
    searchTerms: ['boxes'],
    prompt: 'Boxes',
  });
  const { result } = renderHook(useWriter);
  await act(async () => result.current.ai.suggestMedia());
  expect(result.current.ai.mediaPlan?.searchTerms).toEqual(['boxes']);
  expect(result.current.body).toBe('Body text');
  act(() => result.current.ai.acceptProposal());
  expect(result.current.body).toMatch(/^Body\n\n```chart\n\{"kind":"bar"/);
  expect(result.current.body).toMatch(/\n``` text$/);
});
