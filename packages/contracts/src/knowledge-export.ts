import {
  DEFAULT_KH_LAYOUT,
  khEmbedUrl,
  khPaper,
  khSafeHref,
  type KhDoc,
  type KhLayout,
  type KhMark,
  type KhNode,
} from './knowledge.js';

/**
 * Knowledge Hub documents as HTML, Markdown and plain text (docs/knowledge-hub.md → Download).
 * PDF and Word are drawn by the server from the same tree (apps/api/src/knowledge).
 */
export const KH_EXPORT_FORMATS = ['pdf', 'docx', 'txt', 'html', 'md', 'png', 'jpg'] as const;
export type KhExportFormat = (typeof KH_EXPORT_FORMATS)[number];

/** Address of a picture or file by its id (a link or data: URL); null when it can't be had. */
export type KhFileSrc = (fileId: string) => string | null | undefined;

const esc = (s: unknown) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // Not allowed in XML, which the picture export goes through.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

const css = (o: Record<string, string | undefined | false>) => {
  const s = Object.entries(o)
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}:${v}`)
    .join(';');
  return s ? ` style="${esc(s)}"` : '';
};

function markHtml(inner: string, m: KhMark): string {
  const a = m.attrs ?? {};
  switch (m.type) {
    case 'bold':
      return `<strong>${inner}</strong>`;
    case 'italic':
      return `<em>${inner}</em>`;
    case 'underline':
      return `<u>${inner}</u>`;
    case 'strike':
      return `<s>${inner}</s>`;
    case 'code':
      return `<code>${inner}</code>`;
    case 'subscript':
      return `<sub>${inner}</sub>`;
    case 'superscript':
      return `<sup>${inner}</sup>`;
    case 'highlight':
      return `<mark${css({ background: (a['color'] as string) ?? '#fef08a' })}>${inner}</mark>`;
    case 'link': {
      const href = khSafeHref(a['href']);
      return href ? `<a href="${esc(href)}" rel="noopener noreferrer">${inner}</a>` : inner;
    }
    case 'textStyle': {
      const st = css({
        color: a['color'] as string,
        'background-color': a['backgroundColor'] as string,
        'font-size': a['fontSize'] as string,
        'font-family': a['fontFamily'] as string,
        'line-height': a['lineHeight'] as string,
      });
      return st ? `<span${st}>${inner}</span>` : inner;
    }
  }
  return inner;
}

/** The document's body as safe HTML (every value escaped; only the known node types). */
export function khToHtml(node: KhNode, src: KhFileSrc = () => null): string {
  const kids = (n: KhNode) => (n.content ?? []).map((c) => khToHtml(c, src)).join('');
  const a = node.attrs ?? {};
  const block = css({
    'text-align': a['textAlign'] as string,
    'margin-left': a['indent'] ? `${Number(a['indent']) * 2}em` : undefined,
    'line-height': a['lineHeight'] as string,
  });
  switch (node.type) {
    case 'doc':
      return kids(node);
    case 'text':
      return (node.marks ?? []).reduce(markHtml, esc(node.text));
    case 'paragraph':
      return `<p${block}>${kids(node) || '<br/>'}</p>`;
    case 'heading': {
      const l = Math.min(6, Math.max(1, Number(a['level']) || 2));
      return `<h${l}${block}>${kids(node)}</h${l}>`;
    }
    case 'bulletList':
      return `<ul>${kids(node)}</ul>`;
    case 'orderedList': {
      const start = Number(a['start'] ?? 1);
      return `<ol${start !== 1 ? ` start="${start}"` : ''}${a['type'] ? ` type="${esc(a['type'])}"` : ''}>${kids(node)}</ol>`;
    }
    case 'listItem':
      return `<li>${kids(node)}</li>`;
    case 'taskList':
      return `<ul class="tasks">${kids(node)}</ul>`;
    case 'taskItem':
      return `<li class="${a['checked'] ? 'done' : 'open'}"><span class="box">${a['checked'] ? '✓' : ''}</span><div>${kids(node)}</div></li>`;
    case 'blockquote':
      return `<blockquote>${kids(node)}</blockquote>`;
    case 'codeBlock':
      return `<pre><code>${kids(node)}</code></pre>`;
    case 'horizontalRule':
      return '<hr/>';
    case 'hardBreak':
      return '<br/>';
    case 'emoji':
      return esc(a['emoji']);
    case 'image': {
      const url = typeof a['fileId'] === 'string' ? src(a['fileId']) : (a['src'] as string);
      const align = a['align'] as string | undefined;
      const body = url
        ? `<img src="${esc(url)}" alt="${esc(a['alt'])}"${a['width'] ? ` width="${Number(a['width'])}"` : ''}/>`
        : `<em>[Picture${a['alt'] ? `: ${esc(a['alt'])}` : ''}]</em>`;
      return `<figure${css({ 'text-align': align })}>${body}</figure>`;
    }
    case 'fileAttachment': {
      const url = src(String(a['fileId']));
      const name = `📎 ${esc(a['name'])}`;
      return `<p class="file">${url && !url.startsWith('data:') ? `<a href="${esc(url)}">${name}</a>` : name}</p>`;
    }
    case 'embed': {
      const e = khEmbedUrl(a['url']);
      return e
        ? `<p class="file"><a href="${esc(a['url'])}" rel="noopener noreferrer">▶ ${esc(e.label)}: ${esc(a['url'])}</a></p>`
        : '';
    }
    case 'columns':
      return `<div class="cols">${kids(node)}</div>`;
    case 'column':
      return `<div class="col">${kids(node)}</div>`;
    case 'table':
      return `<table><tbody>${kids(node)}</tbody></table>`;
    case 'tableRow':
      return `<tr>${kids(node)}</tr>`;
    case 'tableCell':
    case 'tableHeader': {
      const tag = node.type === 'tableHeader' ? 'th' : 'td';
      const cw = Array.isArray(a['colwidth']) ? Number((a['colwidth'] as number[])[0]) : 0;
      const span =
        (Number(a['colspan']) > 1 ? ` colspan="${Number(a['colspan'])}"` : '') +
        (Number(a['rowspan']) > 1 ? ` rowspan="${Number(a['rowspan'])}"` : '');
      return `<${tag}${span}${css({ width: cw ? `${cw}px` : undefined, 'background-color': a['backgroundColor'] as string })}>${kids(node)}</${tag}>`;
    }
  }
  return kids(node);
}

/** The look of exported and printed notes: ink on paper, whatever theme the app is in. */
export const KH_PRINT_CSS = `
.kh-doc{font-family:-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:#111827;overflow-wrap:anywhere}
.kh-doc *{box-sizing:border-box}
.kh-doc h1,.kh-doc h2,.kh-doc h3,.kh-doc h4,.kh-doc h5,.kh-doc h6{line-height:1.3;margin:1.1em 0 .4em;break-after:avoid;font-weight:700}
.kh-doc h1{font-size:1.8em}.kh-doc h2{font-size:1.4em}.kh-doc h3{font-size:1.2em}.kh-doc h4,.kh-doc h5,.kh-doc h6{font-size:1.05em}
.kh-doc>:first-child{margin-top:0}
.kh-doc p{margin:.45em 0}.kh-doc ul,.kh-doc ol{margin:.4em 0;padding-left:1.7em}
.kh-doc ul{list-style:disc}.kh-doc ol{list-style:decimal}.kh-doc ol[type=a]{list-style:lower-alpha}.kh-doc ol[type=i]{list-style:lower-roman}
.kh-doc li>p{margin:.1em 0}
.kh-doc ul.tasks{list-style:none;padding-left:.2em}
.kh-doc ul.tasks>li{display:flex;gap:.6em;align-items:flex-start}
.kh-doc ul.tasks>li>div{flex:1;min-width:0}
.kh-doc .box{flex:none;width:1.05em;height:1.05em;margin-top:.3em;border:1.5px solid #6b7280;border-radius:3px;font-size:.9em;line-height:1;text-align:center;color:#047857}
.kh-doc li.done>div{color:#6b7280;text-decoration:line-through}
.kh-doc blockquote{margin:.7em 0;padding:.1em 0 .1em 1em;border-left:3px solid #6366f1;color:#4b5563;font-style:italic}
.kh-doc pre{background:#f3f4f6;border:1px solid #e5e7eb;border-radius:8px;padding:.8em 1em;white-space:pre-wrap;font-size:.88em}
.kh-doc code{font-family:ui-monospace,Menlo,Consolas,monospace;background:#f3f4f6;border-radius:4px;padding:.05em .3em}
.kh-doc pre code{background:none;padding:0}
.kh-doc mark{color:#111827;border-radius:3px;padding:0 .1em}
.kh-doc a{color:#1d4ed8;text-decoration:underline}
.kh-doc hr{border:0;border-top:1.5px solid #d1d5db;margin:1.3em 0}
.kh-doc figure{margin:.7em 0;break-inside:avoid}.kh-doc img{max-width:100%;height:auto;border-radius:6px;display:inline-block}
.kh-doc table{border-collapse:collapse;width:100%;table-layout:fixed;margin:.8em 0}
.kh-doc td,.kh-doc th{border:1px solid #cbd5e1;padding:.4em .6em;vertical-align:top;text-align:left}
.kh-doc th{background:#eef2ff;font-weight:650}.kh-doc td>p,.kh-doc th>p{margin:0}
.kh-doc tr{break-inside:avoid}
.kh-doc .cols{display:flex;gap:1.5em}.kh-doc .col{flex:1;min-width:0}
.kh-doc .file{padding:.5em .8em;border:1px solid #e5e7eb;border-radius:8px;background:#f9fafb}
`.trim();

/** One self-contained web page. */
export function khHtmlPage(
  title: string,
  doc: KhDoc,
  src?: KhFileSrc,
  layout: KhLayout = DEFAULT_KH_LAYOUT,
): string {
  const { width, height, margin } = khPaper(layout);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${esc(title)}</title>
<style>
@page{size:${width}pt ${height}pt;margin:${margin}pt}
body{margin:0;background:#fff}
main{max-width:${layout.page === 'wide' ? 1200 : 820}px;margin:0 auto;padding:40px 24px}
@media print{main{max-width:none;padding:0}}
.kh-title{font-size:2em;line-height:1.2;margin:0 0 .6em;font-weight:750}
${KH_PRINT_CSS}
</style>
</head>
<body>
<main class="kh-doc">
<h1 class="kh-title">${esc(title)}</h1>
${khToHtml(doc, src)}
</main>
</body>
</html>
`;
}

const mdText = (s: string) => s.replace(/([\\`*_[\]<>~|])/g, '\\$1');

/** GitHub-style Markdown. What Markdown has no way to say (colours, sizes) is left out. */
export function khToMarkdown(doc: KhDoc, src: KhFileSrc = () => null): string {
  const inline = (n: KhNode): string =>
    (n.content ?? [])
      .map((c) => {
        if (c.type === 'hardBreak') return '  \n';
        if (c.type === 'emoji') return String(c.attrs?.['emoji'] ?? '');
        if (c.type !== 'text') return inline(c);
        const raw = c.text ?? '';
        const has = (t: string) => c.marks?.some((m) => m.type === t);
        const link = c.marks?.find((m) => m.type === 'link');
        // Markers must touch the words, so spaces at the ends go outside them.
        const [, pre = '', body = '', post = ''] = /^(\s*)([\s\S]*?)(\s*)$/.exec(raw) ?? [];
        if (!body) return raw;
        let t = has('code') ? `\`${body.replace(/`/g, 'ˋ')}\`` : mdText(body);
        if (has('bold')) t = `**${t}**`;
        if (has('italic')) t = `*${t}*`;
        if (has('strike')) t = `~~${t}~~`;
        if (has('underline')) t = `<u>${t}</u>`;
        if (has('subscript')) t = `<sub>${t}</sub>`;
        if (has('superscript')) t = `<sup>${t}</sup>`;
        const href = link && khSafeHref(link.attrs?.['href']);
        if (href) t = `[${t}](${href.replace(/[()\s]/g, encodeURIComponent)})`;
        return pre + t + post;
      })
      .join('');
  const pad = (s: string, by: string) =>
    s
      .split('\n')
      .map((l, i) => (i && l ? by + l : l))
      .join('\n');
  const list = (n: KhNode, bullet: (i: number, item: KhNode) => string) =>
    (n.content ?? [])
      .map((item, i) => {
        const b = bullet(i, item);
        return b + pad(blocks(item.content ?? [], '\n'), ' '.repeat(Math.min(4, b.length)));
      })
      .join('\n');
  const one = (n: KhNode): string => {
    const a = n.attrs ?? {};
    switch (n.type) {
      case 'paragraph':
        return inline(n).replace(/^(\s*)([#>+-]|\d+\.)(?=\s)/, '$1\\$2');
      case 'heading':
        return `${'#'.repeat(Math.min(6, Number(a['level']) || 2))} ${inline(n)}`;
      case 'bulletList':
        return list(n, () => '- ');
      case 'orderedList':
        return list(n, (i) => `${Number(a['start'] ?? 1) + i}. `);
      case 'taskList':
        return list(n, (_, it) => (it.attrs?.['checked'] ? '- [x] ' : '- [ ] '));
      case 'blockquote':
        return blocks(n.content ?? [])
          .split('\n')
          .map((l) => `> ${l}`.trimEnd())
          .join('\n');
      case 'codeBlock': {
        const code = (n.content ?? []).map((c) => c.text ?? '').join('');
        const fence = code.includes('```') ? '~~~~' : '```';
        return `${fence}${(a['language'] as string) ?? ''}\n${code}\n${fence}`;
      }
      case 'horizontalRule':
        return '---';
      case 'image': {
        const url = a['fileId'] ? src(String(a['fileId'])) : (a['src'] as string);
        return `![${mdText(String(a['alt'] ?? 'Picture'))}](${url ?? ''})`;
      }
      case 'fileAttachment': {
        const url = src(String(a['fileId']));
        return url
          ? `[📎 ${mdText(String(a['name']))}](${url})`
          : `📎 ${mdText(String(a['name']))}`;
      }
      case 'embed':
        return `<${String(a['url'])}>`;
      case 'table': {
        const rows = (n.content ?? []).map((r) =>
          (r.content ?? []).flatMap((c) => [
            blocks(c.content ?? [])
              .replace(/\n+/g, '<br>')
              .trim(),
            // Merged cells: Markdown has none, so the rest stay empty.
            ...Array<string>(Math.max(0, Number(c.attrs?.['colspan'] ?? 1) - 1)).fill(''),
          ]),
        );
        const w = Math.max(1, ...rows.map((r) => r.length));
        const row = (r: string[]) =>
          `| ${Array.from({ length: w }, (_, i) => r[i] ?? '').join(' | ')} |`;
        const headed = n.content?.[0]?.content?.every((c) => c.type === 'tableHeader');
        const head = headed ? rows[0]! : [];
        return [row(head), `|${' --- |'.repeat(w)}`, ...rows.slice(headed ? 1 : 0).map(row)].join(
          '\n',
        );
      }
      default:
        return blocks(n.content ?? []);
    }
  };
  const blocks = (list: KhNode[], gap = '\n\n') => list.map(one).join(gap);
  return `${blocks(doc.content ?? [])
    .replace(/\n{3,}/g, '\n\n')
    .trim()}\n`;
}

/** Plain text people can read: bullets, numbers, ticks and table columns kept. */
export function khToPlainText(doc: KhDoc): string {
  const inline = (n: KhNode): string =>
    (n.content ?? [])
      .map((c) =>
        c.type === 'text'
          ? (c.text ?? '')
          : c.type === 'hardBreak'
            ? '\n'
            : c.type === 'emoji'
              ? String(c.attrs?.['emoji'] ?? '')
              : inline(c),
      )
      .join('');
  const list = (n: KhNode, depth: number, b: (i: number, it: KhNode) => string): string =>
    (n.content ?? [])
      .map((it, i) => {
        const [first, ...rest] = it.content ?? [];
        const head = `${'  '.repeat(depth)}${b(i, it)}${first ? one(first, depth + 1).trimStart() : ''}`;
        return [head, ...rest.map((r) => one(r, depth + 1))].join('\n');
      })
      .join('\n');
  const one = (n: KhNode, depth = 0): string => {
    const a = n.attrs ?? {};
    switch (n.type) {
      case 'paragraph':
      case 'heading':
      case 'codeBlock':
        return inline(n);
      case 'bulletList':
        return list(n, depth, () => '• ');
      case 'orderedList':
        return list(n, depth, (i) => `${Number(a['start'] ?? 1) + i}. `);
      case 'taskList':
        return list(n, depth, (_, it) => (it.attrs?.['checked'] ? '[x] ' : '[ ] '));
      case 'horizontalRule':
        return '--------';
      case 'image':
        return `[Picture${a['alt'] ? `: ${String(a['alt'])}` : ''}]`;
      case 'fileAttachment':
        return `[File: ${String(a['name'])}]`;
      case 'embed':
        return String(a['url']);
      case 'table':
        return (n.content ?? [])
          .map((r) =>
            (r.content ?? [])
              .map((c) =>
                (c.content ?? [])
                  .map((x) => one(x))
                  .join(' ')
                  .replace(/\s*\n\s*/g, ' '),
              )
              .join('\t'),
          )
          .join('\n');
      default:
        return (n.content ?? []).map((c) => one(c, depth)).join('\n');
    }
  };
  return `${(doc.content ?? [])
    .map((n) => one(n))
    .join('\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()}\n`;
}

/** A file name every system accepts. */
export const khFileName = (title: string, ext: string) =>
  `${
    title
      // eslint-disable-next-line no-control-regex
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[. ]+|[. ]+$/g, '')
      .slice(0, 100) || 'Note'
  }.${ext}`;
