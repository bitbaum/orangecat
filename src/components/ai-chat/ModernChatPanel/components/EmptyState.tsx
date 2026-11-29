import { isMintedHandle } from '@/config/usernames';
import { BrandMarkIcon } from '@/components/shell/BrandMarkIcon';
/**
 * The Cat's turn, before the first message — the words over chatkit's
 * starters (ChatApp `startersTitle`). In reading order:
 *
 *   greeting  — the person's name, so it is plainly THEIR Cat
 *   date      — the weekday, the date and the time, as the person reads them
 *   today     — what needs them, each line the link that acts on it, and
 *               their day in Loki (TodayLines)
 *   opener    — when nothing needs them today: the one thing the Cat noticed,
 *               in its own voice, with a quiet "Not now"; its replies are the
 *               first starters under it
 *   links     — a suggestion that only opens a page is a link, not a message
 *
 * The starters themselves (the opener's replies, then three things this
 * person might ask) are chatkit's buttons, so a tap sends exactly as typing
 * does. What to say is decided server-side (services/cat/prompt-suggestions);
 * this file only lays it out.
 */

import { useEffect, useState } from 'react';
import Link from '@/components/ui/Link';
import { X } from 'lucide-react';
import { CAT_AGENT, CAT_HUB_COPY } from '@/config/cat-hub';
import { ROUTES } from '@/config/routes';
import { getCreateSuggestionHref } from '@/config/cat-create-suggestions';
import { PAGE_STARTERS_MAX } from '@/config/cat-page-context';
import { useAuth } from '@/hooks/useAuth';
import { useDisplayDate } from '@/hooks/useDisplayDate';
import { dayPartFor, type CatOpener, type CatToday } from '@/config/cat-prompts';
import { TodayLines } from './TodayLines';

/** Local time of day — the only honest thing a greeting can know without asking. */
export function greetingFor(date: Date, name?: string | null): string {
  const part = dayPartFor(date.getHours());
  const first = name?.trim().split(/\s+/)[0];
  // A minted handle (`user_2fc1…`) is not a name: "Good evening" alone reads
  // better than greeting someone by their database id (seen live 2026-11-01).
  return first && !isMintedHandle(first) ? `Good ${part}, ${first}` : `Good ${part}`;
}

/** "Thursday 12 November · 06:05" — what today is, in the reader's own date order. */
export function dateLine(date: Date, locale: string): string {
  const day = date.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
  const time = date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  return `${day} · ${time}`;
}

/**
 * The suggestions that SAY something, for chatkit's starter buttons. What
 * the page suggests leads (the panel was opened ON that page), then the
 * opener's replies, then the person's own.
 */
export function catStarters(
  opener: CatOpener | null,
  chips: readonly string[],
  pageStarters: readonly string[] = []
): string[] {
  const page = pageStarters.slice(0, PAGE_STARTERS_MAX);
  // Under a page's own three, two of the person's are enough: five buttons
  // fit above the composer on a phone, eight do not.
  const own = page.length > 0 ? chips.slice(0, 2) : chips;
  const all = [...page, ...(opener?.replies ?? []), ...own];
  const seen = new Set<string>();
  return all.filter(s => {
    const key = s.toLowerCase();
    if (seen.has(key) || getCreateSuggestionHref(s)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

interface EmptyStateProps {
  today: CatToday | null;
  opener: CatOpener | null;
  chips: readonly string[];
  isLoadingSuggestions: boolean;
  onDismissOpener: (key: string) => void;
  isNewUser?: boolean;
}

export function EmptyState({
  today,
  opener,
  chips,
  isLoadingSuggestions,
  onDismissOpener,
  isNewUser,
}: EmptyStateProps) {
  const { profile } = useAuth();
  const { locale } = useDisplayDate();
  // The clock is the reader's, not the server's: rendered on the server it is
  // UTC, so "Good morning" at 12:30 in Zürich hydrated as a mismatch and the
  // date line would carry the server's time. Read once mounted, in lines that
  // already hold their height.
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);
  const title = isNewUser
    ? CAT_HUB_COPY.greetingNewUser
    : now
      ? greetingFor(now, profile?.name || profile?.username)
      : '\u00a0';
  const links = [...(opener?.replies ?? []), ...chips].flatMap(s => {
    const href = getCreateSuggestionHref(s);
    return href ? [{ label: s, href }] : [];
  });

  return (
    <div className="oc-chat-home">
      <div className="flex flex-col gap-1 text-center">
        <h2 className="text-2xl font-semibold tracking-tight text-fg-primary sm:text-3xl">
          {title}
        </h2>
        <p className="mb-0 min-h-5 text-sm text-fg-tertiary">
          {now ? dateLine(now, locale) : '\u00a0'}
        </p>
      </div>

      {/* A new person: what kind of message this takes, and — because the
          logo no longer opens it — the one way to the "who are you" form. */}
      {isNewUser && (
        <div className="flex flex-col items-center gap-1 text-center">
          <p className="mb-0 text-sm text-fg-secondary">{CAT_HUB_COPY.newUserHint}</p>
          <Link
            href={ROUTES.ONBOARDING.INTELLIGENT}
            className="inline-flex min-h-11 items-center text-sm font-medium text-fg-primary underline underline-offset-4"
          >
            {CAT_HUB_COPY.newUserIntroduce}
          </Link>
        </div>
      )}

      {isLoadingSuggestions ? (
        <div className="oc-chat-opener" aria-hidden="true">
          {/* The Cat is thinking: its rings turn while the opener loads. */}
          <span className="oc-chat-opener-mark">
            <BrandMarkIcon size={16} animated />
          </span>
          <div className="flex-1 space-y-2 py-1">
            <div className="h-3.5 w-4/5 animate-pulse rounded bg-surface-raised" />
            <div className="h-3.5 w-2/5 animate-pulse rounded bg-surface-raised" />
          </div>
        </div>
      ) : (
        <>
          {today && <TodayLines today={today} />}
          {opener && (
            <div className="oc-chat-opener" aria-live="polite">
              <span className="oc-chat-opener-mark" aria-hidden="true">
                <BrandMarkIcon size={16} />
              </span>
              <p className="mb-0 min-w-0 flex-1 text-sm leading-relaxed text-fg-primary">
                <span className="sr-only">{CAT_AGENT.name}: </span>
                {opener.say}
              </p>
              <button
                type="button"
                onClick={() => onDismissOpener(opener.key)}
                className="-mr-1 -mt-1 flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-md text-fg-tertiary transition-colors hover:bg-surface-raised hover:text-fg-primary"
                aria-label="Not now"
                title="Not now"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
        </>
      )}

      {links.length > 0 && (
        <nav aria-label="Open a page" className="flex flex-col gap-2">
          {links.map(link => (
            <Link key={link.href} href={link.href} className="ck-starter">
              {link.label}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
