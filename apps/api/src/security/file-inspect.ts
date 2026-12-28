import { gunzipSync, zstdDecompressSync } from 'node:zlib';
import { extensionOf, findLinks, type SecurityFindingCode } from '@sampledge/contracts';
import {
  BudgetError,
  readOle,
  readPdf,
  tarEntries,
  unpack,
  vbaSource,
  zipEnd,
  zipEntries,
  zipRead,
  type Budget,
} from './containers.js';
import {
  CLICK_SCRIPT_EXT,
  PROGRAM_EXT,
  SHORTCUT_EXT,
  asText,
  isDiskName,
  isPe,
  promisedFamilies,
  realType,
  trickyName,
  type RealType,
} from './file-type.js';

/**
 * Looks inside a file without running anything (docs/security.md → Files): its real type,
 * macros, scripts, hidden programs, archives inside archives, passwords, and the links in it.
 * It knows nothing about workspaces or rules; the gate decides what a finding means.
 */
export interface Inspection {
  type: RealType;
  findings: SecurityFindingCode[];
  /** Addresses in it, to be checked like links in a message. */
  links: string[];
}
export interface InspectLimits {
  depth: number;
  unpackedMb: number;
  entries: number;
}
export interface ByteSource {
  size: number;
  read(start: number, length: number): Promise<Buffer>;
}

/** Bigger files are read at both ends only; the virus scanner still gets every byte. */
export const WHOLE_BYTES = 64 * 1024 * 1024;
const END_BYTES = 4 * 1024 * 1024;
const MAX_LINKS = 200;

// The antivirus industry's harmless test file, in two halves so this file isn't one.
const EICAR = Buffer.from(
  'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR' + '-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*',
);

const AUTO_MACRO =
  /\b(auto_?(open|exec|close|exit|new)|document_(open|close|new|beforeclose)|workbook_(open|activate|beforeclose)|presentation_open)\b/i;
const MACRO_COMMAND =
  /\b(shell(execute)?|wscript|createobject|getobject|urldownloadtofile\w*|powershell|cmd(\.exe)?\s*\/c|mshta|regsvr32|rundll32|certutil|bitsadmin|virtualalloc|rtlmovememory|createthread|winhttp|xmlhttp|adodb\.stream|environ|callbyname|macscript|execute)\b/i;
const REMOTE_COMMAND =
  /\b(powershell|mshta|regsvr32|rundll32|certutil|bitsadmin|wscript|cscript)\b|cmd(\.exe)?\s*\/c/i;

const MEDIA = ['image', 'video', 'audio'];
/** Phones and recorders mix these up ("clip.gif" that is an MP4, sound in a .webm): harmless. */
const sameKind = (want: readonly string[], is: string) =>
  want.includes(is) || (MEDIA.includes(is) && want.some((w) => MEDIA.includes(w)));

class Reader {
  readonly found = new Set<SecurityFindingCode>();
  readonly links = new Set<string>();
  readonly budget: Budget;
  constructor(readonly limits: InspectLimits) {
    this.budget = { bytes: limits.unpackedMb * 1024 * 1024, entries: limits.entries };
  }
  add(...c: SecurityFindingCode[]) {
    c.forEach((x) => this.found.add(x));
  }
  link(...urls: string[]) {
    for (const u of urls) if (this.links.size < MAX_LINKS) this.links.add(u);
  }

  /** `depth` 0 is the uploaded file itself; everything deeper came out of it. */
  file(b: Buffer, name: string, depth: number): RealType {
    let type = realType(b);
    if (b.subarray(0, 4096).includes(EICAR)) this.add('malware');
    this.names(name, depth);
    switch (type.id) {
      case 'zip':
        type = this.zip(b, name, depth);
        break;
      case 'ole':
        type = this.ole(b, depth);
        break;
      case 'pdf':
        this.pdf(b, depth);
        break;
      case 'rtf':
        this.rtf(b);
        break;
      case 'svg':
        this.svg(b);
        break;
      case 'html':
        this.html(asText(b) ?? '');
        break;
      case 'tar':
        for (const e of tarEntries(b, this.budget.entries)) this.inner(e.data, e.name, depth);
        break;
      case 'gz':
      case 'zst': {
        const max = { maxOutputLength: Math.max(1, this.budget.bytes) };
        const out = unpack(
          () => (type.id === 'gz' ? gunzipSync(b, max) : zstdDecompressSync(b, max)),
          this.budget,
        );
        if (out)
          this.inner(
            out,
            name.replace(/\.(t?gz|zst)$/i, (m) => (/tgz/i.test(m) ? '.tar' : '')),
            depth,
          );
        else this.add('damaged');
        break;
      }
      case 'txt':
        this.text(b, name, depth);
        break;
    }
    if (type.family === 'program') this.add('program');
    if (type.family === 'shortcut') this.add('shortcut');
    if (type.family === 'disk' || isDiskName(name)) this.add('disk_image');
    if (type.family === 'unknown' && !promisedFamilies(name)) this.add('unknown_type');
    if (type.family === 'image') this.image(b);
    if (!['program', 'archive', 'text', 'disk'].includes(type.family)) this.stowaway(b);
    this.promise(type, name);
    return type;
  }

