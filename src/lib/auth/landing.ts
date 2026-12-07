import { ROUTES } from '@/config/routes';
import { safeReturnPath } from '@/lib/oauth/handoff';

/**
 * Where a person lands after signing in, decided once for every way in.
 *
 * Three defaults had grown apart (each button led somewhere else), then a new
 * person was sent to the Cat's welcome while a returning one got Home — and
 * both screens opened with the same prompt chips: two homes (journey review
 * 2026-12-07, N1). Home is the one home; it carries the Cat's prompt, and the
 * Cat page is the conversation. So everyone lands on Home, unless `from` is
 * our own path, which wins.
 */
export function landingAfterSignIn({
  from,
}: {
  /** The `from` query parameter; attacker-suppliable, so only same-origin paths count. */
  from: string | null | undefined;
}): string {
  return safeReturnPath(from) ?? ROUTES.DASHBOARD.HOME;
}
