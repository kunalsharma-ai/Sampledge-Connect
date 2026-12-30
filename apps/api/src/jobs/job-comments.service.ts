import { Injectable } from '@nestjs/common';
import {
  JobCommentSchema,
  ModerateCommentSchema,
  OnSchema,
  type JobComment,
  type JobComments,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { JobCommentDoc, JobDoc } from '../database/documents.js';
import type { ScopedDb } from '../database/tenant-db.js';
import { NetworkService } from '../network/network.service.js';
import { JobsService, isId, low, stateOf } from './jobs.service.js';

const PAGE = 30;

/** Questions and answers under a job (docs/jobs.md → Comments): text only, seen by who sees the job. */
@Injectable()
export class JobCommentsService {
  constructor(
    private readonly jobs: JobsService,
    private readonly network: NetworkService,
  ) {}

  async list(ctx: TenantContext, id: string, before?: string): Promise<JobComments> {
    const { net, s, j } = await this.jobs.visible(ctx, id);
    const open = s.comments && j.comments && stateOf(j) === 'open';
    const mine = j.creatorId === ctx.userId;
    if (!s.comments || (!j.comments && !j.commentCount))
      return { items: [], total: 0, next: null, open: false, canReply: false };
    const gone = await this.network.hiddenFor(ctx.userId);
    const shown = mine ? {} : { $or: [{ hiddenAt: null }, { authorId: ctx.userId }] };
    const first = { jobId: id, replyTo: null, ...shown };
    const [pinned, rows] = await Promise.all([
      before
        ? []
        : net.job_comments
            .find({ ...first, pinnedAt: { $ne: null } }, { sort: { pinnedAt: -1 }, limit: 3 })
            .toArray(),
      net.job_comments
        .find(
          {
            ...first,
            pinnedAt: null,
            ...(before && isId(before) ? { _id: { $lt: before } } : {}),
          } as never,
          { sort: { _id: -1 }, limit: PAGE + 1 },
        )
        .toArray(),
    ]);
    const page = rows.slice(0, PAGE);
    const top = [...pinned, ...page];
    const replies = await net.job_comments
      .find(
        { jobId: id, replyTo: { $in: top.map((c) => c._id) }, ...shown },
        { sort: { _id: 1 }, limit: 300 },
      )
      .toArray();
    const people = await this.jobs.people(
      net,
      ctx.userId,
      [...top, ...replies].map((c) => c.authorId),
    );
    const show = (c: JobCommentDoc, under: JobCommentDoc[]): JobComment[] => {
      const person = people.get(c.authorId);
      if (!person || gone.has(c.authorId)) return [];
      return [
        {
          commentId: c._id,
          person,
          text: c.text,
          interested: c.interested,
          at: c.createdAt.toISOString(),
          likes: c.likes.length,
          liked: c.likes.includes(ctx.userId),
          pinned: !!c.pinnedAt,
          hidden: !!c.hiddenAt,
          canDelete: c.authorId === ctx.userId || mine,
          poster: c.authorId === j.creatorId,
          replies: under.flatMap((r) => show(r, [])),
        },
      ];
    };
    return {
      items: top.flatMap((c) =>
        show(
          c,
          replies.filter((r) => r.replyTo === c._id),
        ),
      ),
      total: j.commentCount,
      next: rows.length > PAGE ? page.at(-1)!._id : null,
      open,
      canReply: open && (mine || j.discussion),
    };
  }

  async write(ctx: TenantContext, id: string, input: unknown): Promise<JobComments> {
    const { net, s, j } = await this.jobs.visible(ctx, id);
    const req = parse(JobCommentSchema, input);
    if (!s.comments || !j.comments) throw forbidden('Comments are switched off here');
    if (stateOf(j) !== 'open') throw forbidden('This job is closed');
    const mine = await net.job_comments
      .find(
        { authorId: ctx.userId, createdAt: { $gt: new Date(Date.now() - 3_600_000) } },
        { sort: { _id: -1 }, limit: s.commentsPerHour },
      )
      .toArray();
    if (mine.length >= s.commentsPerHour)
      throw new AppError('RATE_LIMITED', 'That is a lot of comments. Try again later.');
    if (mine.some((c) => low(c.text) === low(req.text)))
      throw new AppError('VALIDATION_FAILED', 'You already wrote this');
    let to = j.creatorId;
    if (req.replyTo) {
      if (j.creatorId !== ctx.userId && !j.discussion)
        throw forbidden('Only who posted the job answers here');
      const first = isId(req.replyTo)
        ? await net.job_comments.findOne({ _id: req.replyTo, jobId: id, replyTo: null })
        : null;
      if (!first || (first.hiddenAt && j.creatorId !== ctx.userId)) throw notFound('Comment');
      to = first.authorId;
    }
    const c = await net.job_comments.insertOne({
      jobId: id,
      jobCreatorId: j.creatorId,
      authorId: ctx.userId,
      text: req.text,
      interested: req.interested && j.creatorId !== ctx.userId,
      replyTo: req.replyTo,
      likes: [],
      pinnedAt: null,
      hiddenAt: null,
      createdAt: new Date(),
    });
    await net.jobs.updateOne({ _id: id }, { $inc: { commentCount: 1 } });
    await this.jobs.tell(net, 'job_comment', c._id, id, ctx.userId, to, j.title);
    return this.list(ctx, id);
  }

  /** The comment, for somebody who sees its job. */
  private async seen(ctx: TenantContext, commentId: string) {
    const { net } = await this.jobs.open(ctx);
    const c = isId(commentId) ? await net.job_comments.findOne({ _id: commentId }) : null;
    if (!c) throw notFound('Comment');
    const { j } = await this.jobs.visible(ctx, c.jobId);
    if (c.hiddenAt && j.creatorId !== ctx.userId && c.authorId !== ctx.userId)
      throw notFound('Comment');
    return { net, c, j };
  }
  async like(ctx: TenantContext, commentId: string, input: unknown): Promise<{ likes: number }> {
    const { on } = parse(OnSchema, input);
    const { net, c } = await this.seen(ctx, commentId);
    const after = await net.job_comments.findOneAndUpdate(
      { _id: c._id },
      (on ? { $addToSet: { likes: ctx.userId } } : { $pull: { likes: ctx.userId } }) as never,
      { returnDocument: 'after' },
    );
    return { likes: after?.likes.length ?? 0 };
  }
  /** Who posted the job puts a comment on top or takes it out of sight. */
  async moderate(ctx: TenantContext, commentId: string, input: unknown): Promise<JobComments> {
    const v = parse(ModerateCommentSchema, input);
    const { net, c, j } = await this.seen(ctx, commentId);
    if (j.creatorId !== ctx.userId) throw notFound('Comment');
    const now = new Date();
    if (v.pinned && c.replyTo)
      throw new AppError('VALIDATION_FAILED', 'Only a first comment can be pinned');
    if (
      v.pinned &&
      (await net.job_comments.countDocuments({ jobId: j._id, pinnedAt: { $ne: null } })) >= 3
    )
      throw new AppError('VALIDATION_FAILED', 'Three comments can be pinned at most');
    await net.job_comments.updateOne(
      { _id: c._id },
      {
        $set: {
          ...(v.pinned === undefined ? {} : { pinnedAt: v.pinned ? now : null }),
          ...(v.hidden === undefined ? {} : { hiddenAt: v.hidden ? now : null }),
          ...(v.hidden ? { pinnedAt: null } : {}),
        },
      },
    );
    return this.list(ctx, j._id);
  }
  /** No new comments; what is there stays to be read. */
  async setOpen(ctx: TenantContext, id: string, input: unknown): Promise<JobComments> {
    const { on } = parse(OnSchema, input);
    const { net }: { net: ScopedDb; j: JobDoc } = await this.jobs.own(ctx, id);
    await net.jobs.updateOne({ _id: id }, { $set: { comments: on } });
    return this.list(ctx, id);
  }
  async drop(ctx: TenantContext, commentId: string): Promise<void> {
    const { net } = await this.jobs.open(ctx);
    const c = isId(commentId) ? await net.job_comments.findOne({ _id: commentId }) : null;
    if (!c) return;
    if (c.authorId !== ctx.userId && c.jobCreatorId !== ctx.userId) throw notFound('Comment');
    await this.jobs.takeComment(net, c);
  }
}
