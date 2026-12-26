'use client';

/**
 * A conversation with people, open in Catbot: Messages' own screen without
 * its list, because Catbot's list is beside it.
 */

import MessagesScreen from '@/components/messaging/MessagesScreen';

export function PeopleChatPane({
  userId,
  conversationId,
  onBack,
}: {
  userId: string;
  conversationId: string;
  onBack: () => void;
}) {
  return (
    <MessagesScreen
      userId={userId}
      conversationId={conversationId}
      onConversationChange={next => {
        if (!next) {
          onBack();
        }
      }}
      embedded
      onBack={onBack}
    />
  );
}
