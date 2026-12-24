/**
 * "Write an article about X", "change the ending", "publish it": the Cat works
 * on the person's own articles, readers of a published one see nothing until
 * it is published again, and nobody else's article can be reached.
 */
import { CAT_ACTIONS } from '@/config/cat-actions';
import { pickPassage, PASSAGE_LIMIT } from '@/services/articles/passage';
import { articleHandlers } from '@/services/cat/handlers/articles';
import type { AnySupabaseClient } from '@/lib/supabase/types';

const ai = vi.hoisted(() => ({ draft: vi.fn(), edit: vi.fn() }));
vi.mock('@/services/cat/writing-engine', () => ({ draftArticle: ai.draft }));
vi.mock('@/services/cat/writing-revise', () => ({ instructEdit: ai.edit }));

type Row = Record<string, unknown>;
const DRAFT = '11111111-1111-4111-8111-111111111111';
const LIVE = '22222222-2222-4222-8222-222222222222';
const article = (over: Row): Row => ({
  id: DRAFT,
  actor_id: 'me',
  title: 'Repairing bikes',
  description: 'My own summary',
  visibility: 'private',
  article_slug: 'repairing-bikes-abc123',
  metadata: { article: { slug: 'repairing-bikes-abc123', body: 'Opening.\n\nOld ending.' } },
  ...over,
});

let rows: Row[];
let waiting: Row | null;
let written: { table: string; how: string; row: Row }[];

/** Enough of the client to filter the articles by person and id, and note what is written. */
const client = {
  rpc: async (_name: string, args: Row) => {
    written.push({ table: 'timeline_events', how: 'create', row: args });
    return { data: { success: true, post_id: 'new' }, error: null };
  },
  from: (table: string) => {
    const where: Row = {};
    let how = 'read';
    const matches = () =>
      rows.filter(row => ['id', 'actor_id'].every(k => !(k in where) || row[k] === where[k]));
    const chain = {
      select: () => chain,
      eq: (column: string, value: unknown) => {
        where[column] = value;
        return chain;
      },
      order: () => chain,
      limit: async () => ({ data: matches(), error: null }),
      maybeSingle: async () => ({
        data: table === 'timeline_events' ? (matches()[0] ?? null) : waiting,
        error: null,
      }),
      single: async () => ({ data: { id: 'new', title: 'T' }, error: null }),
      insert: async (row: Row) => (written.push({ table, how: 'insert', row }), { error: null }),
      upsert: async (row: Row) => (written.push({ table, how: 'upsert', row }), { error: null }),
      update: (row: Row) => {
        how = 'update';
        written.push({ table, how, row });
        return chain;
      },
      delete: () => {
        written.push({ table, how: 'delete', row: {} });
        return chain;
      },
      then: (done: (value: unknown) => unknown) =>
        Promise.resolve({ data: matches(), error: null }).then(done),
    };
    return chain;
  },
} as unknown as AnySupabaseClient;

const act = (action: string, params: Row) =>
  articleHandlers[action](client, 'me', 'my-actor', params);
const writes = (table: string, how: string) =>
  written.filter(w => w.table === table && w.how === how).map(w => w.row);

beforeEach(() => {
  rows = [article({})];
  waiting = null;
  written = [];
  ai.draft
    .mockReset()
    .mockResolvedValue({ title: 'Why I repair', excerpt: 'Because.', body: 'I repair bikes.' });
  ai.edit.mockReset().mockResolvedValue('Opening.\n\nA new ending.');
});

describe('write an article about X', () => {
  it('keeps it as a draft only they can read', async () => {
    const result = await act('create_article', { about: 'why I repair bikes' });
    expect(result.success).toBe(true);
    expect(ai.draft).toHaveBeenCalledWith(client, 'me', { topic: 'why I repair bikes' });
    expect(writes('timeline_events', 'create')[0]).toMatchObject({
      p_actor_id: 'me',
      p_title: 'Why I repair',
      p_visibility: 'private',
    });
    expect((result.data as Row).url).toMatch(/^\/articles\/why-i-repair-\w+\/edit$/);
  });

  it('says nothing was saved when no text came back', async () => {
    ai.draft.mockResolvedValue(null);
    const result = await act('create_article', { about: 'bikes' });
    expect(result).toMatchObject({ success: false, error: expect.stringMatching(/Nothing was/) });
    expect(written).toEqual([]);
  });
});