  private inner(b: Buffer, name: string, depth: number) {
    if (depth + 1 > this.limits.depth) {
      const t = realType(b);
      if (t.family === 'archive') return this.add('nested');
    }
    // Something without a name of its own type isn't worth holding an archive for.
    const before = new Set(this.found);
    const type = this.file(b, name, depth + 1);
    if (type.family === 'unknown' || type.family === 'data')
      for (const c of ['unknown_type', 'damaged'] as const)
        if (!before.has(c)) this.found.delete(c);
  }

  private names(name: string, depth: number) {
    const base = name.split('/').pop()!;
    const ext = extensionOf(base);
    if (trickyName(base)) this.add('disguised');
    if (SHORTCUT_EXT.has(ext)) this.add('shortcut');
    if (!PROGRAM_EXT.has(ext)) return;
    // Source code in an archive is ordinary; what starts with a double click isn't.
    if (depth === 0) this.add('program');
    else if (CLICK_SCRIPT_EXT.has(ext) || ext === 'sh') this.add('script_file');
    else this.add('program');
  }

  /** The name says one thing, the content another. */
  private promise(type: RealType, name: string) {
    const want = promisedFamilies(name);
    if (!want || sameKind(want, type.family)) return;
    if (['program', 'shortcut', 'disk'].includes(type.family)) return this.add('disguised');
    const ext = extensionOf(name);
    if (type.family === 'html' || type.family === 'svg') {
      // Banks and old systems export "Excel" files that are really tables in HTML.
      if (/^xls/.test(ext) || want.includes('text')) return this.add('mismatch');
      return this.add('disguised');
    }
    if (type.family === 'unknown') return this.add('damaged');
    if (type.family === 'text' && want.includes('document'))
      return this.add(/^(xls|doc|rtf)$/.test(ext) ? 'mismatch' : 'damaged');
    if (type.family === 'text') return this.add('damaged');
    if (type.family === 'archive') return this.add('hidden_content');
    this.add('mismatch');
  }

  /** A program or an archive attached to the end or middle of another file. */
  private stowaway(b: Buffer) {
    for (
      let i = b.indexOf('MZ', 1, 'latin1'), n = 0;
      i > 0 && n < 5000;
      i = b.indexOf('MZ', i + 1, 'latin1'), n++
    )
      if (isPe(b, i)) return this.add('hidden_content', 'program');
  }

  private image(b: Buffer) {
    if (zipEnd(b) > 0 && zipEntries(b, 1000)?.length) this.add('hidden_content');
    if (b.includes('<?php') || /<script[\s>]/i.test(b.toString('latin1')))
      this.add('hidden_content');
  }

