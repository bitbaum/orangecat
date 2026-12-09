'use client';

/**
 * GroupAiPoolCard — Google One-style shared AI pool for a family or group.
 *
 * Founders/admins can opt in to share their own stored BYOK AI keys with
 * members of the group (capped per member per day). Every member keeps
 * completely separate private chats, memories and wallets.
 */

import { useCallback, useEffect, useState } from 'react';
import { Loader2, Sparkles, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import Link from '@/components/ui/Link';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { API_ROUTES } from '@/config/api-routes';
import { ROUTES } from '@/config/routes';
import { apiErrorMessage } from '@/lib/api/errorMessage';

interface PoolStatus {
  enabled: boolean;
  dailyLimitPerMember: number;
  sponsorName: string | null;
  sponsorIsYou: boolean;
  sponsorHasKey: boolean;
  viewerHasOwnKey: boolean;
  usedToday: number;
}

interface GroupAiPoolCardProps {
  groupSlug: string;
  canManage: boolean;
}

export function GroupAiPoolCard({ groupSlug, canManage }: GroupAiPoolCardProps) {
  const [status, setStatus] = useState<PoolStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dailyLimit, setDailyLimit] = useState('30');

  const load = useCallback(async () => {
    try {
      const res = await fetch(API_ROUTES.GROUPS.AI_POOL(groupSlug));
      if (!res || !res.ok) {
        setStatus(null);
        return;
      }
      const body = await res.json().catch(() => null);
      const data = body?.data as PoolStatus | undefined;
      if (data) {
        setStatus(data);
        setDailyLimit(String(data.dailyLimitPerMember));
      }
    } catch {
      setStatus(null);
    } finally {
      setLoading(false);
    }
  }, [groupSlug]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (enabled: boolean) => {
    const parsedLimit = Math.max(1, Math.min(500, parseInt(dailyLimit, 10) || 30));
    setSaving(true);
    try {
      const res = await fetch(API_ROUTES.GROUPS.AI_POOL(groupSlug), {
        method: enabled ? 'PUT' : 'DELETE',
        headers: enabled ? { 'Content-Type': 'application/json' } : undefined,
        body: enabled
          ? JSON.stringify({ enabled: true, daily_limit_per_member: parsedLimit })
          : undefined,
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(apiErrorMessage(body, 'Could not update shared AI pool'));
        return;
      }
      toast.success(enabled ? 'Shared AI pool saved' : 'Shared AI pool turned off');
      await load();
    } catch {
      toast.error('Could not reach OrangeCat. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !status) {
    return null;
  }

  // Non-admins only see this card when a shared pool is actually active.
  if (!canManage && !status.enabled) {
    return null;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Sparkles className="h-4 w-4 text-fg-secondary" aria-hidden="true" />
          Shared AI pool
        </CardTitle>
        <CardDescription>
          Share one AI key across the group while everyone keeps private chats, memories and
          wallets.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {status.enabled ? (
          <div className="flex items-start gap-2.5 rounded-md border border-default bg-surface-raised/40 p-3">
            <ShieldCheck
              className="mt-0.5 h-4 w-4 shrink-0 text-status-positive"
              aria-hidden="true"
            />
            <div className="min-w-0 text-sm">
              <p className="mb-0 font-medium text-fg-primary">
                Active · sponsored by {status.sponsorIsYou ? 'you' : status.sponsorName}
              </p>
              <p className="mb-0 mt-0.5 text-xs text-fg-secondary">
                Up to {status.dailyLimitPerMember} Cat messages per member per day
                {!status.sponsorIsYou
                  ? ` · ${status.usedToday} of ${status.dailyLimitPerMember} used today.`
                  : '.'}{' '}
                Chats and Cat memory stay strictly private to each account.
              </p>
              {!status.sponsorHasKey && (
                <p className="mb-0 mt-1.5 text-xs text-status-warning">
                  The sponsor currently has no valid AI key saved in{' '}
                  <Link href={ROUTES.SETTINGS_AI} className="underline">
                    Settings → AI
                  </Link>
                  .
                </p>
              )}
            </div>
          </div>
        ) : (
          <p className="mb-0 text-sm text-fg-secondary">
            Turn this on to let members of this group use your BYOK AI key when they have none of
            their own.
          </p>
        )}

        {canManage && (
          <div className="space-y-3 border-t border-subtle pt-3">
            {!status.viewerHasOwnKey && !status.enabled && (
              <p className="mb-0 text-xs text-fg-secondary">
                You need at least one saved key in{' '}
                <Link href={ROUTES.SETTINGS_AI} className="font-medium text-fg-primary underline">
                  Settings → AI
                </Link>{' '}
                before sponsoring this group.
              </p>
            )}
            <div className="flex flex-wrap items-end gap-3">
              <label className="block text-xs font-medium text-fg-secondary">
                Daily messages per member
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={dailyLimit}
                  onChange={e => setDailyLimit(e.target.value)}
                  disabled={saving}
                  className="mt-1 block min-h-11 w-28 rounded-md border border-default bg-surface-base px-3 text-sm text-fg-primary"
                />
              </label>
              <Button
                type="button"
                variant={status.enabled ? 'outline' : 'primary'}
                onClick={() => void handleSave(true)}
                disabled={saving || (!status.viewerHasOwnKey && !status.enabled)}
              >
                {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                {status.enabled ? 'Update cap' : 'Share my AI key'}
              </Button>
              {status.enabled && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => void handleSave(false)}
                  disabled={saving}
                  className="text-fg-secondary hover:text-status-negative"
                >
                  Turn off
                </Button>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
