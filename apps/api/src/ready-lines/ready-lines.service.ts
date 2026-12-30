import { Injectable } from '@nestjs/common';
import {
  READY_GROUPS,
  READY_LINES,
  READY_LINES_MOST,
  ReadyLineSaveSchema,
  ReadyLineSwitchSchema,
  matchTextProblem,
  readyGroup,
  readyLineOf,
  type ReadyLibrary,
  type ReadyLine,
  type ReadyLineAdmin,
  type ReadyLinesAdmin,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import type { ReadyLineDoc } from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { PanelAccess } from '../panel-network/panel-access.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';

const BUILT_IN = new Map(READY_LINES.map((l) => [l.id, l]));
const TTL_MS = 10_000;

/**
 * The ready-made messages (docs/ready-messages.md): what comes with SampConnect, with what MADP
 * changed, added and switched off. A row in `ready_lines` replaces the built-in line of its id.
 */
@Injectable()
export class ReadyLinesService {
  private cache: { at: number; lines: Promise<ReadyLineAdmin[]> } | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly audit: PlatformAudit,
    private readonly panel: PanelAccess,
  ) {}

  /** Every line, also the ones that are off. Other servers follow within seconds. */
  private all(): Promise<ReadyLineAdmin[]> {
    if (this.cache && Date.now() - this.cache.at < TTL_MS) return this.cache.lines;
    const lines = this.read();
    this.cache = { at: Date.now(), lines };
    lines.catch(() => (this.cache = null));
    return lines;
  }
  private async read(): Promise<ReadyLineAdmin[]> {
    const rows = await this.db.readyLines.find().sort({ createdAt: 1 }).toArray();
    const by = new Map(rows.map((r) => [r._id, r]));
    return [
      ...READY_LINES.map((l) => view(l.id, by.get(l.id), l)),
      ...rows.filter((r) => !BUILT_IN.has(r._id)).map((r) => view(r._id, r)),
    ];
  }

  private async offered(): Promise<ReadyLine[]> {
    return (await this.all())
      .filter((l) => l.on)
      .map(({ id, group, en, hi }) => ({ id, group, en, hi }));
  }

  /** What this person may use: no work talk for members of a panel, only help for a teen. */
  async forPerson(userId: string): Promise<ReadyLibrary> {
    const [lines, member] = await Promise.all([this.offered(), this.panel.member(userId)]);
    if (!member) return { lines };
    if (member.state !== 'listed')
      return { lines: lines.filter((l) => readyGroup(l.group)?.places.includes('support')) };
    return { lines: lines.filter((l) => !readyGroup(l.group)?.work) };
  }

  /** The unchanged line these words are, among those this person may send with a request. */
  async requestLine(userId: string, text: string): Promise<ReadyLine | null> {
    if (!text.trim()) return null;
    const { lines } = await this.forPerson(userId);
    return (
      readyLineOf(
        lines.filter((l) => readyGroup(l.group)?.places.includes('request')),
        text,
      ) ?? null
    );
  }

  // ─── MADP ─────────────────────────────────────────────────────────────────

  async list(): Promise<ReadyLinesAdmin> {
    return { groups: [...READY_GROUPS], lines: await this.read(), max: READY_LINES_MOST };
  }

  async save(id: string | null, body: unknown, by: string): Promise<ReadyLineAdmin> {
    const p = parse(ReadyLineSaveSchema, body);
    const lines = await this.read();
    const was = id ? lines.find((l) => l.id === id) : undefined;
    if (id && !was) throw notFound('Message');
    if (!was && lines.length >= READY_LINES_MOST)
      throw new AppError('VALIDATION_FAILED', 'There are too many messages. Delete some first');
    if (was?.builtIn && was.group !== p.group)
      throw new AppError('VALIDATION_FAILED', 'This message came with SampConnect and stays in its group'); // prettier-ignore
    // These words go to people who don't know each other yet.
    for (const text of [p.en, p.hi]) {
      const problem = matchTextProblem(text);
      if (problem) throw new AppError('VALIDATION_FAILED', problem);
      if (lines.some((l) => l.id !== id && l.group === p.group && (l.en === text || l.hi === text)))
        throw new AppError('VALIDATION_FAILED', `“${text}” is already in this group`);
    }
    return this.put(was, { ...p, on: was?.on ?? true }, by, was ? 'changed' : 'added');
  }

  async switch(id: string, body: unknown, by: string): Promise<ReadyLineAdmin> {
    const { on } = parse(ReadyLineSwitchSchema, body);
    const was = (await this.read()).find((l) => l.id === id);
    if (!was) throw notFound('Message');
    const { group, en, hi } = was;
    return this.put(was, { group, en, hi, on }, by, on ? 'switched_on' : 'switched_off');
  }

  /** Deletes a line of ours; one that came with SampConnect goes back to how it was. */
  async remove(id: string, by: string): Promise<{ ok: true }> {
    const row = await this.db.readyLines.findOneAndDelete({ _id: id });
    if (!row) throw notFound('Message');
    await this.done(by, BUILT_IN.has(id) ? 'reset' : 'deleted', id, row.en);
    return { ok: true };
  }

  private async put(
    was: ReadyLineAdmin | undefined,
    p: Pick<ReadyLineDoc, 'group' | 'en' | 'hi' | 'on'>,
    by: string,
    did: string,
  ): Promise<ReadyLineAdmin> {
    const now = new Date();
    const _id = was?.id ?? newId();
    const doc = (await this.db.readyLines.findOneAndUpdate(
      { _id },
      { $set: { ...p, updatedAt: now, updatedBy: by }, $setOnInsert: { createdAt: now } },
      { upsert: true, returnDocument: 'after' },
    ))!;
    await this.done(by, did, _id, p.en);
    return view(_id, doc, BUILT_IN.get(_id));
  }
  private async done(by: string, did: string, id: string, text: string) {
    this.cache = null;
    await this.audit.record({
      ctx: null,
      action: 'platform.ready_lines',
      metadata: { by, did, id, text },
    });
  }
}

function view(id: string, row: ReadyLineDoc | undefined, base?: ReadyLine): ReadyLineAdmin {
  const l = row ?? base!;
  return {
    id,
    group: l.group,
    en: l.en,
    hi: l.hi,
    on: row?.on ?? true,
    builtIn: !!base,
    changed: !!base && !!row && (row.en !== base.en || row.hi !== base.hi),
    updatedAt: row?.updatedAt.toISOString() ?? null,
    updatedBy: row?.updatedBy ?? null,
  };
}
