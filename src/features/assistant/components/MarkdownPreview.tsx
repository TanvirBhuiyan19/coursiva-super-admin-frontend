// A small, safe Markdown renderer for guide articles and assistant answers: builds React elements (never HTML strings),
// so raw HTML in the source shows as text. Covers what the assistant's prompt contract allows: paragraphs, `###` and
// smaller headings, `-`/`1.` lists, `**bold**`, `*italic*`, `` `code` `` and links. `app:/path` links (dashboard routes)
// show as their label with the path; only https links become real links.
import type { ReactNode } from 'react';

const INLINE = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\)|\*[^*\s][^*]*\*)/g;

function inline(text: string, keyPrefix: string): ReactNode[] {
  return text
    .split(INLINE)
    .filter((part) => part !== '')
    .map((part, i) => {
      const key = `${keyPrefix}-${String(i)}`;
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={key}>{part.slice(2, -2)}</strong>;
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2) return <code key={key}>{part.slice(1, -1)}</code>;
      const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
      if (link) {
        const [, label = '', href = ''] = link;
        if (href.startsWith('app:/'))
          return (
            <span key={key} title={href.slice(4)} style={{ color: 'var(--ac)', fontWeight: 600 }}>
              {label}
              <span className="faint" style={{ fontWeight: 400, fontSize: '0.9em' }}>
                {' '}
                ({href.slice(4)})
              </span>
            </span>
          );
        if (/^https:\/\/[^\s]+$/.test(href))
          return (
            <a key={key} href={href} target="_blank" rel="noopener noreferrer">
              {label}
            </a>
          );
        return <span key={key}>{label}</span>;
      }
      if (part.startsWith('*') && part.endsWith('*') && part.length > 2) return <em key={key}>{part.slice(1, -1)}</em>;
      return part;
    });
}

type Block =
  { kind: 'p'; lines: string[] } | { kind: 'h'; level: number; text: string } | { kind: 'ul' | 'ol'; items: string[] } | { kind: 'hr' };

function blocks(source: string): Block[] {
  const out: Block[] = [];
  for (const raw of source.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trimEnd();
    const last = out[out.length - 1];
    if (!line.trim()) {
      out.push({ kind: 'p', lines: [] });
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      out.push({ kind: 'h', level: heading[1]!.length, text: heading[2]! });
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
      out.push({ kind: 'hr' });
      continue;
    }
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    const item = bullet ?? numbered;
    if (item) {
      const kind = bullet ? 'ul' : 'ol';
      if (last?.kind === kind) last.items.push(item[1]!);
      else out.push({ kind, items: [item[1]!] });
      continue;
    }
    if (last?.kind === 'p' && last.lines.length) last.lines.push(line.trim());
    else out.push({ kind: 'p', lines: [line.trim()] });
  }
  return out.filter((b) => b.kind !== 'p' || b.lines.length > 0);
}

/** Renders Markdown as React elements. Headings are shown as bold text at a fixed size (they never break the page outline). */
export function MarkdownPreview({ source, style }: { source: string; style?: React.CSSProperties }) {
  return (
    <div className="stack" style={{ gap: 8, fontSize: 13, lineHeight: 1.6, overflowWrap: 'anywhere', ...style }}>
      {blocks(source).map((b, i) => {
        const key = String(i);
        switch (b.kind) {
          case 'h':
            return (
              <p key={key} style={{ margin: 0, fontWeight: 700, fontSize: b.level <= 2 ? 14.5 : 13.5 }}>
                {inline(b.text, key)}
              </p>
            );
          case 'hr':
            return <hr key={key} style={{ border: 0, borderTop: '1px solid var(--bd)', margin: '4px 0', width: '100%' }} />;
          case 'ul':
          case 'ol': {
            const List = b.kind;
            return (
              <List key={key} style={{ margin: 0, paddingLeft: 22 }}>
                {b.items.map((it, j) => (
                  <li key={j}>{inline(it, `${key}-${String(j)}`)}</li>
                ))}
              </List>
            );
          }
          default:
            return (
              <p key={key} style={{ margin: 0 }}>
                {b.lines.flatMap((l, j) =>
                  j ? [<br key={`br${String(j)}`} />, ...inline(l, `${key}-${String(j)}`)] : inline(l, `${key}-${String(j)}`),
                )}
              </p>
            );
        }
      })}
    </div>
  );
}
