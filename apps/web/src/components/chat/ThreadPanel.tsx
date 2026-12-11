import { useRef } from 'react';
import { MessageList } from './MessageList';
import { Composer, type ComposerHandle } from './Composer';
import type { ChatEntity, ChatMessage, ChatUser } from './types';

type Props = {
  root: ChatMessage;
  messages: ChatMessage[];
  meId: string;
  members: ChatUser[];
  channelLabel?: string;
  onClose: () => void;
  onReact: (messageId: string, emoji: string) => void;
  onEdit: (message: ChatMessage, body: string) => Promise<void>;
  onDelete: (message: ChatMessage) => void;
  onOpenEntity: (entity: ChatEntity) => void;
  onPreviewImage: (url: string, name: string) => void;
  onSend: (payload: {
    body: string;
    attachmentIds: string[];
    entities: ChatEntity[];
    mentions: string[];
  }) => Promise<void>;
};

export function ThreadPanel({
  root,
  messages,
  meId,
  members,
  channelLabel,
  onClose,
  onReact,
  onEdit,
  onDelete,
  onOpenEntity,
  onPreviewImage,
  onSend,
}: Props) {
  const composerRef = useRef<ComposerHandle>(null);
  const list = messages.some((m) => m._id === root._id) ? messages : [root, ...messages];
  return (
    <aside className="sk-thread" aria-label="Thread">
      <header className="sk-thread-head">
        <div>
          <strong>Thread</strong>
          {channelLabel && <span className="sk-thread-sub">{channelLabel}</span>}
        </div>
        <button type="button" className="sk-icon-btn" aria-label="Close thread" title="Close" onClick={onClose}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
          </svg>
        </button>
      </header>
      <MessageList
        messages={list}
        meId={meId}
        members={members}
        threadRootId={root._id}
        onReact={onReact}
        onEdit={onEdit}
        onDelete={onDelete}
        onThread={() => undefined}
        onOpenEntity={onOpenEntity}
        onPreviewImage={onPreviewImage}
        onDropFiles={(files) => composerRef.current?.addFiles(files)}
      />
      <Composer
        ref={composerRef}
        channelId={root.channelId}
        members={members}
        placeholder="Reply…"
        onSend={onSend}
      />
    </aside>
  );
}
