// @vitest-environment jsdom
/**
 * The row on a bot's own page that says what a live call runs on, or how to
 * get one. It says nothing until it knows.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { LiveCallRow } from '@/components/companions/talk/LiveCallRow';
import { COMPANION_COPY } from '@/config/companions';
import { ROUTES } from '@/config/routes';

const copy = COMPANION_COPY.talk.live;
const answer = (data: unknown, status = 200) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({ success: true, data }), { status }))
  );

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the live call row', () => {
  it('with a key: says it is on, whose key pays and about how much', async () => {
    answer({ available: true, provider: 'xai', providerName: 'xAI', centsPerMinute: 8 });
    render(<LiveCallRow />);
    await screen.findByText(copy.rowOn);
    expect(screen.getByText(copy.notePerMinute('xAI', 8))).toBeTruthy();
  });

  it('without one: says what a key would change, and leads to where keys are added', async () => {
    answer({ available: false, provider: null, providerName: null, centsPerMinute: null });
    render(<LiveCallRow />);
    const row = await screen.findByText(copy.rowOff);
    expect(screen.getByText(copy.rowOffHint)).toBeTruthy();
    expect(row.closest('a')?.getAttribute('href')).toBe(ROUTES.SETTINGS_AI);
  });

  it('says nothing when it could not find out', async () => {
    const fetched = vi.fn(async () => new Response('{}', { status: 500 }));
    vi.stubGlobal('fetch', fetched);
    const { container } = render(<LiveCallRow />);
    await waitFor(() => expect(fetched).toHaveBeenCalled());
    expect(container.textContent).toBe('');
  });
});
