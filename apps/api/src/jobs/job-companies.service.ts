import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  JOB_COMPANIES_MAX,
  JOB_DRAFTS_MAX,
  JOB_LOGO_MAX_BYTES,
  LookCompanySchema,
  SaveCompanySchema,
  SaveDraftSchema,
  type CompanyLook,
  type JobCompany,
  type JobDraft,
  type JobLogo,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { JobCompanyDoc, JobDraftDoc, JobLogoDoc } from '../database/documents.js';
import type { ScopedDb } from '../database/tenant-db.js';
import { NetworkService } from '../network/network.service.js';
import { RateLimitService } from '../redis/redis.module.js';
import { goodLogo, lookAtCompany, type Fetcher } from './company-look.js';
import { JobsService, OPEN, isId } from './jobs.service.js';
import { brandOf, logoUrl } from './job-brand.js';

/** What somebody who hires keeps: their companies, the logos, and jobs that are being written. */
@Injectable()
export class JobCompaniesService {
  /** Replaced in tests. */
  fetcher: Fetcher | undefined;

  constructor(
    private readonly jobs: JobsService,
    private readonly network: NetworkService,
    private readonly rateLimit: RateLimitService,
  ) {}

  /** Hiring is on, or this person has something here already. */
  private async door(ctx: TenantContext) {
    const { net, s } = await this.jobs.open(ctx);
    return { net, s };
  }
  private async posting(ctx: TenantContext) {
    const x = await this.door(ctx);
    if (!x.s.posting) throw forbidden('Posting jobs is switched off');
    return x;
  }

  // ─── companies ──────────────────────────────────────────────────────────────

  private async view(net: ScopedDb, docs: JobCompanyDoc[]): Promise<JobCompany[]> {
    const n = docs.length
      ? await net.jobs
          .aggregate<{ _id: string; n: number }>([
            { $match: { companyId: { $in: docs.map((c) => c._id) }, ...OPEN() } },
            { $group: { _id: '$companyId', n: { $sum: 1 } } },
          ])
          .toArray()
      : [];
    const open = new Map(n.map((x) => [x._id, x.n]));
    return docs.map((c) => ({
      ...brandOf(c),
      website: c.website,
      about: c.about,
      linkedin: c.linkedin,
      email: c.email,
      logoId: c.logoId,
      openJobs: open.get(c._id) ?? 0,
    }));
  }
  async list(ctx: TenantContext): Promise<JobCompany[]> {
    const { net } = await this.door(ctx);
    return this.view(
      net,
      await net.job_companies
        .find({ ownerId: ctx.userId }, { sort: { createdAt: -1 }, limit: 50 })
        .toArray(),
    );
  }
  async save(ctx: TenantContext, id: string | null, input: unknown): Promise<JobCompany> {
    const { net } = await this.posting(ctx);
    const v = parse(SaveCompanySchema, input);
    if (v.logoId && !(await net.job_logos.findOne({ key: v.logoId, ownerId: ctx.userId })))
      throw new AppError('VALIDATION_FAILED', 'Add the logo again');
    const now = new Date();
    if (!id) {
      if ((await net.job_companies.countDocuments({ ownerId: ctx.userId })) >= JOB_COMPANIES_MAX)
        throw new AppError(
          'VALIDATION_FAILED',
          `You can keep ${JOB_COMPANIES_MAX} companies at most`,
        );
      const c = await net.job_companies.insertOne({
        ...v,
        ownerId: ctx.userId,
        verifiedAt: null,
        createdAt: now,
        updatedAt: now,
      });
      return (await this.view(net, [c]))[0]!;
    }
    const before = await this.own(net, ctx.userId, id);
    // What was checked is this name with this website.
    const same = before.name === v.name && before.website === v.website;
    await net.job_companies.updateOne(
      { _id: id },
      { $set: { ...v, updatedAt: now, verifiedAt: same ? before.verifiedAt : null } },
    );
    if (before.logoId && before.logoId !== v.logoId) await this.dropLogo(net, before.logoId);
    await this.jobs.renamed(net, id, v.name, v.industry);
    return (await this.view(net, [(await net.job_companies.findOne({ _id: id }))!]))[0]!;
  }
  async remove(ctx: TenantContext, id: string): Promise<void> {
    const { net } = await this.door(ctx);
    const c = await this.own(net, ctx.userId, id);
    if (await net.jobs.countDocuments({ companyId: id, removedAt: null, archivedAt: null }))
      throw new AppError('CONFLICT', 'This company still has jobs. Archive or delete those first.');
    await net.job_companies.deleteMany({ _id: id });
    if (c.logoId) await this.dropLogo(net, c.logoId);
  }
  private async own(net: ScopedDb, ownerId: string, id: string) {
    const c = isId(id) ? await net.job_companies.findOne({ _id: id, ownerId }) : null;
    if (!c) throw notFound('Company');
    return c;
  }

