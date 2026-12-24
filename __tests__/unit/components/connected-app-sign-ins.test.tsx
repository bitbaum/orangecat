// @vitest-environment jsdom
/** Settings, connected apps: the computers an app is signed in on. */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import ConnectedAppsCard from '@/components/settings/ConnectedAppsCard';

const signIn = (id: string, deviceName: string) => ({
  id,
  deviceName,
  createdAt: '2026-12-01T00:00:00Z',
  lastUsedAt: '2026-12-20T10:00:00Z',
});
const APP = {
  clientId: 'virgil',
  name: 'Virgil on Tlonix',
  registeredVia: 'admin',
  trusted: false,
  scopes: ['openid'],
  withheldClaims: [],
  grantedAt: '2026-12-01T00:00:00Z',
  lastUsedAt: '2026-12-20T10:00:00Z',
  liveSessions: 2,
  signIns: [signIn('s1', 'Laptop'), signIn('s2', 'Home')],
};

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ data: { apps: [APP] } }) });
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal(
    'confirm',
    vi.fn(() => true)
  );
});
afterEach(() => vi.unstubAllGlobals());

it('removes one computer and leaves the other', async () => {
  const user = userEvent.setup();
  render(<ConnectedAppsCard />);
  fetchMock.mockResolvedValueOnce({ ok: true });
  await user.click(await screen.findByRole('button', { name: 'Remove Laptop' }));
  await waitFor(() => expect(screen.queryByText('Laptop')).not.toBeInTheDocument());
  expect(screen.getByText('Home')).toBeInTheDocument();
  expect(screen.getByText('1 live session')).toBeInTheDocument();
  expect(fetchMock).toHaveBeenLastCalledWith(
    '/api/connected-apps/sign-ins/s1',
    expect.objectContaining({ method: 'DELETE' })
  );
});

it('keeps it, and says it still has access, when the removal failed', async () => {
  const user = userEvent.setup();
  render(<ConnectedAppsCard />);
  fetchMock.mockResolvedValueOnce({ ok: false, status: 500 });
  await user.click(await screen.findByRole('button', { name: 'Remove Laptop' }));
  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith('It was not removed and still has access. Try again.')
  );
  expect(screen.getByText('Laptop')).toBeInTheDocument();
});

it('renames one, and shows the name the server kept', async () => {
  const user = userEvent.setup();
  render(<ConnectedAppsCard />);
  fetchMock.mockResolvedValueOnce({
    ok: true,
    json: async () => ({ data: { deviceName: 'Work laptop' } }),
  });
  await user.click(await screen.findByRole('button', { name: 'Rename Laptop' }));
  const field = screen.getByRole('textbox', { name: 'Name for Laptop' });
  await user.clear(field);
  await user.type(field, 'Work  laptop');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByText('Work laptop')).toBeInTheDocument();
  expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ name: 'Work  laptop' });
});

it('takes one that ended meanwhile off the list instead of asking to try again', async () => {
  const user = userEvent.setup();
  render(<ConnectedAppsCard />);
  fetchMock.mockResolvedValueOnce({ ok: false, status: 404 });
  await user.click(await screen.findByRole('button', { name: 'Rename Laptop' }));
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith(
      'This sign-in has already ended, so the name was not saved.'
    )
  );
  expect(screen.queryByRole('textbox', { name: 'Name for Laptop' })).not.toBeInTheDocument();
  expect(screen.getByText('Home')).toBeInTheDocument();
});
