// @vitest-environment jsdom
/**
 * Live dogfood 2026-12-03: a suggested username of "jd" answered a bare
 * "Invalid request" toast. The 3-character floor is deliberate (a username is
 * a Lightning address), so the form says so beside the field, before any
 * request — and a 422 from the API lands on its field, never only in a toast.
 */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock('sonner', () => ({ toast }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/dashboard/profile-claims/new',
}));
vi.mock('@/hooks/useCopyToClipboard', () => ({
  useCopyToClipboard: () => ({ copied: false, copy: vi.fn() }),
}));

import NewProfileClaimPage from '@/app/(authenticated)/dashboard/profile-claims/new/page';
import { suggestedUsernameProblem } from '@/components/claim/claimFormFields';
import { apiFieldErrors } from '@/lib/api/fieldErrors';

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  toast.error.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('suggestedUsernameProblem', () => {
  it('lets blank through and names the 3-character floor with an example', () => {
    expect(suggestedUsernameProblem('')).toBeNull();
    expect(suggestedUsernameProblem('   ')).toBeNull();
    expect(suggestedUsernameProblem('jd')).toMatch(/at least 3 characters, e\.g\. jd-zurich/);
    expect(suggestedUsernameProblem('jd-zurich')).toBeNull();
  });

  it('keeps the shared rules: reserved and bad characters are refused too', () => {
    expect(suggestedUsernameProblem('admin')).toMatch(/reserved/);
    expect(suggestedUsernameProblem('j d z')).toMatch(/letters, numbers/);
  });
});

describe('apiFieldErrors', () => {
  it('maps error.details.fields onto { field: message }, first message wins', () => {
    expect(
      apiFieldErrors({
        error: {
          details: {
            fields: [
              { field: 'website', message: 'Enter a valid URL' },
              { field: 'website', message: 'second' },
              { field: 'socialLinks.1.value', message: 'Required' },
            ],
          },
        },
      })
    ).toEqual({ website: 'Enter a valid URL', 'socialLinks.1.value': 'Required' });
    expect(apiFieldErrors(null)).toEqual({});
    expect(apiFieldErrors({ error: { details: 'nope' } })).toEqual({});
  });
});

describe('the claim form', () => {
  it('refuses "jd" inline, without sending anything or raising a toast', async () => {
    const user = userEvent.setup();
    render(<NewProfileClaimPage />);
    await user.type(screen.getByLabelText(/^Name/), 'Hendlar');
    await user.type(screen.getByLabelText('Suggested username'), 'jd');
    await user.click(screen.getByRole('button', { name: /create claim link/i }));

    expect(await screen.findByText(/at least 3 characters, e\.g\. jd-zurich/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Suggested username')).toHaveAttribute('aria-invalid', 'true');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('puts an API 422 on the field it names, not only in a toast', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 422,
      json: async () => ({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid request',
          details: { fields: [{ field: 'website', message: 'Enter a valid web address' }] },
        },
      }),
    });
    const user = userEvent.setup();
    render(<NewProfileClaimPage />);
    await user.type(screen.getByLabelText(/^Name/), 'Hendlar');
    await user.type(screen.getByLabelText('Website'), 'nope');
    await user.click(screen.getByRole('button', { name: /create claim link/i }));

    expect(await screen.findByText('Enter a valid web address')).toBeInTheDocument();
    expect(screen.getByLabelText('Website')).toHaveAttribute('aria-invalid', 'true');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('names every link row the same way, so row 2 is not an unlabelled box', async () => {
    const user = userEvent.setup();
    render(<NewProfileClaimPage />);
    await user.click(screen.getByRole('button', { name: /add another link/i }));

    for (const n of [1, 2]) {
      expect(screen.getByLabelText(`Platform ${n}`)).toHaveAttribute(
        'name',
        `socialLinks.${n - 1}.platform`
      );
      expect(screen.getByLabelText(`Link or handle ${n}`)).toHaveAttribute(
        'name',
        `socialLinks.${n - 1}.value`
      );
    }
  });

  it('maps a 422 on a link row onto that row', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 422,
      json: async () => ({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid request',
          details: { fields: [{ field: 'socialLinks.1.value', message: 'Too long' }] },
        },
      }),
    });
    const user = userEvent.setup();
    render(<NewProfileClaimPage />);
    await user.type(screen.getByLabelText(/^Name/), 'Hendlar');
    await user.click(screen.getByRole('button', { name: /add another link/i }));
    await user.type(screen.getByLabelText('Platform 2'), 'X');
    await user.type(screen.getByLabelText('Link or handle 2'), '@jd');
    await user.click(screen.getByRole('button', { name: /create claim link/i }));

    await waitFor(() =>
      expect(screen.getByLabelText('Link or handle 2')).toHaveAttribute('aria-invalid', 'true')
    );
    expect(screen.getByText('Too long')).toBeInTheDocument();
  });
});
