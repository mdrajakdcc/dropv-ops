import { useEffect } from 'react';
import { getStoredUser } from '../api';
import { emitChatUnreadChanged, isOwnChatMessage, type ChatMessage } from '../components/chat/types';
import { connectChatSocket, joinChatChannel, onChatEvent } from './chatSocket';
import { reconnectCallSocket } from './callSocket';
import { notifyDesktop, type DesktopNotifyPayload } from './desktop';

function notifyFromMessage(message?: ChatMessage) {
  if (!message) return;
  const me = getStoredUser();
  if (me?.id && isOwnChatMessage(message.authorId, me.id)) return;
  notifyDesktop({
    title: message.authorId?.name || 'New message',
    body: message.body?.trim() || 'Sent a message',
    channelId: message.channelId,
    messageId: message._id,
  });
}

export function useChatRealtimeBridge() {
  useEffect(() => {
    connectChatSocket();
    reconnectCallSocket();
    const offs = [
      onChatEvent('unread:changed', () => emitChatUnreadChanged()),
      onChatEvent('chat:notify', (payload) => {
        const data = payload as DesktopNotifyPayload | undefined;
        if (!data?.channelId && !data?.title) return;
        notifyDesktop({
          title: data.title || 'New message',
          body: data.body || 'Sent a message',
          channelId: data.channelId,
          messageId: data.messageId,
        });
      }),
      onChatEvent('message:new', (payload) => {
        notifyFromMessage((payload as { message?: ChatMessage } | undefined)?.message);
      }),
      onChatEvent('channel:updated', (payload) => {
        const channelId = (payload as { channelId?: string } | undefined)?.channelId;
        if (channelId) joinChatChannel(channelId);
        emitChatUnreadChanged();
      }),
    ];
    return () => {
      for (const off of offs) off();
    };
  }, []);
}
