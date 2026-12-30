import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { from, mergeMap, type Observable } from 'rxjs';
import { findLinks, type SafetySurface } from '@sampledge/contracts';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { surfaceOf, writtenText } from '../safety/safety.interceptor.js';
import { TextGuard } from '../safety/text-guard.service.js';
import { SecurityGate, type Sender } from './security-gate.service.js';

/**
 * Settings, keys and machines talking to machines: their addresses are connections people with
 * the power to set them typed for themselves, not something sent to others. Everything that is
 * not in this list has its links checked, so a new section is covered without doing anything.
 */
const NOT_SENT =
  /^(admin|ai|apps|auth|billing|branding|client-apps|client-errors|compliance|connectors|console|evidence|file-sharing|gifs|integrations?|network\/live\/[^/]+\/(ingest|whip)|oidc|panel-network\/admin\/(panels|settings)|partner|platform|push|safety|search|security|storage|sync|system|translation|uploads|webhooks?)(\/|$)/;
/** These call SafetyService.check(), which counts their links. */
const COUNTED = /^(conversations|messages|scheduled-messages)(\/|$)/;
/**
 * Notes are saved while someone types: addresses are read, not opened, until they are shared. What
 * MADP publishes is read the same way: its server may not reach a website that members can.
 */
const TYPING = /^(panel-network\/admin|knowledge\/(?!.*shar)|studio|creative|me\/chat)/;
/** Written to other members, checked in full by the section itself. */
const TO_MEMBERS =
  /^(conversations|messages|scheduled-messages|loop|network\/(posts|statuses|live)|hub\/(posts|comments))(\/|$)/;
/** Fields that hold one whole address. */
const ADDRESS = /(url|link|href|website|site|address|src)s?$/i;
/** Whole addresses that lead to code, not to a website. */
const SCHEME = /^[\s\u0000-\u001f]*(javascript|vbscript|data|file):/i;
const MAX_LINKS = 60;

/** Links and files in a request body. */
export function carried(body: unknown): { links: string[]; files: Buffer[]; types: string[] } {
  const links = new Set<string>();
  const files: Buffer[] = [];
  const types: string[] = [];
  const walk = (v: unknown, key: string, depth: number) => {
    if (depth > 12) return;
    if (typeof v === 'string') {
      const file = /^data:([\w.+-]+\/[\w.+-]+)?[^,]{0,100};base64,/i.exec(v);
      if (file) {
        files.push(Buffer.from(v.slice(file[0].length), 'base64'));
        types.push(file[1] ?? 'application/octet-stream');
        return;
      }
      if (links.size >= MAX_LINKS) return;
      if (ADDRESS.test(key) && SCHEME.test(v)) links.add(v.trim());
      // "example.com" in a website field is an address too.
      else if (ADDRESS.test(key) && /^[\w-]+(\.[\w-]+)+([/?#]\S*)?$/.test(v.trim()))
        links.add(`https://${v.trim()}`);
      for (const l of findLinks(v.replace(/&amp;/g, '&'))) links.add(l);
    } else if (Array.isArray(v)) for (const x of v) walk(x, key, depth + 1);
    else if (v && typeof v === 'object')
      for (const [k, x] of Object.entries(v)) walk(x, k, depth + 1);
  };
  walk(body, '', 0);
  return { links: [...links].slice(0, MAX_LINKS), files, types };
}

export const pathOf = (req: { originalUrl?: string; url?: string }) =>
  String(req.originalUrl ?? req.url ?? '')
    .split('?')[0]!
    .replace(/^\/?(api\/)?v1\//, '');

/** The security gate for every JSON request, before the section sees it (docs/security.md). */
@Injectable()
export class SecurityInterceptor implements NestInterceptor {
  constructor(
    private readonly gate: SecurityGate,
    private readonly guard: TextGuard,
  ) {}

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
    const check = async () => {
      for (const [i, b] of files.entries()) {
        const type = types[i]!;
        const ext = type
          .split('/')[1]!
          .replace(/^x-|\+.*$/g, '')
          .replace('jpeg', 'jpg');
        await this.gate.buffer(who, b, `picture.${ext}`, type, { surface, conversationId });
      }
      // First of all: a website members may not send is not opened for a check either.
      if (links.length && req.ctx && (TO_MEMBERS.test(path) || /^(jobs|games)\//.test(path)))
        await this.guard.check(req.ctx, { surface, texts: writtenText(req.body), linksOnly: true });
      if (links.length && !NOT_SENT.test(path))
        await this.gate.links(
          who,
          links,
          { surface, conversationId },
          { open: !TYPING.test(path), count: !COUNTED.test(path) },
        );
    };
    if (!files.length && !links.length) return next.handle();
    return from(check()).pipe(mergeMap(() => next.handle()));
  }
}
