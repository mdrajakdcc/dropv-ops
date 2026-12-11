import { DragEvent, useEffect, useRef, useState } from 'react';
import { MessageBubble } from './MessageBubble';
import type { ChatEntity, ChatMessage, ChatUser } from './types';

type Props = {
  messages: ChatMessage[];
  meId: string;
  members?: ChatUser[];
  highlightId?: string | null;
  /** Thread panel mode: no thread buttons, and a "N replies" divider after the root. */
  threadRootId?: string;
  onReact: (messageId: string, emoji: string) => void;
  onEdit: (message: ChatMessage, body: string) => Promise<void>;
  onDelete: (message: ChatMessage) => void;
  onThread: (message: ChatMessage) => void;
  onOpenEntity: (entity: ChatEntity) => void;
  onPreviewImage: (url: string, name: string) => void;
  onLoadOlder?: () => void;
  hasOlder?: boolean;
  onDropFiles?: (files: FileList) => void;
};

/** Messages from the same author within this window collapse under one header. */
const GROUP_MS = 5 * 60 * 1000;

function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

function dayLabel(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  const yday = new Date();
  yday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yday.toDateString()) return 'Yesterday';
  const weekday = d.toLocaleDateString(undefined, { weekday: 'long' });
  const month = d.toLocaleDateString(undefined, { month: 'long' });
  const year = d.getFullYear() !== today.getFullYear() ? `, ${d.getFullYear()}` : '';
  return `${weekday}, ${month} ${ordinal(d.getDate())}${year}`;
}

function hasFiles(e: DragEvent) {
  return Array.from(e.dataTransfer?.types || []).includes('Files');
}

function isContinuation(prev: ChatMessage | undefined, m: ChatMessage, newDay: boolean) {
  if (!prev || newDay) return false;
  if (prev.deletedAt || m.deletedAt) return false;
  if ((prev.authorId?._id || '') !== (m.authorId?._id || '')) return false;
  if (prev.replyCount > 0) return false;
  return new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() < GROUP_MS;
}

export function MessageList({
  messages,
  meId,
  members,
  highlightId,
  threadRootId,
  onReact,
  onEdit,
  onDelete,
  onThread,
  onOpenEntity,
  onPreviewImage,
  onLoadOlder,
  hasOlder,
  onDropFiles,
}: Props) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const lastId = messages[messages.length - 1]?._id;

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      if (e.key.toLowerCase() !== 'c') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT' || target.isContentEditable)) {
        return;
      }
      const text = window.getSelection()?.toString() || '';
      if (!text) return;
      e.preventDefault();
      navigator.clipboard.writeText(text).catch(() => undefined);
    }
    function onMouseUp() {
      setSelecting(false);
    }
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('mouseup', onMouseUp);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  useEffect(() => {
    if (highlightId) {
      const el = document.getElementById(`chat-msg-${highlightId}`);
      if (el) {
        el.scrollIntoView({ block: 'center' });
        return;
      }
    }
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [lastId, highlightId]);

  function onDrag(e: DragEvent, over: boolean) {
    if (!onDropFiles || !hasFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    setDragOver(over);
  }

  function onDrop(e: DragEvent) {
    if (!onDropFiles || !hasFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    if (e.dataTransfer.files?.length) onDropFiles(e.dataTransfer.files);
  }

  const replyCount = threadRootId ? messages.filter((m) => m._id !== threadRootId).length : 0;

  return (
    <div
      className={`sk-messages${dragOver ? ' is-drop' : ''}${selecting ? ' is-selecting' : ''}`}
      onMouseDown={() => setSelecting(false)}
      onMouseMove={(e) => {
        if (e.buttons === 1) setSelecting(true);
      }}
      onCopy={(e) => {
        const text = window.getSelection()?.toString() || '';
        if (!text) return;
        e.clipboardData?.setData('text/plain', text);
        e.preventDefault();
      }}
      onDragEnter={(e) => onDrag(e, true)}
      onDragOver={(e) => onDrag(e, true)}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) onDrag(e, false);
      }}
      onDrop={onDrop}
    >
      {dragOver && (
        <div className="chat-drop-overlay" aria-hidden="true">
          <span>Drop files to attach</span>
        </div>
      )}
      {hasOlder && onLoadOlder && (
        <button type="button" className="sk-load-older" onClick={onLoadOlder}>
          Load older messages
        </button>
      )}
      {!threadRootId && !hasOlder && messages.length === 0 && (
        <p className="sk-messages-empty">No messages yet — say hello 👋</p>
      )}
      {messages.map((m, i) => {
        const prev = messages[i - 1];
        const newDay = !prev || new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
        const afterRoot = Boolean(threadRootId && prev && prev._id === threadRootId);
        const showDay = !threadRootId && newDay;
        return (
          <div key={m._id} className="sk-msg-wrap">
            {showDay && (
              <div className="sk-day" role="separator">
                <span>{dayLabel(m.createdAt)}</span>
              </div>
            )}
            {afterRoot && (
              <div className="sk-thread-divider" role="separator">
                <span>
                  {replyCount} {replyCount === 1 ? 'reply' : 'replies'}
                </span>
              </div>
            )}
            <MessageBubble
              message={m}
              meId={meId}
              members={members}
              highlight={m._id === highlightId}
              compact={!afterRoot && isContinuation(prev, m, newDay)}
              inThread={Boolean(threadRootId)}
              onReact={onReact}
              onEdit={onEdit}
              onDelete={onDelete}
              onThread={onThread}
              onOpenEntity={onOpenEntity}
              onPreviewImage={onPreviewImage}
            />
          </div>
        );
      })}
      <div ref={bottomRef} />
    </div>
  );
}
