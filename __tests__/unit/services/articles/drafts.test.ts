/**
 * Drafts save themselves, so a save may never cost anybody their text: not
 * the row a second device changed, not one that was published meanwhile.
 */
import { saveDraft } from '@/services/articles/drafts';
import { dropPendingEdit, savePendingEdit } from '@/services/articles/pending-edits';
import { releaseDraft } from '@/services/articles/release';
import { withoutDrafts } from '@/services/timeline/queries/userFeeds';
import { writingMark, type StoredArticle } from '@/services/articles/stored';

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  read: vi.fn(),
  keep: vi.fn(),
  upsert: vi.fn(),
  pendingRow: vi.fn(),
  session: vi.fn(),
  firstSave: vi.fn(),
  insert: vi.fn(),
  remove: vi.fn(),
}));
vi.mock('@/lib/supabase/browser', () => ({
  default: { auth: { getSession: mocks.session } },
}));
vi.mock('@/lib/supabase/untyped', async original => ({
  ...(await original<object>()),
  fromTable: () => ({
    upsert: mocks.upsert,
    insert: mocks.insert,
    delete: () => ({ eq: mocks.remove }),
    select: () => ({
      eq: () => ({
        maybeSingle: mocks.pendingRow,
        eq: () => ({ like: () => ({ limit: () => ({ maybeSingle: mocks.firstSave }) }) }),
      }),
    }),
  }),
}));
vi.mock('@/services/timeline', () => ({
  timelineService: { createEventWithVisibility: mocks.create },
}));
vi.mock('@/services/timeline/mutations/events', () => ({ updateEvent: mocks.update }));
vi.mock('@/services/timeline/utils/post-composer', () => ({ fetchUserProjects: vi.fn() }));
vi.mock('@/services/articles/stored', async original => ({
  ...(await original<object>()),
  readStoredArticle: mocks.read,
}));
vi.mock('@/services/articles/versions', async original => ({
  ...(await original<object>()),
  keepVersion: mocks.keep,
}));

const ref = { id: 'row', slug: 'first-words-abc123' };
const stored: StoredArticle = {
  actorId: 'me',
  title: 'First words',
  excerpt: '',
  body: 'Old text',
  coverImage: '',
  visibility: 'private',
  slug: ref.slug,
  inviteKey: undefined,
  addressOpen: true,
};
const fields = { ...stored, body: 'New text', visibility: 'public' as const };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.session.mockResolvedValue({ data: { session: { user: { id: 'me' } } }, error: null });
  mocks.create.mockResolvedValue({ success: true, event: { id: 'new-row' } });
  mocks.update.mockResolvedValue({ success: true });
  mocks.read.mockResolvedValue({ article: stored });
  mocks.keep.mockResolvedValue(true);
  mocks.upsert.mockResolvedValue({ error: null });
  mocks.pendingRow.mockResolvedValue({ data: null, error: null });
  mocks.firstSave.mockResolvedValue({ data: null, error: null });
  mocks.insert.mockResolvedValue({ error: null });
  mocks.remove.mockResolvedValue({ error: null });
});

describe('saving a draft', () => {
  it('starts as Untitled and private, whatever audience is chosen for later', async () => {
    const result = await saveDraft('me', { ...fields, title: ' ' }, { ref: null, base: null });
    expect(result).toMatchObject({ success: true, ref: { id: 'new-row' } });
    expect(mocks.create.mock.calls[0][0]).toMatchObject({
      title: 'Untitled',
      visibility: 'private',
    });
  });

  it('writes into its own row while that says what this device last saw', async () => {
    const result = await saveDraft('me', fields, { ref, base: writingMark(stored) });
    expect(result).toEqual({ success: true, ref, mark: writingMark(fields) });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.update.mock.calls[0][1]).not.toHaveProperty('visibility');
  });

  it.each([
    ['changed on another device', { ...stored, body: 'Written on the phone' }],
    ['published meanwhile', { ...stored, visibility: 'public' }],
    ['deleted', null],
  ])('leaves a row that was %s alone and makes a new draft', async (_what, article) => {
    mocks.read.mockResolvedValue({ article });
    const result = await saveDraft('me', fields, { ref, base: writingMark(stored) });
    expect(mocks.update).not.toHaveBeenCalled();
    expect(result).toMatchObject({ success: true, ref: { id: 'new-row' } });
  });

  it('names the reason when it could not save', async () => {
    mocks.create.mockResolvedValue({ success: false, error: 'TypeError: Failed to fetch' });
    expect(await saveDraft('me', fields, { ref: null, base: null })).toEqual({
      success: false,
      problem: 'offline',
    });
    mocks.session.mockResolvedValue({ data: { session: null }, error: null });
    expect(await saveDraft('me', fields, { ref: null, base: null })).toEqual({
      success: false,
      problem: 'signed-out',
    });
  });
});

