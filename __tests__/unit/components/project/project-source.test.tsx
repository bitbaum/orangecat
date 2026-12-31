// @vitest-environment jsdom
/** The source on a project's page: a link for everybody, a comparison for its owner. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ProjectSource } from '@/components/project/ProjectSource';

const FINGERPRINT = 'a'.repeat(64);
const change = (name: string, label: string) => ({
  name,
  label,
  current: `Old ${name}`,
  proposed: `New ${name}`,
  reason: 'The source says so.',
  quote: null,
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
    answers.POST = {
      outcome: 'compared',
      fingerprint: FINGERPRINT,
      changes: [change('title', 'Title'), change('description', 'Description')],
      leftOut: ['Current status'],
    };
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

  it('is told when nothing needs changing, and can confirm that', async () => {
    answers.POST = { outcome: 'compared', fingerprint: FINGERPRINT, changes: [], leftOut: [] };
    answers.PUT = { saved: [], at: '2026-12-31T10:00:00.000Z' };
    await compare();
    expect(await screen.findByText(/Nothing needs changing/)).toBeTruthy();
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
    expect(screen.queryByText(/Nothing needs changing/)).toBeNull();
  });
});
