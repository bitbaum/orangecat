/**
 * The one frame for every barter screen: title, one line, content — the same
 * column and heading scale as the money surface, without its tabs (a barter
 * moves no money, so it is not one of Money's five).
 */

import type { ReactNode } from 'react';
import { PageHeading } from '@/components/layout/PageHeading';

export function BarterFrame({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-md px-4 py-6">
      <PageHeading>{title}</PageHeading>
      {subtitle && <p className="mb-0 mt-1 text-sm text-fg-secondary">{subtitle}</p>}
      <div className="mt-6">{children}</div>
    </div>
  );
}
