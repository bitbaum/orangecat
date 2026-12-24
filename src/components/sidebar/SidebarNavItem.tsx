/**
 * Sidebar Navigation Item Component
 *
 * Reusable component for rendering navigation items in the sidebar
 * Follows DRY principle by centralizing item rendering logic
 *
 * Fixed-width sidebar pattern with flyout tooltips:
 * - Desktop: Icon-only with flyout tooltip on hover (appears to the right)
 * - Mobile: Full text labels when drawer is open
 * - Clean, no jarring animations
 *
 * Created: 2025-01-27
 * Last Modified: 2026-01-07
 * Last Modified Summary: Replaced hover-expand with flyout tooltips for desktop
 */

'use client';

import { useState, useRef, useEffect } from 'react';
import Link from '@/components/ui/Link';
import type { NavItem } from '@/hooks/useNavigation';
import { navigationLabels } from '@/config/navigation';
import { SIDEBAR_COLORS, SIDEBAR_SPACING } from '@/constants/sidebar';
import { useUnreadCount } from '@/stores/messaging';
import { useWaitingCount } from '@/stores/waiting';
import { FlyoutTooltip } from './FlyoutTooltip';

interface SidebarNavItemProps {
  item: NavItem;
  isActive: boolean;
  isExpanded: boolean;
  onNavigate?: () => void;
}

/**
 * Reusable sidebar navigation item component
 *
 * Fixed-width pattern:
 * - Desktop (collapsed): Icon centered with flyout tooltip on hover
 * - Mobile (expanded): Icon + text inline
 */
export function SidebarNavItem({ item, isActive, isExpanded, onNavigate }: SidebarNavItemProps) {
  const [isHovered, setIsHovered] = useState(false);
  const itemRef = useRef<HTMLDivElement>(null);
  // A finger has no hover: pressing a collapsed rail item shows its name (and
  // its count) for a moment while the tap goes through.
  const touchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (touchTimer.current) {
        clearTimeout(touchTimer.current);
      }
    },
    []
  );
  const showOnTouch = () => {
    setIsHovered(true);
    if (touchTimer.current) {
      clearTimeout(touchTimer.current);
    }
    touchTimer.current = setTimeout(() => setIsHovered(false), 2000);
  };
  // Counter source is config-driven (item.counter) instead
  // of comparing href. Adding a new counter (e.g. notifications dot) is
  // a NavItem-config change, not a SidebarNavItem change. useUnreadCount
  // is called unconditionally to respect Rules of Hooks; when
  // item.counter is unset the value is simply ignored.
  const unreadCount = useUnreadCount();
  const waitingCount = useWaitingCount();
  const count =
    item.counter === 'messages' ? unreadCount : item.counter === 'waiting' ? waitingCount : 0;
  const showCount = Boolean(item.counter);

  // Active style follows the x.ai / Loki pattern: subtle background +
  // a 2px inset accent bar on the left edge, instead of a full bordered
  // pill. Two visual axes change (text color + accent bar) — restraint
  // rather than a chunky shape shift between inactive/active.
  const linkClasses = [
    'group relative flex items-center rounded-md py-2.5 text-sm font-medium transition-colors duration-150',
    SIDEBAR_SPACING.ITEM_HEIGHT,
    isExpanded ? 'px-3' : 'mx-2 justify-center',
    isActive
      ? `${SIDEBAR_COLORS.ACTIVE_BACKGROUND} ${SIDEBAR_COLORS.ACTIVE_TEXT} shadow-[inset_2px_0_0_hsl(var(--text-primary))]`
      : item.comingSoon
        ? `text-fg-secondary ${SIDEBAR_COLORS.HOVER_BACKGROUND} hover:text-fg-primary`
        : `text-fg-primary ${SIDEBAR_COLORS.HOVER_BACKGROUND}`,
  ].join(' ');

  const iconClasses = [
    'h-5 w-5 shrink-0 transition-colors',
    isActive
      ? 'text-fg-primary'
      : item.comingSoon
        ? 'text-fg-secondary group-hover:text-fg-secondary dark:group-hover:text-fg-secondary'
        : 'text-fg-secondary group-hover:text-fg-primary dark:group-hover:text-fg-primary',
  ].join(' ');

  return (
    <div
      ref={itemRef}
      className="relative overflow-visible"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onTouchStart={isExpanded ? undefined : showOnTouch}
      onFocus={() => setIsHovered(true)}
      onBlur={() => setIsHovered(false)}
    >
      <Link
        href={item.href || '#'}
        className={linkClasses}
        onClick={onNavigate}
        aria-current={isActive ? 'page' : undefined}
        aria-label={item.comingSoon ? `${item.name} - ${navigationLabels.COMING_SOON}` : item.name}
      >
        {item.icon && <item.icon className={iconClasses} />}

        {/* Collapsed (desktop): a small dot: unread, or waiting for an answer */}
        {showCount && count > 0 && !isExpanded && (
          <span
            className="absolute right-1 top-1 flex h-2.5 w-2.5 items-center justify-center rounded-sm border-2 border-surface-page bg-fg-primary pointer-coarse:h-5 pointer-coarse:w-auto pointer-coarse:min-w-5 pointer-coarse:px-1 pointer-coarse:text-xs pointer-coarse:leading-none pointer-coarse:font-medium pointer-coarse:text-fg-inverted"
            aria-hidden="true"
          >
            <span className="hidden pointer-coarse:inline">{count > 99 ? '99+' : count}</span>
          </span>
        )}

        {/* Expanded: one line per row, the name only. The description stays
            in the config for the palette; under every row it doubled the
            list's height and mostly repeated the name. */}
        {isExpanded && (
          <span className="ml-3 block min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap">
            {item.name}
          </span>
        )}

        {/* No dot for the open page: the row's fill and its edge bar already say
            it, and an unlabelled dot read as a notification (Settings). */}

        {/* Coming soon badge - mobile only */}
        {item.comingSoon && isExpanded && (
          <span className="ml-auto rounded-md bg-surface-raised px-2 py-0.5 text-xs text-fg-secondary">
            Soon
          </span>
        )}

        {/* Static badge - mobile only */}
        {item.badge && !item.comingSoon && isExpanded && (
          <span className="ml-auto rounded-md bg-surface-raised px-2 py-0.5 text-xs font-medium text-fg-primary">
            {item.badge}
          </span>
        )}

        {/* Dynamic count - mobile only */}
        {showCount && count > 0 && isExpanded && (
          <span className="ml-auto rounded-md bg-fg-primary px-2 py-0.5 text-xs font-medium text-fg-inverted">
            {count > 99 ? '99+' : count}
          </span>
        )}
      </Link>

      {/* Flyout Tooltip - Desktop only, appears on hover to the right of icon */}
      {!isExpanded && isHovered && (
        <FlyoutTooltip isVisible={true} targetElement={itemRef.current}>
          <div className="flex items-center gap-2">
            <span className="font-medium">{item.name}</span>

            {/* Show badges in tooltip */}
            {item.comingSoon && (
              <span className="rounded bg-surface-raised px-1.5 py-0.5 text-xs text-fg-secondary">
                Soon
              </span>
            )}
            {item.badge && !item.comingSoon && (
              <span className="text-xs bg-fg-primary text-fg-inverted px-1.5 py-0.5 rounded font-medium">
                {item.badge}
              </span>
            )}
            {showCount && count > 0 && (
              <span className="text-xs bg-fg-primary text-fg-inverted px-1.5 py-0.5 rounded font-medium">
                {count > 99 ? '99+' : count}
              </span>
            )}
          </div>
        </FlyoutTooltip>
      )}
    </div>
  );
}
