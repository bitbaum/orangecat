'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '@/hooks/useAuth';
import groupsService from '@/services/groups';
import { getUserRole } from '@/services/groups/utils/helpers';
import { canSeeGroupContent } from '@/services/groups/utils/visibility';
import type { Group, GroupMember } from '@/types/group';
import { GROUP_LABELS, type GroupLabel } from '@/config/group-labels';
import { GOVERNANCE_PRESETS, type GovernancePreset } from '@/config/governance-presets';
import { Users } from 'lucide-react';
import { toast } from 'sonner';
import { logger } from '@/utils/logger';

/** A failed check means "no", logged, never a failed page. */
async function canCreateProposalsIn(groupId: string, userId: string): Promise<boolean> {
  try {
    const { checkGroupPermission } = await import('@/services/groups/permissions');
    return await checkGroupPermission(groupId, userId, 'canCreateProposals');
  } catch (err) {
    logger.error('Failed to check permissions:', err);
    return false;
  }
}

export function useGroupDetail(groupSlug: string) {
  const { user, hydrated } = useAuth();
  const [group, setGroup] = useState<Group | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [wallets, setWallets] = useState<unknown[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('overview');
  const [canCreateProposal, setCanCreateProposal] = useState(false);
  const [canSeeContent, setCanSeeContent] = useState(false);
  // The viewer's own role, read from their own membership row. Never inferred
  // from `members`: that list is one page (the 20 newest), so a founder or
  // admin of a larger group would drop out of it.
  const [viewerRole, setViewerRole] = useState<'founder' | 'admin' | 'member' | null>(null);
  // Each load gets a number; only the newest may write. A load started before
  // auth knew the user would otherwise land after the real one and hide a
  // members-only group from its own member.
  const latestLoad = useRef(0);

  const loadGroupData = useCallback(async () => {
    // Who the viewer is decides what is shown, so nothing is decided before
    // auth has hydrated.
    if (!hydrated) {
      return;
    }
    const load = ++latestLoad.current;
    const superseded = () => load !== latestLoad.current;
    try {
      setLoading(true);
      setError(null);

      const groupResult = await groupsService.getGroup(groupSlug, true);
      if (superseded()) {
        return;
      }
      if (!groupResult.success || !groupResult.group) {
        setError('Group not found');
        return;
      }

      setGroup(groupResult.group);

      // A members-only or private group shows an outsider its name and label
      // and nothing else, so nothing else is asked for.
      const role = user
        ? user.id === groupResult.group.created_by
          ? 'founder'
          : await getUserRole(groupResult.group.id, user.id)
        : null;
      if (superseded()) {
        return;
      }
      setViewerRole(role);
      const isMember = role !== null;
      const contentVisible = canSeeGroupContent(groupResult.group, isMember);
      setCanSeeContent(contentVisible);
      if (!contentVisible) {
        setMembers([]);
        setWallets([]);
        setCanCreateProposal(false);
        return;
      }

      // Members, wallets and the proposal permission do not depend on each
      // other, so they are asked for at once. One after another they were ~12
      // browser round trips and the page sat blank for ~2 s on 2026-11-21.
      const [membersResult, walletsResult, canCreate] = await Promise.all([
        groupsService.getGroupMembers(groupResult.group.id),
        groupsService.getGroupWallets(groupResult.group.id),
        user ? canCreateProposalsIn(groupResult.group.id, user.id) : Promise.resolve(false),
      ]);
      if (superseded()) {
        return;
      }
      if (membersResult.success) {
        setMembers((membersResult.members || []) as unknown as GroupMember[]);
      }
      if (walletsResult.success) {
        setWallets(walletsResult.wallets || []);
      }
      setCanCreateProposal(canCreate);
    } catch (err) {
      if (superseded()) {
        return;
      }
      logger.error('Failed to load group data:', err);
      setError('Failed to load group data');
      toast.error('Failed to load group data');
    } finally {
      if (!superseded()) {
        setLoading(false);
      }
    }
  }, [groupSlug, user, hydrated]);

  useEffect(() => {
    loadGroupData();
  }, [groupSlug, loadGroupData]);

  // A notice about a savings circle opens on it.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('tab') === 'savings') {
      setActiveTab('savings');
    }
  }, []);

  const labelConfig = group ? GROUP_LABELS[group.label as GroupLabel] : null;
  const governanceConfig = group
    ? GOVERNANCE_PRESETS[group.governance_preset as GovernancePreset]
    : null;
  const LabelIcon = labelConfig?.icon || Users;
  const isOwner = user?.id === group?.created_by;
  const hasGovernanceFeatures = governanceConfig?.votingThreshold !== null;

  return {
    user,
    group,
    members,
    wallets,
    loading,
    error,
    activeTab,
    setActiveTab,
    canCreateProposal,
    canSeeContent,
    viewerRole,
    loadGroupData,
    labelConfig,
    governanceConfig,
    LabelIcon,
    isOwner,
    hasGovernanceFeatures,
  };
}