  private zip(b: Buffer, name: string, depth: number): RealType {
    const list = zipEntries(b, this.budget.entries);
    if (!list) {
      this.add('damaged');
      return { id: 'zip', family: 'archive' };
    }
    if ((this.budget.entries -= list.length) < 0) throw new BudgetError('Too many files inside');
    const has = (re: RegExp) => list.some((e) => re.test(e.name));
    if (
      has(/^AndroidManifest\.xml$|^Payload\/[^/]+\.app\/|^META-INF\/MANIFEST\.MF$/) &&
      has(/\.(dex|class)$|^Payload\//)
    )
      return { id: 'app', family: 'program' };
    const office = has(/^\[Content_Types\]\.xml$/);
    const open = list.find((e) => e.name === 'mimetype');
    const odf = !!open && /opendocument/.test(zipRead(b, open, this.budget)?.toString() ?? '');
    if (list.some((e) => e.encrypted)) this.add('password');
    const scripts = list.filter((e) => CLICK_SCRIPT_EXT.has(extensionOf(e.name)));
    // Claimed sizes: a small file that says it holds a hundred gigabytes.
    const claimed = list.reduce((n, e) => n + e.size, 0);
    if (claimed > 100 * 1024 * 1024 && claimed > b.length * 200) this.add('bomb');
    for (const e of list) {
      if (e.encrypted) {
        this.names(e.name, depth + 1);
        continue;
      }
      if (e.name.endsWith('/') || this.found.has('bomb')) continue;
      const data = zipRead(b, e, this.budget);
      if (!data) {
        if (e.size && e.method === 8) this.add('damaged');
        else if (e.size) this.add('not_checked');
        continue;
      }
      if (office) this.officePart(e.name, data, depth);
      else if (odf) this.odfPart(e.name, data);
      else this.inner(data, e.name, depth);
    }
    // One lone script in an archive is how malware is mailed; a project folder isn't.
    if (
      !scripts.length ||
      (list.length > 20 && scripts.every((e) => extensionOf(e.name) === 'js'))
    ) {
      if (!this.shellOnly(list.map((e) => e.name))) this.found.delete('script_file');
    }
    if (!office && !odf) return { id: has(/^mimetype$/) ? 'epub' : 'zip', family: 'archive' };
    const plainName = /^(docx|xlsx|pptx|dotx|xltx|ppsx|potx)$/.test(extensionOf(name));
    if (plainName && has(/vbaProject\.bin$/i)) this.add('disguised');
    return {
      id: odf
        ? 'odf'
        : has(/^word\//)
          ? 'docx'
          : has(/^xl\//)
            ? 'xlsx'
            : has(/^ppt\//)
              ? 'pptx'
              : 'office',
      family: 'document',
    };
  }

  private shellOnly(names: string[]) {
    return names.length <= 3 && names.some((n) => extensionOf(n) === 'sh');
  }

  private officePart(name: string, data: Buffer, depth: number) {
    if (/vbaProject\.bin$/i.test(name)) return this.macros(data);
    if (/^xl\/macrosheets\//i.test(name)) return this.add('macro', 'macro_dangerous');
    if (/activeX\d*\.bin$/i.test(name)) return this.add('active_content');
    if (/\/embeddings\//i.test(name)) return this.inner(data, name, depth);
    if (!/\.(rels|xml)$/i.test(name)) {
      if (realType(data).family === 'program' || PROGRAM_EXT.has(extensionOf(name)))
        this.add('program', 'hidden_content');
      if (data.subarray(0, 4096).includes(EICAR)) this.add('malware');
      return;
    }
    if (/\.rels$/.test(name)) {
      for (const m of data.toString('utf8').matchAll(/<Relationship\b[^>]*>/g)) {
        const at = (k: string) =>
          new RegExp(`\\b${k}="([^"]*)"`).exec(m[0])?.[1]?.replace(/&amp;/g, '&') ?? '';
        if (at('TargetMode') !== 'External') continue;
        const [target, kind] = [at('Target'), at('Type').split('/').pop()!];
        if (/^https?:/i.test(target)) this.link(target);
        if (
          /^(attachedTemplate|oleObject|frame|subDocument)$/.test(kind) &&
          /^(https?|ftp|file):|^\\\\/i.test(target)
        )
          this.add('remote_content');
        if (/^(mhtml|ms-\w+|javascript|vbscript):|!x-usc:/i.test(target)) this.add('exploit');
      }
      return;
    }
    const xml = data.toString('utf8');
    if (/^(word|xl)\//.test(name)) {
      const code = [...xml.matchAll(/<w:instrText[^>]*>([^<]*)<|w:instr="([^"]*)"/g)]
        .map((m) => m[1] ?? m[2])
        .join('');
      if (/\bDDE(AUTO)?\b/i.test(code)) this.add('exploit');
      for (const m of code.matchAll(/HYPERLINK\s+(?:"|&quot;)(https?:[^"&\s]+)/gi))
        this.link(m[1]!);
      if (/<ddeLink\b/i.test(xml) && REMOTE_COMMAND.test(xml)) this.add('exploit');
      if (/<f>[^<]*(cmd|powershell|mshta)[^<]*\|[^<]*!/i.test(xml)) this.add('exploit');
    }
  }

  private odfPart(name: string, data: Buffer) {
    if (/^(Basic|Scripts)\//.test(name) && /\.(xba|py|js|bsh)$|script-l[cb]\.xml$/.test(name)) {
      this.add('macro');
      if (MACRO_COMMAND.test(data.toString('utf8'))) this.add('macro_dangerous');
    }
    if (name === 'content.xml')
      this.link(
        ...[...data.toString('utf8').matchAll(/xlink:href="(https?:[^"]+)"/g)].map((m) =>
          m[1]!.replace(/&amp;/g, '&'),
        ),
      );
  }

  private macros(bin: Buffer) {
    this.add('macro');
    const code = readOle(bin)
      ?.streams.map((s) => vbaSource(s.read()))
      .join('\n');
    if (code && AUTO_MACRO.test(code) && MACRO_COMMAND.test(code)) this.add('macro_dangerous');
  }

  private ole(b: Buffer, depth: number): RealType {
    const o = readOle(b);
    if (!o) {
      this.add('damaged');
      return { id: 'ole', family: 'document' };
    }
    // Installers: the same container with another class id.
    if (/^8[4-6]100c00/.test(o.classId)) return { id: 'msi', family: 'program' };
    const names = new Set(o.streams.map((s) => s.name));
    if (names.has('EncryptedPackage') || names.has('EncryptionInfo')) this.add('password');
    let code = '';
    for (const s of o.streams) {
      if (/^(_VBA_PROJECT|VBA)$/i.test(s.name)) this.add('macro');
      const data = s.read();
      code += vbaSource(data);
      if (s.name === '\x01Ole10Native') this.packed(data, depth);
      if (/^Equation Native$/i.test(s.name)) this.add('exploit');
      if (s.name === 'Workbook' || s.name === 'Book') this.oldExcel(data);
      if (s.name === 'WordDocument' && data.length > 12 && data.readUInt16LE(10) & 0x100)
        this.add('password');
    }
    if (code && AUTO_MACRO.test(code) && MACRO_COMMAND.test(code)) this.add('macro_dangerous');
    return { id: 'ole', family: 'document' };
  }

  /** Excel 97 records: a password, and Excel 4 macro sheets. */
  private oldExcel(b: Buffer) {
    for (let p = 0, n = 0; p + 4 <= b.length && n < 5000; n++) {
      const [id, len] = [b.readUInt16LE(p), b.readUInt16LE(p + 2)];
      if (id === 0x2f) return this.add('password');
      if (id === 0x85 && b[p + 9] === 1) this.add('macro', 'macro_dangerous');
      p += 4 + len;
    }
  }

  /** A file wrapped as an object in a document ("click the icon to open"). */
  private packed(b: Buffer, depth: number) {
    const zero = (from: number) => {
      const i = b.indexOf(0, from);
      return i < 0 ? b.length : i;
    };
    const labelEnd = zero(6);
    const name = b
      .subarray(labelEnd + 1, zero(labelEnd + 1))
      .toString('latin1')
      .split('\\')
      .pop()!;
    const ext = extensionOf(name);
    if (PROGRAM_EXT.has(ext) || SHORTCUT_EXT.has(ext)) this.add('program', 'hidden_content');
    const i = b.indexOf('MZ', 0, 'latin1');
    if (i >= 0 && isPe(b, i)) this.add('program', 'hidden_content');
    void depth;
  }

  private pdf(b: Buffer, depth: number) {
    const { structure: s, files } = readPdf(b, this.budget);
    if (/\/Encrypt\b/.test(s)) this.add('password');
    if (/\/Launch\b/.test(s)) this.add('exploit');
    const js = /\/JavaScript\b|\/JS\b/.test(s);
    if (js) this.add('active_content');
    if (
      js &&
      /\b(unescape|eval|util\.printf|Collab\.|getAnnots|exportDataObject|launchURL)\b/.test(s)
    )
      this.add('dangerous_script');
    if (/\/(RichMedia|XFA)\b/.test(s) && js) this.add('active_content');
    for (const m of s.matchAll(/\/URI\s*\((https?:(?:\\.|[^\\)])*)\)/gi))
      this.link(m[1]!.replace(/\\(.)/g, '$1'));
    const names = [...s.matchAll(/\/U?F\s*\(((?:\\.|[^\\)])*)\)/g)].map((m) => m[1]!);
    if (files.length && names.some((n) => PROGRAM_EXT.has(extensionOf(n))))
      this.add('program', 'hidden_content');
    files.forEach((f, i) =>
      this.inner(f, files.length === 1 ? (names[0] ?? 'attached') : `attached-${i}`, depth),
    );
  }

  private rtf(b: Buffer) {
    const s = b.toString('latin1');
    if (/\\object\b|\\objdata\b/.test(s)) this.add('active_content');
    if (/\\objupdate\b|\\objautlink\b/.test(s)) this.add('exploit');
    if (/\\\*\\template\s+https?:/i.test(s)) this.add('remote_content');
    if (/\bDDEAUTO\b/.test(s)) this.add('exploit');
    this.link(...[...s.matchAll(/HYPERLINK\s+"(https?:[^"]+)"/gi)].map((m) => m[1]!));
  }

  private svg(b: Buffer) {
    const s = asText(b) ?? '';
    if (
      /<script\b|<foreignObject\b|\bon[a-z]+\s*=\s*["']|(href|src)\s*=\s*["']\s*(javascript|data:text\/html)/i.test(
        s,
      )
    )
      this.add('dangerous_script');
    this.link(
      ...[...s.matchAll(/href\s*=\s*["'](https?:[^"']+)["']/gi)]
        .map((m) => m[1]!)
        .filter((u) => !/w3\.org/.test(u)),
    );
  }

  html(s: string) {
    this.add('active_content');
    const scripts = [...s.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
      .map((m) => m[1]!)
      .join('\n');
    const builds = /new\s+Blob\b|msSaveOrOpenBlob|createObjectURL|\.download\s*=/.test(scripts);
    const unpacks = /\batob\s*\(|unescape\s*\(|fromCharCode|\beval\s*\(/.test(scripts);
    // A page that builds a file out of its own text, or hides its script: how HTML mails smuggle.
    if (
      (builds && unpacks) ||
      (unpacks && /[A-Za-z0-9+/=]{2000,}|(%[0-9a-f]{2}){200,}/i.test(scripts))
    )
      this.add('dangerous_script');
    if (/ActiveXObject|WScript\.|vbscript:/i.test(s)) this.add('dangerous_script');
    // A sign-in form in an attachment is never honest.
    if (/<input\b[^>]*type\s*=\s*["']?password/i.test(s)) this.add('fake_login');
    this.link(
      ...[...s.matchAll(/\b(?:href|src|action)\s*=\s*["'](https?:[^"']+)["']/gi)].map((m) =>
        m[1]!.replace(/&amp;/g, '&'),
      ),
      ...[...s.matchAll(/http-equiv\s*=\s*["']?refresh[^>]*url=([^"'>\s]+)/gi)].map((m) => m[1]!),
    );
  }

  private text(b: Buffer, name: string, depth: number) {
    const s = asText(b) ?? '';
    const ext = extensionOf(name);
    if (s.startsWith('#!') && promisedFamilies(name)) this.add('disguised', 'program');
    if (
      /^(csv|tsv|txt|xls|slk|iqy)$/.test(ext) &&
      /(^|[,;\t"])\s*[=+@-]\s*[^\n,;]*(cmd|powershell|mshta|rundll32|DDE)\b[^\n]*[|!(]/im.test(s)
    )
      this.add('exploit');
    this.link(...findLinks(s.slice(0, 2_000_000)));
    if (/^(eml|mht|mhtml)$/.test(ext) || /^(MIME-Version|Received|From):/im.test(s.slice(0, 500)))
      this.mail(s, depth);
  }

  private mail(s: string, depth: number) {
    for (const m of s.matchAll(
      /Content-[\s\S]{0,600}?Content-Transfer-Encoding:\s*base64[\s\S]{0,400}?\r?\n\r?\n([A-Za-z0-9+/=\r\n]+)/gi,
    )) {
      if (--this.budget.entries < 0) throw new BudgetError('Too many files inside');
      const file = /name="?([^"\r\n;]+)/i.exec(m[0])?.[1] ?? 'part';
      this.inner(Buffer.from(m[1]!, 'base64'), file, depth);
    }
  }
}

/** Inspects bytes already in memory. */
export function inspectBuffer(b: Buffer, name: string, limits: InspectLimits): Inspection {
  const r = new Reader(limits);
  let type = realType(b);
  try {
    type = r.file(b, name, 0);
  } catch (e) {
    // Ran over the budget, or is broken in a way nothing expected: never "fine".
    r.add(e instanceof BudgetError ? 'bomb' : 'not_checked');
  }
  if (!b.length) r.add('damaged');
  return { type, findings: [...r.found], links: [...r.links] };
}

/** Reads a stored file and inspects it. Very big ones are read at both ends. */
export async function inspectFile(
  src: ByteSource,
  name: string,
  limits: InspectLimits,
): Promise<Inspection> {
  if (src.size <= WHOLE_BYTES) return inspectBuffer(await src.read(0, src.size), name, limits);
  const head = await src.read(0, END_BYTES);
  const type = realType(head);
  const media = ['video', 'audio', 'image', 'data'].includes(type.family);
  const r = new Reader(limits);
  if (!media) r.add('too_big');
  if (type.family === 'program') r.add('program');
  if (type.family === 'disk') r.add('disk_image');
  if (trickyName(name)) r.add('disguised');
  if (type.family === 'unknown') r.add(promisedFamilies(name) ? 'damaged' : 'unknown_type');
  const want = promisedFamilies(name);
  if (want && type.family !== 'unknown' && !sameKind(want, type.family))
    r.add(type.family === 'program' ? 'disguised' : 'mismatch');
  return { type, findings: [...r.found], links: [] };
}
