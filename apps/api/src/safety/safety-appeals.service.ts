import { Readable } from 'node:stream';
import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import {
  SAFETY_APPEAL_FILE_BYTES,
  SAFETY_APPEAL_MAX_FILES,
  SAFETY_APPEAL_OPEN,
  SafetyAppealSchema,
  SafetyPortalMessageSchema,
  SafetyPublicAppealSchema,
  type SafetyAppealFile,
  type SafetyAppealView,
  type SafetyPortal,
  type SafetySeverity,
} from '@sampledge/contracts';
import { FILE_STORAGE, type FileStorage } from '../attachments/file-storage.js';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { newId } from '../database/tenant-db.js';
import type { Identity } from '../network/linked-identity.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import { runJob } from '../health/jobs.js';
import type { Redis } from 'ioredis';
import { lockActive, restrictionsOf, statusOf } from './enforcement.js';
import { SafetyGate } from './gate.js';
import { SafetyNotices } from './safety-notices.service.js';
import { SafetyService, lockWording } from './safety.service.js';
import {
  accountId,
  caseRef,
  type SafetyAccountDoc,
  type SafetyAppealDoc,
  type SafetyAppealFileDoc,
} from './store.js';

/** After a rejection, how long before the same decision can be appealed again. */
const AGAIN_MS = 24 * 3_600_000;
const DAY = 86_400_000;

/** What the bytes are, whatever the browser calls them. */
export function appealFileType(b: Buffer): string | null {
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP')
    return 'image/webp';
  if (b.toString('latin1', 0, 5) === '%PDF-') return 'application/pdf';
  return null;
}

const maskEmail = (e: string) => e.replace(/^(.{1,2})[^@]*(@.*)$/, '$1•••$2');

/**
 * Appeals (docs/safety.md → Appeals). A locked person can't sign in, so they get a token that
 * opens one page: why the account is locked, their appeal, and nothing else of the account.
 */
