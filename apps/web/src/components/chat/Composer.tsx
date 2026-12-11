import {
  DragEvent,
  FormEvent,
  KeyboardEvent,
  ReactNode,
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { api } from '../../api';
import { SlashMenu } from './SlashMenu';
import { MentionMenu } from './MentionMenu';
import { COMPOSER_EMOJIS, type ChatEntity, type ChatUser } from './types';

const MAX_FILES = 8;
const MAX_BYTES = 25 * 1024 * 1024;
const ACCEPT =
  'image/jpeg,image/png,image/gif,image/webp,image/svg+xml,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.rtf,.zip,.js,.ts,.tsx,.jsx,.py,.json,.md,.css,.html,.xml,.yml,.yaml';

const ALLOWED_EXT = new Set([
  'jpg',
  'jpeg',
  'png',
  'gif',
  'webp',
  'svg',
  'pdf',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'txt',
  'csv',
  'rtf',
  'zip',
  'js',
  'ts',
  'tsx',
  'jsx',
  'py',
  'json',
  'md',
  'css',
  'html',
  'xml',
  'yml',
  'yaml',
]);

type Attachment = {
  localId: string;
  name: string;
  mimeType: string;
  size: number;
  status: 'uploading' | 'done' | 'error';
  progress: number;
  error?: string;
  uploadId?: string;
  url?: string;
  previewUrl?: string;
  xhr?: XMLHttpRequest;
};

export type ComposerHandle = {
  addFiles: (list: FileList | File[] | null) => void;
  focus: () => void;
};

type Props = {
  channelId: string;
  members: ChatUser[];
  disabled?: boolean;
  placeholder?: string;
  onSend: (payload: {
    body: string;
    attachmentIds: string[];
    entities: ChatEntity[];
    mentions: string[];
  }) => Promise<void>;
};

function extOf(name: string) {
  return name.split('.').pop()?.toLowerCase() || '';
}

function isAllowedFile(file: File) {
  if (file.type.startsWith('image/')) return true;
  if (file.type === 'application/pdf') return true;
  return ALLOWED_EXT.has(extOf(file.name));
}

function isImage(mime: string, name: string) {
  return mime.startsWith('image/') || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'].includes(extOf(name));
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function parseSlash(text: string, caret: number) {
  const before = text.slice(0, caret);
  const match = before.match(/(?:^|\s)\/(job|lead|leads|customer|box|ticket|user)(?:\s([^\n]*))?$/i);
  if (!match) return null;
  const command = match[1].toLowerCase() === 'leads' ? 'lead' : match[1].toLowerCase();
  return { command, query: (match[2] || '').trim(), raw: match[0] };
}

function parseMention(text: string, caret: number) {
  const before = text.slice(0, caret);
  const match = before.match(/(?:^|\s)@([^\s@]*)$/);
  if (!match) return null;
  return { query: match[1] || '', raw: match[0] };
}

function PaperclipIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M21.4 11.6 12.2 20.8a5.5 5.5 0 0 1-7.8-7.8l9.2-9.2a3.5 3.5 0 0 1 5 5l-9.2 9.1a1.5 1.5 0 0 1-2.1-2.1l8.1-8.1"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SendIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4.5 12h15M13 6.5 19.5 12 13 17.5"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function looksLikeCode(text) {
  const value = text.replace(/\r\n/g, '\n');
  if (!value.trim() || value.includes('```')) return false;
  const lines = value.split('\n');
  if (lines.length < 2) return false;
  if (lines.some((line) => /^\s{2,}|\t/.test(line))) return true;
  return /[{};<>]|=>|function\s|const\s|let\s|var\s|import\s|class\s|def\s|return\s|<\/?[a-zA-Z]/.test(value);
}

function wrapCodeFence(text) {
  const body = text.replace(/\r\n/g, '\n').replace(/\n$/, '');
  return `\`\`\`\n${body}\n\`\`\``;
}

function CodeIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M9.2 7.2 4.5 12l4.7 4.8M14.8 7.2 19.5 12l-4.7 4.8"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function EmojiIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.75" />
      <circle cx="9" cy="10" r="1" fill="currentColor" />
      <circle cx="15" cy="10" r="1" fill="currentColor" />
      <path d="M8.2 14.2a4.2 4.2 0 0 0 7.6 0" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

const fi = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true } as const;
const fs = { stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

function FmtBtn({
  label,
  keys,
  onClick,
  disabled,
  children,
}: {
  label: string;
  keys?: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="sk-fmt-btn"
      aria-label={label}
      title={keys ? `${label} (${keys})` : label}
      disabled={disabled}
      // Keep the textarea selection so the format applies to it.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function LinkIcon() {
  return (
    <svg {...fi}>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" {...fs} />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" {...fs} />
    </svg>
  );
}
function OlIcon() {
  return (
    <svg {...fi}>
      <path d="M10 6h10M10 12h10M10 18h10" {...fs} />
      <path d="M4 5h1.5v4M4 9h3M4 15.5a1.5 1.5 0 0 1 3 0c0 1-3 2-3 3.5h3" {...fs} strokeWidth={1.5} />
    </svg>
  );
}
function UlIcon() {
  return (
    <svg {...fi}>
      <path d="M10 6h10M10 12h10M10 18h10" {...fs} />
      <circle cx="5" cy="6" r="1.2" fill="currentColor" />
      <circle cx="5" cy="12" r="1.2" fill="currentColor" />
      <circle cx="5" cy="18" r="1.2" fill="currentColor" />
    </svg>
  );
}
function QuoteIcon() {
  return (
    <svg {...fi}>
      <path d="M5 5v14M10 7h9M10 12h9M10 17h6" {...fs} />
    </svg>
  );
}
function CodeBlockIcon() {
  return (
    <svg {...fi}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" {...fs} />
      <path d="m9.5 10-2 2 2 2M14.5 10l2 2-2 2" {...fs} />
    </svg>
  );
}
function PlusIcon() {
  return (
    <svg {...fi}>
      <path d="M12 5v14M5 12h14" {...fs} />
    </svg>
  );
}
function AtIcon() {
  return (
    <svg {...fi}>
      <circle cx="12" cy="12" r="3.5" {...fs} />
      <path d="M15.5 12v1.5a2.5 2.5 0 0 0 5 0V12a8.5 8.5 0 1 0-3.4 6.8" {...fs} />
    </svg>
  );
}
function SlashIcon() {
  return (
    <svg {...fi}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="4" {...fs} />
      <path d="m14 7.5-4 9" {...fs} />
    </svg>
  );
}

function FileGlyph({ name, mime }: { name: string; mime: string }) {
  const ext = extOf(name);
  const label = ext === 'pdf' || mime === 'application/pdf' ? 'PDF' : ext.slice(0, 4).toUpperCase() || 'FILE';
  return <span className="chat-att-glyph">{label}</span>;
}

function uploadFile(
  file: File,
  channelId: string,
  onProgress: (pct: number) => void
): { promise: Promise<{ _id: string; url: string; mimeType: string; originalName: string }>; xhr: XMLHttpRequest } {
  const xhr = new XMLHttpRequest();
  const promise = new Promise<{ _id: string; url: string; mimeType: string; originalName: string }>(
    (resolve, reject) => {
      xhr.open('POST', '/api/v1/chat/uploads');
      const token = localStorage.getItem('dropv_ops_token');
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.withCredentials = true;
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
      };
      xhr.onload = () => {
        let data: any = {};
        try {
          data = JSON.parse(xhr.responseText || '{}');
        } catch {
          data = {};
        }
        if (xhr.status >= 200 && xhr.status < 300 && data.data) {
          resolve(data.data);
          return;
        }
        reject(new Error(data.message || 'Upload failed'));
      };
      xhr.onerror = () => reject(new Error('Upload failed'));
      xhr.onabort = () => reject(new Error('Upload cancelled'));
      const form = new FormData();
      form.append('file', file, file.name);
      form.append('channelId', channelId);
      xhr.send(form);
    }
  );
  return { promise, xhr };
}

export const Composer = forwardRef<ComposerHandle, Props>(function Composer(
  { channelId, members, disabled, placeholder, onSend },
  ref
) {
  const taRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const replaceIdRef = useRef<string | null>(null);
  const filesRef = useRef<Attachment[]>([]);
  const [body, setBody] = useState('');
  const [entities, setEntities] = useState<ChatEntity[]>([]);
  const [mentions, setMentions] = useState<ChatUser[]>([]);
  const [files, setFiles] = useState<Attachment[]>([]);
  const [notice, setNotice] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [sending, setSending] = useState(false);
  const [slashItems, setSlashItems] = useState<ChatEntity[]>([]);
  const [slashLoading, setSlashLoading] = useState(false);
  const [mentionItems, setMentionItems] = useState<ChatUser[]>([]);
  const [mentionLoading, setMentionLoading] = useState(false);
  const [caret, setCaret] = useState(0);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const emojiWrapRef = useRef<HTMLDivElement>(null);
  const [toolbarOn, setToolbarOn] = useState(() => {
    try {
      return localStorage.getItem('dropv-chat-format-bar') !== '0';
    } catch {
      return true;
    }
  });

  function toggleToolbar() {
    setToolbarOn((v) => {
      try {
        localStorage.setItem('dropv-chat-format-bar', v ? '0' : '1');
      } catch {
        /* ignore */
      }
      return !v;
    });
  }

  const slash = useMemo(() => parseSlash(body, caret), [body, caret]);
  const mention = useMemo(() => (slash ? null : parseMention(body, caret)), [body, caret, slash]);
  const uploading = files.some((f) => f.status === 'uploading');
  const readyIds = files.filter((f) => f.status === 'done' && f.uploadId).map((f) => f.uploadId!) ;
  const canSend = !disabled && !sending && !uploading && Boolean(body.trim() || readyIds.length || entities.length);

  useEffect(() => {
    filesRef.current = files;
  }, [files]);

  useEffect(() => {
    return () => {
      filesRef.current.forEach((f) => {
        if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
        f.xhr?.abort();
      });
    };
  }, []);

  useEffect(() => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(220, Math.max(44, el.scrollHeight))}px`;
  }, [body]);

  useEffect(() => {
    taRef.current?.focus();
  }, [channelId]);

  useEffect(() => {
    if (!emojiOpen) return;
    function onDoc(e: MouseEvent) {
      if (!emojiWrapRef.current?.contains(e.target as Node)) setEmojiOpen(false);
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [emojiOpen]);

  function focusComposer() {
    const el = taRef.current;
    if (!el) return;
    el.focus();
    const pos = el.value.length;
    try {
      el.setSelectionRange(pos, pos);
    } catch {
      /* ignore */
    }
  }

  useEffect(() => {
    if (!slash) {
      setSlashItems([]);
      return;
    }
    const type = slash.command === 'leads' ? 'lead' : slash.command;
    let cancelled = false;
    setSlashLoading(true);
    const t = window.setTimeout(async () => {
      try {
        const res = await api<{ data: ChatEntity[] }>(
          `/chat/entities?type=${encodeURIComponent(type)}&q=${encodeURIComponent(slash.query)}`
        );
        if (!cancelled) setSlashItems(res.data || []);
      } catch {
        if (!cancelled) setSlashItems([]);
      } finally {
        if (!cancelled) setSlashLoading(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [slash?.command, slash?.query]);

  useEffect(() => {
    if (!mention) {
      setMentionItems([]);
      return;
    }
    const q = mention.query.toLowerCase();
    const local = members.filter(
      (m) => !q || m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q)
    );
    if (local.length || members.length) {
      setMentionItems(local.slice(0, 12));
      setMentionLoading(false);
      return;
    }
    let cancelled = false;
    setMentionLoading(true);
    api<{ data: ChatUser[] }>(`/chat/users?q=${encodeURIComponent(mention.query)}`)
      .then((res) => {
        if (!cancelled) setMentionItems(res.data || []);
      })
      .catch(() => {
        if (!cancelled) setMentionItems([]);
      })
      .finally(() => {
        if (!cancelled) setMentionLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mention?.query, members]);

  function replaceToken(raw: string, insert: string) {
    const before = body.slice(0, caret);
    const token = raw.trimStart();
    const start = before.lastIndexOf(token);
    if (start < 0) return;
    const next = `${body.slice(0, start)}${insert}${body.slice(caret)}`;
    setBody(next);
    requestAnimationFrame(() => {
      const el = taRef.current;
      if (!el) return;
      const pos = start + insert.length;
      el.focus();
      el.setSelectionRange(pos, pos);
      setCaret(pos);
    });
  }

  function pickEntity(item: ChatEntity) {
    setEntities((prev) => (prev.some((e) => e.kind === item.kind && e.id === item.id) ? prev : [...prev, item]));
    if (slash) replaceToken(slash.raw.trimStart(), '');
  }

  function pickMention(user: ChatUser) {
    setMentions((prev) => (prev.some((m) => m._id === user._id) ? prev : [...prev, user]));
    if (mention) replaceToken(mention.raw.trim(), `@${user.name} `);
    else setBody((b) => `${b}${b && !b.endsWith(' ') ? ' ' : ''}@${user.name} `);
  }

  function insertAtCaret(text: string, cursorOffset?: number) {
    const el = taRef.current;
    const start = el?.selectionStart ?? caret;
    const end = el?.selectionEnd ?? start;
    const next = `${body.slice(0, start)}${text}${body.slice(end)}`;
    setBody(next);
    const pos = start + (cursorOffset ?? text.length);
    requestAnimationFrame(() => {
      const box = taRef.current;
      if (!box) return;
      box.focus();
      box.setSelectionRange(pos, pos);
      setCaret(pos);
    });
  }

  function insertEmoji(emoji: string) {
    insertAtCaret(emoji);
  }

  /** Replace the current textarea selection and reselect the result. */
  function replaceSelection(build: (selected: string) => { text: string; selStart: number; selEnd: number }) {
    const el = taRef.current;
    const start = el?.selectionStart ?? caret;
    const end = el?.selectionEnd ?? start;
    const { text, selStart, selEnd } = build(body.slice(start, end));
    setBody(`${body.slice(0, start)}${text}${body.slice(end)}`);
    requestAnimationFrame(() => {
      const box = taRef.current;
      if (!box) return;
      box.focus();
      box.setSelectionRange(start + selStart, start + selEnd);
      setCaret(start + selEnd);
    });
  }

  /** Bold / italic / strike / inline code: wrap the selection (or an empty pair). */
  function wrapInline(mark: string) {
    replaceSelection((sel) => ({
      text: `${mark}${sel}${mark}`,
      selStart: mark.length,
      selEnd: mark.length + sel.length,
    }));
  }

  /** Bulleted / numbered list and quote: prefix every selected line. */
  function prefixLines(kind: 'ul' | 'ol' | 'quote') {
    const el = taRef.current;
    const start = el?.selectionStart ?? caret;
    // Extend the selection back to the start of its first line.
    const lineStart = body.lastIndexOf('\n', start - 1) + 1;
    if (el) el.setSelectionRange(lineStart, el.selectionEnd ?? start);
    replaceSelection((sel) => {
      const lines = (sel || '').split('\n');
      const text = lines
        .map((line, i) => (kind === 'ul' ? `- ${line}` : kind === 'ol' ? `${i + 1}. ${line}` : `> ${line}`))
        .join('\n');
      return { text, selStart: text.length, selEnd: text.length };
    });
  }

  function insertLink() {
    const url = window.prompt('Link URL', 'https://');
    if (!url || !/^https?:\/\/\S+$/i.test(url.trim())) return;
    replaceSelection((sel) => {
      const label = sel || url.trim();
      const text = `[${label}](${url.trim()})`;
      return { text, selStart: text.length, selEnd: text.length };
    });
  }

  function insertMentionTrigger() {
    const needsSpace = body.length > 0 && !/\s$/.test(body.slice(0, caret));
    insertAtCaret(needsSpace ? ' @' : '@');
  }

  function insertCodeBlock() {
    const el = taRef.current;
    const start = el?.selectionStart ?? caret;
    const end = el?.selectionEnd ?? start;
    const selected = body.slice(start, end);
    if (selected.trim()) {
      const wrapped = selected.includes('```') ? selected : wrapCodeFence(selected);
      const next = `${body.slice(0, start)}${wrapped}${body.slice(end)}`;
      setBody(next);
      requestAnimationFrame(() => {
        const box = taRef.current;
        if (!box) return;
        box.focus();
        const pos = start + wrapped.length;
        box.setSelectionRange(pos, pos);
        setCaret(pos);
      });
      return;
    }
    insertAtCaret('```\n\n```', 4);
  }

  function removeAttachment(localId: string) {
    setFiles((prev) => {
      const target = prev.find((f) => f.localId === localId);
      target?.xhr?.abort();
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.localId !== localId);
    });
  }

  function startUpload(file: File, localId: string) {
    const { promise, xhr } = uploadFile(file, channelId, (pct) => {
      setFiles((prev) => prev.map((f) => (f.localId === localId ? { ...f, progress: pct } : f)));
    });
    setFiles((prev) => prev.map((f) => (f.localId === localId ? { ...f, xhr, status: 'uploading' } : f)));
    promise
      .then((data) => {
        setFiles((prev) =>
          prev.map((f) =>
            f.localId === localId
              ? {
                  ...f,
                  status: 'done',
                  progress: 100,
                  uploadId: data._id,
                  url: data.url,
                  mimeType: data.mimeType || f.mimeType,
                  xhr: undefined,
                }
              : f
          )
        );
      })
      .catch((err: Error) => {
        if (err.message === 'Upload cancelled') {
          setFiles((prev) => prev.filter((f) => f.localId !== localId));
          return;
        }
        setFiles((prev) =>
          prev.map((f) =>
            f.localId === localId ? { ...f, status: 'error', error: err.message, xhr: undefined } : f
          )
        );
      });
  }

  function addFiles(list: FileList | File[] | null, replaceId?: string | null) {
    if (!list) return;
    const incoming = Array.from(list);
    const errors: string[] = [];
    const accepted: File[] = [];

    for (const file of incoming) {
      if (!isAllowedFile(file)) {
        errors.push(`${file.name}: images, PDFs, and common documents only`);
        continue;
      }
      if (file.size > MAX_BYTES) {
        errors.push(`${file.name}: larger than ${formatSize(MAX_BYTES)}`);
        continue;
      }
      accepted.push(file);
    }

    setFiles((prev) => {
      let next = [...prev];
      if (replaceId) {
        const old = next.find((f) => f.localId === replaceId);
        old?.xhr?.abort();
        if (old?.previewUrl) URL.revokeObjectURL(old.previewUrl);
        next = next.filter((f) => f.localId !== replaceId);
      }
      const room = MAX_FILES - next.length;
      if (accepted.length > room) {
        errors.push(`You can attach up to ${MAX_FILES} files`);
      }
      const take = accepted.slice(0, Math.max(0, room));
      const created = take.map((file) => {
        const localId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const previewUrl = isImage(file.type, file.name) ? URL.createObjectURL(file) : undefined;
        queueMicrotask(() => startUpload(file, localId));
        return {
          localId,
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          size: file.size,
          status: 'uploading' as const,
          progress: 0,
          previewUrl,
        };
      });
      return [...next, ...created];
    });
    setNotice(errors[0] || '');
  }

  useImperativeHandle(ref, () => ({ addFiles, focus: focusComposer }), [channelId]);

  function retry(att: Attachment) {
    const input = fileRef.current;
    if (!input) return;
    replaceIdRef.current = att.localId;
    input.click();
  }

  async function submit() {
    if (!canSend) return;
    const text = body.trim();
    setSending(true);
    try {
      await onSend({
        body: text,
        attachmentIds: readyIds,
        entities,
        mentions: mentions.map((m) => m._id),
      });
      files.forEach((f) => {
        if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
      });
      setBody('');
      setEntities([]);
      setMentions([]);
      setFiles([]);
      setNotice('');
      setEmojiOpen(false);
    } finally {
      setSending(false);
      requestAnimationFrame(() => focusComposer());
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'b' && !e.shiftKey) {
        e.preventDefault();
        wrapInline('**');
        return;
      }
      if (k === 'i' && !e.shiftKey) {
        e.preventDefault();
        wrapInline('_');
        return;
      }
      if (k === 'x' && e.shiftKey) {
        e.preventDefault();
        wrapInline('~');
        return;
      }
    }
    if (slash || mention) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter') {
        e.preventDefault();
        return;
      }
      if (e.key === 'Escape') {
        setSlashItems([]);
        setMentionItems([]);
      }
    }
    if (e.key === 'Enter' && !e.shiftKey && !slash && !mention) {
      e.preventDefault();
      submit();
    }
  }

  function onForm(e: FormEvent) {
    e.preventDefault();
    submit();
  }

  function onDrag(e: DragEvent, over: boolean) {
    e.preventDefault();
    e.stopPropagation();
    if (disabled) return;
    setDragOver(over);
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    if (disabled) return;
    addFiles(e.dataTransfer.files);
  }

  return (
    <form
      className={`sk-composer${dragOver ? ' is-drop' : ''}`}
      onSubmit={onForm}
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

      {(entities.length > 0 || files.length > 0) && (
        <div className="chat-composer-previews">
          {entities.map((ent) => (
            <span key={`${ent.kind}-${ent.id}`} className="chat-chip">
              {ent.label}
              <button
                type="button"
                aria-label={`Remove ${ent.label}`}
                onClick={() => setEntities((prev) => prev.filter((e) => !(e.kind === ent.kind && e.id === ent.id)))}
              >
                ×
              </button>
            </span>
          ))}
          {files.map((f) => (
            <div
              key={f.localId}
              className={`chat-att-card${f.status === 'error' ? ' is-error' : ''}${f.status === 'uploading' ? ' is-busy' : ''}`}
            >
              {f.previewUrl ? (
                <img src={f.previewUrl} alt="" className="chat-att-thumb" />
              ) : (
                <FileGlyph name={f.name} mime={f.mimeType} />
              )}
              <div className="chat-att-meta">
                <span className="chat-att-name" title={f.name}>
                  {f.name}
                </span>
                <span className="muted">
                  {f.status === 'uploading'
                    ? `Uploading ${f.progress}%`
                    : f.status === 'error'
                      ? f.error || 'Failed'
                      : formatSize(f.size)}
                </span>
                {f.status === 'uploading' && (
                  <span className="chat-att-bar" role="progressbar" aria-valuenow={f.progress} aria-valuemin={0} aria-valuemax={100}>
                    <span style={{ width: `${f.progress}%` }} />
                  </span>
                )}
              </div>
              <div className="chat-att-actions">
                {f.status === 'error' && (
                  <button type="button" className="chat-icon-btn" onClick={() => retry(f)} title="Replace file">
                    Replace
                  </button>
                )}
                <button
                  type="button"
                  className="chat-icon-btn"
                  aria-label={`Remove ${f.name}`}
                  title="Remove"
                  onClick={() => removeAttachment(f.localId)}
                >
                  ×
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {notice && (
        <p className="chat-composer-error" role="alert">
          {notice}
        </p>
      )}

      <div className={`sk-composer-box${toolbarOn ? '' : ' no-toolbar'}`}>
        <input
          ref={fileRef}
          type="file"
          multiple
          accept={ACCEPT}
          hidden
          disabled={disabled}
          onChange={(e) => {
            addFiles(e.target.files, replaceIdRef.current);
            replaceIdRef.current = null;
            e.target.value = '';
          }}
        />
        {toolbarOn && (
          <div className="sk-fmt" role="toolbar" aria-label="Formatting">
            <FmtBtn label="Bold" keys="Ctrl+B" onClick={() => wrapInline('**')} disabled={disabled}>
              <b>B</b>
            </FmtBtn>
            <FmtBtn label="Italic" keys="Ctrl+I" onClick={() => wrapInline('_')} disabled={disabled}>
              <i style={{ fontFamily: 'Georgia, serif' }}>I</i>
            </FmtBtn>
            <FmtBtn label="Strikethrough" keys="Ctrl+Shift+X" onClick={() => wrapInline('~')} disabled={disabled}>
              <s>S</s>
            </FmtBtn>
            <span className="sk-fmt-sep" />
            <FmtBtn label="Link" onClick={insertLink} disabled={disabled}>
              <LinkIcon />
            </FmtBtn>
            <span className="sk-fmt-sep" />
            <FmtBtn label="Numbered list" onClick={() => prefixLines('ol')} disabled={disabled}>
              <OlIcon />
            </FmtBtn>
            <FmtBtn label="Bulleted list" onClick={() => prefixLines('ul')} disabled={disabled}>
              <UlIcon />
            </FmtBtn>
            <span className="sk-fmt-sep" />
            <FmtBtn label="Blockquote" onClick={() => prefixLines('quote')} disabled={disabled}>
              <QuoteIcon />
            </FmtBtn>
            <FmtBtn label="Code" onClick={() => wrapInline('`')} disabled={disabled}>
              <CodeIcon />
            </FmtBtn>
            <FmtBtn label="Code block" onClick={() => insertCodeBlock()} disabled={disabled}>
              <CodeBlockIcon />
            </FmtBtn>
          </div>
        )}
        <textarea
          ref={taRef}
          rows={1}
          value={body}
          disabled={disabled}
          placeholder={placeholder || 'Message…  /job  @name'}
          aria-label="Message"
          onChange={(e) => {
            setBody(e.target.value);
            setCaret(e.target.selectionStart);
            if (notice) setNotice('');
          }}
          onClick={(e) => setCaret((e.target as HTMLTextAreaElement).selectionStart)}
          onKeyUp={(e) => setCaret((e.target as HTMLTextAreaElement).selectionStart)}
          onKeyDown={onKeyDown}
          onPaste={(e) => {
            const text = e.clipboardData?.getData('text/plain') || '';
            const pasted = e.clipboardData?.files;
            if (pasted?.length && !text.trim()) {
              e.preventDefault();
              addFiles(pasted);
              return;
            }
            if (text && looksLikeCode(text)) {
              e.preventDefault();
              insertAtCaret(wrapCodeFence(text));
            }
          }}
        />
        <div className="sk-composer-bar">
          <button
            type="button"
            className="sk-cbtn sk-cbtn-plus"
            aria-label="Attach files"
            title="Attach files"
            disabled={disabled || files.length >= MAX_FILES}
            onClick={() => {
              replaceIdRef.current = null;
              fileRef.current?.click();
            }}
          >
            <PlusIcon />
          </button>
          <button
            type="button"
            className={`sk-cbtn${toolbarOn ? ' is-on' : ''}`}
            aria-label={toolbarOn ? 'Hide formatting' : 'Show formatting'}
            title={toolbarOn ? 'Hide formatting' : 'Show formatting'}
            onClick={toggleToolbar}
          >
            <span className="sk-aa">Aa</span>
          </button>
          <div className="chat-emoji-wrap" ref={emojiWrapRef}>
            <button
              type="button"
              className={`sk-cbtn${emojiOpen ? ' is-on' : ''}`}
              aria-label="Insert emoji"
              title="Emoji"
              disabled={disabled}
              onClick={() => setEmojiOpen((v) => !v)}
            >
              <EmojiIcon />
            </button>
            {emojiOpen && (
              <div className="chat-emoji-picker" role="listbox" aria-label="Emojis">
                {COMPOSER_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      insertEmoji(emoji);
                      taRef.current?.focus();
                    }}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            className="sk-cbtn"
            aria-label="Mention someone"
            title="Mention someone"
            disabled={disabled}
            onClick={insertMentionTrigger}
          >
            <AtIcon />
          </button>
          <button
            type="button"
            className="sk-cbtn"
            aria-label="Attach a job, lead or customer"
            title="Attach a record (/job, /lead, /customer…)"
            disabled={disabled}
            onClick={() => insertAtCaret(body && !/\s$/.test(body) ? ' /' : '/')}
          >
            <SlashIcon />
          </button>
          <span className="sk-composer-hint">
            {body.trim() ? (
              <>
                <b>Shift + Enter</b> to add a new line
              </>
            ) : null}
          </span>
          <button
            type="submit"
            className={`sk-send${canSend ? ' is-ready' : ''}`}
            aria-label="Send message"
            title="Send now"
            disabled={!canSend}
          >
            <SendIcon />
          </button>
        </div>
      </div>

      {slash && (
        <SlashMenu items={slashItems} loading={slashLoading} command={slash.command} onPick={pickEntity} />
      )}
      {mention && <MentionMenu items={mentionItems} loading={mentionLoading} onPick={pickMention} />}
    </form>
  );
});
