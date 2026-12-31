// @vitest-environment jsdom
/** The source on a project's page: a link for everybody, a comparison for its owner. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ProjectSource } from '@/components/project/ProjectSource';
import { identifiersIn } from '@bitbaum/bip-kit/source';

const FINGERPRINT = 'a'.repeat(64);
const change = (name: string, label: string) => ({
  name,
  label,
  current: `Old ${name}`,
  proposed: `New ${name}`,
  from: "the repository's README",
  quote: null as string | null,
  drops: [] as string[],
});
const compared = (over: object = {}) => ({
  outcome: 'compared',
  fingerprint: FINGERPRINT,
  changes: [],
  leftOut: [],
  read: ['github.com/acme/well'],
  notRead: [],
  ...over,
});

const calls: Array<{ method: string; body: unknown }> = [];
let answers: Record<string, unknown> = {};

beforeEach(() => {
  calls.length = 0;
  answers = { GET: { state: { state: 'unconfirmed' } } };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      calls.push({ method, body: init?.body ? JSON.parse(String(init.body)) : null });
      const data = answers[method];
      return data
        ? { ok: true, json: async () => ({ success: true, data }) }
        : { ok: false, json: async () => ({ success: false, error: { message: 'No.' } }) };
    })
  );
});
afterEach(() => vi.unstubAllGlobals());

const show = (isOwner: boolean) =>
  render(
    <ProjectSource projectId="p1" sourceUrl="https://github.com/acme/well" isOwner={isOwner} />
  );
const compare = async () => {
  show(true);
  fireEvent.click(await screen.findByRole('button', { name: 'Update from source' }));
};

describe('a visitor', () => {
  it('sees where the facts are kept, and nothing to press', () => {
    show(false);
    expect(screen.getByRole('link').getAttribute('href')).toBe('https://github.com/acme/well');
    expect(screen.getByText(/GitHub repository/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(calls).toEqual([]);
  });

  it('sees no section when there is no source, or none that is a web address', () => {
    for (const sourceUrl of [null, '', 'javascript:alert(1)']) {
      const { container } = render(
        <ProjectSource projectId="p1" sourceUrl={sourceUrl} isOwner={false} />
      );
      expect(container.innerHTML).toBe('');
    }
  });
});

describe('the owner', () => {
  it('sees old beside new and decides on each; only then is anything saved', async () => {
    answers.POST = compared({
      changes: [change('title', 'Title'), change('description', 'Description')],
      leftOut: ['Current status'],
    });
    answers.PUT = { saved: ['description'], at: '2026-12-31T10:00:00.000Z' };
    await compare();

    const title = within(await screen.findByRole('region', { name: 'Title' }));
    const description = within(screen.getByRole('region', { name: 'Description' }));
    expect(title.getByText('Old title')).toBeTruthy();
    expect(title.getByText('New title')).toBeTruthy();
    expect(screen.getByText(/Current status was left out/)).toBeTruthy();

    const save = screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
    fireEvent.click(title.getByRole('button', { name: 'Keep mine' }));
    expect(save.disabled).toBe(true);
    fireEvent.click(description.getByRole('button', { name: 'Use the new text' }));
    expect(save.disabled).toBe(false);
    expect(calls.some(c => c.method === 'PUT')).toBe(false);

    fireEvent.click(save);
    expect(await screen.findByText(/You confirmed this page against its source/)).toBeTruthy();
    expect(calls.find(c => c.method === 'PUT')?.body).toEqual({
      fingerprint: FINGERPRINT,
      accepted: [{ field: 'description', from: 'Old description', to: 'New description' }],
    });
  });

  it('is told when nothing in the source contradicts the text, and can confirm that', async () => {
    answers.POST = compared({ read: ['github.com/acme/well', 'well.example'] });
    answers.PUT = { saved: [], at: '2026-12-31T10:00:00.000Z' };
    await compare();
    expect(await screen.findByText('Nothing in the source contradicts your text.')).toBeTruthy();
    // What it was compared with: the source, and the website with it.
    expect(
      screen.getByText(/Compared with github\.com\/acme\/well and well\.example\./)
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm this page' }));
    await waitFor(() =>
      expect(calls.find(c => c.method === 'PUT')?.body).toEqual({
        fingerprint: FINGERPRINT,
        accepted: [],
      })
    );
  });

  it('is told that the page may be out of date', async () => {
    answers.GET = { state: { state: 'changed', at: '2026-12-01T10:00:00.000Z' } };
    show(true);
    expect(await screen.findByText(/may be out of date/)).toBeTruthy();
  });

  it('can compare although the source has not changed', async () => {
    answers.POST = {
      outcome: 'unchanged',
      at: '2026-12-01T10:00:00.000Z',
      fingerprint: FINGERPRINT,
    };
    await compare();
    fireEvent.click(await screen.findByRole('button', { name: 'Compare anyway' }));
    await waitFor(() => expect(calls.at(-1)).toEqual({ method: 'POST', body: { again: true } }));
  });

  it('reads the reason when the source could not be read, and can try again', async () => {
    await compare();
    expect(await screen.findByText('No.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Update from source' })).toBeTruthy();
  });

  it('an AI failure is not shown as a page that is fine', async () => {
    answers.POST = { outcome: 'failed', code: 'provider_unavailable' };
    await compare();
    expect(await screen.findByText(/Report this/)).toBeTruthy();
    expect(screen.queryByText(/Nothing in the source contradicts/)).toBeNull();
  });

  it('is told which part of the source a proposal comes from, with its words', async () => {
    answers.POST = compared({
      changes: [
        { ...change('work_status', 'Current status'), quote: 'Version 2.0 was released' },
        { ...change('description', 'Description'), from: 'well.example' },
      ],
    });
    await compare();
    const status = within(await screen.findByRole('region', { name: 'Current status' }));
    expect(
      status.getByText("From the repository's README: “Version 2.0 was released”")
    ).toBeTruthy();
    const description = within(screen.getByRole('region', { name: 'Description' }));
    expect(description.getByText('From well.example.')).toBeTruthy();
  });

  it('is told in plain words what of their own text a proposal leaves out', async () => {
    answers.POST = compared({
      changes: [{ ...change('description', 'Description'), drops: ['It is for 50 people.'] }],
    });
    await compare();
    const description = within(await screen.findByRole('region', { name: 'Description' }));
    expect(
      description.getByText(
        'The suggestion leaves out things your text says. Check before you take it.'
      )
    ).toBeTruthy();
    expect(description.getByText('“It is for 50 people.”')).toBeTruthy();
  });

  it('is told when the website did not answer', async () => {
    answers.POST = compared({ notRead: ['well.example'] });
    await compare();
    expect(
      await screen.findByText(/well\.example did not answer, so it was not compared\./)
    ).toBeTruthy();
  });
});

/**
 * 2026-12-31: under a proposal stood "Description contains facts not in
 * source_text.", a model's note to the program. Nothing meant for the program
 * may reach the reader. Whatever a model writes beside the proposal itself is
 * not shown, and no string of the panel is written the way a program names
 * things.
 */
