/**
 * "Update from source" on the server: reading saves nothing on the page, only
 * the owner's choices are saved, and a confirmation is about what they saw.
 */
import { confirmSource, viewSource } from '@/domain/projects/source';
import { checkSource } from '@/domain/projects/source-compare';
import { fleetProjectText } from '@/domain/projects/source-readers';
import { readFleetProject } from '@/domain/projectRooms/evidence/loki';
import { readEditableRow, updateEntityFields } from '@/domain/entities/update';
import { fingerprint } from '@bitbaum/bip-kit/source/server';
import type { SourceReaders } from '@bitbaum/bip-kit/source';
import {
  ActorNotPermittedError,
  resolveCreationActor,
} from '@/services/actors/resolveCreationActor';
import { callPlatformJson, hasPlatformProviders } from '@/services/cat/platform-llm';

type Check = Record<string, string | null>;
const table = vi.hoisted(() => ({ row: null as Check | null }));

vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: table.row, error: null }) }),
      }),
      upsert: async (row: Check) => {
        table.row = row;
        return { error: null };
      },
      update: (values: Check) => ({
        eq: () => ({
          eq: async (column: string, value: string) => {
            if (table.row?.[column] === value) {
              table.row = { ...table.row, ...values };
            }
            return { error: null };
          },
        }),
      }),
    }),
  }),
}));
vi.mock('@/domain/entities/update', () => ({
  readEditableRow: vi.fn(),
  updateEntityFields: vi.fn(async () => ({ ok: true, row: {}, changed: [], notTaken: [] })),
}));
vi.mock('@/services/actors/resolveCreationActor', () => ({
  ActorNotPermittedError: class extends Error {},
  resolveCreationActor: vi.fn(async (_user: string, id: string) => ({ id })),
}));
vi.mock('@/services/cat/platform-llm', async () => ({
  ...(await vi.importActual<object>('@/services/cat/platform-llm')),
  callPlatformJson: vi.fn(),
  hasPlatformProviders: vi.fn(() => true),
}));

const PAGE = {
  id: 'p1',
  user_id: 'u1',
  actor_id: 'a1',
  title: 'Well',
  description: 'We will dig a well.',
  work_status: null,
  source_url: 'https://well.example',
};
const caller = { supabase: {} as never, userId: 'u1', projectId: 'p1' };
const SOURCE = 'The well is dug and gives water.';
const readers = (text = SOURCE): SourceReaders => ({
  github: async () => null,
  page: async () => ({ ok: true, text }),
  listing: async () => null,
});
const says = (...changes: object[]) =>
  vi.mocked(callPlatformJson).mockResolvedValue(JSON.stringify({ changes }));

beforeEach(() => {
  vi.clearAllMocks();
  table.row = null;
  vi.mocked(readEditableRow).mockResolvedValue(PAGE);
  vi.mocked(hasPlatformProviders).mockReturnValue(true);
  says({ field: 'description', text: 'The well gives water.' });
});

describe('who may', () => {
  it('nobody but the owner', async () => {
    vi.mocked(readEditableRow).mockResolvedValue(null);
    for (const act of [
      viewSource(caller),
      checkSource(caller, {}, readers()),
      confirmSource(caller, { fingerprint: fingerprint(SOURCE), accepted: [] }),
    ]) {
      expect(await act).toMatchObject({ ok: false, status: 404 });
    }
  });

  it('not a plain member of the organization that owns it', async () => {
    vi.mocked(resolveCreationActor).mockRejectedValueOnce(new ActorNotPermittedError('a1'));
    expect(await checkSource(caller, {}, readers())).toMatchObject({ ok: false, status: 404 });
    expect(callPlatformJson).not.toHaveBeenCalled();
  });
});