@Injectable()
export class SafetyAppeals implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;
  constructor(
    private readonly safety: SafetyService,
    private readonly gate: SafetyGate,
    private readonly notices: SafetyNotices,
    private readonly rateLimit: RateLimitService,
    private readonly realtime: RealtimePublisher,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  onModuleInit() {
    this.timer = setInterval(
      () => void runJob('safety.appeal-files', () => this.sweepFiles()),
      3_600_000,
    );
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private get col() {
    return this.safety.collections;
  }

  // ─── the appeal page ──────────────────────────────────────────────────────

  private async who(token: string | undefined, ip: string | null): Promise<Identity> {
    await this.rateLimit.consume('safety_portal_ip', ip ?? 'unknown');
    const who = token ? await this.gate.readToken(token) : null;
    if (!who)
      throw new AppError(
        'UNAUTHENTICATED',
        'This link has expired. Sign in with your email and password to get a new one.',
      );
    return who;
  }

  async portal(token: string | undefined, ip: string | null): Promise<SafetyPortal> {
    return this.view(await this.who(token, ip));
  }

  private async view(who: Identity): Promise<SafetyPortal> {
    const { settings } = await this.safety.settings();
    const a = await this.safety.account(who);
    const person = await this.safety.personOf(who);
    const status = statusOf(a);
    const state = status === 'banned' || status === 'suspended' ? status : 'active';
    const lock = lockActive(a.lock) ? a.lock! : null;
    const r = restrictionsOf(a)[0];
    const banCase = a.banned?.caseNo && (await this.col.cases.findOne({ caseNo: a.banned.caseNo }));
    const rows = await this.mine(who);
    const words = lockWording(settings, a);
    return {
      state,
      name: person.name,
      email: maskEmail(person.email),
      category: lock?.category ?? (banCase ? banCase.category : null),
      caseNo: state === 'active' ? null : (a.banned?.caseNo ?? lock?.caseNo ?? null),
      since: (a.banned?.at ?? lock?.at)?.toISOString() ?? null,
      until: state === 'suspended' ? (r?.until ?? null) : null,
      needsApproval: state === 'banned' || !!r?.needsApproval,
      title: state === 'banned' ? 'Account permanently disabled' : words.title,
      text:
        state === 'banned'
          ? 'A Console Admin reviewed this account and disabled it permanently for repeated violations of SampConnect’s Community Safety Guidelines.'
          : words.text,
      appealHelp: settings.wording.appealHelp,
      supportEmail: await this.notices.supportEmail(settings),
      canAppeal: settings.enforcement.appeals && state !== 'active' && this.mayAppeal(rows),
      appeals: await this.safety.appealViews(rows),
    };
  }

  private async mine(who: Identity): Promise<SafetyAppealDoc[]> {
    const ids = await this.safety.identities(who);
    return this.col.appeals
      .find({ $or: ids.map((i) => ({ tenantId: i.tenantId, userId: i.userId })) })
      .sort({ createdAt: -1 })
      .limit(20)
      .toArray();
  }

  private mayAppeal(rows: SafetyAppealDoc[]) {
    const last = rows[0];
    if (rows.some((a) => SAFETY_APPEAL_OPEN.includes(a.status))) return false;
    return last?.status !== 'rejected' || Date.now() - last.updatedAt.getTime() > AGAIN_MS;
  }

  /** A screenshot or document, before the message it belongs to is sent. */
  async upload(
    token: string | undefined,
    ip: string | null,
    name: string,
    body: Buffer,
  ): Promise<SafetyAppealFile> {
    const who = await this.who(token, ip);
    await this.rateLimit.consume('safety_appeal_file', `${who.tenantId}:${who.userId}`);
    const type = appealFileType(body);
    if (!type)
      throw new AppError('VALIDATION_FAILED', 'Only PNG, JPG and WebP pictures and PDF files work');
    if (body.length > SAFETY_APPEAL_FILE_BYTES)
      throw new AppError('VALIDATION_FAILED', 'A file can be 10 MB at most');
    const id = newId();
    let key =
      this.storage.keyFor?.({ ...who, attachmentId: id, mimeType: type }) ??
      `${who.tenantId}/safety/${id}`;
    const meta = { tenantId: who.tenantId, contentType: type };
    await this.storage.put(key, Readable.from(body), meta);
    if (this.storage.commit)
      key = (await this.storage.commit(key, { tenantId: who.tenantId, size: body.length })).key;
    const doc: SafetyAppealFileDoc = {
      _id: id,
      ...who,
      appealId: null,
      // Control characters and path parts have no place in a name shown in the Console.
      name: name.replace(/[\p{C}/\\]/gu, '_').slice(-120) || 'file',
      type,
      size: body.length,
      key,
      createdAt: new Date(),
    };
    await this.col.appealFiles.insertOne(doc);
    return { fileId: id, name: doc.name, type, size: doc.size };
  }

  private async claimFiles(who: Identity, ids: string[], appealId: string): Promise<string[]> {
    const unique = [...new Set(ids)].slice(0, SAFETY_APPEAL_MAX_FILES);
    if (!unique.length) return [];
    const f = { _id: { $in: unique }, ...who, appealId: null };
    if ((await this.col.appealFiles.countDocuments(f)) !== unique.length)
      throw new AppError('VALIDATION_FAILED', 'One of the files is missing. Add it again.');
    await this.col.appealFiles.updateMany(f, { $set: { appealId } });
    return unique;
  }

  /** From the appeal page: a new appeal, or the answer to an open one. */
  async sendFromPortal(
    token: string | undefined,
    ip: string | null,
    input: unknown,
  ): Promise<SafetyPortal> {
    const who = await this.who(token, ip);
    const req = parse(SafetyPortalMessageSchema, input);
    const open = (await this.mine(who)).find((a) => SAFETY_APPEAL_OPEN.includes(a.status));
    if (open) await this.answer(who, open, req.message, req.fileIds);
    else {
      const a = await this.safety.account(who);
      await this.file(who, a, req.message, req.fileIds);
    }
    return this.view(who);
  }

  // ─── signed in, or by email and case number ───────────────────────────────

  async appeal(ctx: TenantContext, input: unknown): Promise<SafetyAppealView> {
    const req = parse(SafetyAppealSchema, input);
    const who = { tenantId: ctx.tenantId, userId: ctx.userId };
    const a = await this.col.accounts.findOne({ _id: accountId(who.tenantId, who.userId) });
    if (!a || statusOf(a) === 'active' || statusOf(a) === 'reactivated')
      throw new AppError('CONFLICT', 'There is nothing to appeal on your account');
    return this.file(who, a, req.message, [], req.caseNo);
  }

  /** Signed out, without the link: email + case number. The answer is the same either way. */
  async publicAppeal(input: unknown, ip: string | null): Promise<{ ok: true }> {
    const req = parse(SafetyPublicAppealSchema, input);
    await this.rateLimit.consume('safety_appeal_ip', ip ?? 'unknown');
    const c = await this.col.cases.findOne({ caseNo: req.caseNo.toUpperCase() });
    if (c?.subject) {
      const a = await this.col.accounts.findOne({
        _id: accountId(c.subject.tenantId, c.subject.userId),
      });
      if (
        a?.email &&
        a.email === req.email &&
        statusOf(a) !== 'active' &&
        this.mayAppeal(await this.mine(c.subject))
      )
        await this.file(c.subject, a, req.message, [], c.caseNo);
    }
    return { ok: true };
  }

  private async file(
    who: Identity,
    a: SafetyAccountDoc,
    message: string,
    fileIds: string[],
    caseNo?: string | null,
  ): Promise<SafetyAppealView> {
    const { settings } = await this.safety.settings();
    if (!settings.enforcement.appeals)
      throw new AppError('CONFLICT', 'Appeals are closed. Please contact your administrator.');
    const rows = await this.mine(who);
    if (rows.some((x) => SAFETY_APPEAL_OPEN.includes(x.status)))
      throw new AppError('CONFLICT', 'You already have an appeal waiting for a decision');
    if (!this.mayAppeal(rows))
      throw new AppError('CONFLICT', 'You can appeal again 24 hours after the last decision');
    const status = statusOf(a);
    if (status === 'active' || status === 'reactivated')
      throw new AppError('CONFLICT', 'There is nothing to appeal on this account');
    // One appeal at a time, also when Send is pressed twice.
    const ids = await this.safety.identities(who);
    const claimed = await this.redis.set(
      `safety-appeal:${accountId(ids[0]!.tenantId, ids[0]!.userId)}`,
      '1',
      'EX',
      10,
      'NX',
    );
    if (!claimed) throw new AppError('CONFLICT', 'Your appeal is already being sent');
    const now = new Date();
    const id = newId();
    const about = caseNo ?? a.banned?.caseNo ?? a.lock?.caseNo ?? null;
    const files = await this.claimFiles(who, fileIds, id);
    const theCase = about ? await this.col.cases.findOne({ caseNo: about }) : null;
    const doc: SafetyAppealDoc = {
      _id: id,
      appealNo: caseRef('AP'),
      tenantId: who.tenantId,
      userId: who.userId,
      caseNo: about,
      enforcement: status,
      category: a.lock?.category ?? theCase?.category ?? null,
      message,
      status: 'submitted',
      thread: [{ at: now, from: 'person', by: a.name, text: message, files }],
      updatedAt: now,
      decisionNote: '',
      decidedBy: null,
      createdAt: now,
      decidedAt: null,
    };
    await this.col.appeals.insertOne(doc);
    await this.safety.setAppealPending(who, true);
    await this.safety.audit({
      action: 'safety.appeal_filed',
      actor: { kind: 'user', ...who, name: a.name },
      subject: who,
      caseNo: about,
      category: doc.category,
      appealStatus: 'submitted',
      note: doc.appealNo,
    });
    await this.tell(who, a, doc, 'appeal');
    return (await this.safety.appealViews([doc]))[0]!;
  }

  private async answer(who: Identity, open: SafetyAppealDoc, text: string, fileIds: string[]) {
    if (open.thread.length >= 40)
      throw new AppError(
        'CONFLICT',
        'This appeal has reached its limit. Please wait for a decision.',
      );
    const files = await this.claimFiles(who, fileIds, open._id);
    const a = await this.safety.account(who);
    const now = new Date();
    const wasAsked = open.status === 'info_required';
    const done = await this.col.appeals.updateOne(
      { _id: open._id, status: { $in: SAFETY_APPEAL_OPEN } },
      {
        $set: { updatedAt: now, ...(wasAsked ? { status: 'under_review' as const } : {}) },
        $push: { thread: { at: now, from: 'person', by: a.name, text, files } },
      },
    );
    if (!done.modifiedCount) throw new AppError('CONFLICT', 'This appeal was just decided');
    await this.safety.audit({
      action: 'safety.appeal_answered',
      actor: { kind: 'user', ...who, name: a.name },
      subject: who,
      caseNo: open.caseNo,
      appealStatus: wasAsked ? 'under_review' : open.status,
      note: open.appealNo,
    });
    await this.tell(who, a, open, 'answer');
  }

  private async tell(
    who: Identity,
    a: SafetyAccountDoc,
    doc: SafetyAppealDoc,
    kind: 'appeal' | 'answer',
  ) {
    const { settings } = await this.safety.settings();
    if (kind === 'appeal')
      this.notices.appeal(who, settings, {
        appealNo: doc.appealNo,
        status: 'submitted',
        note: '',
      });
    this.notices.alert(kind, settings, a, {
      category: doc.category ?? 'harassment',
      severity: (a.lock?.severity ?? 3) as SafetySeverity,
      caseNo: doc.caseNo,
      appealNo: doc.appealNo,
    });
    this.realtime.toPlatform('platform:changed', { area: 'safety' });
  }

  // ─── files ────────────────────────────────────────────────────────────────

  /** For the Console (checked by the caller) or, with `owner`, for the person who sent it. */
  async openFile(id: string, owner?: Identity) {
    const f = await this.col.appealFiles.findOne({ _id: id, ...(owner ?? {}) });
    if (!f) throw notFound('File');
    return { file: f, body: this.storage.get(f.key) };
  }

  async openOwnFile(token: string | undefined, ip: string | null, id: string) {
    return this.openFile(id, await this.who(token, ip));
  }

  /** Files nobody sent, and those of appeals decided longer ago than evidence is kept. */
  async sweepFiles() {
    const { settings } = await this.safety.settings();
    const old = await this.col.appeals
      .find(
        {
          status: { $nin: SAFETY_APPEAL_OPEN },
          updatedAt: { $lt: new Date(Date.now() - settings.retention.evidenceDays * DAY) },
        },
        { projection: { _id: 1 } },
      )
      .limit(500)
      .toArray();
    const files = await this.col.appealFiles
      .find({
        $or: [
          { appealId: null, createdAt: { $lt: new Date(Date.now() - DAY) } },
          { appealId: { $in: old.map((a) => a._id) } },
        ],
      })
      .limit(500)
      .toArray();
    for (const f of files) {
      await this.storage.delete(f.key);
      await this.col.appealFiles.deleteOne({ _id: f._id });
    }
  }
}
