import { Inject, Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import type { Collection, Db } from 'mongodb';
import { AppError, notFound } from '../common/errors.js';
import { MONGO_DB } from '../database/database.module.js';
import { WouldChange } from './acting-as.js';
import { COMMANDS, type Command } from './commands.js';
import type { Params, Scalar } from './fields.js';
import { MasterActing } from './master-acting.service.js';
import type { MasterContext } from './master-operators.js';
import { MasterService } from './master.service.js';
import type { Row } from './rows.js';

export interface CommandRequest {
  id: string;
  mode: 'preview' | 'execute';
  type: string;
  targetId: string | null;
  params: Params;
  baseVersion: string | null;
}
interface Change {
  field: string;
  label: string;
  from: Scalar;
  to: Scalar;
}
export interface CommandResult {
  outcome: 'preview' | 'applied' | 'refused' | 'conflict';
  message?: string;
  changes: Change[];
  warnings: string[];
  version: string | null;
  client: { id: string; name: string } | null;
  targetLabel: string | null;
}
interface CommandDoc {
  /** The Master Console's id of the change. */
  _id: string;
  type: string;
  actor: { id: string; name: string };
  startedAt: Date;
  /** Null from the moment the change starts until it is finished. */
  result: CommandResult | null;
}

const same = (a: Scalar | undefined, b: Scalar | undefined) => (a || null) === (b || null);

/**
 * Changes from the Master Samp Console (docs/master-console.md → Changes). A preview runs the
 * Console's own service until just before it would change something, so its real checks answer.
 */
@Injectable()
export class MasterCommands {
  private readonly done: Collection<CommandDoc>;

  constructor(
    private readonly refs: ModuleRef,
    private readonly master: MasterService,
    private readonly actors: MasterActing,
    @Inject(MONGO_DB) mongo: Db,
  ) {
    this.done = mongo.collection<CommandDoc>('master_commands');
  }

  async handle(command: Command, ctx: MasterContext, req: CommandRequest): Promise<CommandResult> {
    // The same id always gets the first answer, whatever has happened to the record since.
    if (req.mode === 'execute') {
      const before = await this.done.findOne({ _id: req.id });
      if (before) return this.answered(before);
    }
    if (!!command.target !== !!req.targetId)
      throw new AppError('VALIDATION_FAILED', 'The record to change is missing');
    const now = command.target
      ? await this.master.one(command.target, ctx, req.targetId!).catch((e: unknown) => {
          if (e instanceof AppError && e.code === 'NOT_FOUND') return null;
          throw e;
        })
      : undefined;
    const refuse = (message: string, outcome: 'refused' | 'conflict' = 'refused') => ({
      outcome,
      message,
      changes: [],
      warnings: [],
      version: now?.version ?? null,
      client: now ? clientOf(command, now) : null,
      targetLabel: now?.label ?? null,
    });
    if (now === null) return refuse('This record no longer exists in SampConnect.');
    const fields = now?.fields ?? {};
    if (now && !now.commands.includes(command.type))
      return req.mode === 'execute' && req.baseVersion !== now.version
        ? refuse('The record has changed since the preview.', 'conflict')
        : refuse('This change does not fit the record as it is now.');

    const problem = check(command, req.params);
    if (problem) return refuse(problem);
    const changes = await this.changes(command, fields, req.params);
    if (!changes.length && command.fields?.some((f) => f.from))
      return refuse('Nothing would change.');
    const shown: CommandResult = {
      outcome: 'preview',
      changes,
      warnings: command.warn?.(fields, req.params) ?? [],
      version: now?.version ?? null,
      client: now ? clientOf(command, now) : null,
      targetLabel: now?.label ?? null,
    };

    if (req.mode === 'preview') {
      try {
        await this.run(command, ctx, req, fields, true);
      } catch (e) {
        if (isRule(e)) return refuse(sentence(e.message));
        if (!(e instanceof WouldChange)) throw e;
      }
      return shown;
    }

    if (now && req.baseVersion !== now.version)
      return refuse('The record has changed since the preview.', 'conflict');
    // Whoever writes this first makes the change. SampConnect has no transactions: if the server
    // stops in the middle, the change stays "not confirmed" and is never made a second time.
    const claim = await this.done
      .insertOne({
        _id: req.id,
        type: command.type,
        actor: ctx.actor,
        startedAt: new Date(),
        result: null,
      })
      .then(
        () => true,
        (e: { code?: number }) => {
          if (e.code === 11000) return false;
          throw e;
        },
      );
    if (!claim) return this.answered((await this.done.findOne({ _id: req.id }))!);
    let result: CommandResult;
    try {
      const said = await this.run(command, ctx, req, fields, false);
      result = {
        ...shown,
        outcome: 'applied',
        version: null,
        ...(typeof said === 'string' ? { message: said.slice(0, 1000) } : {}),
      };
    } catch (e) {
      if (!isRule(e)) throw e;
      result = refuse(sentence(e.message));
    }
    await this.done.updateOne({ _id: req.id }, { $set: { result } });
    return result;
  }

  private answered(d: CommandDoc): CommandResult {
    if (d.result) return d.result;
    // The Master Console asks again later, and in the end has a person look at the record.
    throw new AppError('INTERNAL', 'This change was started and is not confirmed yet');
  }

  private async run(
    command: Command,
    ctx: MasterContext,
    req: CommandRequest,
    now: Params,
    dry: boolean,
  ): Promise<unknown> {
    const acting = await this.actors.for(ctx, { unnamed: command.unnamed, dry });
    const { own } = acting;
    const said = await command.run({
      use: (type) => acting.use(this.refs.get(type as never, { strict: false })),
      ctx: own,
      id: req.targetId ?? '',
      // An empty input is the same as one that was left out.
      p: Object.fromEntries(Object.entries(req.params).filter(([, v]) => v !== null && v !== '')),
      now,
      once: req.id,
    });
    // Some of the Console's services leave no entry of their own in its audit log.
    if (!dry && !acting.count.audited)
      await acting.audit.record({
        ctx: own,
        action: `platform.${AREA[command.scope.split('.')[0]!] ?? 'system'}_${command.type.replace(/\W/g, '_')}`,
        target: req.targetId
          ? { type: command.target!, id: req.targetId, label: String(now.name ?? now.ticket ?? '') }
          : null,
        metadata: { change: command.label },
      });
    return typeof said === 'string' ? said : undefined;
  }

  private async changes(command: Command, now: Params, p: Params) {
    const out: Change[] = [];
    for (const f of command.fields ?? []) {
      const to = p[f.key] ?? null;
      const before = f.from ? (now[f.from] ?? null) : null;
      if (f.from ? same(before, to) : to === null || to === false) continue;
      out.push({
        field: f.key,
        label: f.label,
        from: before,
        to: f.source ? ((await this.master.nameOf(f.source, String(to))) ?? to) : to,
      });
    }
    for (const [field, label, from, to] of command.effect?.(now, p) ?? [])
      if (!same(from, to)) out.push({ field, label, from, to });
    return out;
  }
}

const AREA: Record<string, string> = {
  tickets: 'support',
  clients: 'org',
  subscriptions: 'plan',
  plans: 'plan',
  users: 'member',
  admins: 'admin',
  features: 'features',
};

/** A "no" from SampConnect's own rules, for a person to read. Anything else is a fault. */
const isRule = (e: unknown): e is AppError => e instanceof AppError && e.status < 500;
const sentence = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`).slice(0, 1000);

function clientOf(command: Command, r: Row): CommandResult['client'] {
  if (command.target === 'users')
    return { id: r.id.split(':')[0]!, name: String(r.fields.organization ?? '') };
  return ['organisations', 'archived-organisations', 'plan-expiry'].includes(command.target ?? '')
    ? { id: r.id, name: r.label }
    : null;
}

/** The Master Console checks inputs too; this is for anything else that holds its key. */
function check(command: Command, p: Params): string | null {
  const fields = new Map((command.fields ?? []).map((f) => [f.key, f]));
  for (const k of Object.keys(p)) if (!fields.has(k)) return `${k} is not part of this change.`;
  for (const f of fields.values()) {
    const v = p[f.key] ?? null;
    if (v === null || v === '') {
      if (f.required) return `${f.label} is missing.`;
      continue;
    }
    const type = f.kind === 'number' ? 'number' : f.kind === 'boolean' ? 'boolean' : 'string';
    const ok =
      typeof v === type &&
      (!f.options || f.options.some((o) => o.value === v)) &&
      (f.kind !== 'date' || /^\d{4}-\d{2}-\d{2}$/.test(v as string));
    if (!ok) return `${f.label} is not valid.`;
  }
  return null;
}

export const commandOf = (type: string): Command => {
  const c = COMMANDS.find((x) => x.type === type);
  if (!c) throw notFound('Command');
  return c;
};
