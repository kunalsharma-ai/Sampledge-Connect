import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Readable } from 'node:stream';
import type { Request } from 'express';
import type { Redis } from 'ioredis';
import {
  SAFETY_SURFACE_LABELS,
  SECURITY_FINDINGS,
  extensionOf,
  securityWords,
  type LinkVerdict,
  type SafetySurface,
  type SecurityFindingCode,
  type SecurityLevel,
  type SecurityNotice,
  type SecurityPolicy,
} from '@sampledge/contracts';
import { TextGuard } from '../safety/text-guard.service.js';
import { AppError } from '../common/errors.js';
import { FILE_STORAGE, type FileStorage } from '../attachments/file-storage.js';
import type { AttachmentDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { encryptSecret, decryptSecret } from '../integration-settings/cipher.js';
import { REDIS } from '../redis/redis.module.js';
import { limiter } from '../safety/media/tools.js';
import { Antivirus } from './antivirus.service.js';
import { clamFinding } from './clamd.js';
import { inspectFile, type ByteSource, type Inspection } from './file-inspect.js';
import { trickyName } from './file-type.js';
import { Incidents } from './incidents.service.js';
import { verdictOf } from './levels.js';
import { inspectLink, isInternal, openLink, type LinkOpener } from './link-inspect.js';
import { qrLinks } from './qr.js';
import { Reputation } from './reputation.service.js';
import { SecuritySettings } from './security-settings.service.js';
import { securityStore, type FileVerdictDoc } from './store.js';

/** Raise when the file inspector learns something: files checked with older rules are checked again. */
export const RULES_VERSION = 1;
const DAY = 86_400_000;
/** A book's file from MADP (learning/library-file.ts keeps its words and its cover, nothing else). */
const BOOK_FILE = /\/v1\/panel-network\/admin\/library\/books\/[^/]+\/file(\?|$)/;
/** From fine to worst. */
const RANK: SecurityLevel[] = ['safe', 'low', 'unverified', 'suspicious', 'high', 'critical'];
const LINKS_PER_SEND = 20;
/** Links inside a document that are opened; the others are read only. */
const LINKS_OPENED_PER_FILE = 5;
const ACK_SECONDS = 24 * 3600;

/** Who sends, and where to. Without a person: guests, booking pages, appeals. */
export interface Sender {
  tenantId: string | null;
  userId: string | null;
}
export interface Going {
  surface: SafetySurface | string;
  conversationId?: string | null;
  attachmentId?: string | null;
  /** Read for its words and thrown away: scripts in it never reach anybody, the rest still counts. */
  readOnce?: boolean;
}
export interface FileFacts {
  fileName: string;
  mimeType: string;
  size: number;
  sha256: string;
}
export interface OpenFile {
  open(range?: { start: number; end: number }): Readable;
}

async function bytesOf(s: Readable): Promise<Buffer> {
  const parts: Buffer[] = [];
  for await (const c of s) parts.push(c as Buffer);
  return Buffer.concat(parts);
}
async function hashOf(s: Readable): Promise<string> {
  const h = createHash('sha256');
  for await (const c of s) h.update(c as Buffer);
  return h.digest('hex');
}
const sha = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');
/** How a person's address becomes a key: the same page, whatever comes after "#". */
export const linkKey = (url: string) => `link:${sha(url.replace(/#.*$/, ''))}`;
export const fileKey = (sha256: string) => `file:${sha256}`;

/**
 * The one gate for every file and every link (docs/security.md). Every path that takes a file or
 * an address calls it on the server, before anyone else can get it; it returns quietly or throws
 * SECURITY_BLOCKED / SCAN_PENDING. Clients only show what it decided.
 */
@Injectable()
export class SecurityGate {
  private readonly log = new Logger('SecurityGate');
  private readonly slot = limiter(3);
  private readonly running = new Map<string, Promise<FileVerdictDoc | null>>();
  /** Replaced in tests: a small made-up internet. */
  opener: LinkOpener = openLink;
  /** How long a request waits for a scan before the client is asked to come back. */
  patienceMs = 20_000;

  constructor(
    private readonly db: TenantDb,
    private readonly settings: SecuritySettings,
    private readonly antivirus: Antivirus,
    private readonly reputation: Reputation,
    private readonly incidents: Incidents,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    private readonly guard: TextGuard,
  ) {}

  /** The rules for a link somebody writes: what members may send counts as trusted. */
  private async linkPolicy(tenantId: string | null): Promise<SecurityPolicy> {
    const policy = await this.settings.for(tenantId);
    const more = tenantId ? await this.guard.trustedFor(tenantId) : [];
    return more.length
      ? { ...policy, trustedDomains: [...policy.trustedDomains, ...more] }
      : policy;
  }

  private get col() {
    return securityStore(this.db);
  }

  // ─── files ────────────────────────────────────────────────────────────────

  /**
   * Checks a stored file. Throws unless it may be delivered; a file that is held, blocked or
   * malware is in quarantine by then (`moved` tells the caller to forget its copy).
   */
  async file(who: Sender, f: FileFacts, src: OpenFile, going: Going): Promise<void> {
    const policy = await this.settings.for(who.tenantId);
    const job = this.look(f, src, policy);
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<'late'>((r) => {
      timer = setTimeout(() => r('late'), this.patienceMs);
      timer.unref();
    });
    const seen = await Promise.race([job, late]).finally(() => clearTimeout(timer));
    if (seen === 'late') {
      job.catch(() => undefined);
      throw await this.pending(who, f, going);
    }
    if (!seen) throw await this.pending(who, f, going);
    if (going.attachmentId) await this.col.pending.deleteOne({ _id: going.attachmentId });

    const key = fileKey(f.sha256);
    let codes = [...seen.findings];
    // The bytes are remembered, the name is read every time: the same file can come back under
    // a name that hides what it is.
    if (trickyName(f.fileName)) codes.push('disguised');
    const ruling = await this.ruling(who.tenantId, key);
    if (ruling.deny) codes.push('known_bad');
    if (policy.trustedExtensions.includes(extensionOf(f.fileName)))
      codes = codes.filter((c) => c !== 'unknown_type' && c !== 'damaged');
    if (going.readOnce) codes = codes.filter((c) => c !== 'active_content');
    const v = verdictOf(codes, policy);
    await this.count(who.tenantId, 'files', v.level);
    if (ruling.covers(v.level)) return;
    if (v.level === 'low' && (await this.acknowledged(who, key))) return;

    const incident = await this.incidents.record({
      who,
      going: await this.placeOf(who, going),
      conversationId: going.conversationId ?? null,
      attachmentId: going.attachmentId ?? null,
      key,
      subject: 'file',
      level: v.level,
      findings: v.codes,
      file: {
        name: f.fileName,
        sizeBytes: f.size,
        format: seen.format,
        mimeType: f.mimeType,
        sha256: f.sha256,
      },
      scanner: seen.engine
        ? { name: seen.engine.split('/')[0]!, result: seen.signature ?? 'Nothing found' }
        : null,
      ...(v.level !== 'low' ? { bytes: () => src.open() } : {}),
      keepDays: policy.quarantineDays,
    });
    throw this.block({
      subject: 'file',
      level: v.level,
      item: f.fileName,
      destination: null,
      codes: v.codes,
      ref: incident.ref,
      ackToken: v.level === 'low' ? await this.ackToken(who, key) : null,
    });
  }

  /**
   * The same for a chat file that is in storage. Files are known by their fingerprint, so
   * forwarding one costs nothing; one from before the gate existed is checked when it travels.
   */
  async stored(who: Sender, a: AttachmentDoc, going: Going): Promise<void> {
    const key = a.storageKey!;
    const open = (r?: { start: number; end: number }) => this.storage.get(key, r);
    const sha256 = a.sha256 ?? (await hashOf(open()));
    await this.file(
      who,
      { fileName: a.fileName, mimeType: a.mimeType, size: a.sizeBytes, sha256 },
      { open },
      { ...going, attachmentId: a._id },
    );
  }

  /** The same for bytes that are already in memory (small uploads and pictures inside requests). */
  async buffer(who: Sender, b: Buffer, name: string, mimeType: string, going: Going) {
    await this.file(
      who,
      { fileName: name, mimeType, size: b.length, sha256: sha(b) },
      { open: (r) => Readable.from(r ? b.subarray(r.start, r.end + 1) : b) },
      going,
    );
  }

  /**
   * Checks the bytes again from the start, and says what they are now. Used by the queue of
   * waiting files, by "Scan again", and for delivered files when there are new signatures.
   */
  async rescan(tenantId: string | null, f: FileFacts, src: OpenFile) {
    const policy = await this.settings.for(tenantId);
    const seen = await this.look(f, src, policy, true);
    return seen ? verdictOf(seen.findings, policy).level : ('pending' as const);
  }

  /** Raw uploads: profile covers, calendar and booking files, call backgrounds, tones … */
  async rawBody(req: Request & { ctx?: Sender }, body: Buffer, surface: string): Promise<void> {
    const type = String(req.headers['content-type'] ?? '')
      .split(';')[0]!
      .trim()
      .toLowerCase();
    const said = req.query.name ?? req.query.fileName ?? req.headers['x-file-name'];
    const known = type.split('/')[1]?.replace(/^x-|\+.*$/g, '');
    const name = typeof said === 'string' && said.trim() ? said : `upload.${known || 'bin'}`;
    await this.buffer(
      { tenantId: req.ctx?.tenantId ?? null, userId: req.ctx?.userId ?? null },
      body,
      name.slice(0, 200),
      type || 'application/octet-stream',
      { surface, readOnce: BOOK_FILE.test(String(req.originalUrl)) },
    );
  }

  /** What the bytes are. Null when the scan has to wait (the virus scanner is down). */
  private look(
    f: FileFacts,
    src: OpenFile,
    policy: SecurityPolicy,
    fresh = false,
  ): Promise<FileVerdictDoc | null> {
    const id = `${f.sha256}:${extensionOf(f.fileName).slice(0, 12)}`;
    let job = this.running.get(id);
    if (!job) {
      job = this.lookOnce(id, f, src, policy, fresh).finally(() => this.running.delete(id));
      this.running.set(id, job);
    }
    return job;
  }

  private async lookOnce(
    id: string,
    f: FileFacts,
    src: OpenFile,
    policy: SecurityPolicy,
    fresh: boolean,
  ): Promise<FileVerdictDoc | null> {
    const required = await this.antivirus.required();
    const engine = this.antivirus.engine();
    const known = await this.col.files.findOne({ _id: id });
    // Checked with the same rules and the same signatures; a day-old answer while the scanner is
    // down is still an answer for these exact bytes.
    if (
      known &&
      !fresh &&
      known.rules === RULES_VERSION &&
      (!required ||
        (known.engine && (known.engine === engine || Date.now() - known.at.getTime() < DAY)))
    )
      return known;
    return this.slot(async () => {
      let seen: Inspection;
      const read: ByteSource = {
        size: f.size,
        read: (start, length) =>
          bytesOf(
            src.open(
              start === 0 && length >= f.size ? undefined : { start, end: start + length - 1 },
            ),
          ),
      };
      try {
        seen = await inspectFile(read, f.fileName, policy.limits);
      } catch (e) {
        this.log.warn(`A file could not be read for its check: ${(e as Error).message}`);
        return null;
      }
      const found = new Set(seen.findings);
      let signature: string | null = null;
      let scannedBy: string | null = null;
      if (required) {
        const r = await this.antivirus.scan(src.open(), policy.limits.scanSeconds);
        if (!r.ok) {
          if (/size limit/i.test(r.error)) found.add('too_big');
          else {
            void this.antivirus.check().catch(() => undefined);
            await this.count(null, 'failed');
            // What the built-in checks already know needs no scanner.
            if (!found.has('malware')) return null;
          }
        } else {
          scannedBy = engine ?? (await this.antivirus.check()).version ?? 'ClamAV';
          signature = r.signature;
          if (r.signature) found.add(clamFinding(r.signature));
          // The scanner read every byte, and unpacks what the built-in reader can't.
          else for (const c of ['too_big', 'not_checked'] as const) found.delete(c);
        }
      }
      // Archives only the scanner can open: without it nobody has looked inside.
      if (!scannedBy && ['rar', '7z', 'cab', 'xz', 'bz2'].includes(seen.type.id))
        found.add('not_checked');
      if (await this.reputation.file(f.sha256)) found.add('malware');
      for (const c of await this.linksInside(seen, f, src, policy)) found.add(c);
      const doc: FileVerdictDoc = {
        _id: id,
        sha256: f.sha256,
        findings: [...found],
        format: seen.type.id,
        signature,
        rules: RULES_VERSION,
        engine: scannedBy,
        at: new Date(),
      };
      await this.col.files.replaceOne({ _id: id }, doc, { upsert: true });
      return doc;
    });
  }

  /** Links and QR codes in the file: dangerous ones count, uncertain ones don't. */
  private async linksInside(
    seen: Inspection,
    f: FileFacts,
    src: OpenFile,
    policy: SecurityPolicy,
  ): Promise<SecurityFindingCode[]> {
    const out: SecurityFindingCode[] = [];
    const bad = async (urls: string[], code: SecurityFindingCode) => {
      for (const [i, url] of [...new Set(urls)].slice(0, 200).entries()) {
        const l = await this.address(url, i < LINKS_OPENED_PER_FILE, policy);
        if (['high', 'critical'].includes(verdictOf(l.findings, policy).level))
          return out.push(code);
      }
      return 0;
    };
    await bad(seen.links, 'bad_link_inside');
    if (seen.type.family === 'image' && f.size < 25 * 1024 * 1024)
      await bad(await qrLinks(() => src.open()), 'bad_qr');
    return out;
  }

  private async pending(who: Sender, f: FileFacts, going: Going): Promise<AppError> {
    if (going.attachmentId && who.tenantId)
      await this.col.pending.updateOne(
        { _id: going.attachmentId },
        {
          $setOnInsert: {
            tenantId: who.tenantId,
            userId: who.userId ?? '',
            at: new Date(),
            tries: 0,
          },
          $set: { nextAt: new Date(Date.now() + 30_000) },
        },
        { upsert: true },
      );
    return this.block(
      {
        subject: 'file',
        level: 'pending',
        item: f.fileName,
        destination: null,
        codes: ['not_checked'],
        ref: null,
        ackToken: null,
      },
      5000,
    );
  }

  // ─── links ────────────────────────────────────────────────────────────────

  /**
   * Checks addresses before they are sent. `open: false` only reads them (notes that save on
   * every key press); everything sent to people is opened on the server first.
   */
  async links(
    who: Sender,
    urls: string[],
    going: Going,
    opts: { open?: boolean; count?: boolean } = {},
  ) {
    const list = [...new Set(urls)].filter((u) => !isInternal(u));
    if (!list.length) return;
    const policy = await this.linkPolicy(who.tenantId);
    const seen = await Promise.all(
      list.map(async (url, i) => ({
        url,
        ...(await this.address(url, opts.open !== false && i < LINKS_PER_SEND, policy)),
      })),
    );
    let worst: ((typeof seen)[number] & ReturnType<typeof verdictOf>) | null = null;
    for (const s of seen) {
      const key = linkKey(s.url);
      const ruling = await this.ruling(who.tenantId, key);
      const codes: SecurityFindingCode[] = ruling.deny ? ['blocklisted'] : s.findings;
      const v = verdictOf(codes, policy);
      if (opts.count !== false) await this.count(who.tenantId, 'links', v.level);
      if (ruling.covers(v.level)) continue;
      if (v.level === 'low' && (opts.open === false || (await this.acknowledged(who, key))))
        continue;
      if (!worst || RANK.indexOf(v.level) > RANK.indexOf(worst.level)) worst = { ...s, ...v };
    }
    if (!worst) return;
    const key = linkKey(worst.url);
    const incident = await this.incidents.record({
      who,
      going: await this.placeOf(who, going),
      conversationId: going.conversationId ?? null,
      attachmentId: null,
      key,
      subject: 'link',
      level: worst.level,
      findings: worst.codes,
      link: { address: worst.url, endsAt: worst.endsAt },
      scanner: null,
      keepDays: policy.quarantineDays,
    });
    throw this.block({
      subject: 'link',
      level: worst.level,
      item: worst.url,
      destination: worst.endsAt,
      codes: worst.codes,
      ref: incident.ref,
      ackToken: worst.level === 'low' ? await this.ackToken(who, key) : null,
    });
  }

  /** For the message box and the "you are leaving SampConnect" question. Stops nothing itself. */
  async verdict(who: Sender, url: string): Promise<LinkVerdict> {
    const policy = await this.linkPolicy(who.tenantId);
    const r = isInternal(url)
      ? { findings: [], endsAt: null }
      : await this.address(url, true, policy);
    const ruling = await this.ruling(who.tenantId, linkKey(url));
    const v = verdictOf(ruling.deny ? ['blocklisted'] : r.findings, policy);
    const host = (a: string) => {
      try {
        return new URL(a).hostname;
      } catch {
        return '';
      }
    };
    return {
      url,
      level: ruling.covers(v.level) ? 'safe' : v.level,
      host: host(url),
      destination: r.endsAt ? host(r.endsAt) : null,
      reasons: [...new Set(v.codes.map((c) => SECURITY_FINDINGS[c].text))].slice(0, 4),
    };
  }

  /** What is known about one address (kept a day; a website that didn't answer, ten minutes). */
  async address(
    url: string,
    open: boolean,
    policy: SecurityPolicy,
  ): Promise<{ findings: SecurityFindingCode[]; endsAt: string | null }> {
    const listed = (address: string, list: string[]) => {
      try {
        const h = new URL(address).hostname;
        return list.some((d) => h === d || h.endsWith(`.${d}`));
      } catch {
        return false;
      }
    };
    if (listed(url, policy.blockedDomains) || this.reputation.onList(url))
      return { findings: ['blocklisted'], endsAt: null };
    const id = linkKey(url);
    const known = await this.col.links.findOne({ _id: id, expiresAt: { $gt: new Date() } });
    let findings: SecurityFindingCode[];
    let hops: string[];
    if (known) {
      findings = known.findings;
      hops = [url, ...(known.endsAt ? [decryptSecret(known.endsAt)] : [])];
    } else {
      const r = await inspectLink(url, open ? this.opener : null);
      hops = r.hops;
      findings = r.findings;
      if (open) {
        const web = hops.filter((h) => /^https?:/i.test(h) && !isInternal(h));
        if (web.length)
          findings.push(...(await this.reputation.link(web, policy.limits.newDomainDays)));
        const life = findings.includes('unreachable') ? 600_000 : DAY;
        await this.col.links.replaceOne(
          { _id: id },
          {
            findings,
            endsAt: hops.length > 1 ? encryptSecret(hops.at(-1)!) : null,
            at: new Date(),
            expiresAt: new Date(Date.now() + life),
          },
          { upsert: true },
        );
      }
    }
    const end = hops.length > 1 ? hops.at(-1)! : null;
    if (hops.some((h) => listed(h, policy.blockedDomains) || this.reputation.onList(h)))
      findings = [...findings, 'blocklisted'];
    // A trusted website is not questioned, unless it leads somewhere else or a list names it.
    else if (listed(url, policy.trustedDomains) && (!end || listed(end, policy.trustedDomains)))
      findings = findings.filter((c) => c === 'reputation' || c === 'script_link');
    return { findings, endsAt: end };
  }

  // ─── decisions people made ────────────────────────────────────────────────

  private async ruling(tenantId: string | null, key: string) {
    const rows = await this.col.rulings
      .find({
        _id: { $in: [`*:${key}`, `${tenantId}:${key}`] },
        $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
      })
      .toArray();
    const deny = rows.some((r) => r.ruling === 'deny');
    const upTo = Math.max(0, ...rows.map((r) => RANK.indexOf(r.upTo ?? 'suspicious')));
    return {
      deny,
      /** Fine by itself, or looked at and released. Malware is never covered. */
      covers: (level: SecurityLevel) =>
        level === 'safe' ||
        (!deny && rows.length > 0 && level !== 'critical' && RANK.indexOf(level) <= upTo),
    };
  }

  private ackKey = (who: Sender, key: string) => `sec-ack:${who.tenantId}:${who.userId}:${key}`;
  private async acknowledged(who: Sender, key: string) {
    return !!who.userId && !!(await this.redis.exists(this.ackKey(who, key)));
  }
  private async ackToken(who: Sender, key: string): Promise<string | null> {
    if (!who.userId) return null;
    const token = randomBytes(18).toString('base64url');
    await this.redis.set(`sec-ack-token:${token}`, this.ackKey(who, key), 'EX', 3600);
    return token;
  }
  /** "Send anyway" on a low-risk warning, by the person who got it. Nothing else has a token. */
  async acknowledge(who: Sender, token: string): Promise<boolean> {
    const k = await this.redis.get(`sec-ack-token:${token}`);
    if (!k?.startsWith(`sec-ack:${who.tenantId}:${who.userId}:`)) return false;
    await this.redis.set(k, '1', 'EX', ACK_SECONDS);
    return true;
  }

  // ─── helpers ──────────────────────────────────────────────────────────────

  private block(
    n: Pick<SecurityNotice, 'subject' | 'item' | 'destination' | 'ref' | 'ackToken'> & {
      level: SecurityLevel;
      codes: SecurityFindingCode[];
    },
    retryAfterMs?: number,
  ): AppError {
    const words = securityWords(n.subject, n.level);
    const notice: SecurityNotice = {
      subject: n.subject,
      level: n.level as SecurityNotice['level'],
      ...words,
      item: n.item.slice(0, 500),
      destination: n.destination,
      reasons: [...new Set(n.codes.map((c) => SECURITY_FINDINGS[c].text))].slice(0, 4),
      ref: n.ref,
      ackToken: n.ackToken,
    };
    return new AppError(
      n.level === 'pending' ? 'SCAN_PENDING' : 'SECURITY_BLOCKED',
      `${words.title}. ${notice.reasons[0] ?? ''}`.trim(),
      { reason: 'security', security: notice },
      retryAfterMs,
    );
  }

  private async placeOf(who: Sender, g: Going): Promise<string> {
    const label = SAFETY_SURFACE_LABELS[g.surface as SafetySurface] ?? g.surface;
    if (!g.conversationId || !who.tenantId) return label;
    if (g.conversationId.startsWith('vault:')) return 'Vault';
    if (g.conversationId.startsWith('creative:')) return 'Creative Studio';
    const c = await this.db
      .for(who.tenantId)
      .conversations.findOne({ _id: g.conversationId }, { projection: { kind: 1, name: 1 } });
    const kinds: Record<string, string> = {
      dm: 'Direct message',
      group: 'Group chat',
      channel: 'Channel',
      personal: 'Personal Space',
    };
    return c ? [kinds[c.kind] ?? 'Chat', c.name].filter(Boolean).join(' · ') : label;
  }

  private async count(
    tenantId: string | null,
    what: 'files' | 'links' | 'failed',
    level?: SecurityLevel,
  ) {
    const day = new Date().toISOString().slice(0, 10);
    const t = tenantId ?? '-';
    await this.col.days.updateOne(
      { _id: `${day}:${t}` },
      {
        $setOnInsert: { day, tenantId: t },
        $inc: { [what]: 1, ...(level && !['safe', 'low'].includes(level) ? { threats: 1 } : {}) },
      },
      { upsert: true },
    );
  }
}
