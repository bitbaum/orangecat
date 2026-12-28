'use client';

/**
 * A group chat, on the shared chat frame (chatkit's ChatApp) like every
 * other chat here. Every bot line says who said it, the line being written
 * says who is writing, and a member that could not answer shows a failed line
 * in its own name, with "Try again" for whoever has not answered. The sheet
 * lists who is in the chat and lets the person rename it or delete it.
 */

import { useMemo, useRef, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { ChatApp } from '@bitbaum/chatkit/react';
import '@bitbaum/chatkit/styles.css';
import { COMPANION_COPY } from '@/config/companions';
import { useDisplayDate } from '@/hooks/useDisplayDate';
import { CHAT_VOICE } from '@/hooks/useDictation';
import { useListenSpeaker } from '@/hooks/useListenSpeaker';
import { ATTACHMENT_UNSUPPORTED_COPY } from '@/components/ai-chat/ModernChatPanel/attachments';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import type { RoomMember } from '@/services/companions/rooms/types';
import { COMPANION_ATTACH } from './attachments';
import { Face, GroupFaces } from './CompanionFace';
import { RoomFaceRow } from './RoomFaceRow';
import { RoomMembers } from './RoomMembers';
import { DetailRow, TalkDetailsSheet } from './TalkDetailsSheet';
import { fetchRoom, roomConversationStore, roomTransport } from './room-chat';
import type { TalkHomeData } from './types';
import { useRoom } from './useRoom';

export function RoomChat({
  id,
  home,
  onBack,
  onActivity,
  onDeleted,
}: {
  id: string;
  home: TalkHomeData | null;
  onBack: () => void;
  onActivity: () => void;
  onDeleted: () => void;
}) {
  const group = useRoom(id);
  const [details, setDetails] = useState(false);
  const [title, setTitle] = useState<string | null>(null);
  const [writer, setWriter] = useState<RoomMember | null>(null);
  const copy = COMPANION_COPY.talk.room;
  const { locale } = useDisplayDate();
  const speaker = useListenSpeaker();
  const room = group.room;
  const name = room?.title ?? '…';

  // The transport is made once for a group; it reads who is in it now.
  const members = useRef<readonly RoomMember[]>([]);
  members.current = room?.members ?? [];
  const told = useRef(onActivity);
  told.current = onActivity;
  const first = group.first;
  const { store, transport } = useMemo(() => {
    let used = false;
    return {
      // The group as the header loaded it, then fresh from the server.
      store: roomConversationStore(id, () => {
        if (!used) {
          used = true;
          return first;
        }
        return fetchRoom(id).catch(() => null);
      }),
      transport: roomTransport(id, {
        members: () => members.current,
        onWriting: setWriter,
        onRound: () => told.current(),
      }),
    };
  }, [id, first]);

  return (
    <>
      <div
        className="oc-chat-app oc-chat-named oc-chat-one min-h-0 min-w-0 flex-1"
        data-fc-place="hidden"
      >
        <ChatApp
          key={id}
          single
          name={name}
          store={store}
          transport={transport}
          conversationId={id}
          rememberKey={null}
          fill="parent"
          locale={locale}
          placeholder={copy.placeholder(name)}
          startersTitle={
            room ? (
              <p className="mb-0 text-base text-fg-secondary">
                {room.members.map(m => `@${m.name.replace(/\s+/g, '')}`).join(' · ')}
              </p>
            ) : group.error ? (
              <p className="mb-0 text-base text-status-negative">{group.error}</p>
            ) : null
          }
          headerStart={
            <>
              <button
                type="button"
                className="ck-glass lg:!hidden"
                aria-label={COMPANION_COPY.talk.back}
                onClick={onBack}
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                className="ck-glass flex min-w-0 items-center gap-2 pl-1 pr-3"
                onClick={() => setDetails(true)}
                aria-label={`${name} · ${COMPANION_COPY.talk.details}`}
              >
                {room && writer ? (
                  // The one answering wears the header while it writes, its disc turning.
                  <Face name={writer.name} avatarUrl={writer.avatarUrl} size={32} working />
                ) : room ? (
                  <GroupFaces members={room.members} avatarUrl={room.avatarUrl} size={32} />
                ) : (
                  <Face name="?" size={32} />
                )}
                <span className="max-w-[40vw] truncate text-base font-medium lg:max-w-64">
                  {name}
                </span>
              </button>
            </>
          }
          composer={{
            attach: COMPANION_ATTACH,
            attachmentOnlyText: COMPANION_COPY.talk.attach.only,
            voice: CHAT_VOICE,
            labels: { attachNotes: { wrongType: () => ATTACHMENT_UNSUPPORTED_COPY } },
          }}
          thread={{ speaker, share: false, showSpeakers: true }}
        />
      </div>
      <TalkDetailsSheet
        open={details}
        onClose={() => setDetails(false)}
        title={name}
        face={
          room ? <GroupFaces members={room.members} avatarUrl={room.avatarUrl} size={96} /> : null
        }
        lines={[room ? COMPANION_COPY.talk.groupLine(room.members.length) : null]}
      >
        <form
          className="flex gap-2"
          onSubmit={e => {
            e.preventDefault();
            const next = (title ?? name).trim();
            if (next && next !== name) {
              void group.rename(next).then(onActivity);
            }
          }}
        >
          <Input
            value={title ?? name}
            onChange={e => setTitle(e.target.value)}
            aria-label={copy.rename}
            maxLength={100}
          />
          <Button type="submit" variant="outline">
            {copy.rename}
          </Button>
        </form>
        {room && group.error && (
          <p className="mb-0 text-sm text-status-negative" role="status">
            {group.error}
          </p>
        )}
        {room && (
          <RoomMembers
            members={room.members}
            home={home}
            onAdd={member => group.addMember(member).then(onActivity)}
            onRemove={memberId => group.removeMember(memberId).then(onActivity)}
          />
        )}
        <div className="flex flex-col">
          {room && (
            <RoomFaceRow
              // Opened again after a change, it starts from the face now worn.
              key={room.avatarUrl ?? 'members'}
              title={name}
              avatarUrl={room.avatarUrl}
              onSet={face =>
                group.setFace(face).then(ok => {
                  onActivity();
                  return ok;
                })
              }
            />
          )}
          <DetailRow
            danger
            onClick={() => {
              if (window.confirm(copy.leaveConfirm)) {
                void group.remove().then(ok => {
                  if (ok) {
                    setDetails(false);
                    onDeleted();
                  }
                });
              }
            }}
          >
            {copy.leave}
          </DetailRow>
        </div>
      </TalkDetailsSheet>
    </>
  );
}
