import { Injectable } from '@nestjs/common';
import { MongoServerError } from 'mongodb';
import {
  DEFAULT_LEGAL_TEXTS,
  LEGAL_BUILT_IN_VERSION,
  PublishLegalSchema,
  SaveLegalDraftSchema,
  type LegalAdmin,
  type LegalLive,
  type LegalTexts,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import type { LegalTextDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';

const DRAFT = 'draft';
const TTL_MS = 10_000;
const LATEST = { sort: { version: -1 as const } };
const PUBLISHED = { version: { $ne: null } };

const changedMeanwhile = () =>
  new AppError('CONFLICT', 'Somebody else changed the draft. Load the page again first', {
    reason: 'draft_changed',
  });

/**
 * The terms, Network offers, privacy policy and consent words (docs/legal-texts.md). The text that
 * comes with SampConnect is version 1; MADP writes a draft and publishes it as the next version.
 * A published version is never changed or deleted, so what somebody agreed to can be looked up.
 */
@Injectable()
export class LegalTextsService {
  private cache: { at: number; live: Promise<LegalLive> } | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly audit: PlatformAudit,
  ) {}

  /** What everybody reads. Other servers follow within seconds. */
  live(): Promise<LegalLive> {
    if (this.cache && Date.now() - this.cache.at < TTL_MS) return this.cache.live;
    const live = this.db.legalTexts.findOne(PUBLISHED, LATEST).then(view);
    this.cache = { at: Date.now(), live };
    live.catch(() => (this.cache = null));
    return live;
  }

  // ─── MADP ─────────────────────────────────────────────────────────────────

  async admin(): Promise<LegalAdmin> {
    const [draft, rows] = await Promise.all([
      this.db.legalTexts.findOne({ _id: DRAFT }),
      this.db.legalTexts
        .find(PUBLISHED, { ...LATEST, projection: { texts: 0 }, limit: 200 })
        .toArray(),
    ]);
    const top = rows[0] ? await this.db.legalTexts.findOne({ _id: rows[0]._id }) : null;
    return {
      live: view(top),
      draft: draft && {
        rev: draft.rev,
        texts: draft.texts,
        savedAt: draft.at.toISOString(),
        savedBy: draft.by,
      },
      versions: [
        ...rows.map((r) => ({
          version: r.version!,
          publishedAt: r.at.toISOString(),
          by: r.by,
          note: r.note,
        })),
        {
          version: LEGAL_BUILT_IN_VERSION,
          publishedAt: null,
          by: null,
          note: 'The text that came with SampConnect',
        },
      ],
    };
  }

  async version(n: string): Promise<LegalLive> {
    const version = Number(n);
    if (version === LEGAL_BUILT_IN_VERSION) return view(null);
    const row = Number.isInteger(version) ? await this.db.legalTexts.findOne({ version }) : null;
    if (!row) throw notFound('Version');
    return view(row);
  }

  async saveDraft(body: unknown, by: string): Promise<LegalAdmin> {
    const { texts, rev } = parse(SaveLegalDraftSchema, body);
    const set = { texts, by, at: new Date(), version: null, note: '' };
    try {
      // With another `rev` in the database nothing matches, and the insert meets the same _id.
      await this.db.legalTexts.updateOne(
        { _id: DRAFT, rev },
        { $set: { ...set, rev: rev + 1 } },
        { upsert: rev === 0 },
      ).then((r) => {
        if (!r.matchedCount && !r.upsertedCount) throw changedMeanwhile();
      }); // prettier-ignore
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) throw changedMeanwhile();
      throw e;
    }
    await this.log(by, 'draft_saved', {});
    return this.admin();
  }

  async dropDraft(by: string): Promise<LegalAdmin> {
    const r = await this.db.legalTexts.deleteOne({ _id: DRAFT });
    if (r.deletedCount) await this.log(by, 'draft_deleted', {});
    return this.admin();
  }

  async publish(body: unknown, by: string): Promise<LegalAdmin> {
    const { rev, note } = parse(PublishLegalSchema, body);
    const draft = await this.db.legalTexts.findOne({ _id: DRAFT });
    if (!draft || draft.rev !== rev) throw changedMeanwhile();
    // A fresh look, not the cached one: two servers must not both think they publish the next one.
    const last = await this.db.legalTexts.findOne(PUBLISHED, LATEST);
    if (same(draft.texts, last?.texts ?? DEFAULT_LEGAL_TEXTS))
      throw new AppError('VALIDATION_FAILED', 'The draft says the same as the live text');
    const version = (last?.version ?? LEGAL_BUILT_IN_VERSION) + 1;
    try {
      await this.db.legalTexts.insertOne({
        _id: `v${version}`,
        version,
        texts: draft.texts,
        rev: 0,
        note,
        by,
        at: new Date(),
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) throw changedMeanwhile();
      throw e;
    }
    this.cache = null;
    await this.db.legalTexts.deleteOne({ _id: DRAFT, rev });
    await this.log(by, 'published', { version, note });
    return this.admin();
  }

  private log(by: string, did: string, more: Record<string, unknown>) {
    return this.audit.record({
      ctx: null,
      action: 'platform.legal_texts',
      metadata: { by, did, ...more },
    });
  }
}

const same = (a: LegalTexts, b: LegalTexts) => JSON.stringify(a) === JSON.stringify(b);

function view(row: LegalTextDoc | null): LegalLive {
  return {
    version: row?.version ?? LEGAL_BUILT_IN_VERSION,
    publishedAt: row?.at.toISOString() ?? null,
    texts: row?.texts ?? DEFAULT_LEGAL_TEXTS,
  };
}
