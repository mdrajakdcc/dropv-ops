import { useEffect, useRef, useState } from 'react';
import { PersonLink } from '../PersonLink';
import { MarkdownLite } from './markdown';
import { EntityCard } from './EntityCard';
import {
  isOwnChatMessage,
  messageReceipt,
  REACTION_EMOJIS,
  type ChatEntity,
  type ChatMessage,
  type ChatReceipt,
  type ChatUser,
} from './types';

type Props = {
  message: ChatMessage;
  meId: string;
  members?: ChatUser[];
  highlight?: boolean;
  /** Continuation of the previous message by the same author: no avatar / name row. */
  compact?: boolean;
  /** Hide thread affordances (used inside the thread panel). */
  inThread?: boolean;
  onReact: (messageId: string, emoji: string) => void;
  onEdit: (message: ChatMessage, body: string) => Promise<void>;
  onDelete: (message: ChatMessage) => void;
  onThread: (message: ChatMessage) => void;
  onOpenEntity: (entity: ChatEntity) => void;
  onPreviewImage: (url: string, name: string) => void;
};

const ico = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true } as const;
const st = { stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

function ReactIcon() {
  return (
    <svg {...ico}>
      <circle cx="11" cy="12" r="7.5" {...st} />
      <path d="M8 14c.8 1.1 1.8 1.6 3 1.6s2.2-.5 3-1.6M8.6 9.8h.01M13.4 9.8h.01" {...st} />
      <path d="M19 2.5v4M17 4.5h4" {...st} />
    </svg>
  );
}
function ThreadIcon() {
  return (
    <svg {...ico}>
      <path d="M5 5.5A2.5 2.5 0 0 1 7.5 3h9A2.5 2.5 0 0 1 19 5.5v7a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 4v-4A2.5 2.5 0 0 1 5 12.5v-7Z" {...st} />
      <path d="M9 8h6M9 11h4" {...st} />
    </svg>
  );
}
function CopyIcon() {
  return (
    <svg {...ico}>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" {...st} />
      <path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5" {...st} />
    </svg>
  );
}
function CheckIcon() {
  return (
    <svg {...ico}>
      <path d="m5 12.5 4.5 4.5L19 7.5" {...st} />
    </svg>
  );
}
function PencilIcon() {
  return (
    <svg {...ico}>
      <path d="M12 20h9" {...st} />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4 11.5-11.5Z" {...st} />
    </svg>
  );
}
function TrashIcon() {
  return (
    <svg {...ico}>
      <path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M7 7l1 13h8l1-13" {...st} />
    </svg>
  );
}

function formatTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function fullStamp(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' });
}

function ReceiptTicks({ status }: { status: ChatReceipt }) {
  const label = status === 'read' ? 'Read' : status === 'delivered' ? 'Delivered' : 'Sent';
  return (
    <span className={`chat-ticks ${status}`} title={label} aria-label={label}>
      <svg viewBox="0 0 16 11" width="15" height="10" fill="none" aria-hidden="true">
        {status === 'sent' ? (
          <path d="M1.2 6.1 4.4 9.4 11.8 1.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        ) : (
          <>
            <path d="M0.8 6.1 4 9.4 11.2 1.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M4.6 6.1 7.8 9.4 15.2 1.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}
      </svg>
    </span>
  );
}

export function MessageBubble({
  message,
  meId,
  members = [],
  highlight,
  compact,
  inThread,
  onReact,
  onEdit,
  onDelete,
  onThread,
  onOpenEntity,
  onPreviewImage,
}: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.body);
  const [reactOpen, setReactOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const mine = isOwnChatMessage(message.authorId, meId);
  const deleted = Boolean(message.deletedAt);
  const author = message.authorId?.name || 'Unknown';
  const receipt = mine ? messageReceipt(message, meId, members) : null;
  const canThread = !inThread && !message.parentId;
  const rootRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!reactOpen) return;
    function onDoc(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setReactOpen(false);
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [reactOpen]);

  async function copyBody(button: HTMLElement) {
    // Prefer the user's text selection when it lies inside this message.
    const sel = window.getSelection();
    const selected = sel?.toString() || '';
    const msgEl = button.closest('.sk-msg');
    const anchor = sel?.anchorNode;
    const anchorEl = anchor instanceof Element ? anchor : anchor?.parentElement;
    const text = selected && msgEl && anchorEl && msgEl.contains(anchorEl) ? selected : message.body || '';
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  }

  async function saveEdit() {
    await onEdit(message, draft);
    setEditing(false);
  }

  const time = (
    <time dateTime={message.createdAt} title={fullStamp(message.createdAt)}>
      {formatTime(message.createdAt)}
    </time>
  );

  return (
    <article
      ref={rootRef}
      id={`chat-msg-${message._id}`}
      className={`sk-msg${compact ? ' is-compact' : ''}${highlight ? ' is-highlight' : ''}${deleted ? ' is-deleted' : ''}${reactOpen ? ' is-reacting' : ''}`}
    >
      <div className="sk-msg-gutter">
        {compact ? (
          <span className="sk-msg-gutter-time">
            {time}
            {receipt ? <ReceiptTicks status={receipt} /> : null}
          </span>
        ) : (
          <PersonLink
            className="sk-msg-avatar"
            id={message.authorId?._id}
            name={author}
            src={message.authorId?.avatarUrl}
            size={36}
          />
        )}
      </div>

      <div className="sk-msg-main">
        {!compact && (
          <div className="sk-msg-head">
            <PersonLink
              className="sk-msg-author"
              id={message.authorId?._id}
              name={author}
              src={message.authorId?.avatarUrl}
              face={false}
              showName
            />
            <span className="sk-msg-time">{time}</span>
            {receipt ? <ReceiptTicks status={receipt} /> : null}
          </div>
        )}

        <div className="sk-msg-body">
          {deleted ? (
            <p className="sk-msg-deleted">This message was deleted.</p>
          ) : editing ? (
            <div className="sk-edit">
              <textarea
                value={draft}
                autoFocus
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setEditing(false);
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    saveEdit();
                  }
                }}
                rows={3}
              />
              <div className="sk-edit-actions">
                <button type="button" className="sk-btn" onClick={() => setEditing(false)}>
                  Cancel
                </button>
                <button type="button" className="sk-btn is-primary" onClick={() => saveEdit()}>
                  Save
                </button>
              </div>
            </div>
          ) : (
            <>
              {message.body && <MarkdownLite text={message.body} />}
              {message.editedAt && <span className="sk-edited">(edited)</span>}
              {message.entities?.map((ent) => (
                <EntityCard key={`${ent.kind}-${ent.id}`} entity={ent} onOpen={onOpenEntity} />
              ))}
              {message.attachments?.length > 0 && (
                <div className="sk-atts">
                  {message.attachments.map((att) =>
                    att.mimeType.startsWith('image/') && att.url ? (
                      <figure key={att.uploadId} className="sk-att-img">
                        <figcaption>{att.originalName}</figcaption>
                        <button type="button" onClick={() => onPreviewImage(att.url, att.originalName)}>
                          <img src={att.url} alt={att.originalName} />
                        </button>
                      </figure>
                    ) : (
                      <a
                        key={att.uploadId}
                        className="sk-att-file"
                        href={att.url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <span className="sk-att-file-icon" aria-hidden="true">
                          {(att.originalName.split('.').pop() || 'file').slice(0, 4).toUpperCase()}
                        </span>
                        <span className="sk-att-file-name">{att.originalName}</span>
                      </a>
                    )
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {!deleted && message.reactions?.length > 0 && (
          <div className="sk-reactions">
            {message.reactions.map((r) => (
              <button
                key={r.emoji}
                type="button"
                className={`sk-reaction${r.userIds.includes(meId) ? ' is-on' : ''}`}
                onClick={() => onReact(message._id, r.emoji)}
              >
                <span>{r.emoji}</span>
                <span className="sk-reaction-count">{r.userIds.length}</span>
              </button>
            ))}
            <button
              type="button"
              className="sk-reaction sk-reaction-add"
              aria-label="Add reaction"
              title="Add reaction"
              onClick={() => setReactOpen((v) => !v)}
            >
              <ReactIcon />
            </button>
          </div>
        )}

        {canThread && message.replyCount > 0 && !deleted && (
          <button type="button" className="sk-replies" onClick={() => onThread(message)}>
            {message.replyCount} {message.replyCount === 1 ? 'reply' : 'replies'}
            <span className="sk-replies-hint">View thread</span>
          </button>
        )}
      </div>

      {!deleted && !editing && (
        <div className="sk-actions" role="toolbar" aria-label="Message actions">
          <button type="button" className="sk-act" title="Add reaction" aria-label="Add reaction" onClick={() => setReactOpen((v) => !v)}>
            <ReactIcon />
          </button>
          {canThread && (
            <button type="button" className="sk-act" title="Reply in thread" aria-label="Reply in thread" onClick={() => onThread(message)}>
              <ThreadIcon />
            </button>
          )}
          {Boolean(message.body) && (
            <button
              type="button"
              className="sk-act"
              title={copied ? 'Copied' : 'Copy text'}
              aria-label="Copy text"
              // Keep the current text selection alive when clicking Copy.
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => copyBody(e.currentTarget)}
            >
              {copied ? <CheckIcon /> : <CopyIcon />}
            </button>
          )}
          {mine && (
            <>
              <button
                type="button"
                className="sk-act"
                aria-label="Edit message"
                title="Edit message"
                onClick={() => {
                  setDraft(message.body);
                  setEditing(true);
                }}
              >
                <PencilIcon />
              </button>
              <button
                type="button"
                className="sk-act is-danger"
                aria-label="Delete message"
                title="Delete message"
                onClick={() => onDelete(message)}
              >
                <TrashIcon />
              </button>
            </>
          )}
          {reactOpen && (
            <div className="sk-emoji-pop" role="listbox" aria-label="Reactions">
              {REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    onReact(message._id, emoji);
                    setReactOpen(false);
                  }}
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
