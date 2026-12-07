// @vitest-environment jsdom
/**
 * Journey review 2026-12-07, N3: a new account shows as `user_<hex>`. Home
 * asks for a name in one field, and saves it through the profile API without
 * touching the username.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  DashboardNameCard,
  needsRealName,
} from '@/components/dashboard/sections/DashboardNameCard';
import { API_ROUTES } from '@/config/api-routes';

const fetchProfile = vi.fn(async () => ({ error: null }));
vi.mock('@/stores/auth', () => ({
  useAuthStore: (select: (s: { fetchProfile: typeof fetchProfile }) => unknown) =>
    select({ fetchProfile }),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  fetchProfile.mockClear();
});

describe('needsRealName', () => {
  it.each([
    [null, 'user_a4c925500307', true],
    ['', 'user_a4c925500307', true],
    ['User', 'user_a4c925500307', true],
    ['user_a4c925500307', 'user_a4c925500307', true],
    ['Adelina', 'user_a4c925500307', false],
    [null, 'adelina', false],
    ['Adelina', 'adelina', false],
  ])('name %j with username %j → %s', (name, username, expected) => {
    expect(needsRealName(name, username)).toBe(expected);
  });
});

describe('DashboardNameCard', () => {
  it('is not shown to a person who has a name', () => {
    const { container } = render(
      <DashboardNameCard profile={{ name: 'Adelina', username: 'adelina' }} />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('asks with one field and one button, and saves the name with the unchanged username', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));
    render(<DashboardNameCard profile={{ name: 'User', username: 'user_a4c925500307' }} />);

    expect(screen.getByRole('heading', { name: 'What should people call you?' })).toBeVisible();
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    expect(screen.getAllByRole('button')).toHaveLength(1);

    fireEvent.change(screen.getByRole('textbox', { name: 'Your name' }), {
      target: { value: '  Adelina  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));

    await waitFor(() => expect(fetchProfile).toHaveBeenCalled());
    expect(fetchSpy).toHaveBeenCalledWith(
      API_ROUTES.PROFILE,
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({ username: 'user_a4c925500307', name: 'Adelina' }),
      })
    );
  });

  it('does not send an empty name', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(<DashboardNameCard profile={{ name: null, username: 'user_a4c925500307' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(screen.getByText('Type the name people should see.')).toBeVisible();
  });
});
