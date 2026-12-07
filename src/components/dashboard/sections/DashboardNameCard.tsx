'use client';

import { useState, type FormEvent } from 'react';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { API_ROUTES } from '@/config/api-routes';
import { isMintedHandle } from '@/config/usernames';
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

interface DashboardNameCardProps {
  profile: { name?: string | null; username?: string | null } | null;
}

/**
 * One field at the top of Home for an account that still shows as
 * `user_<hex>` (journey review 2026-12-07, N3): the name is asked in the first
 * minute, not on a profile form three taps away. The username is left as it
 * is; only the display name is saved, through the profile API.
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
      const res = await fetch(API_ROUTES.PROFILE, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, name: trimmed }),
      });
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
    </form>
  );
}
