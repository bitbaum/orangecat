'use client';

/**
 * MemberActionsMenu — admin/founder actions for one group member row.
 * Includes role toggle, founder ownership transfer (founder-only, confirmed),
 * and member removal.
 */

import { useState } from 'react';
import { Crown, MoreVertical, Shield, ShieldOff, UserMinus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { API_ROUTES } from '@/config/api-routes';
import { STATUS } from '@/config/database-constants';
import { apiErrorMessage } from '@/lib/api/errorMessage';
import type { GroupRole } from '@/types/group';

interface MemberActionsMenuProps {
  groupSlug: string;
  memberUserId: string;
  memberName: string;
  memberRole: GroupRole;
  isCurrentUserFounder: boolean;
  disabled: boolean;
  onRoleChange: (userId: string, role: GroupRole) => void;
  onRemove: (userId: string) => void;
  onTransferred: () => void;
}

export function MemberActionsMenu({
  groupSlug,
  memberUserId,
  memberName,
  memberRole,
  isCurrentUserFounder,
  disabled,
  onRoleChange,
  onRemove,
  onTransferred,
}: MemberActionsMenuProps) {
  const [confirmTransfer, setConfirmTransfer] = useState(false);
  const [transferring, setTransferring] = useState(false);

  const handleTransferFounder = async () => {
    setTransferring(true);
    try {
      const res = await fetch(API_ROUTES.GROUPS.TRANSFER_FOUNDER(groupSlug), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ new_founder_id: memberUserId }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(apiErrorMessage(body, 'Could not transfer founder ownership'));
        return;
      }
      toast.success(`${memberName} is now the founder`);
      setConfirmTransfer(false);
      onTransferred();
    } catch {
      toast.error('Could not reach OrangeCat. Check your connection and try again.');
    } finally {
      setTransferring(false);
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0 pointer-coarse:h-11 pointer-coarse:w-11"
            disabled={disabled || transferring}
            aria-label={`Manage ${memberName}`}
          >
            <MoreVertical className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {memberRole === STATUS.GROUP_MEMBERS.ADMIN ? (
            <DropdownMenuItem
              onClick={() => onRoleChange(memberUserId, STATUS.GROUP_MEMBERS.MEMBER)}
            >
              <ShieldOff className="mr-2 h-4 w-4" />
              Make member
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              onClick={() => onRoleChange(memberUserId, STATUS.GROUP_MEMBERS.ADMIN)}
            >
              <Shield className="mr-2 h-4 w-4" />
              Make admin
            </DropdownMenuItem>
          )}
          {isCurrentUserFounder && (
            <DropdownMenuItem onClick={() => setConfirmTransfer(true)}>
              <Crown className="mr-2 h-4 w-4" />
              Transfer founder
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => onRemove(memberUserId)}
            className="text-status-negative focus:text-status-negative"
          >
            <UserMinus className="mr-2 h-4 w-4" />
            Remove from group
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmDialog
        isOpen={confirmTransfer}
        onClose={() => setConfirmTransfer(false)}
        onConfirm={handleTransferFounder}
        title={`Make ${memberName} the founder?`}
        description={`You will become an admin of this group, and ${memberName} will gain founder controls (including deleting the group). You will then be able to leave the group if you choose.`}
        confirmLabel={transferring ? 'Transferring…' : 'Transfer founder'}
      />
    </>
  );
}
