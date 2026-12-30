import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { from, mergeMap, type Observable } from 'rxjs';
import type { SafetySurface } from '@sampledge/contracts';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { SafetyService } from './safety.service.js';

/**
 * Checked for every section (docs/safety.md → Where it applies). What people write in a signed-in
 * request goes through the safety engine before the section saves it, so a new section is covered
 * without doing anything. The first matching row wins; anything not listed is checked.
 */
const ROUTES: [RegExp, SafetySurface | null][] = [
  // Telling us about someone, asking for help and appeals quote bad words. Never held against them.
  [/\/(reports?|appeals?|support)(\/|$)/, null],
  // These check their own text, with more to go on (the chat, who it is for, files).
  [/^(conversations|messages|scheduled-messages|loop)(\/(?!my-)|$)/, null],
  [/^(network\/(posts|statuses|live|me$|status-|link)|me\/profile|streaks\/sphere)/, null],
  [/^hub\/(posts|comments|uploads)/, null],
  [/^(voice|knowledge|studio|creative|brain|learning)(\/|$)/, null],
  [/^inbox\/conversations\/[^/]+\/replies/, null],
  // Settings, keys, sign-in, machines talking to machines, and other people's words.
  [
    /^(admin|ai|apps|auth|billing|client-apps|client-errors|compliance|connectors|console|evidence|file-sharing|integrations?|oidc|partner|platform|public|push|safety|search|storage|sync|system|translation)(\/|$)/,
    null,
  ],
  [/^(business\/(automation|access|crm)|network\/(prospects|recent-searches|insights))/, null],
  [/^(gifs|uploads|attachments|files|games\/solo|calls\/[^/]+\/captions|call-records)(\/|$)/, null],
  // Yours alone: nobody else reads it.
  [/^(vault|reminders|schedule|contacts|notifications|recently-deleted|conversations\/my-)/, null],
  [
    /^me\/(chat|icons|scanned|shortcuts|notification|call|language|appearance|translation|working)/,
    null,
  ],
  [/^journey\/(?!challenges|circles|shares)/, null],

  [
    /^(tasks|approvals|approval-templates|boards|projects|minutes|call-notes|inbox|business)/,
    'work',
  ],
  [/\/minutes$/, 'work'],
  [/^(meetings|calendar|calendy|booking)/, 'event'],
  [/^(games|game-|streaks|rewards)/, 'games'],
  [/^celebrations/, 'comment'],
  [/^(network\/communities|hub)/, 'group_info'],
  [/^(social-publishing)/, 'post'],
  [/^(me\/(status|social|scan-card)|users|avatar-studio|booking-profile|branding)/, 'profile'],
];

/** Fields people write in. Ids, colours, addresses and settings have other names. */
const WRITTEN =
  /^(title|name|displayName|text|body|description|note|notes|message|messages|comment|comments|caption|bio|headline|tagline|label|labels|question|questions|options|answer|answers|content|summary|agenda|subject|topic|reason|details|instructions|location|html|motto|status|statusText|mood|wish|greeting|intro|about|goal|decision|tags|hashtags|items|checklist|columns|fields|steps|value|captions|goals|decisions|actions|department|role|jobTitle)$/;
const LONGEST = 20_000;

/** What was written in a request, without ids, links to files and settings. */
export function writtenText(body: unknown): string[] {
  const out: string[] = [];
  let left = LONGEST;
  const walk = (v: unknown, written: boolean, depth: number) => {
    if (left <= 0 || depth > 6) return;
    if (typeof v === 'string') {
      if (!written) return;
      const text = v
        .replace(/<\/?[a-z][^>]*>/gi, ' ')
        .trim()
        .slice(0, left);
      // Ids, dates, single settings such as "in_progress", and stored files are not writing.
      if (text.length < 2 || /^(data:|blob:|[0-9a-f-]{16,}$|\d{4}-\d\d-\d\d)/i.test(text)) return;
      left -= text.length;
      out.push(text);
    } else if (Array.isArray(v)) {
      for (const x of v.slice(0, 200)) walk(x, written, depth + 1);
    } else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) walk(x, WRITTEN.test(k), depth + 1);
    }
  };
  walk(body, false, 0);
  return out;
}

/** Your own calendar checks what it sends to guests itself; until then nobody else reads it. */
const ONLY_MINE = /^calendy\/events(\/|$)/;
/** Who applied and who posted the job have to be able to reach each other. */
const CONTACT = /^jobs\/(applications\/|[^/]+\/apply$)/;
export const cleanPath = (path: string) =>
  path
    .split('?')[0]!
    .replace(/^\/?(api\/)?v1\//, '')
    .replace(/\/$/, '');

export function surfaceOf(path: string): SafetySurface | null {
  const p = cleanPath(path);
  const row = ROUTES.find(([re]) => re.test(p));
  return row ? row[1] : 'other';
}

@Injectable()
export class SafetyInterceptor implements NestInterceptor {
  constructor(private readonly safety: SafetyService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const req = context.switchToHttp().getRequest<AuthedRequest & { body?: unknown }>();
    if (!req.ctx || !['POST', 'PUT', 'PATCH'].includes(req.method.toUpperCase()))
      return next.handle();
    const path = cleanPath(String(req.originalUrl ?? req.url ?? ''));
    const surface = surfaceOf(path);
    if (!surface) return next.handle();
    const texts = writtenText(req.body);
    if (!texts.length) return next.handle();
    return from(
      this.safety.check(req.ctx, {
        surface,
        texts,
        onlyMine: ONLY_MINE.test(path),
        contactAllowed: CONTACT.test(path),
      }),
    ).pipe(mergeMap(() => next.handle()));
  }
}