describe('comparing', () => {
  it('proposes, remembers what was read, and saves nothing on the page', async () => {
    const result = await checkSource(caller, {}, readers());
    expect(result).toMatchObject({
      ok: true,
      data: {
        outcome: 'compared',
        fingerprint: fingerprint(SOURCE),
        changes: [{ name: 'description', current: 'We will dig a well.', from: 'well.example' }],
        read: ['well.example'],
        notRead: [],
      },
    });
    expect(updateEntityFields).not.toHaveBeenCalled();
    expect(table.row).toMatchObject({
      source_url: PAGE.source_url,
      read_fingerprint: fingerprint(SOURCE),
      confirmed_at: null,
    });
    // The text of the source itself is not kept.
    expect(JSON.stringify(table.row)).not.toContain('water');
  });

  it('asks no model while the source says what it said when confirmed, unless asked again', async () => {
    await checkSource(caller, {}, readers());
    await confirmSource(caller, { fingerprint: fingerprint(SOURCE), accepted: [] });
    vi.mocked(callPlatformJson).mockClear();

    expect(await checkSource(caller, {}, readers())).toMatchObject({
      data: { outcome: 'unchanged' },
    });
    expect(callPlatformJson).not.toHaveBeenCalled();
    expect(await checkSource(caller, { again: true }, readers())).toMatchObject({
      data: { outcome: 'compared' },
    });
  });

  it('knows afterwards that a source moved on', async () => {
    await checkSource(caller, {}, readers());
    await confirmSource(caller, { fingerprint: fingerprint(SOURCE), accepted: [] });
    expect(await viewSource(caller)).toMatchObject({ data: { state: { state: 'confirmed' } } });
    await checkSource(caller, {}, readers('The well is dry.'));
    expect(await viewSource(caller)).toMatchObject({ data: { state: { state: 'changed' } } });
  });

  it('forgets the confirmation when the owner names another source', async () => {
    await checkSource(caller, {}, readers());
    await confirmSource(caller, { fingerprint: fingerprint(SOURCE), accepted: [] });
    vi.mocked(readEditableRow).mockResolvedValue({ ...PAGE, source_url: 'https://new.example' });
    expect(await viewSource(caller)).toMatchObject({ data: { state: { state: 'unconfirmed' } } });
    await checkSource(caller, {}, readers());
    expect(table.row).toMatchObject({ source_url: 'https://new.example', confirmed_at: null });
  });

  it('never says "nothing needs changing" when no model answered', async () => {
    vi.mocked(callPlatformJson).mockResolvedValueOnce(null);
    expect(await checkSource(caller, {}, readers())).toMatchObject({
      data: { outcome: 'failed', code: 'provider_unavailable' },
    });
    vi.mocked(callPlatformJson).mockResolvedValueOnce('I think it is fine');
    expect(await checkSource(caller, {}, readers())).toMatchObject({
      data: { outcome: 'failed', code: 'unparseable_response' },
    });
  });

  it('says why a source could not be read, and remembers nothing', async () => {
    const result = await checkSource(
      caller,
      {},
      { ...readers(), page: async () => ({ ok: false, error: 'Could not reach the site.' }) }
    );
    expect(result).toEqual({ ok: false, status: 400, message: 'Could not reach the site.' });
    expect(table.row).toBeNull();
  });
});

/**
 * 2026-12-31: a project with a repository as its source and a website. Only
 * the README was read, two thin sentences, and the proposal was to replace a
 * fuller description with them. Both are read now, and the two together are
 * the facts.
 */
describe('a project with a source and a website', () => {
  const BOTH = {
    ...PAGE,
    source_url: 'https://github.com/acme/well',
    website_url: 'https://well.example',
  };
  const README = 'A well.';
  const SITE = 'The well is 40 metres deep and gives water since May.';
  const ALONE = `NAME: well\nREADME:\n${README}`;
  const UNION = `${ALONE}\n\nALSO, AT https://well.example/:\n${SITE}`;
  const both = (site: string | null = SITE): SourceReaders => ({
    github: async path =>
      path.endsWith('/readme')
        ? { status: 200, body: README }
        : { status: 200, body: JSON.stringify({ name: 'well', private: false }) },
    page: async () =>
      site === null ? { ok: false, error: 'No answer.' } : { ok: true, text: site },
    listing: async () => null,
  });

  beforeEach(() => {
    vi.mocked(readEditableRow).mockResolvedValue(BOTH);
    says({ field: 'description', text: 'We will dig a well. It is 40 metres deep.' });
  });

  it('shows the model both, and takes a fact for shown when only the website has it', async () => {
    const result = await checkSource(caller, {}, both());
    const asked = JSON.parse(vi.mocked(callPlatformJson).mock.calls[0][1] as string);
    expect(asked.sources).toEqual([
      { source: "the repository's own description", text: 'NAME: well' },
      { source: "the repository's README", text: `README:\n${README}` },
      { source: 'well.example', text: SITE },
    ]);
    expect(result).toMatchObject({
      data: {
        outcome: 'compared',
        // The number 40 stands on the website only; from the README alone it was left out.
        changes: [{ name: 'description', from: 'well.example', drops: [] }],
        leftOut: [],
        read: ['github.com/acme/well', 'well.example'],
        notRead: [],
      },
    });
  });

  it('remembers the two together, so a change of either is a change', async () => {
    await checkSource(caller, {}, both());
    expect(table.row?.read_fingerprint).toBe(fingerprint(UNION));
    await confirmSource(caller, { fingerprint: fingerprint(UNION), accepted: [] });
    expect(await checkSource(caller, {}, both())).toMatchObject({ data: { outcome: 'unchanged' } });
    await checkSource(caller, {}, both('Version 2 is out.'));
    expect(await viewSource(caller)).toMatchObject({ data: { state: { state: 'changed' } } });
  });

  it('compares with the source alone when the website does not answer, and says so', async () => {
    const result = await checkSource(caller, {}, both(null));
    expect(result).toMatchObject({
      data: {
        outcome: 'compared',
        // Without the website nothing shows the 40 metres.
        changes: [],
        leftOut: ['Description'],
        read: ['github.com/acme/well'],
        notRead: ['well.example'],
      },
    });
    expect(table.row?.read_fingerprint).toBe(fingerprint(ALONE));
  });

  it('offers nothing when the proposal only takes away what the sources do not mention', async () => {
    vi.mocked(readEditableRow).mockResolvedValue({
      ...BOTH,
      description: 'We will dig a well for the 50 people of Aar. Their own hands dig it.',
    });
    says({ field: 'description', text: 'We will dig a well.' });
    expect(await checkSource(caller, {}, both())).toMatchObject({
      data: { outcome: 'compared', changes: [], leftOut: [] },
    });
  });
});

