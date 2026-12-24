import { cn } from '@/lib/utils';

/**
 * Tells the feedback widget that the page has its own way in ("Report a
 * problem" in the account menu), so nothing floats over the page.
 *
 * On a phone the tab at the edge lay over prices, buttons and chat text on
 * every page. From md up it stands in the margin beside the page, except next
 * to a conversation, whose thread and composer reach the edge.
 *
 * One pixel, never display:none: the widget ignores an element that is not
 * rendered (loki widget/README.md, "The host contract").
 */
export function FeedbackInMenu({ onDesktopToo }: { onDesktopToo: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-fc-place="host"
      className={cn('pointer-events-none absolute h-px w-px', !onDesktopToo && 'md:hidden')}
    />
  );
}
