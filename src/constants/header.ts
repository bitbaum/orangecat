/**
 * Header Constants
 *
 * Single source of truth for all header-related constants.
 * Prevents magic numbers and ensures consistency.
 *
 * Created: 2026-01-16
 */

/**
 * Header dimensions
 */
export const HEADER_DIMENSIONS = {
  /** Mobile height */
  HEIGHT_MOBILE: 'h-14',
  /** Desktop height */
  HEIGHT_DESKTOP: 'sm:h-16',
  /** Mobile height in pixels (for calculations) */
  HEIGHT_MOBILE_PX: 56,
  /** Desktop height in pixels (for calculations) */
  HEIGHT_DESKTOP_PX: 64,
} as const;
