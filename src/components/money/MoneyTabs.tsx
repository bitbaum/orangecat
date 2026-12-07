'use client';

/**
 * The Money hub: Receive, Send, Request, Wallets and History — one surface,
 * five routes.
 *
 * They share one menu entry and switch here. Receive is "anyone can pay me".
 * Send is "I pay". Request is "I ask one OrangeCat account". Wallets is where
 * the money lands. History is what came in and what is owed. Wallets and
 * History used to be separate pages in other menu groups, so money lived in
 * four places with no way between them (review 2026-12-07, M1).
 */

import { usePathname } from 'next/navigation';
import {
  ArrowDownLeft,
  ArrowUpRight,
  HandCoins,
  History,
  Wallet as WalletIcon,
} from 'lucide-react';
import { SegmentedControl, type SegmentedItem } from '@/components/ui/SegmentedControl';
import { ROUTES } from '@/config/routes';

const TABS: readonly SegmentedItem<string>[] = [
  { value: ROUTES.RECEIVE, href: ROUTES.RECEIVE, label: 'Receive', icon: ArrowDownLeft },
  { value: ROUTES.SEND, href: ROUTES.SEND, label: 'Send', icon: ArrowUpRight },
  { value: ROUTES.REQUESTS, href: ROUTES.REQUESTS, label: 'Request', icon: HandCoins },
  {
    value: ROUTES.DASHBOARD.WALLETS,
    href: ROUTES.DASHBOARD.WALLETS,
    label: 'Wallets',
    icon: WalletIcon,
  },
  {
    value: ROUTES.DASHBOARD.FINANCES,
    href: ROUTES.DASHBOARD.FINANCES,
    label: 'History',
    icon: History,
  },
];

export function MoneyTabs({ className }: { className?: string }) {
  const pathname = usePathname();

  return (
    <SegmentedControl className={className} label="Money" items={TABS} value={pathname ?? ''} />
  );
}
