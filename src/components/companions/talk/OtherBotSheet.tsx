/**
 * Somebody else's bot, in short: who it is, its profile, memory and library,
 * the model, and your chats with it; for a bot shared with you, the way to
 * take it off your list. Your own bot has a page instead (BotPage).
 */

import { API_ROUTES } from '@/config/api-routes';
import { COMPANION_COPY } from '@/config/companions';
import { ROUTES } from '@/config/routes';
import type { CompanionRow } from '@/services/companions/talk-home';
import type { BotPageThread } from './BotPage';
import { Face } from './CompanionFace';
import { ModelRow } from './ModelRow';
import { DetailRow, TalkDetailsSheet } from './TalkDetailsSheet';
import { whenLabel } from './format';

export function OtherBotSheet({
  open,
  onClose,
  id,
  name,
  row,
  threads,
  activeThreadId,
  onThread,
}: {
  open: boolean;
  onClose: () => void;
  id: string;
  name: string;
  row: CompanionRow | null;
  threads: readonly BotPageThread[];
  activeThreadId: string | null;
  /** Open one of the chats, or with null a new one. */
  onThread: (threadId: string | null) => void;
}) {
  const copy = COMPANION_COPY.talk;
  return (
    <TalkDetailsSheet
      open={open}
      onClose={onClose}
      title={name}
      face={<Face name={name} avatarUrl={row?.avatarUrl} size={96} />}
      lines={[row?.description, COMPANION_COPY.disclosure(name)]}
    >
      <div className="flex flex-col">
        <DetailRow href={ROUTES.AI_ASSISTANTS.VIEW(id)}>{copy.companion.profile}</DetailRow>
        <DetailRow href={`${ROUTES.AI_ASSISTANTS.VIEW(id)}/memory`}>
          {copy.companion.memory(name)}
        </DetailRow>
        <DetailRow href={`${ROUTES.AI_ASSISTANTS.VIEW(id)}/library`}>
          {COMPANION_COPY.library.row}
        </DetailRow>
        <ModelRow assistantId={id} />
        <DetailRow onClick={() => onThread(null)}>{COMPANION_COPY.room.newConversation}</DetailRow>
        {threads.length > 0 && (
          <p className="mb-0 mt-3 px-4 text-xs uppercase tracking-wide text-fg-tertiary">
            {COMPANION_COPY.room.pastConversations}
          </p>
        )}
        {threads.map(t => (
          <DetailRow key={t.id} onClick={() => onThread(t.id)}>
            <span className={t.id === activeThreadId ? 'text-fg-primary' : 'text-fg-secondary'}>
              {whenLabel(t.last_message_at)}
              {t.title ? ` · ${t.title}` : ''}
            </span>
          </DetailRow>
        ))}
        {row?.shared && (
          <DetailRow
            danger
            onClick={() => {
              if (!window.confirm(copy.share.leaveConfirm(name))) {
                return;
              }
              // The list is read again from the start: the bot is no longer on it.
              void fetch(API_ROUTES.AI_ASSISTANTS.SHARE(id), { method: 'DELETE' }).then(res => {
                if (res.ok) {
                  window.location.assign(ROUTES.AI_ASSISTANTS.TALK);
                }
              });
            }}
          >
            {copy.share.leave}
          </DetailRow>
        )}
      </div>
    </TalkDetailsSheet>
  );
}
