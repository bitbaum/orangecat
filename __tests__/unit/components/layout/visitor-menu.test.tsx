// @vitest-environment jsdom
/**
 * The visitor menu: the public header's destinations, drawn by
 * @bitbaum/sitekit's SiteMasthead from config/navigation.ts.
 *
 * Measured on production at 390px on 2026-11-12, the old local menu showed
 * "Blog" and "Support", dropped the Product and Ecosystem groups, listed 27
 * footer links in their place and offered no Sign in. These pin what the
 * sitekit menu must keep: every group under its heading, each link with its
 * line, a plain link outside the group before it, the current page marked,
 * outside sites by their own address, the way in beside it, and no menu at
 * all for someone signed in (the sidebar is their navigation).
 */

import React from 'react';
import { render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';

import { Header } from '@/components/layout/Header';
import { authNavigationItems, getHeaderNavigationItems } from '@/config/navigation';
import { toSiteNavGroups } from '@/config/site-chrome';

let signedIn = false;

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () =>
    signedIn
      ? {
          user: { id: 'u1', is_anonymous: false, email_confirmed_at: '2026-01-01' },
          session: { access_token: 't' },
          hydrated: true,
          isLoading: false,
        }
      : { user: null, session: null, hydrated: true, isLoading: false },
}));
vi.mock('@/hooks/useShellPathname', () => ({ useShellPathname: () => '/pricing' }));
vi.mock('@/hooks/useMediaQuery', () => ({ useIsDesktop: () => false }));
vi.mock('@/components/search/SearchTrigger', () => ({
  SearchTrigger: () => <button type="button">Search</button>,
  CommandPaletteHost: () => null,
}));
vi.mock('@/components/dashboard/HeaderCreateButton', () => ({ HeaderCreateButton: () => null }));
vi.mock('@/components/notifications/NotificationCenter', () => ({ default: () => null }));
vi.mock('@/components/layout/HeaderActions', () => ({
  MessagesButton: () => null,
  NotificationsButton: () => null,
}));
vi.mock('@/components/layout/EmailConfirmationBanner', () => ({
  EmailConfirmationBanner: () => null,
}));
vi.mock('@/components/layout/AccountMenuControl', () => ({
  default: () => <button type="button">Account</button>,
}));
vi.mock('@/components/layout/AppSwitcher', () => ({ AppSwitcher: () => null }));
vi.mock('@/components/ui/ThemeToggle', () => ({ ThemeToggle: () => null }));
vi.mock('@/components/layout/AuthButtons', () => ({
  default: () => <a href="/auth?mode=login">Sign In</a>,
}));

function renderHeader(asMember = false, withSidebar = false) {
  signedIn = asMember;
  const view = render(
    <Header showSidebarToggle={withSidebar} onToggleSidebar={withSidebar ? vi.fn() : undefined} />
  );
  // Open the native disclosure, as a tap on "Menu" does.
  for (const menu of view.container.querySelectorAll<HTMLDetailsElement>('details')) {
    menu.open = true;
  }
  return view;
}

const menuNav = () => screen.getByRole('navigation', { name: 'Main navigation' });

describe('the visitor menu (sitekit SiteMasthead)', () => {
  it('lists every group under its heading, in the configured order', () => {
    const { container } = renderHeader();
    const summary = container.querySelector('details[data-sitekit-menu] > summary');
    expect(summary).toHaveTextContent('Menu');

    const headings = within(menuNav())
      .getAllByRole('heading')
      .map(h => h.textContent);
    expect(headings).toEqual(['Product', 'Pricing & Blog', 'About', 'Ecosystem']);
  });

  it('gives each link its line and an in-site address', () => {
    renderHeader();
    const howItWorks = within(menuNav()).getByRole('link', { name: /How it works/ });
    expect(howItWorks).toHaveAttribute('href', '/how-it-works');
    expect(howItWorks.querySelector('.sk-nav-description')?.textContent).toBeTruthy();
  });

  it('keeps a plain link out of the group before it, and marks the current page', () => {
    renderHeader();
    const pricing = within(menuNav()).getByRole('link', { name: /^Pricing/ });
    const product = within(menuNav()).getByRole('region', { name: 'Product' });
    expect(product).not.toContainElement(pricing);
    expect(pricing).toHaveAttribute('aria-current', 'page');
  });

  it('links an outside site by its own address, with rel=noopener', () => {
    renderHeader();
    const ecosystem = within(menuNav()).getByRole('region', { name: 'Ecosystem' });
    const outside = within(ecosystem)
      .getAllByRole('link')
      .filter(link => /^https?:/.test(link.getAttribute('href') ?? ''));
    expect(outside.length).toBeGreaterThan(0);
    for (const link of outside) {
      expect(link).toHaveAttribute('rel', 'noopener');
    }
  });

  it('keeps the way in beside the menu, and repeats it inside for the narrowest phones', () => {
    renderHeader();
    expect(screen.getAllByRole('link', { name: 'Sign In' })).toHaveLength(2);
  });

  it('stays inside the fixed wrapper that hides on scroll', () => {
    const { container } = renderHeader();
    const wrapper = container.querySelector('.app-header');
    expect(wrapper).not.toBeNull();
    expect(wrapper).toContainElement(screen.getByRole('banner'));
  });
});

describe('the header for someone signed in', () => {
  it('has no visitor menu: the sidebar is their navigation', () => {
    const { container } = renderHeader(true);
    expect(container.querySelector('details[data-sitekit-menu]')).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Main navigation' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Account' })).toBeInTheDocument();
  });

  it('puts the sidebar toggle first among the actions', () => {
    const { container } = renderHeader(true, true);
    const actions = container.querySelector('.sk-account-actions');
    expect(actions?.querySelector('button')).toHaveAccessibleName('Toggle sidebar');
  });
});

describe('the header navigation config the menu draws', () => {
  const items = getHeaderNavigationItems();
  const links = items.flatMap(item => (item.children?.length ? item.children : [item]));

  it('gives every destination a line that says what it is', () => {
    expect(links.length).toBeGreaterThan(5);
    for (const link of links) {
      expect(link.href, link.name).toBeTruthy();
      expect(link.description, link.name).toBeTruthy();
    }
  });

  it('loses no destination on the way to sitekit groups', () => {
    const grouped = toSiteNavGroups(items).flatMap(group => group.items);
    expect(grouped.map(item => item.label)).toEqual(links.map(link => link.name));
  });

  it('has a sign-in and a get-started destination', () => {
    expect(authNavigationItems).toHaveLength(2);
    expect(authNavigationItems[0]?.href).toContain('mode=login');
    expect(authNavigationItems[1]?.href).toContain('mode=register');
  });
});
