// @vitest-environment jsdom
/**
 * The claim preview showed a draft's links as plain chips. A web address is a
 * real link; anything that is not http(s) is never one.
 */
import { cleanup, render, screen } from '@testing-library/react';

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ isAuthenticated: false, hydrated: true }) }));

import ClaimPageClient from '@/components/claim/ClaimPageClient';
import { socialLinkHref } from '@/components/claim/claimFormFields';
import type { ProfileClaimPreview } from '@/domain/profileClaims/types';

afterEach(cleanup);

const preview = (socialLinks: Array<{ platform: string; value: string }>): ProfileClaimPreview => ({
  token: 't',
  draft: { kind: 'person', profile: { name: 'Hendlar Dogfood', socialLinks } },
  actorSlug: null,
  suggestedUsername: null,
  status: 'pending',
  isExpired: false,
  claimedUsername: null,
});

describe('socialLinkHref', () => {
  it('links http(s) and bare hosts, never other schemes or handles', () => {
    expect(socialLinkHref('https://example.com/jd')).toBe('https://example.com/jd');
    expect(socialLinkHref('instagram.com/jd')).toBe('https://instagram.com/jd');
    expect(socialLinkHref('javascript:alert(1)')).toBeNull();
    expect(socialLinkHref('  \njavascript:alert(1)')).toBeNull();
    expect(socialLinkHref('data:text/html,x')).toBeNull();
    expect(socialLinkHref('@jd')).toBeNull();
    expect(socialLinkHref('')).toBeNull();
  });
});

describe('the claim page links', () => {
  it('renders web addresses as real, noopener links and the rest as plain text', () => {
    render(
      <ClaimPageClient
        preview={preview([
          { platform: 'Website', value: 'https://example.com/jd' },
          { platform: 'Bad', value: 'javascript:alert(1)' },
          { platform: 'X', value: '@jd' },
        ])}
      />
    );
    const link = screen.getByRole('link', { name: 'Website' });
    expect(link).toHaveAttribute('href', 'https://example.com/jd');
    expect(link.getAttribute('rel')).toMatch(/noopener/);
    expect(link).toHaveAttribute('target', '_blank');
    expect(screen.queryByRole('link', { name: 'Bad' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'X' })).toBeNull();
    expect(screen.getByText('Bad')).toBeInTheDocument();
  });

  it('keeps the name and avatar in the flow, not absolutely placed over the card', () => {
    const { container } = render(<ClaimPageClient preview={preview([])} />);
    expect(container.querySelector('.absolute')).toBeNull();
  });
});

// QA at 390px, 2026-12-04: the @handle was missing, and "Log in to claim it"
// was a 12px link beside the one orange button.
describe('the claim page at 390px', () => {
  it('shows the @handle that becomes theirs', () => {
    render(<ClaimPageClient preview={{ ...preview([]), actorSlug: 'qa-andrew-jd-test' }} />);
    expect(screen.getByText('@qa-andrew-jd-test')).toBeInTheDocument();
  });

  it('logging in is a full button, and there is one orange action', () => {
    const { container } = render(<ClaimPageClient preview={preview([])} />);
    const login = screen.getByRole('link', { name: /log in to claim it/i });
    expect(login.className).not.toMatch(/text-xs/);
    expect(container.querySelectorAll('[class*="accent"]').length).toBeLessThanOrEqual(1);
  });
});
