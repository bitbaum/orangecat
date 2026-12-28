// @vitest-environment jsdom
/**
 * "Make my own copy", in the sheet of a bot that is not yours: one tap asks
 * for the copy and opens it in Catbot; a refusal says so and leaves the
 * person where they were.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { OtherBotSheet } from '@/components/companions/talk/OtherBotSheet';
import { API_ROUTES } from '@/config/api-routes';
import { COMPANION_COPY } from '@/config/companions';
import { ROUTES } from '@/config/routes';

const BOT = '9ab72dc0-9ad8-4f1e-a496-cfa4ccbfafea';
const MINE = '1c0f1e2d-3b4a-4c5d-8e6f-7a8b9c0d1e2f';
const copy = COMPANION_COPY.talk.share;

vi.mock('@/components/companions/talk/ModelRow', () => ({ ModelRow: () => null }));

let asked: { url: string; method: string }[] = [];
const go = vi.fn();

function sheet() {
  return render(
    <OtherBotSheet
      open
      onClose={() => undefined}
      id={BOT}
      name="Pilot"
      row={null}
      threads={[]}
      activeThreadId={null}
      onThread={() => undefined}
    />
  );
}

function answerWith(make: () => Response) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      asked.push({ url: String(url), method: init?.method ?? 'GET' });
      return make();
    })
  );
}

beforeEach(() => {
  asked = [];
  go.mockClear();
  vi.stubGlobal('location', { ...window.location, assign: go });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a copy of a bot that is not yours', () => {
  it('asks for the copy once and opens it in Catbot', async () => {
    answerWith(() => new Response(JSON.stringify({ success: true, data: { id: MINE } })));
    sheet();
    const row = screen.getByRole('button', { name: copy.ownCopy, hidden: true });
    fireEvent.click(row);
    fireEvent.click(row);
    await waitFor(() => expect(go).toHaveBeenCalledWith(ROUTES.AI_ASSISTANTS.TALK_WITH(MINE)));
    expect(asked).toEqual([{ url: API_ROUTES.AI_ASSISTANTS.CLONE(BOT), method: 'POST' }]);
  });

  it('says what comes with the copy before anything is tapped', () => {
    answerWith(() => new Response('{}'));
    sheet();
    expect(screen.getByText(copy.ownCopyHint)).toBeTruthy();
    expect(asked).toEqual([]);
  });

  it('a refusal says so, goes nowhere, and can be tried again', async () => {
    answerWith(() => new Response(JSON.stringify({ success: false, error: {} }), { status: 404 }));
    sheet();
    fireEvent.click(screen.getByRole('button', { name: copy.ownCopy, hidden: true }));
    expect(await screen.findByText(copy.failed)).toBeTruthy();
    expect(go).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: copy.ownCopy, hidden: true }));
    await waitFor(() => expect(asked).toHaveLength(2));
  });
});
