'use client';

/**
 * The phone's floating "Fund" bar on a project page: appears once the reader
 * has scrolled past the header, sits above the bottom nav, and takes them to
 * the page's one payment section (#pay).
 */

import { useEffect, useState } from 'react';
import { Bitcoin } from 'lucide-react';
import Button from '@/components/ui/Button';
import { Z_INDEX_CLASSES } from '@/constants/z-index';
import type { TogetherView } from '@/config/together';
import { formatCurrency } from '@/services/currency';
import { useMobileActionBar } from '@/hooks/useMobileActionBar';
import { scrollBehavior } from '@/lib/scroll-behavior';
import { useSectionInView } from '@/hooks/useSectionInView';

interface FundBarProject {
  goal_amount?: number | null;
  raised_amount?: number | null;
  currency: string;
}

/**
 * Whether the bar shows: `eligible` (someone else's project that can be paid)
 * and scrolled past 300px. While it shows, the page is marked as carrying a
 * mobile action bar, so the floating Cat button rises above it.
 */
export function useMobileFundBar(eligible: boolean): boolean {
  const [scrolled, setScrolled] = useState(false);
  // While the payment section itself is on screen the bar is a second Fund
  // button on top of the first, and it covered the invoice's "Hide the code"
  // and the funding card (QA 2026-11-10, 390px).
  const payInView = useSectionInView('pay');
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 300);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const visible = eligible && scrolled && !payInView;
  useMobileActionBar(visible);
  return visible;
}

export function ProjectMobileFundBar({
  project,
  round = null,
}: {
  project: FundBarProject;
  round?: TogetherView | null;
}) {
  // While people are only saying they're in, the bar counts promises and asks for one.
  const joining = round?.state === 'open' ? round : null;
  const goal = joining?.target ?? project.goal_amount;
  const have = joining?.promised ?? project.raised_amount ?? 0;
  const currency = joining?.currency ?? project.currency;
  const progressPercentage = goal ? Math.min((have / goal) * 100, 100) : 0;

  // The payment section. This used to target #bitcoin-support-section, which
  // only existed on projects with a legacy address — on every other project
  // the button did nothing.
  const scrollToSupport = () => {
    document.getElementById('pay')?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
  };

  return (
    <div
      className={`lg:hidden fixed inset-x-0 oc-above-mobile-nav ${Z_INDEX_CLASSES.MOBILE_ACTION_BAR} bg-surface-base border-t border-default shadow-sm`}
    >
      <div className="max-w-lg mx-auto px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex-1 min-w-0">
            {/* No goal: no "Goal: CHF 0.00" and no empty bar (QA 2026-11-10). */}
            {goal ? (
              <>
                <div className="text-xs text-fg-secondary">
                  {joining ? 'Promised of' : 'Goal:'} {formatCurrency(goal, currency)}
                </div>
                <div className="text-lg font-bold text-fg-primary truncate">
                  {formatCurrency(have, currency)}
                </div>
                <div className="h-1.5 bg-surface-raised rounded-full mt-1">
                  <div
                    className="h-1.5 bg-bitcoinOrange rounded-full transition-all duration-300"
                    style={{ width: `${progressPercentage}%` }}
                  />
                </div>
              </>
            ) : (
              <div className="text-sm font-medium text-fg-primary">
                {project.raised_amount
                  ? `${formatCurrency(project.raised_amount, project.currency)} raised`
                  : 'Support this project'}
              </div>
            )}
          </div>
          <Button
            onClick={scrollToSupport}
            variant="accent"
            className="flex-shrink-0 px-6 py-3 shadow-sm"
          >
            {joining ? (
              'Join in'
            ) : (
              <>
                <Bitcoin className="w-4 h-4 mr-2" aria-hidden="true" />
                Fund
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
