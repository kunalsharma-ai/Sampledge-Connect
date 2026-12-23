import {
  khFileName,
  khHtmlPage,
  type KhDoc,
  type KhExportFormat,
  type KhLayout,
} from '@sampledge/contracts';

/**
 * Downloads and printing (docs/knowledge-hub.md → Downloads). PDF, Word, web page, Markdown and
 * text are made by the server; pictures of a note and the print view are made here.
 */

export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** The note as a page in a hidden frame, with its fonts and pictures ready. */
async function frame(html: string, width: number): Promise<HTMLIFrameElement> {
  const f = document.createElement('iframe');
  f.setAttribute('aria-hidden', 'true');
  f.tabIndex = -1;
  f.style.cssText = `position:fixed;left:-20000px;top:0;width:${width}px;height:1000px;border:0`;
  const loaded = new Promise((r) => f.addEventListener('load', r, { once: true }));
  f.srcdoc = html;
  document.body.append(f);
  await loaded;
  await f.contentDocument!.fonts?.ready;
  return f;
}

type Files = Record<string, string | null>;

export async function printNote(title: string, doc: KhDoc, files: Files, layout: KhLayout) {
  const f = await frame(
    khHtmlPage(title, doc, (id) => files[id] ?? null, layout),
    900,
  );
  const w = f.contentWindow!;
  // Chrome names the PDF after the page that prints.
  const before = document.title;
  document.title = title || before;
  w.addEventListener('afterprint', () => f.remove(), { once: true });
  w.focus();
  w.print();
  document.title = before;
  setTimeout(() => f.remove(), 5 * 60_000);
}

const asDataUrl = async (url: string): Promise<string | null> => {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((done, no) => {
      const r = new FileReader();
      r.onload = () => done(r.result as string);
      r.onerror = () => no(r.error);
      r.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
};

const WIDTH = 860;
/** Browsers stop at about 16,000 pixels; a longer note becomes several pictures. */
const SLICE = 7000;

/** Pictures of the note, top to bottom. */
export async function notePictures(
  title: string,
  doc: KhDoc,
  files: Files,
  format: 'png' | 'jpg',
): Promise<Blob[]> {
  // A picture can't load others while it is drawn: put their data into it.
  const used = new Set<string>();
  JSON.stringify(doc, (_k, v: unknown) => {
    const n = v as { type?: string; attrs?: { fileId?: string } } | null;
    if (n && typeof n === 'object' && n.type === 'image' && n.attrs?.fileId)
      used.add(n.attrs.fileId);
    return v;
  });
  const data: Files = {};
  await Promise.all(
    [...used].map(async (id) => {
      data[id] = files[id] ? await asDataUrl(files[id]!) : null;
    }),
  );
  const f = await frame(
    khHtmlPage(title, doc, (id) => data[id] ?? null),
    WIDTH,
  );
  try {
    const d = f.contentDocument!;
    await Promise.all([...d.images].map((i) => i.decode().catch(() => undefined)));
    const height = Math.ceil(d.documentElement.scrollHeight);
    const css = [...d.querySelectorAll('style')].map((s) => s.textContent).join('\n');
    const body = new XMLSerializer().serializeToString(d.querySelector('main')!);
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}">` +
      `<foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="background:#fff;min-height:${height}px">` +
      `<style>${css.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</style>${body}</div></foreignObject></svg>`;
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await img.decode();
    const out: Blob[] = [];
    for (let y = 0; y < height; y += SLICE) {
      const h = Math.min(SLICE, height - y);
      const c = document.createElement('canvas');
      c.width = WIDTH * 2;
      c.height = h * 2;
      const g = c.getContext('2d')!;
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, c.width, c.height);
      g.scale(2, 2);
      g.drawImage(img, 0, -y);
      const blob = await new Promise<Blob | null>((r) =>
        c.toBlob(r, format === 'jpg' ? 'image/jpeg' : 'image/png', 0.92),
      );
      if (!blob) throw new Error('This browser could not make the picture. Try PDF instead.');
      out.push(blob);
    }
    return out;
  } finally {
    f.remove();
  }
}

export const KH_FORMAT_LABEL: Record<KhExportFormat, { name: string; hint: string }> = {
  pdf: { name: 'PDF', hint: 'Best for sending and printing' },
  docx: { name: 'Word (.docx)', hint: 'Goes on being editable' },
  html: { name: 'Web page (.html)', hint: 'One file, pictures inside' },
  md: { name: 'Markdown (.md)', hint: 'For wikis and code tools' },
  txt: { name: 'Plain text (.txt)', hint: 'Only the words' },
  png: { name: 'Picture (.png)', hint: 'Sharp, for chats and slides' },
  jpg: { name: 'Picture (.jpg)', hint: 'Smaller file' },
};

export async function downloadNote(
  note: { title: string; doc: KhDoc; files: Files },
  format: KhExportFormat,
  fromServer: () => Promise<Blob>,
) {
  if (format !== 'png' && format !== 'jpg')
    return saveBlob(await fromServer(), khFileName(note.title, format));
  const list = await notePictures(note.title, note.doc, note.files, format);
  list.forEach((b, i) =>
    saveBlob(b, khFileName(list.length > 1 ? `${note.title} ${i + 1}` : note.title, format)),
  );
}
