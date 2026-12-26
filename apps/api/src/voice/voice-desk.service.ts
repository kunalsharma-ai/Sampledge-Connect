import { Injectable } from '@nestjs/common';
import type { Filter } from 'mongodb';
import {
  MergeVoiceSchema,
  UpdateVoiceSchema,
  VOICE_KINDS,
  VOICE_PRIORITY_LABELS,
  VoiceDeskQuerySchema,
  VoiceNoteSchema,
  VoiceReplySchema,
  isVoiceDone,
  type VoiceAnalytics,
  type VoiceDeskSubmission,
  type VoiceIssueType,
  type VoiceKind,
  type VoicePage,
  type VoiceSummary,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import type { SupportQueryDoc } from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { VoiceIdeasService } from './voice-ideas.service.js';
import { VoiceSettingsService, type VoiceDesk } from './voice-settings.service.js';
import { VoiceService, escapeRe, statusFilter } from './voice.service.js';

type Event = SupportQueryDoc['events'][number];

/**
 * The team's side of Your Voice (docs/your-voice.md → Team desk). One implementation for a
 * workspace's own desk and the SampConnect team's in the console; `filter` keeps them apart.
 */
@Injectable()
export class VoiceDeskService {
  constructor(
    private readonly db: TenantDb,
    private readonly voice: VoiceService,
    private readonly ideas: VoiceIdeasService,
    private readonly settings: VoiceSettingsService,
  ) {}

  /** Everything a desk may see: every query here starts with it. */
  private filter(desk: VoiceDesk): Filter<SupportQueryDoc> {
    return desk.scope === 'platform'
      ? { route: 'platform' }
      : { tenantId: desk.ctx.tenantId, $or: [{ route: 'org' }, { viaOrg: true }] };
  }

  async list(desk: VoiceDesk, query: unknown): Promise<VoicePage<VoiceSummary>> {
    const q = parse(VoiceDeskQuerySchema, query ?? {});
    const f: Filter<SupportQueryDoc> = statusFilter(q.status);
    if (q.kind) f.kind = q.kind;
    if (q.categoryId) f.categoryId = q.categoryId;
    if (q.priority) f.priority = q.priority;
    if (q.escalated) f.escalated = true;
    if (q.assignee)
      f.assigneeId =
        q.assignee === 'none' ? null : q.assignee === 'me' ? desk.ctx.userId : q.assignee;
    if (q.q) f.search = { $regex: escapeRe(q.q.toLowerCase()) } as never;
    return this.voice.page({ $and: [this.filter(desk), f] }, q.cursor, 'team');
  }

  async load(desk: VoiceDesk, id: string): Promise<SupportQueryDoc> {
    const doc = await this.db.supportQueriesAllTenants.findOne({
      $and: [{ _id: id }, this.filter(desk)],
    } as Filter<SupportQueryDoc>);
    if (!doc) throw notFound('Submission');
    return doc;
  }

  async view(doc: SupportQueryDoc, scope: VoiceDesk['scope']): Promise<VoiceDeskSubmission> {
    const [base, user, tenant, merged] = await Promise.all([
      this.voice.view(doc, 'team'),
      this.db
        .for(doc.tenantId)
        .users.findOne({ _id: doc.requesterId }, { projection: { email: 1, department: 1 } }),
      scope === 'platform'
        ? this.db.tenants.findOne({ _id: doc.tenantId }, { projection: { name: 1 } })
        : null,
      this.db.supportQueriesAllTenants
        .find({ 'mergedInto.id': doc._id }, { projection: { ref: 1, subject: 1 } })
        .limit(50)
        .toArray(),
    ]);
    return {
      ...base,
      requesterEmail: user?.email ?? '',
      organizationName: tenant?.name ?? null,
      department: user?.department ?? null,
      assigneeId: doc.assigneeId,
      // Notes are one team's own: a workspace's stay with it when a submission is passed on.
      notes: doc.notes
        .filter((n) => n.scope === scope)
        .map((n) => ({
          noteId: n._id,
          authorName: n.authorName,
          text: n.text,
          createdAt: n.createdAt.toISOString(),
        })),
      merged: merged.map((m) => ({ id: m._id, ref: m.ref, title: m.subject })),
    };
  }

  async get(desk: VoiceDesk, id: string): Promise<VoiceDeskSubmission> {
    return this.view(await this.load(desk, id), desk.scope);
  }

  async read(desk: VoiceDesk, id: string): Promise<{ ok: true }> {
    const doc = await this.load(desk, id);
    if (this.acts(desk, doc)) await this.voice.markRead(doc, 'teamReadAt');
    return { ok: true };
  }

  /** Once passed on, SampConnect's team answers; the workspace keeps following it. */
  private acts(desk: VoiceDesk, doc: SupportQueryDoc): boolean {
    return doc.route === desk.scope;
  }

  private assertActs(desk: VoiceDesk, doc: SupportQueryDoc): void {
    if (!this.acts(desk, doc))
      throw new AppError('CONFLICT', 'The SampConnect team is looking after this one now');
  }

  async reply(desk: VoiceDesk, id: string, body: unknown): Promise<VoiceDeskSubmission> {
    const b = parse(VoiceReplySchema, body);
    const doc = await this.load(desk, id);
    // The Help center always let workspace admins add to a question they passed on.
    return this.view(await this.voice.addReply(desk.ctx, doc, desk.scope, b), desk.scope);
  }

  async note(desk: VoiceDesk, id: string, body: unknown): Promise<VoiceDeskSubmission> {
    const b = parse(VoiceNoteSchema, body);
    const doc = await this.load(desk, id);
    const authorName = await this.voice.nameOf(desk.ctx, 'org');
    const next = await this.db.for(doc.tenantId).support_queries.findOneAndUpdate(
      { _id: id, 'notes.clientId': { $ne: b.clientId } },
      {
        $push: {
          notes: {
            _id: newId(),
            clientId: b.clientId,
            scope: desk.scope,
            authorId: desk.ctx.userId,
            authorName,
            text: b.text,
            createdAt: new Date(),
          },
        },
      },
      { returnDocument: 'after' },
    );
    if (next) this.voice.live(next);
    return this.view(next ?? doc, desk.scope);
  }

  async update(desk: VoiceDesk, id: string, body: unknown): Promise<VoiceDeskSubmission> {
    const b = parse(UpdateVoiceSchema, body);
    let doc = await this.load(desk, id);
    this.assertActs(desk, doc);
    if (doc.mergedInto && b.status)
      throw new AppError('CONFLICT', `This was joined with ${doc.mergedInto.ref}`);
    const now = new Date();
    const byName = await this.voice.nameOf(desk.ctx, desk.scope);
    const event = (kind: Event['kind'], to: string | null): Event => ({
      kind,
      side: desk.scope,
      byId: desk.ctx.userId,
      byName,
      to,
      at: now,
    });
    const set: Partial<SupportQueryDoc> = {};
    const events: Event[] = [];
    if (b.priority && b.priority !== doc.priority) {
      set.priority = b.priority;
      events.push(event('priority', VOICE_PRIORITY_LABELS[b.priority]));
    }
    if (b.escalated !== undefined && b.escalated !== doc.escalated) {
      set.escalated = b.escalated;
      if (b.escalated && !b.priority) set.priority = 'urgent';
      events.push(event('escalated', b.escalated ? 'Urgent' : 'No longer urgent'));
    }
    if (b.categoryId && b.categoryId !== doc.categoryId) {
      const s = await this.settings.rules(desk.ctx, desk.scope);
      const c = s.categories.find((x) => x.id === b.categoryId);
      if (!c) throw new AppError('VALIDATION_FAILED', 'That category doesn’t exist');
      // A public idea stays an idea: its author agreed to that, not to something else.
      if (doc.ideaId && c.kind !== doc.kind)
        throw new AppError('CONFLICT', 'This one has a public copy. Hide that first.');
      set.categoryId = c.id;
      set.kind = c.kind;
      events.push(event('category', c.label));
    }
    if (b.assigneeId !== undefined && b.assigneeId !== doc.assigneeId) {
      const to = b.assigneeId
        ? (await this.settings.assignable(desk)).find((p) => p.userId === b.assigneeId)
        : null;
      if (b.assigneeId && !to)
        throw new AppError('VALIDATION_FAILED', 'That person can’t answer submissions');
      set.assigneeId = b.assigneeId;
      events.push(event('assigned', to?.name ?? null));
    }
    if (b.route && doc.route !== 'platform') {
      set.route = 'platform';
      set.viaOrg = true;
      set.assigneeId = null;
      set.teamReadAt = null;
      events.push(event('passed_on', 'SampConnect team'));
    }
    if (events.length) {
      const next = await this.db
        .for(doc.tenantId)
        .support_queries.findOneAndUpdate(
          { _id: id },
          { $set: { ...set, updatedAt: now }, $push: { events: { $each: events } } },
          { returnDocument: 'after' },
        );
      if (!next) throw notFound('Submission');
      doc = next;
      this.voice.live(doc);
    }
    if (b.status && b.status !== doc.status) {
      doc = await this.voice.setStatus(desk.ctx, doc, b.status, desk.scope);
      // People whose report was joined into this one hear the same news.
      const joined = await this.db.supportQueriesAllTenants
        .find({ 'mergedInto.id': id })
        .limit(500)
        .toArray();
      for (const j of joined)
        if (j.status !== b.status) await this.voice.setStatus(desk.ctx, j, b.status, desk.scope);
    }
    return this.view(doc, desk.scope);
  }

  /** Joins a duplicate into another submission of the same desk. */
  async merge(desk: VoiceDesk, id: string, body: unknown): Promise<VoiceDeskSubmission> {
    const { intoRef } = parse(MergeVoiceSchema, body);
    const doc = await this.load(desk, id);
    this.assertActs(desk, doc);
    const into = await this.db.supportQueriesAllTenants.findOne({
      $and: [{ ref: intoRef.toUpperCase() }, this.filter(desk)],
    } as Filter<SupportQueryDoc>);
    if (!into) throw notFound(`Submission ${intoRef}`);
    if (into._id === doc._id)
      throw new AppError('VALIDATION_FAILED', 'Choose a different submission');
    if (doc.mergedInto?.id === into._id) return this.view(into, desk.scope);
    if (doc.mergedInto || into.mergedInto)
      throw new AppError('CONFLICT', 'One of these was already joined with another submission');
    this.assertActs(desk, into);
    const now = new Date();
    const byName = await this.voice.nameOf(desk.ctx, desk.scope);
    const by = { side: desk.scope, byId: desk.ctx.userId, byName, at: now } as const;
    const all = this.db.supportQueriesAllTenants;
    // Reports already joined into the duplicate follow it, so nobody is left behind.
    await all.updateMany(
      { 'mergedInto.id': id },
      { $set: { mergedInto: { id: into._id, ref: into.ref } } },
    );
    const joined = await all.findOneAndUpdate(
      { _id: id },
      {
        $set: {
          mergedInto: { id: into._id, ref: into.ref },
          status: into.status,
          resolvedAt: isVoiceDone(into.status) ? now : null,
          updatedAt: now,
        },
        $push: { events: { ...by, kind: 'merged' as const, to: into.ref } },
      },
      { returnDocument: 'after' },
    );
    const next = await all.findOneAndUpdate(
      { _id: into._id },
      {
        $set: { updatedAt: now },
        $push: { events: { ...by, kind: 'merged' as const, to: doc.ref } },
      },
      { returnDocument: 'after' },
    );
    await this.ideas.merge(id, into._id);
    if (joined) {
      this.voice.live(joined);
      void this.voice.tellAuthor(joined, 'status', desk.ctx.userId, byName);
    }
    this.voice.live(next ?? into);
    return this.view(next ?? into, desk.scope);
  }

  /** A public idea was approved, hidden or moved on: its submission's history says so too. */
  async noteIdea(desk: VoiceDesk, submissionId: string, live: boolean): Promise<void> {
    const next = await this.db.supportQueriesAllTenants.findOneAndUpdate(
      { _id: submissionId },
      {
        $push: {
          events: {
            kind: live ? ('published' as const) : ('unpublished' as const),
            side: desk.scope,
            byId: desk.ctx.userId,
            byName: await this.voice.nameOf(desk.ctx, desk.scope),
            to: null,
            at: new Date(),
          },
        },
      },
      { returnDocument: 'after' },
    );
    if (next) this.voice.live(next);
  }

  /** Counted from the records themselves; nothing here is estimated. */
  async analytics(desk: VoiceDesk, query: { days?: unknown }): Promise<VoiceAnalytics> {
    const days = [7, 30, 90, 365].find((d) => d === Number(query.days)) ?? 30;
    const from = new Date(Date.now() - days * 86_400_000);
    const all = this.db.supportQueriesAllTenants;
    const mine = this.filter(desk);
    const received = { $match: { $and: [mine, { createdAt: { $gte: from } }] } };
    const day = (field: string) => ({
      $dateToString: { format: '%Y-%m-%d', date: field },
    });
    const [[f], solved, topIdeas] = await Promise.all([
      all
        .aggregate<{
          totals: { total: number; done: number; answered: number; wait: number | null }[];
          kinds: { _id: VoiceKind; n: number }[];
          sections: { _id: string; n: number }[];
          issues: { _id: VoiceIssueType; n: number }[];
          stars: { _id: number; n: number }[];
          daily: { _id: string; n: number }[];
        }>([
          received,
          {
            $facet: {
              totals: [
                {
                  $group: {
                    _id: null,
                    total: { $sum: 1 },
                    done: { $sum: { $cond: [{ $in: ['$status', ['resolved', 'closed']] }, 1, 0] } },
                    answered: { $sum: { $cond: [{ $ne: ['$firstReplyAt', null] }, 1, 0] } },
                    // Null when unanswered, and $avg leaves nulls out.
                    wait: { $avg: { $subtract: ['$firstReplyAt', '$createdAt'] } },
                  },
                },
              ],
              kinds: [{ $group: { _id: '$kind', n: { $sum: 1 } } }],
              sections: [
                { $match: { sectionId: { $ne: null } } },
                { $group: { _id: '$sectionId', n: { $sum: 1 } } },
                { $sort: { n: -1, _id: 1 } },
                { $limit: 8 },
              ],
              issues: [
                { $match: { kind: 'issue', issueType: { $ne: null } } },
                { $group: { _id: '$issueType', n: { $sum: 1 } } },
                { $sort: { n: -1, _id: 1 } },
                { $limit: 8 },
              ],
              stars: [
                { $match: { rating: { $ne: null } } },
                { $group: { _id: '$rating.stars', n: { $sum: 1 } } },
              ],
              daily: [{ $group: { _id: day('$createdAt'), n: { $sum: 1 } } }],
            },
          },
        ])
        .toArray(),
      all
        .aggregate<{ _id: string; n: number }>([
          { $match: { $and: [mine, { resolvedAt: { $gte: from } }] } },
          { $group: { _id: day('$resolvedAt'), n: { $sum: 1 } } },
        ])
        .toArray(),
      this.ideas.top(desk, 8),
    ]);
    const t = f?.totals[0];
    const byStars = [1, 2, 3, 4, 5].map(
      (s) => f?.stars.find((x) => x._id === s)?.n ?? 0,
    ) as VoiceAnalytics['ratings']['byStars'];
    const rated = byStars.reduce((a, b) => a + b, 0);
    return {
      days,
      total: t?.total ?? 0,
      open: (t?.total ?? 0) - (t?.done ?? 0),
      resolved: t?.done ?? 0,
      answered: t?.answered ?? 0,
      avgFirstResponseMs: t?.wait == null ? null : Math.round(t.wait),
      byKind: VOICE_KINDS.map((kind) => ({
        kind,
        count: f?.kinds.find((k) => k._id === kind)?.n ?? 0,
      })),
      sections: (f?.sections ?? []).map((s) => ({ sectionId: s._id, count: s.n })),
      issues: (f?.issues ?? []).map((s) => ({ issueType: s._id, count: s.n })),
      topIdeas: topIdeas.map((i) => ({
        ideaId: i._id,
        title: i.title,
        votes: i.votes,
        stage: i.stage,
      })),
      ratings: {
        count: rated,
        average: rated
          ? Math.round((byStars.reduce((a, n, i) => a + n * (i + 1), 0) / rated) * 10) / 10
          : null,
        byStars,
      },
      daily: Array.from({ length: Math.min(days, 90) }, (_, i) => {
        const n = Math.min(days, 90) - 1 - i;
        const date = new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
        return {
          date,
          received: f?.daily.find((d) => d._id === date)?.n ?? 0,
          resolved: solved.find((d) => d._id === date)?.n ?? 0,
        };
      }),
    };
  }
}
