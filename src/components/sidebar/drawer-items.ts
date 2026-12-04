/**
 * The phone drawer without what the tab bar already says.
 *
 * On a phone the bar under the page and the drawer over it listed the same
 * places (Home, Messages, Money, Create), so the drawer repeated the bar.
 * Where the bar is on screen, the drawer keeps only what the bar does not
 * reach. A section left empty goes with them. Pure, so the rule is testable.
 */

import type { NavSection } from '@/hooks/useNavigation';
import { mobileTabBar } from '@/config/navigation';

export function dropTabBarItems(
  sections: NavSection[],
  tabBar: ReadonlyArray<{ href: string }> = mobileTabBar
): NavSection[] {
  const inBar = new Set(tabBar.map(slot => slot.href));
  return sections
    .map(section => ({
      ...section,
      items: section.items.filter(item => !item.href || !inBar.has(item.href)),
    }))
    .filter(section => section.items.length > 0);
}
