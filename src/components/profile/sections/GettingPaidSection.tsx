'use client';

/**
 * Getting paid — a pointer to where wallets are edited.
 *
 * Wallets were only a tip in small print halfway down this form ("Want to add
 * wallets? Manage them in My Wallets"), so an owner who pressed "Edit profile"
 * to change how they are paid could not find it (review 2026-12-07, O2).
 * Wallets keep their own editor; this section is the door to it, near the top.
 */

import Link from '@/components/ui/Link';
import { ChevronRight } from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { PROFILE_SECTIONS } from '../constants';

export function GettingPaidSection() {
  return (
    <div className="oc-surface px-4 py-5 sm:px-5 sm:py-6">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-fg-primary">
        {PROFILE_SECTIONS.GETTING_PAID}
      </h3>
      <Link
        href={ROUTES.DASHBOARD.WALLETS}
        className="mt-2 flex min-h-11 items-center justify-between gap-3 text-sm text-fg-secondary hover:text-fg-primary"
      >
        <span>Your wallets: where payments to you land</span>
        <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
      </Link>
    </div>
  );
}
