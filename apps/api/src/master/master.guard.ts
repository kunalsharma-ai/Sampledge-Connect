import { createPublicKey } from 'node:crypto';
import {
  Inject,
  Injectable,
  Logger,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import type { Redis } from 'ioredis';
import { AppError, forbidden, notFound } from '../common/errors.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { REDIS } from '../redis/redis.module.js';
import { masterContext, type MasterContext } from './master-operators.js';
import { COMMANDS } from './commands.js';
import {
  CONNECTION_SCOPE,
  CONTROLS_READ,
  CONTROLS_WRITE,
  EMAIL_READ,
  EMAIL_WRITE,
  IDENTITY_READ,
  PLANS_READ,
  PLANS_WRITE,
  IDENTITY_WRITE,
  LAUNCH_SCOPE,
  LISTS,
  MASTER_APP_KEY,
  OIDC_READ,
  OIDC_WRITE,
  SCOPES,
  STATS_SCOPE,
  TRIAL_READ,
  TRIAL_START,
  TRIAL_WRITE,
} from './manifest.js';
import { createVerifier, MasterAuthError } from './signing.js';

export type MasterRequest = Request & { master?: MasterContext; rawBody?: Buffer };

/**
 * MASTER_CONSOLE_KEYS: "<key id>=<public key>", comma-separated (two while a key is being replaced).
 * The public key is the line between BEGIN and END of the key the Master Console shows.
 */
export function masterKeys(setting: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const entry of (setting ?? '').split(',').map((s) => s.trim())) {
    if (!entry) continue;
    const [, id, key] = /^([\w-]+)=([A-Za-z0-9+/]+=*)$/.exec(entry) ?? [];
    if (!id || !key) throw new Error('each entry must look like k_1a2b3c=MCowBQYDK2VwAyEA...');
    const pem = `-----BEGIN PUBLIC KEY-----\n${key}\n-----END PUBLIC KEY-----\n`;
    if (createPublicKey(pem).asymmetricKeyType !== 'ed25519')
      throw new Error(`${id} is not an Ed25519 public key`);
    out[id] = pem;
  }
  return out;
}

/** The scope a route needs, or null when there is no such route. */
function scopeOf(req: MasterRequest): string | null {
  const route = req.path.split('/master/v1/')[1]?.replace(/\/+$/, '') ?? '';
  if (req.method === 'POST') {
    if (route === 'email' || route === 'email/test') return EMAIL_WRITE;
    if (route === 'oidc' || route === 'oidc/test') return OIDC_WRITE;
    if (route === 'trial') return TRIAL_WRITE;
    if (route === 'trial/start') return TRIAL_START;
    if (route === 'identity/find') return IDENTITY_READ;
    if (route === 'identity/state') return IDENTITY_WRITE;
    if (route === 'plan-catalogue') return PLANS_WRITE;
    if (route === 'controls') return CONTROLS_WRITE;
    if (route === 'launch') return LAUNCH_SCOPE;
    const { type } = (req.body ?? {}) as { type?: unknown };
    return route === 'commands' ? (COMMANDS.find((c) => c.type === type)?.scope ?? null) : null;
  }
  if (route === 'email') return EMAIL_READ;
  if (route === 'oidc') return OIDC_READ;
  if (route === 'trial') return TRIAL_READ;
  if (route === 'plan-catalogue') return PLANS_READ;
  if (route === 'controls') return CONTROLS_READ;
  if (route === 'manifest' || route === 'health') return CONNECTION_SCOPE;
  if (route === 'stats') return STATS_SCOPE;
  const [list] = route.split('/');
  return LISTS.find((l) => l.resource === list)?.scope ?? null;
}

/**
 * Lets in only requests the Master Samp Console signed for this application, this exact route and
 * this minute, each once (docs/master-console.md). Without a key every route answers 404, as if it
 * did not exist.
 */
@Injectable()
export class MasterGuard implements CanActivate {
  private readonly verify: ReturnType<typeof createVerifier> | null = null;

  constructor(@Inject(APP_CONFIG) cfg: AppConfig, @Inject(REDIS) redis: Redis) {
    try {
      const publicKeys = masterKeys(cfg.MASTER_CONSOLE_KEYS);
      if (Object.keys(publicKeys).length)
        this.verify = createVerifier({
          app: MASTER_APP_KEY,
          publicKeys,
          // In Redis, so a request can't be repeated against another API server either.
          rememberOnce: async (jti, until) =>
            (await redis.set(`master:once:${jti}`, 1, 'PXAT', until.getTime(), 'NX')) === 'OK',
        });
    } catch (e) {
      // A mistake here must not stop SampConnect itself: the connection stays off.
      new Logger('MasterConsole').error(
        `MASTER_CONSOLE_KEYS is not valid, so the Master Console connection is off: ${(e as Error).message}`,
      );
    }
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!this.verify) throw notFound('Route');
    const req = context.switchToHttp().getRequest<MasterRequest>();
    const claims = await this.verify({
      authorization: req.headers.authorization,
      method: req.method,
      path: req.originalUrl,
      body: req.rawBody?.toString('utf8') ?? '',
    }).catch((e: unknown) => {
      throw e instanceof MasterAuthError ? new AppError('UNAUTHENTICATED', e.message) : e;
    });
    const needed = scopeOf(req);
    if (!needed) throw notFound('Route');
    if (claims.scope !== needed) throw forbidden('The request was signed for another scope');
    req.master = masterContext(SCOPES.find((s) => s.key === needed)?.may ?? [], {
      id: claims.sub,
      name: claims.name,
    });
    return true;
  }
}
