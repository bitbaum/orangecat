/**
 * Header UI Utilities
 *
 * Utilities for header styling and behavior.
 * Follows DRY principle - extracted from Header component.
 *
 * Created: 2026-01-16
 */

import { cn } from '@/lib/utils';
import { Z_INDEX_CLASSES } from '@/constants/z-index';

/**
 * Get header classes based on scroll state
 *
 * @param isScrolled - Whether page is scrolled
 * @param isHidden - Whether header should be hidden
 * @param className - Additional classes
 * @returns Combined class string
 */
export function getHeaderClasses(
  isScrolled: boolean,
  isHidden: boolean,
  className?: string
): string {
  return cn(
    'fixed top-0 left-0 right-0 transition-all duration-200',
    Z_INDEX_CLASSES.HEADER,
    // The masthead inside (sitekit) draws its own translucent, blurred
    // surface and hairline (--sk-masthead-bg, --sk-masthead-blur); this fills
    // only the status-bar inset above it, in the same colour.
    'bg-surface-page/95',
    isScrolled && 'shadow-sm',
    // Hidden on scroll-down, but never while keyboard focus is inside it: past
    // the last control on a page, Tab wraps to the header's own controls, and
    // they took focus off-screen at y=-51 (WCAG 2.4.11). Shown, it carries NO
    // translate: any transform makes this wrapper the containing block of the
    // phone menu (position: fixed) inside it, and the sheet would be clipped
    // to the header instead of filling the screen.
    isHidden && '-translate-y-full has-focus-visible:translate-y-0',
    className
  );
}
