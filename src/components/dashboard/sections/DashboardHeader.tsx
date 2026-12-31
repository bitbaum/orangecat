'use client';

import { NEEDS_YOU_COPY } from '@/config/needs-you';
import { isMintedHandle } from '@/config/usernames';

// Usernames are stored lowercase; display names from `profile.name` may already
// be properly cased. Capitalize the first character so the greeting reads
// "Welcome back, Mao" rather than "Welcome back, mao".
function capitalizeName(name: string): string {
  if (!name) {
    return name;
  }
  return name.charAt(0).toUpperCase() + name.slice(1);
}

// Anonymous Supabase signups land in profiles with name='User' and
// username='user_<8chars>' (the handle_new_user trigger's last-resort
// fallback when there's no email and no OAuth metadata). Treating those
// as a real name produces "Welcome back, User" — impersonal and a tell
// that the platform doesn't actually know who you are. Detect the
// placeholder pattern and skip the comma+name instead.
export function isPlaceholderName(name?: string | null, username?: string | null): boolean {
  if (name?.trim() && name !== 'User') {
    return false;
  }
  if (name === 'User') {
    return true;
  }
  if (isMintedHandle(username)) {
    return true;
  }
  return false;
}

/** What the door does, for an account that has nothing yet to be waiting on. */
export const DASHBOARD_DOOR_LINE =
  'Say what you want to do. Your Cat drafts it and asks before anything goes out.';

/**
 * The one line under the greeting: how many things wait for the person. The
 * number is the "Needs you" list's own (a payment to confirm, a buyer, an
 * order, the Cat's questions, a draft), so the line and the list below never
 * disagree. The Cat's suggestions stand in the same list, so the line names
 * them too, as what they are: the rows shown are the two numbers added.
 * Nothing waiting is an empty line here: the list says so itself, once, and
 * the suggestions under it are marked as such. Before the list has answered
 * the line is empty too, not a guess. An account that owns nothing gets the
 * sentence that explains the door instead.
 */
export function dashboardStatusLine(
  waiting: number | undefined,
  ownsNothing = false,
  suggestions = 0
): string {
  if (waiting !== undefined && waiting > 0) {
    return NEEDS_YOU_COPY.headline(waiting, suggestions);
  }
  return ownsNothing ? DASHBOARD_DOOR_LINE : '';
}

interface DashboardHeaderProps {
  profile: {
    name?: string | null;
    username?: string | null;
  } | null;
  /** How many things wait for the person; undefined until the list has answered. */
  waiting: number | undefined;
  /** The account has made nothing yet: the line explains the door. */
  ownsNothing?: boolean;
  /** How many of the Cat's suggestions the list shows beside what waits. */
  suggestions?: number;
}

/**
 * The greeting and one line that answers "does anything need me?". No card,
 * no icon tile, no project count: the count said nothing a person could act
 * on, and the box around two lines of text cost a third of a phone screen.
 */
export function DashboardHeader({
  profile,
  waiting,
  ownsNothing = false,
  suggestions = 0,
}: DashboardHeaderProps) {
  const name =
    profile &&
    (profile.name || profile.username) &&
    !isPlaceholderName(profile.name, profile.username)
      ? capitalizeName(profile.name || profile.username || '')
      : null;
  const status = dashboardStatusLine(waiting, ownsNothing, suggestions);
  return (
    <header className="min-w-0">
      <h1 className="font-heading text-2xl font-bold leading-tight tracking-display text-fg-primary sm:text-3xl">
        {/* No name yet means we do not know this person: "back" would be a
            claim about someone who may have arrived ten seconds ago. */}
        {name ? `Welcome back, ${name}` : 'Welcome'}
      </h1>
      {status && <p className="mb-0 mt-1 text-sm text-fg-secondary">{status}</p>}
    </header>
  );
}

export default DashboardHeader;
