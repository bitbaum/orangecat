'use client';

import { useState, type FormEvent } from 'react';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { API_ROUTES } from '@/config/api-routes';
import { handleFromName, isMintedHandle, USERNAME_MAX_LENGTH } from '@/config/usernames';
import { ROUTES } from '@/config/routes';
import { apiErrorMessage } from '@/lib/api/errorMessage';
import { useAuthStore } from '@/stores/auth';
import { isPlaceholderName } from './DashboardHeader';

/** The profile column's own limit (profileSchema `name`). */
const NAME_MAX_LENGTH = 100;

/**
 * Whether others would see a placeholder where this person's name should be:
 * no name, the signup trigger's "User", or a name that is itself a generated
 * handle (the save path copies the username into an empty name). Pure.
 */
export function needsRealName(name?: string | null, username?: string | null): boolean {
  return isPlaceholderName(name, username) || isMintedHandle(name?.trim());
}

/** The handle a first name-save gives: from the name when the current one is minted. */
export function newHandle(name: string, username: string): string {
  return isMintedHandle(username) ? (handleFromName(name) ?? username) : username;
}

interface DashboardNameCardProps {
  profile: { name?: string | null; username?: string | null } | null;
}

/**
 * One field at the top of Home for an account that still shows as
 * `user_<hex>` (journey review 2026-12-07, N3): the name is asked in the first
 * minute, not on a profile form three taps away.
 *
 * The same answer names their link. A minted `user_<hex>` handle is replaced
 * by one made from the name ("Lena Müller" → `lenamuller`), shown under the
 * field before it is saved: the link is what they send to the people who pay
 * them, and nobody trusts or remembers `/pay/user_7ff4d94e4a11`. A handle the
 * person chose is never touched. If the name's handle is taken, the tail of
 * the minted one is added, so the save still goes through in one tap.
 */
export function DashboardNameCard({ profile }: DashboardNameCardProps) {
  const fetchProfile = useAuthStore(state => state.fetchProfile);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The profile API needs the current username alongside any change.
  if (!profile?.username || !needsRealName(profile.name, profile.username)) {
    return null;
  }
  const username = profile.username;
  const preview = newHandle(name.trim(), username);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Type the name people should see.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const save = (handle: string) =>
        fetch(API_ROUTES.PROFILE, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: handle, name: trimmed }),
        });
      const wanted = newHandle(trimmed, username);
      let res = await save(wanted);
      if (!res.ok && wanted !== username) {
        // Taken, most likely: the same name with the minted tail is free.
        const tail = username.slice(-4);
        res = await save(`${wanted.slice(0, USERNAME_MAX_LENGTH - tail.length)}${tail}`);
      }
      if (!res.ok && wanted !== username) {
        // The name must not be lost over its handle.
        res = await save(username);
      }
      if (!res.ok) {
        const body: unknown = await res.json().catch(() => null);
        throw new Error(apiErrorMessage(body, 'Could not save your name. Try again.'));
      }
      // The card hides itself once the refreshed profile carries the name.
      await fetchProfile();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your name. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={onSubmit}
      aria-labelledby="dashboard-name-card-title"
      className="rounded-md border border-subtle bg-surface-raised/30 p-4 sm:p-5"
    >
      <h2
        id="dashboard-name-card-title"
        className="text-base sm:text-lg font-semibold text-fg-primary"
      >
        What should people call you?
      </h2>
      <p className="mb-3 mt-1 text-sm text-fg-secondary">
        Right now others see <span className="font-mono">{username}</span>.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <div className="min-w-0 flex-1">
          <Input
            aria-label="Your name"
            name="name"
            autoComplete="name"
            placeholder="Your name"
            maxLength={NAME_MAX_LENGTH}
            value={name}
            onChange={event => setName(event.target.value)}
            error={error ?? undefined}
          />
        </div>
        <Button type="submit" isLoading={saving} className="min-h-11 shrink-0">
          Save name
        </Button>
      </div>
      {preview !== username && (
        <p className="mb-0 mt-2 text-sm text-fg-secondary" aria-live="polite">
          Your link becomes{' '}
          <span className="font-mono text-fg-primary">orangecat.ch{ROUTES.PAY(preview)}</span>
        </p>
      )}
    </form>
  );
}