describe('nothing meant for the program reaches the reader', () => {
  const INNER = 'Description contains facts not in source_text.';

  it('shows none of a model’s remarks, whatever the server passes along', async () => {
    answers.POST = compared({
      changes: [
        {
          ...change('description', 'Description'),
          drops: ['It is for 50 people.'],
          quote: 'gives water since May',
          // What an answer may carry beside the text: none of it has a place on the page.
          reason: INNER,
          why: 'not_in_source',
          note: 'current_text exceeds max_length',
        },
      ],
      leftOut: ['Current status'],
      notRead: ['well.example'],
      debug: 'what_belongs_here',
    });
    await compare();
    const panel = (await screen.findByRole('region', { name: 'Description' })).closest(
      'section[aria-labelledby="source-heading"]'
    ) as HTMLElement;
    expect(panel.textContent).not.toContain(INNER);
    expect(identifiersIn(panel.textContent ?? '')).toEqual([]);
  });

  it.each([
    ['nothing to change', compared()],
    ['a proposal left out', compared({ leftOut: ['Description'], notRead: ['well.example'] })],
    [
      'an unchanged source',
      { outcome: 'unchanged', at: '2026-12-01T10:00:00.000Z', fingerprint: FINGERPRINT },
    ],
    ['no model answering', { outcome: 'failed', code: 'provider_unavailable' }],
    ['an answer no program could read', { outcome: 'failed', code: 'unparseable_response' }],
  ])('writes no program-style word when there is %s', async (_what, answer) => {
    answers.POST = answer;
    const { container } = show(true);
    fireEvent.click(await screen.findByRole('button', { name: 'Update from source' }));
    await waitFor(() => expect(calls.some(c => c.method === 'POST')).toBe(true));
    await waitFor(() => expect(screen.queryByText('Reading the source…')).toBeNull());
    expect(identifiersIn(container.textContent ?? '')).toEqual([]);
  });
});
