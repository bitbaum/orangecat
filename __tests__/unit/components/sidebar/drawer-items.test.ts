import { describe, it, expect } from 'vitest';
import { dropTabBarItems } from '@/components/sidebar/drawer-items';
import type { NavSection } from '@/hooks/useNavigation';

const sections: NavSection[] = [
  {
    id: 'main',
    title: '',
    priority: 1,
    items: [
      { name: 'Home', href: '/dashboard' },
      { name: 'Messages', href: '/messages' },
    ],
  },
  {
    id: 'more',
    title: 'More',
    priority: 2,
    items: [
      { name: 'Money', href: '/receive' },
      { name: 'Projects', href: '/projects' },
    ],
  },
];

describe('dropTabBarItems', () => {
  const bar = [{ href: '/dashboard' }, { href: '/messages' }, { href: '/receive' }];

  it('removes what the tab bar already shows, and a section left empty', () => {
    const out = dropTabBarItems(sections, bar);
    expect(out.map(s => s.id)).toEqual(['more']);
    expect(out[0].items.map(i => i.name)).toEqual(['Projects']);
  });

  it('keeps everything the bar does not reach', () => {
    expect(dropTabBarItems(sections, [])).toEqual(sections);
  });
});
