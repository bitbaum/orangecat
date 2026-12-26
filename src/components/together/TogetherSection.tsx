'use client';

/**
 * Fund together or not at all, where the project's payment section stands.
 *
 * Open: people say they're in, and there is no way to pay, because "nobody
 * pays unless enough join" has to be true on this page. Reached: the payment
 * section is back, opened at the sum this person promised. Missed or called
 * off: the page is what it was, and those who were in read that they owe nothing.
 */

import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useDisplayDate } from '@/hooks/useDisplayDate';
import { useTogether } from '@/hooks/useTogether';
import type { TogetherPromise, TogetherView } from '@/config/together';
import { formatCurrency } from '@/services/currency';
import { MatchingNote } from '@/components/matching/MatchingNote';
import { SellerRecord } from '@/components/reputation/SellerRecord';
import { JoinTogether } from './JoinTogether';
import { PromiseList } from './PromiseList';
import { StartTogether } from './StartTogether';
import { peopleCount, TogetherProgress } from './TogetherProgress';

export interface TogetherProject {
  id: string;
  goal: number | null;
  currency: string;
  /** Who is paid. */
  payee: string;
  payeeId: string | null;
}

interface TogetherSectionProps {
  view: TogetherView | null;
  project: TogetherProject;
  isOwner: boolean;
  /** The project is public and its owner can be paid: a round can be started. */
  canStart: boolean;
  onShare: () => void;
  /** The project's payment section. */
  children: ReactNode;
}

export function TogetherSection(props: TogetherSectionProps) {
  return (
    <div className="space-y-4">
      <MatchingNote projectId={props.project.id} />
      <Section {...props} />
    </div>
  );
}

function Section(props: TogetherSectionProps) {
  const { view, project, isOwner, canStart, children } = props;
  if (view?.state === 'open') {
    return <OpenRound {...props} view={view} />;
  }
  if (view?.state === 'reached') {
    return (
      <div className="space-y-4">
        <ReachedRound view={view} project={project} isOwner={isOwner} />
        {children}
      </div>
    );
  }
  const ended = view && (isOwner || view.mine);
  return (
    <div className="space-y-4">
      {ended && (
        <Note>
          {view.state === 'stopped'
            ? 'This was called off. '
            : `Not enough people joined in time: ${formatCurrency(view.promised, view.currency)} of ${formatCurrency(view.target, view.currency)}. `}
          {isOwner ? 'Nobody pays.' : 'Nobody pays, and you owe nothing.'}
        </Note>
      )}
      {children}
      {isOwner && canStart && (
        <StartTogether
          projectId={project.id}
          goal={project.goal}
          currency={project.currency}
          again={!!view}
        />
      )}
    </div>
  );
}

const Note = ({ children }: { children: ReactNode }) => (
  <p className="rounded-lg border border-default bg-surface-raised p-4 text-sm text-fg-primary">
    {children}
  </p>
);

function OpenRound({
  view,
  project,
  isOwner,
  onShare,
}: TogetherSectionProps & { view: TogetherView }) {
  const { formatDate } = useDisplayDate();
  const { run, busy } = useTogether(project.id);
  const [asking, setAsking] = useState<'stop' | TogetherPromise | null>(null);
  const removing = asking !== 'stop' ? asking : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Fund this together</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-fg-secondary">
          Nobody pays until enough people are in. If that has not happened by{' '}
          {formatDate(view.closesAt)}, nobody pays at all.
        </p>
        <TogetherProgress view={view} />
        {isOwner ? (
          <>
            <Button className="w-full min-h-11" onClick={onShare}>
              Ask people to join
            </Button>
            <PromiseList
              promises={view.promises ?? []}
              currency={view.currency}
              onRemove={setAsking}
              busy={busy}
            />
            <Button
              variant="ghost"
              className="w-full min-h-11"
              onClick={() => setAsking('stop')}
              disabled={busy}
            >
              Call it off
            </Button>
          </>
        ) : (
          <JoinTogether
            view={view}
            projectId={project.id}
            payee={project.payee}
            onShare={onShare}
          />
        )}
        {!isOwner && project.payeeId && <SellerRecord sellerUserId={project.payeeId} />}
      </CardContent>
      <ConfirmDialog
        isOpen={!!asking}
        onClose={() => setAsking(null)}
        isLoading={busy}
        title={removing ? `Take out ${removing.name}?` : 'Call it off?'}
        description={
          removing
            ? 'Their sum no longer counts, and they cannot join this one again.'
            : 'Everybody who is in is told that nobody pays. This cannot be undone.'
        }
        confirmLabel={removing ? 'Take out' : 'Call it off'}
        onConfirm={async () => {
          await run(removing ? { do: 'leave', promiseId: removing.id } : { do: 'stop' });
          setAsking(null);
        }}
      />
    </Card>
  );
}

function ReachedRound({
  view,
  project,
  isOwner,
}: Pick<TogetherSectionProps, 'project' | 'isOwner'> & { view: TogetherView }) {
  const { run, busy } = useTogether(project.id);
  const people = peopleCount(view.people);
  if (isOwner) {
    const list = view.promises ?? [];
    const paid = list.filter(p => p.state === 'paid').length;
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Enough people are in</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-fg-secondary">
            {people} promised {formatCurrency(view.promised, view.currency)}, and we asked them to
            pay you. {paid} of {list.length} have paid so far.
          </p>
          <PromiseList promises={list} currency={view.currency} busy={busy} />
        </CardContent>
      </Card>
    );
  }
  const { mine } = view;
  if (mine?.state === 'unpaid') {
    return (
      <div className="space-y-2 rounded-lg border border-default bg-surface-raised p-4">
        <p className="font-medium text-fg-primary">It’s happening. {people} are in.</p>
        <p className="text-sm text-fg-secondary">
          Pay your {formatCurrency(mine.amount, view.currency)} below. The amount is filled in.
        </p>
        <Button
          variant="ghost"
          size="sm"
          className="-ml-3 min-h-11"
          onClick={() => void run({ do: 'leave' })}
          disabled={busy}
        >
          I can’t after all
        </Button>
      </div>
    );
  }
  const said =
    mine?.state === 'paid'
      ? `Your ${formatCurrency(mine.amount, view.currency)} arrived. Thank you.`
      : mine?.state === 'reported'
        ? `${project.payee} still has to confirm that your payment arrived.`
        : mine?.state === 'out'
          ? `${project.payee} knows that you can’t after all.`
          : 'You can still add your part.';
  return (
    <Note>
      It’s happening. {people} are in. {said}
    </Note>
  );
}
