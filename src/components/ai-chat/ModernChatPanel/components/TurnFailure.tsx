/**
 * Under a turn that failed: the links that FIX it. The server's words are
 * chatkit's, in the failed bubble itself (`ChatTurnError` → `failure`); its
 * code arrives here as `failure.kind`. The Cat being unavailable is never a dead end — a free
 * key, credits, the local setup — deep-linked, not narrated. Retry is
 * chatkit's, on the failed turn itself; it is not offered twice.
 */

import Button from '@/components/ui/Button';
import { cn } from '@/lib/utils';
import { ROUTES } from '@/config/routes';
import { PAID_PLANS_OPEN } from '@/config/commerce';
import { FEATURES } from '@/config/features';
import { CatStatusButton } from '@/components/ai-chat/CatStatusNote';
import type { ChatFailure } from '@bitbaum/chatkit/react';

/**
 * Codes where adding a key or topping up credits genuinely fixes it: a key,
 * credit or limit problem. A dropped connection or a slow model is not one
 * (STREAM_ERROR, TIMEOUT): "Add a free key" under it sent people to set up
 * something that would not have helped (G's review, 2026-12-04).
 */
export const FIXABLE_CODES: ReadonlySet<string> = new Set([
  'DAILY_LIMIT',
  'AI_RATE_LIMITED',
  'ALL_PROVIDERS_DOWN',
  'NO_API_KEY',
  'INSUFFICIENT_CREDITS',
]);

/** Whether the person has to do something (add a key, top up, fix a local setup). */
export function failureNeedsAction(failure: ChatFailure): boolean {
  const message = failure.message ?? '';
  if (failure.kind === 'LOCAL_UNREACHABLE') {
    return true;
  }
  // Errors from before codes existed still name the key in their words.
  const legacyKeyHint =
    !failure.kind &&
    (message.includes('API key') ||
      message.includes('openrouter') ||
      message.includes('not configured'));
  return (failure.kind ? FIXABLE_CODES.has(failure.kind) : false) || legacyKeyHint;
}

export function TurnFailure({ failure }: { failure: ChatFailure }) {
  const isLocalSetup = failure.kind === 'LOCAL_UNREACHABLE';
  const showFix = !isLocalSetup && failureNeedsAction(failure);

  return (
    // `oc-turn-needs-you` keeps the failed bubble's warning colour (globals.css);
    // without it the bubble is a calm note with Try again under it.
    <div
      className={cn(
        'mt-2 flex flex-wrap items-center gap-2',
        (isLocalSetup || showFix) && 'oc-turn-needs-you'
      )}
    >
      {isLocalSetup && (
        <Button href={ROUTES.SETTINGS_AI} variant="outline" size="sm" className="min-h-11">
          Local model setup
        </Button>
      )}
      {showFix && (
        <>
          <Button href={ROUTES.SETTINGS_AI} variant="primary" size="sm" className="min-h-11">
            Add a free key
          </Button>
          {PAID_PLANS_OPEN && FEATURES.catCreditsLive && (
            <Button href={ROUTES.SETTINGS_AI} variant="outline" size="sm" className="min-h-11">
              Top up Cat Credits
            </Button>
          )}
        </>
      )}
      <CatStatusButton />
    </div>
  );
}