describe('a save whose answer never came', () => {
  const mark = writingMark(stored);

  it('is found again by its address and written on, not made twice', async () => {
    mocks.firstSave.mockResolvedValue({ data: { id: 'row', article_slug: ref.slug }, error: null });
    const result = await saveDraft('me', fields, {
      ref: null,
      base: null,
      tried: [mark],
      token: 'abc123',
    });
    expect(result).toMatchObject({ success: true, ref });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.update.mock.calls[0][0]).toBe('row');
  });

  it('is enough when the row already says these words', async () => {
    const result = await saveDraft('me', stored, { ref, base: 'before' });
    expect(result).toEqual({ success: true, ref, mark });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('does not make a second row when it cannot ask', async () => {
    mocks.firstSave.mockResolvedValue({ data: null, error: { message: 'Failed to fetch' } });
    const options = { ref: null, base: null, tried: [mark], token: 'abc123' };
    expect(await saveDraft('me', fields, options)).toEqual({ success: false, problem: 'offline' });
    expect(mocks.create).not.toHaveBeenCalled();
  });
});

it('a draft goes on answering the article it answered', async () => {
  const respondTo = { slug: 'asked', title: 'Asked', author: 'Ann' };
  mocks.read.mockResolvedValue({ article: { ...stored, respondTo } });
  await saveDraft('me', fields, { ref, base: writingMark(stored) });
  expect(mocks.update.mock.calls[0][1].metadata.article.respond_to).toEqual(respondTo);
});

describe('changes to a published article', () => {
  beforeEach(() => mocks.read.mockResolvedValue({ article: { ...stored, visibility: 'public' } }));

  it.each([
    ['taken back', stored],
    ['deleted', null],
  ])('do not wait for an Update that cannot come, when it was %s', async (_what, article) => {
    mocks.read.mockResolvedValue({ article });
    expect(await savePendingEdit('me', ref, fields, [null])).toEqual({ withdrawn: true });
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it('are dropped after Update, but not what another device wrote meanwhile', async () => {
    const phone = { ...stored, cover_image: '', body: 'From the phone' };
    mocks.pendingRow.mockResolvedValue({ data: phone, error: null });
    expect(await dropPendingEdit('me', 'row', ['seen'])).toBe(true);
    expect(mocks.insert.mock.calls[0][0]).toMatchObject({ body: 'From the phone' });
    expect(mocks.remove).toHaveBeenCalledOnce();
    mocks.insert.mockResolvedValue({ error: { message: 'no' } });
    expect(await dropPendingEdit('me', 'row', ['seen'])).toBe(false);
    expect(mocks.remove).toHaveBeenCalledOnce();
    expect(await dropPendingEdit('me', 'row', [writingMark(phone)])).toBe(true);
    expect(mocks.insert).toHaveBeenCalledTimes(2);
  });

  it('are kept apart, and what another device wrote is kept as a version first', async () => {
    mocks.pendingRow.mockResolvedValue({
      data: { ...stored, cover_image: '', body: 'From the phone' },
      error: null,
    });
    const result = await savePendingEdit('me', ref, fields, ['what this device saw']);
    expect(result.success).toBe(true);
    expect(mocks.keep.mock.calls[0][2]).toMatchObject({ body: 'From the phone' });
    expect(mocks.upsert.mock.calls[0][0]).toMatchObject({ article_id: 'row', body: 'New text' });
    expect(mocks.update).not.toHaveBeenCalled();
  });
});

describe('publishing a draft', () => {
  const input = { title: 'The real title', body: 'New text', visibility: 'public' as const };

  it('dates it today, on its walls, at an address made from the final title', async () => {
    const result = await releaseDraft({ id: 'me' }, ref, input);
    expect(result).toEqual({ success: true, slug: 'the-real-title-abc123' });
    expect(mocks.upsert).toHaveBeenCalledOnce();
    expect(mocks.update.mock.calls[0][1]).toMatchObject({ visibility: 'public' });
    expect(mocks.update.mock.calls[0][1].eventTimestamp).toBeTruthy();
  });

  it('keeps the address people were invited to', async () => {
    mocks.read.mockResolvedValue({
      article: { ...stored, inviteKey: 'a'.repeat(32) },
    });
    const result = await releaseDraft({ id: 'me' }, ref, input);
    expect(result.success && result.slug).toBe(ref.slug);
  });

  it('keeps the address of an article that was published before and taken back', async () => {
    mocks.read.mockResolvedValue({ article: { ...stored, addressOpen: false } });
    const result = await releaseDraft({ id: 'me' }, ref, input);
    expect(result.success && result.slug).toBe(ref.slug);
  });

  it('stays a draft when its walls could not be written', async () => {
    mocks.upsert.mockResolvedValue({ error: { message: 'no' } });
    expect((await releaseDraft({ id: 'me' }, ref, input)).success).toBe(false);
    expect(mocks.update).not.toHaveBeenCalled();
  });
});

it('keeps drafts out of the feeds, and private short posts in', () => {
  const draft = { visibility: 'private', metadata: { is_article: true } };
  const note = { visibility: 'private', metadata: null };
  const article = { visibility: 'public', metadata: { is_article: true } };
  expect(withoutDrafts([draft, note, article])).toEqual([note, article]);
});
