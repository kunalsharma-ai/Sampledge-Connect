import {
  Injectable,
  Logger,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { tap, type Observable } from 'rxjs';
import {
  BUSINESS_ACTIVITY,
  BUSINESS_MODULE_KEYS,
  type BusinessAccessView,
  type BusinessActivityPage,
  type BusinessModuleKey,
} from '@sampledge/contracts';
import type { AuthedRequest } from '../../auth/auth.guard.js';
import { AppError, forbidden } from '../../common/errors.js';
import type { TenantContext } from '../../common/tenant-context.js';
import { TenantDb } from '../../database/tenant-db.js';
import { isBusinessManager } from '../business-access.service.js';
import { businessModuleOf } from '../business.guard.js';

const PAGE = 60;

/** What the team did in Business (docs/business-roles.md → Activity). */
@Injectable()
export class BusinessActivityService {
  private readonly log = new Logger('BusinessActivity');
  constructor(private readonly db: TenantDb) {}

  async wrote(
    ctx: TenantContext,
    e: { module: BusinessModuleKey | null; what: string; about: string },
  ) {
    try {
      await this.db
        .for(ctx.tenantId)
        .business_activity.insertOne({ ...e, userId: ctx.userId, at: new Date() });
    } catch (err) {
      // The change itself is done: a missing line must not undo it.
      this.log.error(`Not written down: ${e.what}: ${(err as Error).message}`);
    }
  }

  async page(ctx: TenantContext, q: Record<string, string>): Promise<BusinessActivityPage> {
    if (!isBusinessManager(ctx)) throw forbidden('Only a manager can see what the team did.');
    const t = this.db.for(ctx.tenantId);
    const before = q.before ? new Date(q.before) : null;
    if (before && Number.isNaN(before.getTime()))
      throw new AppError('VALIDATION_FAILED', 'This is not a time.');
    const module = BUSINESS_MODULE_KEYS.find((k) => k === q.module);
    const rows = await t.business_activity
      .find(
        {
          ...(before ? { at: { $lt: before } } : {}),
          ...(module ? { module } : q.module === 'access' ? { module: null } : {}),
          ...(q.userId ? { userId: String(q.userId) } : {}),
        },
        { sort: { at: -1 }, limit: PAGE + 1 },
      )
      .toArray();
    const seats = await t.business_access.find({}, { projection: { userId: 1 } }).toArray();
    const owner = await t.memberships.findOne({ role: 'owner' }, { projection: { userId: 1 } });
    const team = [...(owner ? [owner.userId] : []), ...seats.map((x) => x.userId)];
    const users = await t.users
      .find(
        { _id: { $in: [...new Set([...team, ...rows.map((r) => r.userId)])] } },
        { projection: { displayName: 1 } },
      )
      .toArray();
    const name = new Map(users.map((u) => [u._id, u.displayName]));
    const shown = rows.slice(0, PAGE);
    return {
      rows: shown.map((r) => ({
        id: r._id,
        at: r.at.toISOString(),
        who: { userId: r.userId, name: name.get(r.userId) ?? 'Somebody' },
        module: r.module,
        words: BUSINESS_ACTIVITY[r.what] ?? 'changed something',
        about: r.about,
      })),
      next: rows.length > PAGE ? shown.at(-1)!.at.toISOString() : null,
      people: [...new Set(team)].flatMap((id) =>
        name.has(id) ? [{ userId: id, name: name.get(id)! }] : [],
      ),
    };
  }
}

/**
 * What the business itself gave a name: only these are written down by name. Everything else is
 * about a customer and gets a number at most: the log outlives a contact that is deleted.
 */
const OWN =
  /^[A-Z]+ (access\/roles|integrations\/(keys|hooks|forms|page)|broadcasts(?!\/suppressions)|campaigns|automation\/workflows(?!.*\/(enrol|runs))|chatbots|webchat|shop|bookings\/services|support\/articles)(\/|$)/;

const label = (x: unknown, named: boolean): string => {
  if (!x || typeof x !== 'object') return '';
  const o = x as Record<string, unknown>;
  if (typeof o.number === 'number') return `${o.number}`;
  if (!named) return '';
  for (const k of ['name', 'title', 'code'])
    if (typeof o[k] === 'string' && o[k]) return (o[k] as string).slice(0, 120);
  return '';
};

/** The words after a line of the log, from what the server answered or was sent. */
export const activityAbout = (what: string, answer: unknown, body: unknown) =>
  what.endsWith('settings') ? '' : label(answer, OWN.test(what)) || label(body, OWN.test(what));

/** Writes a line for every change that went through, wherever in Business it was made. */
@Injectable()
export class BusinessActivityInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly activity: BusinessActivityService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const req = context.switchToHttp().getRequest<AuthedRequest & { route?: { path?: string } }>();
    if (req.method === 'GET' || !req.ctx) return next.handle();
    const path = /\/v1\/business\/(.+)$/.exec(req.route?.path ?? '')?.[1]?.replace(/\/$/, '');
    if (!path) return next.handle();
    const what = `${req.method} ${path}`;
    if (!BUSINESS_ACTIVITY[what]) return next.handle();
    const ctx = req.ctx;
    const module = businessModuleOf(this.reflector, context) ?? null;
    return next.handle().pipe(
      tap((answer) => {
        const whom = req.params.userId;
        const about =
          whom && module === null
            ? ((answer as BusinessAccessView).people?.find((p) => p.userId === whom)?.displayName ??
              '')
            : activityAbout(what, answer, req.body);
        void this.activity.wrote(ctx, { module, what, about });
      }),
    );
  }
}