describe('saving', () => {
  const accepted = [
    {
      field: 'description' as const,
      from: 'We will dig a well.',
      to: 'The well gives water.',
    },
  ];

  it('saves exactly what was accepted, then confirms', async () => {
    await checkSource(caller, {}, readers());
    const result = await confirmSource(caller, { fingerprint: fingerprint(SOURCE), accepted });
    expect(result).toMatchObject({ ok: true, data: { saved: ['description'] } });
    expect(updateEntityFields).toHaveBeenCalledWith(
      expect.objectContaining({ updates: { description: 'The well gives water.' } })
    );
    expect(table.row).toMatchObject({ confirmed_fingerprint: fingerprint(SOURCE) });
  });

  it('confirms without writing when the owner kept everything', async () => {
    await checkSource(caller, {}, readers());
    await confirmSource(caller, { fingerprint: fingerprint(SOURCE), accepted: [] });
    expect(updateEntityFields).not.toHaveBeenCalled();
    expect(table.row?.confirmed_at).toBeTruthy();
  });

  it('writes nothing over a text that changed in the meantime', async () => {
    await checkSource(caller, {}, readers());
    vi.mocked(readEditableRow).mockResolvedValue({ ...PAGE, description: 'Newer words.' });
    const result = await confirmSource(caller, { fingerprint: fingerprint(SOURCE), accepted });
    expect(result).toMatchObject({ ok: false, status: 409 });
    expect(updateEntityFields).not.toHaveBeenCalled();
  });

  it('confirms only the reading the owner saw', async () => {
    expect(
      await confirmSource(caller, { fingerprint: fingerprint(SOURCE), accepted: [] })
    ).toMatchObject({ ok: false, status: 409 });
    await checkSource(caller, {}, readers('Something newer.'));
    expect(
      await confirmSource(caller, { fingerprint: fingerprint(SOURCE), accepted: [] })
    ).toMatchObject({ ok: false, status: 409 });
  });

  it('is not confirmed when saving failed', async () => {
    await checkSource(caller, {}, readers());
    vi.mocked(updateEntityFields).mockResolvedValueOnce({ ok: false, message: 'Not saved.' });
    expect(
      await confirmSource(caller, { fingerprint: fingerprint(SOURCE), accepted })
    ).toMatchObject({ ok: false, message: 'Not saved.' });
    expect(table.row?.confirmed_at).toBeNull();
  });
});

describe('a Loki project as text', () => {
  it('says what the map says, without the anchors for links', () => {
    expect(
      fleetProjectText(
        readFleetProject({
          name: 'Well',
          what: 'Water for the village.',
          urls: { live: 'https://well.example' },
          identity: { problem: 'No water.' },
          roadmap: [{ title: 'Pump {#pump}', line: 'A new one.', status: 'planned' }],
          changelog: [{ date: '2026-12-30', done: 'It gives water.' }],
        })
      )
    ).toBe(
      [
        'NAME: Well',
        'WHAT IT IS: Water for the village.',
        'WEBSITE: https://well.example',
        'PROBLEM: No water.',
        'ROADMAP (planned): Pump. A new one.',
        'CHANGE 2026-12-30: It gives water.',
      ].join('\n')
    );
  });
});
