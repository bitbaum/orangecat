'use client';

import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { Group, GroupMember } from '@/types/group';
import type { User } from '@supabase/supabase-js';
import type { GroupLabel } from '@/config/group-labels';
import { GROUP_LABELS } from '@/config/group-labels';
import { groupIsOpenToJoin } from '@/services/groups/utils/joining';
import { GroupMembers } from './GroupMembers';
import { GroupWallets } from './GroupWallets';
import { ProposalsList } from './proposals/ProposalsList';
import { EventsList } from './events/EventsList';
import { GroupActivityFeed } from './GroupActivityFeed';
import { GroupAiPoolCard } from './GroupAiPoolCard';
import { SavingsTab } from '@/components/savings/SavingsTab';

interface GroupDetailTabsProps {
  /** Anchor for the tab strip (GroupDetail scrolls to it). */
  id?: string;
  group: Group;
  members: GroupMember[];
  /** null: this viewer cannot read the group's wallets (members only). */
  wallets: unknown[] | null;
  /** Founder or admin: the only roles allowed to add a wallet. */
  canManageWallets: boolean;
  activeTab: string;
  onTabChange: (tab: string) => void;
  hasGovernanceFeatures: boolean;
  isOwner: boolean;
  /** From the viewer's own membership row; `members` is one page of them. */
  isMember: boolean;
  user: User | null;
  canCreateProposal: boolean;
  onUpdate: () => void;
  labelConfig: (typeof GROUP_LABELS)[GroupLabel] | null;
}

export function GroupDetailTabs({
  id,
  group,
  members,
  wallets,
  canManageWallets,
  activeTab,
  onTabChange,
  hasGovernanceFeatures,
  isOwner,
  isMember,
  user,
  canCreateProposal,
  onUpdate,
  labelConfig,
}: GroupDetailTabsProps) {
  return (
    <Tabs id={id} value={activeTab} onValueChange={onTabChange} className="space-y-6 scroll-mt-24">
      {/* Six tabs do not fit a 320px phone: scroll the strip, never the page. */}
      <TabsList className="max-w-full justify-start overflow-x-auto">
        <TabsTrigger value="overview">Overview</TabsTrigger>
        <TabsTrigger value="members">Members ({members.length})</TabsTrigger>
        <TabsTrigger value="wallets">
          {wallets ? `Wallets (${wallets.length})` : 'Wallets'}
        </TabsTrigger>
        {isMember && <TabsTrigger value="savings">Savings</TabsTrigger>}
        <TabsTrigger value="events">Events</TabsTrigger>
        {hasGovernanceFeatures && <TabsTrigger value="proposals">Proposals</TabsTrigger>}
        <TabsTrigger value="activity">Activity</TabsTrigger>
      </TabsList>

      <TabsContent value="overview" className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>About</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-fg-primary whitespace-pre-wrap">
              {group.description || 'No description provided.'}
            </p>
          </CardContent>
        </Card>

        {isMember && (
          <GroupAiPoolCard
            groupSlug={group.slug}
            canManage={
              isOwner ||
              members.some(m => m.user_id === user?.id && ['founder', 'admin'].includes(m.role))
            }
          />
        )}

        {/* Advice to the owner about what to set up; a visitor has no use for it. */}
        {isOwner && labelConfig?.suggestedFeatures && labelConfig.suggestedFeatures.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Suggested Features</CardTitle>
              <CardDescription>
                Features commonly used by {labelConfig.name.toLowerCase()} groups
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-2">
                {labelConfig.suggestedFeatures.map(feature => (
                  <Badge key={feature} variant="outline">
                    {feature.replace('_', ' ')}
                  </Badge>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
      </TabsContent>

      <TabsContent value="members">
        <GroupMembers
          groupId={group.id}
          groupSlug={group.slug}
          members={members}
          openToJoin={groupIsOpenToJoin(group)}
          onUpdate={onUpdate}
        />
      </TabsContent>

      <TabsContent value="wallets">
        <GroupWallets
          groupId={group.id}
          groupSlug={group.slug}
          wallets={wallets}
          canManage={canManageWallets}
          onUpdate={onUpdate}
        />
      </TabsContent>

      {isMember && (
        <TabsContent value="savings">
          <SavingsTab groupSlug={group.slug} />
        </TabsContent>
      )}

      <TabsContent value="events">
        <EventsList
          groupId={group.id}
          groupSlug={group.slug}
          canCreateEvent={
            isOwner ||
            members.some(m => m.user_id === user?.id && ['founder', 'admin'].includes(m.role))
          }
        />
      </TabsContent>

      {hasGovernanceFeatures && (
        <TabsContent value="proposals">
          <ProposalsList
            groupId={group.id}
            groupSlug={group.slug}
            canCreateProposal={canCreateProposal}
          />
        </TabsContent>
      )}

      <TabsContent value="activity">
        <GroupActivityFeed groupSlug={group.slug} />
      </TabsContent>
    </Tabs>
  );
}
