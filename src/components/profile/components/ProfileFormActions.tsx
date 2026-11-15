/**
 * Profile Form Actions — Cancel and Save profile.
 *
 * On the edit page the form is long, and Save sat at its very end: thousands
 * of pixels down on a phone, and not pinned. On a phone the bar is pinned
 * above the tab bar; from md up it is the form's last row. Two equal cells,
 * both 44px, Save the one primary action. One bar: the form renders it once.
 */

'use client';

import { Loader2, Save } from 'lucide-react';
import { Button } from '@/components/ui/Button';

interface ProfileFormActionsProps {
  isSaving: boolean;
  isValid: boolean;
  onCancel: () => void;
  variant?: 'inline' | 'modal';
}

export function ProfileFormActions({
  isSaving,
  isValid,
  onCancel,
  variant = 'inline',
}: ProfileFormActionsProps) {
  const buttons = (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={onCancel}
        disabled={isSaving}
        className="min-h-11"
      >
        Cancel
      </Button>
      <Button type="submit" variant="primary" disabled={isSaving || !isValid} className="min-h-11">
        {isSaving ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Saving…
          </>
        ) : (
          <>
            <Save className="mr-2 h-4 w-4" />
            Save profile
          </>
        )}
      </Button>
    </>
  );

  if (variant === 'modal') {
    return <div className="grid grid-cols-2 gap-3 border-t border-default pt-4">{buttons}</div>;
  }

  // On a phone the bar is pinned above the tab bar and the form ends in a
  // spacer of the bar's own height, so the last field scrolls clear of it.
  // It was `sticky`, which covered whatever scrolled under it, and when the
  // tab bar shrank on scroll the page showed through the gap between them
  // (owner's phone, 2026-11-15). The fill below the bar runs behind the tab
  // bar, so there is no gap at any tab-bar height. From md (no tab bar) it is
  // the form's last row, in place.
  return (
    <>
      <div aria-hidden className="h-[var(--profile-save-bar-height)] md:hidden" />
      <div className="oc-above-mobile-nav fixed inset-x-0 z-10 grid h-[var(--profile-save-bar-height)] grid-cols-2 items-center gap-3 border-t border-default bg-surface-page px-3 after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-[var(--mobile-nav-clearance)] after:bg-surface-page md:static md:-mx-6 md:h-auto md:rounded-b-lg md:bg-surface-base md:px-6 md:py-3 md:after:hidden">
        {buttons}
      </div>
    </>
  );
}
