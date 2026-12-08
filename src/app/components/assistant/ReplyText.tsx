import { Fragment, type ReactNode } from 'react';

/** Inline marks the model uses: **bold**, *italic*, `code`. Built as React nodes, never as HTML. */
function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const pattern = /\*\*(.+?)\*\*|`([^`]+)`|(?<![\w*])\*(?!\s)(.+?)\*(?!\w)/g;
  let last = 0, match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    if (match.index > last) out.push(text.slice(last, match.index));
    out.push(match[1] != null ? <strong key={match.index}>{match[1]}</strong> : match[2] != null ? <code key={match.index}>{match[2]}</code> : <em key={match.index}>{match[3]}</em>);
    last = match.index + match[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** A reply as short paragraphs and lists, so the model's light Markdown reads cleanly (no stray asterisks). */
export function ReplyText({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null, para: string[] = [];
  const flushPara = () => { if (para.length) blocks.push(<p key={blocks.length}>{para.map((line, i) => <Fragment key={i}>{i > 0 && <br />}{inline(line)}</Fragment>)}</p>); para = []; };
  const flushList = () => {
    if (!list) return;
    const items = list.items.map((item, i) => <li key={i}>{inline(item)}</li>);
    blocks.push(list.ordered ? <ol key={blocks.length}>{items}</ol> : <ul key={blocks.length}>{items}</ul>);
    list = null;
  };
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd(), item = /^\s*(?:(\d+)[.)]|[-*•])\s+(.*)$/.exec(line);
    if (item) {
      flushPara();
      const ordered = item[1] != null;
      if (list && list.ordered !== ordered) flushList();
      (list ??= { ordered, items: [] }).items.push(item[2]);
    } else if (!line.trim()) { flushPara(); flushList(); }
    else if (list && /^\s{2,}/.test(raw)) list.items[list.items.length - 1] += ' ' + line.trim();
    else { flushList(); para.push(line.replace(/^#{1,6}\s+/, '')); }
  }
  flushPara(); flushList();
  return <div className="cai-text">{blocks}</div>;
}
