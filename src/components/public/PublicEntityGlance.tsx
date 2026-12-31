/**
 * What a shared link is, on a phone, before its pay form: the first lines of
 * what it says and who it is from.
 *
 * A link sent to a friend opened on the title and then a form asking for a
 * name and an amount; what the thing is and whose it is came a screen later.
 * The full text and the owner's card still follow the pay form. On a wide
 * screen both already stand beside the form, so this is a phone's alone.
 */

import { User } from 'lucide-react';
import Link from '@/components/ui/Link';
import { isBookedBeforePaid } from '@/config/payment-flow';
import type { EntityOwner } from '@/lib/entities/fetchEntityOwner';
import { postAuthor } from '@/utils/byline';

/**
 * Whether the first lines belong on the page at all: only in front of a pay
 * form. Where no form follows (a project nobody can pay yet, a service, which
 * is booked first and shows a visitor no form), the lines stood right above
 * the same text in the About card (seen on orangecat.ch, 2026-12-31).
 */
export function firstLinesBeforePay(hasPayBlock: boolean, entityType: string): boolean {
  return hasPayBlock && !isBookedBeforePaid(entityType);
}

/** One paragraph up to this long fits here whole: four lines at 390px. */
const WHOLE_CHARS = 150;

/** True when the lines here are all there is, so the page need not say it twice on a phone. */
export function fitsGlance(description: string | null | undefined): boolean {
  const text = description?.trim() ?? '';
  return text.length <= WHOLE_CHARS && !text.includes('\n');
}

export default function PublicEntityGlance({
  description,
  owner,
}: {
  description: string | null | undefined;
  owner: EntityOwner | null;
}) {
  const text = description?.trim();
  const by = owner ? postAuthor({ name: owner.name, username: owner.username }) : null;
  if (!text && !by) {
    return null;
  }
  const face = owner?.avatar_url ? (
    // eslint-disable-next-line @next/next/no-img-element -- avatar_url is a free-form user URL (any host); next/image would throw for hosts outside images.remotePatterns
    <img src={owner.avatar_url} alt="" className="h-7 w-7 rounded-full object-cover" />
  ) : (
    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-raised">
      <User className="h-4 w-4 text-fg-secondary" aria-hidden="true" />
    </span>
  );
  const who = by && (
    <>
      {face}
      <span className="min-w-0 truncate">
        By <span className="font-medium text-fg-primary">{by.name}</span>
      </span>
    </>
  );
  return (
    <div className="order-first lg:hidden">
      {text && <p className="mb-0 line-clamp-4 whitespace-pre-line text-fg-primary">{text}</p>}
      {by &&
        (by.profileHref && owner?.username ? (
          <Link
            href={by.profileHref}
            className="mt-1 flex min-h-11 items-center gap-2 text-sm text-fg-secondary"
          >
            {who}
          </Link>
        ) : (
          <p className="mb-0 mt-1 flex min-h-11 items-center gap-2 text-sm text-fg-secondary">
            {who}
          </p>
        ))}
    </div>
  );
}
