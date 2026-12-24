'use client';

/**
 * Publish, from the page the owner is looking at.
 *
 * The owner bar said "Publish it to go live" and offered only Edit, so a host
 * previewing their draft event had to find the form, find the status, and
 * save — while the link they meant to send took nobody's ticket. One tap now.
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Rocket } from 'lucide-react';
import Button from '@/components/ui/Button';
import { publishEntity } from '@/lib/entities/send-status';
import type { EntityType } from '@/config/entity-registry';

export function PublishNowButton({
  entityType,
  entityId,
  open = false,
}: {
  entityType: EntityType;
  entityId: string;
  /** For something finished but private: let other people see it. */
  open?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const openLabel =
    entityType === 'wishlist' ? 'Let anyone with the link see it' : 'Let other people see it';

  const publish = async () => {
    setBusy(true);
    setError(null);
    try {
      await publishEntity(entityType, entityId, { open });
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'It was not published. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button size="sm" className="gap-1.5" onClick={publish} disabled={busy}>
        <Rocket className="h-3.5 w-3.5" />
        {busy ? 'One moment…' : open ? openLabel : 'Publish'}
      </Button>
      {error && (
        <span role="alert" className="w-full text-sm text-status-negative">
          {error}
        </span>
      )}
    </>
  );
}
