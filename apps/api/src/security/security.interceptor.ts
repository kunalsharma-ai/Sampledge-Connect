import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { from, mergeMap, type Observable } from 'rxjs';
import type { SafetySurface } from '@sampledge/contracts';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { surfaceOf } from '../safety/safety.interceptor.js';
import { carried } from './isolate.js';
import { SecurityGate, type Sender } from './security-gate.service.js';

/**
 * Settings, keys and machines talking to machines: their addresses are connections people with
 * the power to set them typed for themselves, not something sent to others. Everything that is
 * not in this list has its links checked, so a new section is covered without doing anything.
 */
const NOT_SENT =
  /^(admin|ai|apps|auth|billing|branding|client-apps|client-errors|compliance|connectors|console|evidence|file-sharing|gifs|integrations?|master|network\/live\/[^/]+\/(ingest|whip)|oidc|panel-network\/admin\/(panels|settings|security)|partner|platform|push|safety|search|security|storage|sync|system|translation|uploads|webhooks?)(\/|$)/;
/**
 * Notes are saved while someone types: addresses are read, not opened, until they are shared. What
 * MADP publishes is read the same way: its server may not reach a website that members can.
 */
const TYPING = /^(panel-network\/admin|knowledge\/(?!.*shar)|studio|creative|me\/chat)/;
export const pathOf = (req: { originalUrl?: string; url?: string }) =>
  String(req.originalUrl ?? req.url ?? '')
    .split('?')[0]!
    .replace(/^\/?(api\/)?v1\//, '');

/** The security gate for every JSON request, before the section sees it (docs/security.md). */
@Injectable()
export class SecurityInterceptor implements NestInterceptor {
  constructor(private readonly gate: SecurityGate) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const req = context.switchToHttp().getRequest<AuthedRequest & { body?: unknown }>();
    if (!['POST', 'PUT', 'PATCH'].includes(req.method.toUpperCase())) return next.handle();
    if (!req.body || typeof req.body !== 'object' || Buffer.isBuffer(req.body))
      return next.handle();
    const path = pathOf(req);
    const { links, files, types } = carried(req.body);
    const who: Sender = { tenantId: req.ctx?.tenantId ?? null, userId: req.ctx?.userId ?? null };
    const surface: SafetySurface = surfaceOf(path) ?? 'other';
    const id = (req.body as { conversationId?: unknown }).conversationId;
    const conversationId =
      typeof id === 'string' ? id : (/^conversations\/([\w-]+)\//.exec(path)?.[1] ?? null);
    const ref = (req.body as { clientMessageId?: unknown }).clientMessageId;
    const messageRef = typeof ref === 'string' ? ref.slice(0, 64) : null;
    const check = async () => {
      for (const [i, b] of files.entries()) {
        const type = types[i]!;
        const ext = type
          .split('/')[1]!
          .replace(/^x-|\+.*$/g, '')
          .replace('jpeg', 'jpg');
        await this.gate.buffer(who, b, `picture.${ext}`, type, { surface, conversationId });
      }
      if (links.length && !NOT_SENT.test(path))
        await this.gate.clean(
          who,
          req.body,
          { surface, conversationId, messageRef },
          { links, open: !TYPING.test(path), count: !TYPING.test(path) },
        );
    };
    if (!files.length && !links.length) return next.handle();
    return from(check()).pipe(mergeMap(() => next.handle()));
  }
}
