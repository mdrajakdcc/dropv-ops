import { memo, ReactNode } from 'react';

function escapeHtml(s: string) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function linkify(escaped: string) {
  return escaped.replace(
    /(https?:\/\/[^\s<]+)/g,
    '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'
  );
}

function inlineFormat(escaped: string) {
  // Pull out inline code and [label](url) links first so nothing inside them gets reformatted.
  const slots: string[] = [];
  const keep = (html: string) => `\u0000${slots.push(html) - 1}\u0000`;
  let out = escaped
    .replace(/`([^`\n]+)`/g, (_m, code) => keep(`<code class="sk-inline-code">${code}</code>`))
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, label, url) =>
      keep(`<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`)
    );
  out = linkify(out)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(>])_(?!\s)([^_\n]+?)_(?=$|[\s).,!?:;<])/g, '$1<em>$2</em>')
    .replace(/(^|[\s(>])~(?!\s)([^~\n]+?)~(?=$|[\s).,!?:;<])/g, '$1<del>$2</del>');
  return out.replace(/\u0000(\d+)\u0000/g, (_m, i) => slots[Number(i)]);
}

/** Block-level formatting for a text chunk: quotes and lists, then inline formatting per line. */
function blockFormat(chunk: string) {
  const lines = escapeHtml(chunk).split('\n');
  const html: string[] = [];
  let quote: string[] = [];
  const flushQuote = () => {
    if (!quote.length) return;
    html.push(`<blockquote class="sk-quote">${quote.join('<br />')}</blockquote>`);
    quote = [];
  };
  lines.forEach((line, i) => {
    const q = line.match(/^&gt;\s?(.*)$/);
    if (q) {
      quote.push(inlineFormat(q[1]));
      return;
    }
    flushQuote();
    const ul = line.match(/^\s*[-*•]\s+(.*)$/);
    const ol = line.match(/^\s*(\d+)[.)]\s+(.*)$/);
    let rendered: string;
    if (ul) rendered = `<span class="sk-li"><span class="sk-li-mark">•</span>${inlineFormat(ul[1])}</span>`;
    else if (ol) rendered = `<span class="sk-li"><span class="sk-li-mark">${ol[1]}.</span>${inlineFormat(ol[2])}</span>`;
    else rendered = inlineFormat(line) + (i < lines.length - 1 ? '<br />' : '');
    html.push(rendered);
  });
  flushQuote();
  return html.join('');
}

// Memoized: re-rendering would reset the innerHTML and wipe any text the
// user has highlighted in the message (e.g. when "Copy" flips to "Copied").
export const MarkdownLite = memo(function MarkdownLite({ text }: { text: string }) {
  if (!text) return null;
  const parts: ReactNode[] = [];
  const re = /```(\w+)?\n?([\s\S]*?)```/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let i = 0;
  while ((match = re.exec(text))) {
    if (match.index > last) {
      const chunk = text.slice(last, match.index);
      parts.push(
        <span
          key={`t-${i}`}
          className="chat-md"
          dangerouslySetInnerHTML={{
            __html: blockFormat(chunk),
          }}
        />
      );
    }
    const code = match[2] || '';
    const lang = match[1] || '';
    parts.push(
      <CodeBlock key={`c-${i}`} code={code.replace(/\n$/, '')} lang={lang} />
    );
    last = match.index + match[0].length;
    i += 1;
  }
  if (last < text.length) {
    parts.push(
      <span
        key={`t-${i}`}
        className="chat-md"
        dangerouslySetInnerHTML={{
          __html: blockFormat(text.slice(last)),
        }}
      />
    );
  }
  return <>{parts}</>;
});

function CodeBlock({ code, lang }: { code: string; lang: string }) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      /* ignore */
    }
  }
  return (
    <div className="chat-code">
      <div className="chat-code-bar">
        <span>{lang || 'code'}</span>
        <button type="button" className="secondary btn-compact" onClick={copy}>
          Copy
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}