describe('change the ending', () => {
  const change = { article: 'repairing bikes', change: 'change the ending' };

  it('changes a draft in place, and keeps what it said before', async () => {
    const result = await act('update_article', change);
    expect(result.success).toBe(true);
    expect(writes('article_versions', 'insert')[0].body).toContain('Old ending.');
    const [saved] = writes('timeline_events', 'update');
    expect(saved).toMatchObject({ visibility: 'private', description: 'My own summary' });
    expect(JSON.stringify(saved.metadata)).toContain('A new ending.');
  });

  it('leaves a published article as readers know it until it is published again', async () => {
    rows = [article({ id: LIVE, visibility: 'public' })];
    const result = await act('update_article', change);
    expect((result.data as Row).displayMessage).toMatch(/until you publish the change/);
    expect(writes('timeline_events', 'update')).toEqual([]);
    expect(writes('article_pending_edits', 'upsert')[0]).toMatchObject({
      article_id: LIVE,
      author_id: 'me',
      visibility: 'public',
    });
  });

  it('saves nothing over words typed while the Cat was writing', async () => {
    ai.edit.mockImplementation(async () => {
      rows = [article({ metadata: { article: { slug: 's', body: 'Typed meanwhile.' } } })];
      return 'A new ending.';
    });
    const result = await act('update_article', change);
    expect(result.error).toMatch(/changed while I was working/);
    expect(written).toEqual([]);
  });

  it('cannot reach an article that is somebody else’s', async () => {
    rows = [article({ actor_id: 'someone-else' })];
    expect((await act('update_article', { ...change, article: DRAFT })).success).toBe(false);
    expect(written).toEqual([]);
  });

  it('asks which one when two titles fit', async () => {
    rows = [article({}), article({ id: LIVE, title: 'Repairing bikes in winter' })];
    const result = await act('update_article', { ...change, article: 'repairing' });
    expect(result.error).toMatch(/Say which one/);
  });
});

describe('publish it', () => {
  it('asks first', () => {
    expect(CAT_ACTIONS.publish_article.requiresConfirmation).toBe(true);
  });

  it('publishes a draft for whom they said', async () => {
    const result = await act('publish_article', { article: DRAFT, visibility: 'followers' });
    expect(result.success).toBe(true);
    const [saved] = writes('timeline_events', 'update');
    expect(saved.visibility).toBe('followers');
    expect(saved.event_timestamp).toBeTruthy();
  });

  it('publishes the waiting change to a published article, then forgets it waited', async () => {
    rows = [article({ id: LIVE, visibility: 'public' })];
    waiting = { title: 'T2', body: 'New text', excerpt: '', cover_image: '', visibility: 'public' };
    expect((await act('publish_article', { article: LIVE })).success).toBe(true);
    expect(writes('timeline_events', 'update')[0]).toMatchObject({ title: 'T2' });
    expect(writes('article_pending_edits', 'delete')).toHaveLength(1);
  });

  it('does not call it published when the waiting change takes it back', async () => {
    rows = [article({ id: LIVE, visibility: 'public' })];
    waiting = { title: 'T', body: 'B', excerpt: '', cover_image: '', visibility: 'private' };
    expect((await act('publish_article', { article: LIVE })).error).toMatch(/a draft again/);
    expect(written).toEqual([]);
  });

  it('says so when there is nothing to publish, and when a title is missing', async () => {
    rows = [article({ id: LIVE, visibility: 'public' })];
    expect((await act('publish_article', { article: LIVE })).error).toMatch(/already published/);
    rows = [article({ title: 'Untitled' })];
    expect((await act('publish_article', { article: DRAFT })).error).toMatch(/no title/);
    expect(written).toEqual([]);
  });
});

describe('the part of a long article to change', () => {
  const paragraph = `${'word '.repeat(100).trim()}\n\n`;
  const long = `${paragraph.repeat(20)}A very particular sentence.\n\n${paragraph.repeat(20)}The end.`;

  it('is the end, the start, or around some words, and never more than fits', () => {
    for (const [where, holds] of [
      ['end', 'The end.'],
      ['start', 'word'],
      ['very particular', 'A very particular sentence.'],
    ]) {
      const place = pickPassage(long, where);
      if ('error' in place) {
        throw new Error(place.error);
      }
      const text = long.slice(place.start, place.end);
      expect(text).toContain(holds);
      expect(text.length).toBeLessThanOrEqual(PASSAGE_LIMIT);
    }
  });

  it('has to be named', () => {
    expect(pickPassage(long)).toHaveProperty('error');
    expect(pickPassage(long, 'not in there')).toHaveProperty('error');
  });
});
