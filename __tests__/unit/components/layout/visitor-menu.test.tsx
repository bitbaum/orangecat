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

const panels = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLDetailsElement>('details[data-sitekit-panel]'));
const panel = (container: HTMLElement, name: string) => {
  const found = panels(container).find(p =>
    p.querySelector('summary')?.textContent?.startsWith(name)
  );
  if (!found) throw new Error(`no panel ${name}`);
  return found;
};

describe('the visitor menu (sitekit SiteMasthead, section panels)', () => {
  it("gives each of today's dropdowns its own panel on a computer, in order", () => {
    const { container } = renderHeader();
    const names = panels(container).map(p =>
      p.querySelector('summary')?.textContent?.replace('▾', '').trim()
    );
    expect(names).toEqual(['Product', 'About', 'Ecosystem']);
  });

  it('gives each link its line and an in-site address', () => {
    const { container } = renderHeader();
    const howItWorks = within(panel(container, 'Product')).getByRole('link', {
      name: /How it works/,
    });
    expect(howItWorks).toHaveAttribute('href', '/how-it-works');
    expect(howItWorks.querySelector('.sk-nav-description')?.textContent).toBeTruthy();
  });

  it('lists each page once per screen: Pricing and Blog beside the panels, and first in the phone menu', () => {
    const { container } = renderHeader();
    const product = panel(container, 'Product');
    expect(within(product).queryByRole('link', { name: /^Pricing/ })).toBeNull();
    const primary = container.querySelector('.sk-nav-group--primary') as HTMLElement;
    const labels = within(primary)
      .getAllByRole('link')
      .map(link => link.querySelector('.sk-nav-link-label')?.textContent);
    expect(labels).toEqual([
      'How it works',
      'What you can do',
      'Discover',
      'Get paid',
      'Pricing',
      'Blog',
    ]);
    expect(within(primary).getByRole('link', { name: /^Pricing/ })).toHaveAttribute(
      'aria-current',
      'page'
    );
    // One hairline in the phone menu, before Pricing, as the old menu had.
    const divided = Array.from(primary.querySelectorAll('.sk-nav-link--divided')).map(
      link => link.querySelector('.sk-nav-link-label')?.textContent
    );
    expect(divided).toEqual(['Pricing']);
  });

  it('opens a sibling app on orangecat.ch in the same tab, with rel=noopener', () => {
    const { container } = renderHeader();
    const siblings = within(panel(container, 'Ecosystem'))
      .getAllByRole('link')
      .filter(link =>
        /^https:\/\/([a-z0-9-]+\.)?orangecat\.ch/.test(link.getAttribute('href') ?? '')
      );
    expect(siblings.length).toBeGreaterThan(0);
    for (const link of siblings) {
      expect(link).not.toHaveAttribute('target');
      expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
    }
  });

  it('shows Pricing and Blog among the panels, in the order the header always had', () => {
    const { container } = renderHeader();
    const bar = container.querySelector('nav.sk-panels');
    expect(bar).not.toBeNull();
    const inline = Array.from(bar!.querySelectorAll(':scope > a')).map(a => a.textContent);
    expect(inline).toEqual(['Pricing', 'Blog']);
    const order = Array.from(bar!.querySelectorAll(':scope > a, :scope > details > summary')).map(
      el => el.textContent?.replace('▾', '').trim()
    );
    expect(order).toEqual(['Product', 'Pricing', 'Blog', 'About', 'Ecosystem']);
  });

  it('on a phone, the menu leads with the Product places and holds the way in', () => {
    const { container } = renderHeader();
    const sheet = container.querySelector('details.sk-grouped-menu--narrow');
    expect(sheet?.querySelector('summary')).toHaveTextContent('Menu');
    const primary = sheet?.querySelector('.sk-nav-group--primary');
    expect(primary?.getAttribute('aria-label')).toBe('Product');
    // Its heading shows, as the old menu's PRODUCT did.
    expect(primary?.querySelector('h2')).toHaveTextContent('Product');
    // The sheet ends with the two ways in, side by side, as the old menu did.
    const ways = sheet?.querySelector('.sk-grouped-actions--sheet .grid-cols-2');
    const hrefs = Array.from(ways?.querySelectorAll('a') ?? []).map(a => a.getAttribute('href'));
    expect(hrefs).toEqual([
      expect.stringContaining('mode=login'),
      expect.stringContaining('register'),
    ]);
  });

  it('stays inside the fixed wrapper that hides on scroll', () => {
    const { container } = renderHeader();
    const wrapper = container.querySelector('.app-header');
    expect(wrapper).not.toBeNull();
    expect(wrapper).toContainElement(screen.getByRole('banner'));
  });

  it("sends a visitor's brand link home", () => {
    const { container } = renderHeader();
    expect(container.querySelector('a.sk-brand')).toHaveAttribute('href', '/');
  });
});

describe('the header for someone signed in', () => {
  it('has no visitor menu: the sidebar is their navigation', () => {
    const { container } = renderHeader(true);
    expect(container.querySelector('details[data-sitekit-menu]')).toBeNull();
    expect(screen.getByRole('button', { name: 'Account' })).toBeInTheDocument();
  });

  it('puts the sidebar toggle before the brand, and the brand leads to the dashboard', () => {
    const { container } = renderHeader(true, true);
    const leading = container.querySelector('.sk-leading');
    expect(leading?.querySelector('button')).toHaveAccessibleName('Toggle sidebar');
    const brand = container.querySelector('a.sk-brand');
    expect(brand).toHaveAttribute('href', '/dashboard');
    expect(
      leading!.compareDocumentPosition(brand!) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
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
    expect(new Set(grouped.map(item => item.label))).toEqual(new Set(links.map(link => link.name)));
  });

  it('has a sign-in and a get-started destination', () => {
    expect(authNavigationItems).toHaveLength(2);
    expect(authNavigationItems[0]?.href).toContain('mode=login');
    expect(authNavigationItems[1]?.href).toContain('mode=register');
  });
});