  // ─── logos ──────────────────────────────────────────────────────────────────

  async look(ctx: TenantContext, input: unknown): Promise<CompanyLook> {
    const { net } = await this.posting(ctx);
    const { website } = parse(LookCompanySchema, input);
    await this.rateLimit.consume('job_company_look', ctx.userId);
    const r = await lookAtCompany(website, this.fetcher);
    return {
      website,
      name: r.name,
      about: r.about,
      logo: r.logo && (await this.keep(net, ctx.userId, 'site', r.logo.bytes, r.logo.mimeType)),
    };
  }
  async upload(ctx: TenantContext, bytes: Buffer): Promise<JobLogo> {
    const { net } = await this.posting(ctx);
    await this.rateLimit.consume('support_file', ctx.userId);
    if (bytes.length > JOB_LOGO_MAX_BYTES)
      throw new AppError('VALIDATION_FAILED', 'A logo can be up to 1 MB');
    const type = goodLogo(bytes);
    if (!type)
      throw new AppError(
        'VALIDATION_FAILED',
        'Use a PNG, JPG or WebP picture that is not very small or very wide',
      );
    return this.keep(net, ctx.userId, 'upload', bytes, type);
  }
  private async keep(
    net: ScopedDb,
    ownerId: string,
    from: JobLogoDoc['from'],
    bytes: Buffer,
    mimeType: string,
  ): Promise<JobLogo> {
    // One that nobody saved with a company is gone after a day.
    const used = await net.job_companies
      .find({ ownerId, logoId: { $ne: null } }, { projection: { logoId: 1 } })
      .toArray();
    await net.job_logos.deleteMany({
      ownerId,
      key: { $nin: used.map((c) => c.logoId!) },
      createdAt: { $lt: new Date(Date.now() - 86_400_000) },
    });
    const key = randomBytes(20).toString('hex');
    await net.job_logos.insertOne({
      ownerId,
      key,
      from,
      mimeType,
      bytes,
      createdAt: new Date(),
    });
    return { logoId: key, url: logoUrl(key)! };
  }
  private async dropLogo(net: ScopedDb, key: string) {
    if (!(await net.job_companies.countDocuments({ logoId: key })))
      await net.job_logos.deleteMany({ key });
  }
  /** Asked for without a session, by an address nobody can guess. */
  async logo(key: string): Promise<{ mimeType: string; bytes: Buffer }> {
    const net = await this.network.net();
    const l = /^[a-f0-9]{40}$/.test(key) ? await net.job_logos.findOne({ key }) : null;
    if (!l) throw notFound('Picture');
    const bytes = Buffer.isBuffer(l.bytes)
      ? l.bytes
      : Buffer.from((l.bytes as never as { buffer: Buffer }).buffer);
    return { mimeType: l.mimeType, bytes };
  }

  // ─── drafts ─────────────────────────────────────────────────────────────────

  private draftOf = (d: JobDraftDoc): JobDraft => ({
    draftId: d._id,
    jobId: d.jobId,
    step: d.step,
    values: JSON.parse(d.data) as Record<string, unknown>,
    updatedAt: d.updatedAt.toISOString(),
  });
  async drafts(ctx: TenantContext): Promise<JobDraft[]> {
    const { net } = await this.door(ctx);
    const rows = await net.job_drafts
      .find({ ownerId: ctx.userId }, { sort: { updatedAt: -1 }, limit: JOB_DRAFTS_MAX })
      .toArray();
    return rows.map(this.draftOf);
  }
  async saveDraft(ctx: TenantContext, input: unknown): Promise<JobDraft> {
    const { net } = await this.posting(ctx);
    const v = parse(SaveDraftSchema, input);
    const set = {
      jobId: v.jobId,
      step: v.step,
      data: JSON.stringify(v.values),
      updatedAt: new Date(),
    };
    if (v.draftId) {
      const d = isId(v.draftId)
        ? await net.job_drafts.findOneAndUpdate(
            { _id: v.draftId, ownerId: ctx.userId },
            { $set: set },
            { returnDocument: 'after' },
          )
        : null;
      if (!d) throw notFound('Draft');
      return this.draftOf(d);
    }
    if ((await net.job_drafts.countDocuments({ ownerId: ctx.userId })) >= JOB_DRAFTS_MAX)
      throw new AppError(
        'VALIDATION_FAILED',
        `You can keep ${JOB_DRAFTS_MAX} drafts. Delete one first.`,
      );
    return this.draftOf(await net.job_drafts.insertOne({ ...set, ownerId: ctx.userId }));
  }
  async dropDraft(ctx: TenantContext, id: string): Promise<void> {
    const { net } = await this.door(ctx);
    if (isId(id)) await net.job_drafts.deleteMany({ _id: id, ownerId: ctx.userId });
  }
}
