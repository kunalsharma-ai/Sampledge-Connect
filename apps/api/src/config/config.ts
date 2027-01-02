import { apiBaseFor } from '@sampledge/contracts';
import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  MONGO_URL: z.string().default('mongodb://localhost:27017'),
  MONGO_DB: z.string().default('sampledge_connect'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  /**
   * Only for automated tests and local work: MADP connected with a fixed key. A real SampConnect
   * leaves both out and connects in the Console → Connected apps → MADP (docs/panel-network.md).
   */
  PANEL_NETWORK: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  PANEL_NETWORK_KEY: z.string().min(32).optional(),
  /** How long identical small reads share an answer (database/shared-reads.ts). Leave it out. */
  SHARED_READS_MS: z.coerce.number().int().min(0).max(5000).optional(),
  /** Ed25519 keys in PKCS8 / SPKI PEM. Required in production. */
  JWT_PRIVATE_KEY: z.string().optional(),
  JWT_PUBLIC_KEY: z.string().optional(),
  JWT_ISSUER: z.string().default('sampledge-connect'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  /**
   * Unused since sign-in session length became an organization setting stored in the database
   * (Administration › Devices, docs/auth.md). Kept so existing .env files still parse.
   */
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  /** Seconds a just-rotated refresh token is still accepted (other tabs, lost answers). */
  REFRESH_REUSE_GRACE_SECONDS: z.coerce.number().int().min(0).max(600).default(120),
  /** Disable rate limits (integration tests only). */
  RATE_LIMIT_DISABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  /**
   * How many live games (Robo Ring, Blade Duel …) may run at the same time, everywhere together.
   * Beyond it no new one starts (docs/games-live.md, "Load"). The default needs no setting.
   */
  LIVE_GAMES_MAX: z.coerce.number().int().min(1).max(5000).default(80),
  /** HMAC key for signed download URLs (32+ chars). Required in production. */
  FILES_URL_SECRET: z.string().min(32).optional(),
  /**
   * Where new file bytes live (docs/storage-quotas.md). `disk`: a folder store under FILES_DIR,
   * one folder per workspace and person (default; files never go into MongoDB). `gridfs`: the
   * old MongoDB store, only for setups without a writable volume. Files already in GridFS are
   * moved to the folder store in the background.
   */
  FILE_STORAGE: z.enum(['disk', 'gridfs']).default('disk'),
  /** Root of the folder store. Default /data/files in production (a Docker volume), else ./data/files. */
  FILES_DIR: z.string().min(1).optional(),
  /**
   * Public base URL of this API, used to build absolute signed URLs. The API answers under
   * `/api` on the web app's address, so this defaults to PUBLIC_WEB_URL + `/api`; a value
   * without the `/api` suffix gets it added.
   */
  PUBLIC_API_URL: z.string().url().optional(),
  /** Push delivery. `expo` sends through Expo Push; `none` stores tokens but sends nothing. FCM/APNs direct are planned. */
  PUSH_PROVIDER: z.enum(['none', 'expo']).default('none'),
  EXPO_PUSH_URL: z.string().url().default('https://exp.host/--/api/v2/push/send'),
  /** Optional Expo access token (enhanced push security). */
  EXPO_ACCESS_TOKEN: z.string().optional(),
  /** When false, push bodies say "New message" instead of including message text. */
  PUSH_SHOW_PREVIEWS: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  /**
   * Self-hosted LiveKit SFU for voice and video calls. Calls are disabled until all three
   * of LIVEKIT_PUBLIC_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET are set.
   */
  /**
   * URL browsers and phones use to reach the SFU. The gateway serves LiveKit's signalling at
   * `/rtc` on the web app's address, so this defaults to PUBLIC_WEB_URL as ws(s)://.
   */
  LIVEKIT_PUBLIC_URL: z.string().url().optional(),
  /** URL the API uses for the SFU's server API (defaults to the public URL over http/https). */
  LIVEKIT_API_URL: z.string().url().optional(),
  LIVEKIT_API_KEY: z.string().min(3).optional(),
  LIVEKIT_API_SECRET: z.string().min(32).optional(),
  /** Seconds an unanswered call invite rings before it counts as missed. */
  CALL_RING_TIMEOUT_SECONDS: z.coerce.number().int().min(10).max(300).default(45),
  /**
   * Call recording through a self-hosted LiveKit Egress service. Enabled when this is set:
   * the folder where this API reads finished recordings (a volume shared with egress).
   */
  RECORDINGS_SPOOL_DIR: z.string().min(1).optional(),
  /** The same folder as the egress container sees it (where it writes files). */
  LIVEKIT_EGRESS_OUTPUT_DIR: z.string().min(1).default('/out'),
  /** Largest call recording kept (bytes). Default 2 GB. */
  RECORDING_MAX_BYTES: z.coerce
    .number()
    .int()
    .positive()
    .default(2 * 1024 * 1024 * 1024),
  /** Longest call recording (minutes); egress stops at this limit. */
  RECORDING_MAX_MINUTES: z.coerce
    .number()
    .int()
    .min(1)
    .max(24 * 60)
    .default(4 * 60),
  /** Public URL of the web app, used for links in emails (guest join links). */
  PUBLIC_WEB_URL: z.string().url().optional(),
  /**
   * Outgoing email (meeting invites to external guests) through your own SMTP server.
   * Email is off until SMTP_HOST and SMTP_FROM are set; invites then show "not sent" and
   * organizers copy the join link instead.
   */
  SMTP_HOST: z.string().min(1).optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  /** true: TLS from the first byte (usually port 465). false: STARTTLS when offered (587/25). */
  SMTP_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  /** Refuse to send unless the server upgrades to TLS (recommended outside a private network). */
  SMTP_REQUIRE_TLS: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  SMTP_USER: z.string().min(1).optional(),
  SMTP_PASSWORD: z.string().min(1).optional(),
  /** Sender, e.g. "SampConnect <meetings@example.com>". */
  SMTP_FROM: z.string().min(3).optional(),
  /**
   * Master key for integration secrets stored in the database (32 bytes, base64).
   * Required in production. Integration settings themselves live in MongoDB, not env.
   */
  SETTINGS_ENCRYPTION_KEY: z.string().optional(),
  /**
   * Security & Compliance master key (32 bytes, base64): wraps every workspace's data keys
   * (docs/compliance.md). Bootstrap only; everything else is configured in the app. When unset,
   * a key is derived from SETTINGS_ENCRYPTION_KEY so existing installs keep working.
   */
  COMPLIANCE_MASTER_KEY: z.string().optional(),
  /** The master key before a rotation: data keys wrapped by it are re-wrapped at startup. */
  COMPLIANCE_MASTER_KEY_PREVIOUS: z.string().optional(),
  /**
   * Where wrapped data keys live, away from the data. Defaults to a separate database
   * (`<MONGO_DB>_keys`) on MONGO_URL; point it at another MongoDB server to separate them fully.
   */
  COMPLIANCE_KEYS_MONGO_URL: z.string().optional(),
  COMPLIANCE_KEYS_DB: z.string().optional(),
  /** Comma-separated emails of platform operators who may edit platform-wide integration defaults. */
  PLATFORM_ADMIN_EMAILS: z.string().default(''),
  /** Bearer token for GET /health/metrics (Prometheus). Unset = the endpoint answers 404. */
  METRICS_TOKEN: z.string().min(24).optional(),
  /** Public keys of the Master Samp Console (docs/master-console.md). Unset = the connection is off. */
  MASTER_CONSOLE_KEYS: z.string().optional(),
  /** The Sampledge website, for "Create a Sampledge account" (docs/sampledge-account.md). Unset = no such link. */
  SAMPLEDGE_WEBSITE_URL: z.url().optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export type AppConfig = z.infer<typeof EnvSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  // An empty variable (common in docker compose: `X: ${X:-}`) means "not set".
  const parsed = EnvSchema.safeParse(
    Object.fromEntries(Object.entries(env).filter(([, v]) => v !== '')),
  );
  if (!parsed.success) {
    throw new Error(`Invalid configuration:\n${z.prettifyError(parsed.error)}`);
  }
  const cfg = parsed.data;
  if (cfg.NODE_ENV === 'production') {
    if (!cfg.JWT_PRIVATE_KEY || !cfg.JWT_PUBLIC_KEY) {
      throw new Error('JWT_PRIVATE_KEY and JWT_PUBLIC_KEY are required in production');
    }
    if (!cfg.FILES_URL_SECRET) throw new Error('FILES_URL_SECRET is required in production');
    if (!cfg.SETTINGS_ENCRYPTION_KEY)
      throw new Error('SETTINGS_ENCRYPTION_KEY is required in production');
    if (cfg.RATE_LIMIT_DISABLED)
      throw new Error('RATE_LIMIT_DISABLED is not allowed in production');
  }
  if (cfg.PANEL_NETWORK && !cfg.PANEL_NETWORK_KEY)
    throw new Error('PANEL_NETWORK_KEY is required when PANEL_NETWORK is on');
  if (cfg.SMTP_USER && !cfg.SMTP_PASSWORD)
    throw new Error('SMTP_PASSWORD is required when SMTP_USER is set');
  // Everything is served from one address (issue #128): web at `/`, API at `/api`, call
  // signalling at `/rtc`. Derive the API and SFU addresses from the web address.
  const web = cfg.PUBLIC_WEB_URL?.replace(/\/+$/, '');
  const PUBLIC_API_URL = cfg.PUBLIC_API_URL
    ? apiBaseFor(cfg.PUBLIC_API_URL)
    : web
      ? apiBaseFor(web)
      : undefined;
  const LIVEKIT_PUBLIC_URL =
    cfg.LIVEKIT_PUBLIC_URL ?? (web ? web.replace(/^http/, 'ws') : undefined);
  return { ...cfg, PUBLIC_API_URL, LIVEKIT_PUBLIC_URL };
}

export const APP_CONFIG = Symbol('APP_CONFIG');
