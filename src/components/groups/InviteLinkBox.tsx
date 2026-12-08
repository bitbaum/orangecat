'use client';

/**
 * InviteLinkBox — mint and copy a single-use 7-day invite link for a group.
 * Lets founders/admins invite family members or collaborators who do not have
 * an OrangeCat account yet (via WhatsApp, Signal, SMS, or email).
 */

import { useState } from 'react';
import { Check, Copy, Link2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { API_ROUTES } from '@/config/api-routes';
import { apiErrorMessage } from '@/lib/api/errorMessage';
import { logger } from '@/utils/logger';

interface InviteLinkBoxProps {
  groupSlug: string;
}

export function InviteLinkBox({ groupSlug }: InviteLinkBoxProps) {
  const [creating, setCreating] = useState(false);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleCreate = async () => {
    try {
      setCreating(true);
      const res = await fetch(API_ROUTES.GROUPS.INVITATIONS(groupSlug), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'link' }),
      });
      const body = await res.json().catch(() => null);
      const path = body?.data?.invite_path as string | undefined;
      if (res.ok && path) {
        const origin = typeof window !== 'undefined' ? window.location.origin : '';
        const fullUrl = `${origin}${path}`;
        setInviteUrl(fullUrl);
        try {
          await navigator.clipboard.writeText(fullUrl);
          setCopied(true);
          toast.success('Invite link copied', {
            description: 'Send it over WhatsApp, Signal or email. Valid for 7 days.',
          });
          setTimeout(() => setCopied(false), 2500);
        } catch {
          toast.success('Invite link ready to copy');
        }
      } else {
        toast.error(apiErrorMessage(body, 'Could not create invite link'));
      }
    } catch (e) {
      logger.error('Failed to create invite link', e, 'Groups');
      toast.error('Could not reach OrangeCat. Check your connection and try again.');
    } finally {
      setCreating(false);
    }
  };

  const handleCopy = async () => {
    if (!inviteUrl) {
      return;
    }
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      toast.success('Invite link copied');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error('Could not copy automatically — select the link and copy it.');
    }
  };

  return (
    <div className="space-y-2.5 rounded-lg border border-default bg-surface-raised p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="mb-0 text-sm font-medium text-fg-primary">Share an invite link</p>
          <p className="mb-0 text-xs text-fg-secondary">
            Single-use link valid for 7 days. Works for family and friends without an account.
          </p>
        </div>
        {!inviteUrl && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCreate}
            disabled={creating}
            className="shrink-0"
          >
            {creating ? (
              <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
            ) : (
              <Link2 className="mr-1.5 h-4 w-4" />
            )}
            Create link
          </Button>
        )}
      </div>
      {inviteUrl && (
        <div className="flex items-center gap-2">
          <input
            type="text"
            readOnly
            value={inviteUrl}
            aria-label="Shareable invite link"
            onFocus={e => e.currentTarget.select()}
            className="min-h-11 min-w-0 flex-1 rounded-md border border-default bg-surface-base px-2.5 text-xs text-fg-primary"
          />
          <Button type="button" variant="outline" size="sm" onClick={handleCopy}>
            {copied ? (
              <>
                <Check className="mr-1 h-4 w-4" /> Copied
              </>
            ) : (
              <>
                <Copy className="mr-1 h-4 w-4" /> Copy
              </>
            )}
          </Button>
        </div>
      )}
    </div>
  );
}
