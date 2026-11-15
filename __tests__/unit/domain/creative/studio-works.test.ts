/**
 * The Studio threw each draft away when the next one came: a revision, another
 * form or a reload, and the poem was gone. Works are kept now, and leave as a
 * text file a person can open, not as JSON.
 */
import { documentSchema } from '@/lib/validation';
import {
  STUDIO_WORKS_LIMIT,
  addStudioWork,
  newStudioWork,
  readStoredStudioWorks,
  studioFileName,
  studioWorkToDocument,
  studioWorkToMarkdown,
  studioWorkVersion,
  type StudioWork,
} from '@/domain/creative/works';

const at = new Date('2026-11-15T10:00:00Z');
const make = (id: string, extra: Partial<StudioWork> = {}): StudioWork => ({
  ...newStudioWork(
    {
      feeling: 'Rain on hot asphalt',
      style: '',
      form: 'poem',
      draft: { title: 'Rain', text: 'line one\nline two' },
      source: 'AI-assisted draft',
    },
    at,
    id
  ),
  ...extra,
});

describe('the works kept in the Studio', () => {
  it('puts the newest first and keeps the earlier one', () => {
    const list = addStudioWork([make('a')], make('b'));
    expect(list.map(w => w.id)).toEqual(['b', 'a']);
  });

  it('drops the oldest past the limit', () => {
    let list: StudioWork[] = [];
    for (let i = 0; i < STUDIO_WORKS_LIMIT + 5; i++) {
      list = addStudioWork(list, make(`w${i}`));
    }
    expect(list).toHaveLength(STUDIO_WORKS_LIMIT);
    expect(list[0].id).toBe(`w${STUDIO_WORKS_LIMIT + 4}`);
  });

  it('counts revisions as versions', () => {
    const a = make('a');
    const b = make('b', { parentId: 'a' });
    const c = make('c', { parentId: 'b' });
    const works = [c, b, a];
    expect(studioWorkVersion(works, a)).toBe(1);
    expect(studioWorkVersion(works, c)).toBe(3);
  });

  it('reads back what was stored, dropping only what no longer fits', () => {
    const raw = JSON.stringify([make('a'), { id: 'broken' }, make('b')]);
    expect(readStoredStudioWorks(raw).map(w => w.id)).toEqual(['a', 'b']);
    expect(readStoredStudioWorks('not json')).toEqual([]);
    expect(readStoredStudioWorks(null)).toEqual([]);
    expect(readStoredStudioWorks('{}')).toEqual([]);
  });
});

describe('a work as a file', () => {
  it('is named after its title', () => {
    expect(studioFileName('Rain on Hot Asphalt!')).toBe('rain-on-hot-asphalt');
    expect(studioFileName('Café du Matin')).toBe('cafe-du-matin');
    expect(studioFileName('???')).toBe('studio-work');
  });

  it('is the title, the work with its lines, then the brief', () => {
    const md = studioWorkToMarkdown(make('a', { style: 'spare', note: 'shorter' }));
    expect(md.startsWith('# Rain\n\nline one\nline two\n')).toBe(true);
    expect(md).toContain('Form: Poem');
    expect(md).toContain('Started from: Rain on hot asphalt');
    expect(md).toContain('Style: spare');
    expect(md).toContain('Revised with: shorter');
  });
});

describe('a work saved to My things', () => {
  it('is a document the documents API accepts, tagged as a Studio work', () => {
    const doc = studioWorkToDocument(make('a'));
    expect(documentSchema.safeParse(doc).success).toBe(true);
    expect(doc.title).toBe('Rain');
    expect(doc.tags).toEqual(['studio', 'poem']);
    expect(doc.content).toContain('line one\nline two');
  });

  it('remembers the document it became, through a reload', () => {
    const saved = make('a', { documentId: 'doc-1' });
    expect(readStoredStudioWorks(JSON.stringify([saved]))[0].documentId).toBe('doc-1');
  });
});
