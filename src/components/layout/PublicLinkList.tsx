import Link from '@/components/ui/Link';
import { ArrowRight } from 'lucide-react';

import { cn } from '@/lib/utils';

export interface PublicLinkRow {
  href: string;
  title: string;
  /** One line under the title: what is behind the link. */
  line: string;
}

interface PublicLinkListProps {
  rows: readonly PublicLinkRow[];
  /** Names the list for a screen reader when no heading sits right above it. */
  label?: string;
  className?: string;
}

/** Same-site paths go through next/link; mail and other sites are plain anchors. */
function isInternal(href: string): boolean {
  return href.startsWith('/') && !href.startsWith('//');
}

/**
 * A list of places to go, on a public page: every row has one anatomy — a
 * name, one line on what is there, an arrow — and the whole row is the link,
 * at least 44px tall, between hairlines like every row on a public page. One shape for every such list, so How it works and
 * About do not each draw their own.
 */
export function PublicLinkList({ rows, label, className }: PublicLinkListProps) {
  return (
    <ul aria-label={label} className={cn('oc-ruled', className)}>
      {rows.map(row => {
        const body = (
          <>
            <span className="grid min-w-0 flex-1 gap-x-8 gap-y-1 sm:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] sm:items-baseline">
              <span className="oc-ruled-title block">{row.title}</span>
              <span className="block text-base leading-relaxed text-fg-secondary sm:text-lg">
                {row.line}
              </span>
            </span>
            <ArrowRight
              className="h-5 w-5 shrink-0 text-fg-tertiary transition-transform group-hover:translate-x-1 group-hover:text-fg-primary motion-reduce:transition-none"
              aria-hidden="true"
            />
          </>
        );
        const className = 'group flex min-h-11 items-center gap-6 py-5 sm:py-6';
        return (
          <li key={row.href}>
            {isInternal(row.href) ? (
              <Link href={row.href} className={className}>
                {body}
              </Link>
            ) : (
              <a
                href={row.href}
                className={className}
                {...(row.href.startsWith('http')
                  ? { target: '_blank', rel: 'noopener noreferrer' }
                  : {})}
              >
                {body}
              </a>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export default PublicLinkList;
