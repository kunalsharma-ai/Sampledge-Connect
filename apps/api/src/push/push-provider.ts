import { createSign } from 'node:crypto';
import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import * as webpush from 'web-push';
import type { IntegrationProviderDef, WebPushPayload } from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { IntegrationSettingsService } from '../integration-settings/integration-settings.service.js';

export interface PushMessage {
  token: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  badge?: number;
  /**
   * Incoming-call pushes: phones play SampConnect's ringtone (bundled as sampconnect_ring.wav)
   * on the high-importance `calls` channel with Answer/Decline actions, and the push expires
   * when the ringing does.
   */
  call?: { ttlSeconds: number };
  /** The device's platform (`web`, `ios`, `android`): FCM shapes web and phone pushes differently. */
  platform?: string;
  /**
   * Phone notification sound and Android channel for this push (notification-prefs.ts:
   * pushChannelFor). Absent: the default sound on the default channel.
   */
  sound?: { file: string | null; channelId: string };
  /**
   * Deliver right away, even to a phone in battery-saving sleep (Android Doze) or a browser on
   * a metered connection: high priority / urgency. Messages, calls, meetings, tasks and other
   * things people act on are urgent; "online now" and new posts are not.
   */
  urgent?: boolean;
}

/** What a provider did with a batch: dead tokens to clear, and tokens it failed to reach. */
export interface PushSendResult {
  invalidTokens: string[];
  /** Temporary failures (network, 4xx/5xx other than "gone"), with the reason. */
  failed?: { token: string; error: string }[];
}

export interface PushProvider {
  readonly name: 'expo' | 'webpush' | 'fcm' | null;
  /** Which token providers this sender can deliver to. */
  accepts(provider: string): boolean;
  /** Returns tokens the provider reported as permanently invalid (to be cleared). */
  send(messages: PushMessage[]): Promise<PushSendResult>;
}

/** Stores tokens, sends nothing. Used until a provider is configured. */
export class NoopPushProvider implements PushProvider {
  readonly name = null;
  accepts() {
    return false;
  }
  async send() {
    return { invalidTokens: [] };
  }
}

/** Expo Push API (https://docs.expo.dev/push-notifications/sending-notifications/). */
export class ExpoPushProvider implements PushProvider {
  readonly name = 'expo' as const;
  private readonly log = new Logger('ExpoPush');
  constructor(private readonly cfg: Pick<AppConfig, 'EXPO_PUSH_URL' | 'EXPO_ACCESS_TOKEN'>) {}

  accepts(provider: string) {
    return provider === 'expo';
  }

  async send(messages: PushMessage[]): Promise<PushSendResult> {
    const invalidTokens: string[] = [];
    const failed: { token: string; error: string }[] = [];
    // Expo accepts up to 100 messages per request.
    for (let i = 0; i < messages.length; i += 100) {
      const batch = messages.slice(i, i + 100);
      const res = await fetch(this.cfg.EXPO_PUSH_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          ...(this.cfg.EXPO_ACCESS_TOKEN
            ? { authorization: `Bearer ${this.cfg.EXPO_ACCESS_TOKEN}` }
            : {}),
        },
        body: JSON.stringify(
          batch.map((m) => ({
            to: m.token,
            title: m.title,
            body: m.body,
            data: m.data,
            sound: m.call ? 'sampconnect_ring.wav' : m.sound ? m.sound.file : 'default',
            ...(m.sound && !m.call ? { channelId: m.sound.channelId } : {}),
            // Normal priority waits for the phone to wake from battery saving (Android Doze).
            ...(m.urgent && !m.call ? { priority: 'high', interruptionLevel: 'active' } : {}),
            ...(m.call
              ? {
                  channelId: 'calls',
                  categoryId: 'incoming_call',
                  priority: 'high',
                  ttl: Math.max(1, m.call.ttlSeconds),
                  interruptionLevel: 'time-sensitive',
                }
              : {}),
            ...(m.badge !== undefined ? { badge: m.badge } : {}),
          })),
        ),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        this.log.warn(`Expo push request failed: HTTP ${res.status}`);
        for (const m of batch)
          failed.push({ token: m.token, error: `Expo Push HTTP ${res.status}` });
        continue;
      }
      const json = (await res.json()) as {
        data?: { status: string; message?: string; details?: { error?: string } }[];
      };
      json.data?.forEach((t, j) => {
        if (t.status !== 'error') return;
        if (t.details?.error === 'DeviceNotRegistered') invalidTokens.push(batch[j]!.token);
        else
          failed.push({
            token: batch[j]!.token,
            error: t.details?.error ?? t.message ?? 'Expo Push refused it',
          });
      });
    }
    return { invalidTokens, failed };
  }
}

/**
 * Browser push (Web Push with VAPID, RFC 8030/8291/8292). The token is the browser's
 * PushSubscription JSON. Payloads are encrypted end to end by the library.
 */
export class WebPushProvider implements PushProvider {
  readonly name = 'webpush' as const;
  private readonly log = new Logger('WebPush');
  constructor(
    private readonly vapid: { subject: string; publicKey: string; privateKey: string },
    private readonly send_: WebPushSender = (...a) => webpush.sendNotification(...a),
  ) {}

  accepts(provider: string) {
    return provider === 'webpush';
  }

  async send(messages: PushMessage[]): Promise<PushSendResult> {
    const invalidTokens: string[] = [];
    const failed: { token: string; error: string }[] = [];
    await Promise.all(
      messages.map(async (m) => {
        let sub: webpush.PushSubscription;
        try {
          sub = JSON.parse(m.token) as webpush.PushSubscription;
        } catch {
          invalidTokens.push(m.token);
          return;
        }
        const payload = webPayload(m);
        const urgent = m.urgent || m.data.type === 'call' || m.data.priority === true;
        try {
          await withRetry(() =>
            this.send_(sub, JSON.stringify(payload), {
              vapidDetails: this.vapid,
              TTL: m.call
                ? Math.max(1, m.call.ttlSeconds)
                : m.data.type === 'call'
                  ? 60
                  : 24 * 3600,
              urgency: urgent ? 'high' : 'normal',
              timeout: 10_000,
            }),
          );
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          // 404/410: the browser unsubscribed or the subscription expired.
          if (status === 404 || status === 410) invalidTokens.push(m.token);
          else {
            this.log.warn(`Web push failed (${status ?? 'network'}): ${(e as Error).message}`);
            failed.push({ token: m.token, error: webPushError(status, e as Error) });
          }
        }
      }),
    );
    return { invalidTokens, failed };
  }
}

/** A person-readable reason for a failed browser push (shown in Settings → Notifications). */
function webPushError(status: number | undefined, e: Error): string {
  if (status === 403 || status === 401)
    return 'The browser’s push service refused the key (keys changed). Turn notifications off and on again.';
  if (status === 413) return 'The notification was too large.';
  if (status === 429) return 'The browser’s push service asked us to slow down.';
  if (status && status >= 500) return `The browser’s push service had an error (HTTP ${status}).`;
  return `Couldn’t reach the browser’s push service: ${e.message}`;
}

export type WebPushSender = (...a: Parameters<typeof webpush.sendNotification>) => Promise<unknown>;

/** Retries a send on network errors, 429 and 5xx answers (twice, with a short backoff). */
export async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      const status = (e as { statusCode?: number }).statusCode;
      const retriable = status === undefined || status === 429 || status >= 500;
      if (!retriable || i === attempts - 1) throw e;
      await new Promise((r) => setTimeout(r, 250 * 2 ** i));
    }
  }
  throw last;
}

/** What a browser's service worker gets (public/sw.js), for Web Push and FCM alike. */
export function webPayload(m: PushMessage): WebPushPayload {
  const d = m.data;
  return {
    title: m.title,
    body: m.body,
    url: webUrl(d),
    tag:
      typeof d.tag === 'string'
        ? d.tag
        : d.type === 'call' && typeof d.callId === 'string'
          ? `call-${d.callId}`
          : // One notification per chat, item or game room: a new one replaces it, others stay.
            String(
              d.conversationId ?? d.notificationId ?? d.roomId ?? d.postId ?? d.type ?? 'connect',
            ),
    data: d,
    ...(typeof d.category === 'string' ? { category: d.category } : {}),
    ...(typeof d.sound === 'string' || d.sound === null ? { sound: d.sound as string | null } : {}),
    ...(d.space === 'work' || d.space === 'network' ? { space: d.space } : {}),
    ...(typeof d.icon === 'string' ? { icon: d.icon } : {}),
    ...(d.priority === true ? { priority: true } : {}),
    ...(m.badge !== undefined ? { badge: m.badge } : {}),
  };
}

/** Push types the web app opens by type (sw.js click → workspace openTarget). */
const OPEN_TYPES = new Set(['game', 'social', 'celebration', 'presence.online', 'support']);

/** Where a click on the notification should land. */
export function webUrl(data: Record<string, unknown>): string {
  const q = new URLSearchParams();
  if (data.space === 'network') q.set('space', 'network');
  if (typeof data.conversationId === 'string' && data.conversationId)
    q.set('c', data.conversationId);
  if (typeof data.messageId === 'string') q.set('m', data.messageId);
  if (data.type === 'call' && typeof data.callId === 'string') q.set('call', data.callId);
  if (typeof data.postId === 'string') q.set('post', data.postId);
  if (typeof data.statusId === 'string') q.set('status', data.statusId);
  if (typeof data.meetingId === 'string') q.set('meeting', data.meetingId);
  if (typeof data.taskId === 'string') q.set('task', data.taskId);
  if (typeof data.approvalId === 'string') q.set('approval', data.approvalId);
  if (typeof data.callRecordId === 'string') q.set('rec', data.callRecordId);
  if (
    (data.type === 'network' || data.type === 'celebration') &&
    typeof data.actorId === 'string' &&
    !data.postId &&
    !data.statusId
  )
    q.set('person', data.actorId);
  if (data.type === 'call.missed') q.set('open', 'calls');
  if (typeof data.notificationId === 'string') q.set('n', data.notificationId);
  // What it is about, so a click opens the right place for every kind (birthdays, streaks,
  // games, publishing, new followers...), not just chats, posts and meetings.
  if (typeof data.kind === 'string' && data.type !== 'message' && data.type !== 'call')
    q.set('k', data.kind);
  if (typeof data.type === 'string' && OPEN_TYPES.has(data.type)) q.set('t', data.type);
  if (typeof data.roomId === 'string') q.set('room', data.roomId);
  if (data.type === 'presence.online' && typeof data.userId === 'string') q.set('uid', data.userId);
  const s = q.toString();
  return s ? `/app?${s}` : '/app';
}

/** A Firebase service account key (the JSON file from Firebase → Project settings). */
interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
  token_uri?: string;
}

export function parseServiceAccount(raw: unknown): ServiceAccount {
  let v: unknown = raw;
  if (typeof raw === 'string') {
    try {
      v = JSON.parse(raw);
    } catch {
      throw new Error('The service account key is not valid JSON');
    }
  }
  const o = (v ?? {}) as Partial<ServiceAccount>;
  if (!o.project_id || !o.client_email || !o.private_key)
    throw new Error(
      'The service account key needs project_id, client_email and private_key (download it from Firebase → Project settings → Service accounts)',
    );
  return {
    project_id: o.project_id,
    client_email: o.client_email,
    private_key: o.private_key.replace(/\\n/g, '\n'),
    token_uri: o.token_uri ?? 'https://oauth2.googleapis.com/token',
  };
}

export type FcmFetch = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Firebase Cloud Messaging (HTTP v1). Delivers to browsers that subscribed through Firebase
 * (data-only, so public/sw.js shows it the same way as Web Push) and to Android phones (a
 * system notification on the tone's channel). Signs its own OAuth token from the service
 * account; no Google SDK needed.
 */
export class FcmPushProvider implements PushProvider {
  readonly name = 'fcm' as const;
  private readonly log = new Logger('FcmPush');
  private token: { value: string; until: number } | null = null;
  private readonly sa: ServiceAccount;
  constructor(
    serviceAccount: unknown,
    private readonly fetch_: FcmFetch = (u, i) => fetch(u, i),
  ) {
    this.sa = parseServiceAccount(serviceAccount);
  }

  accepts(provider: string) {
    return provider === 'fcm';
  }

  /** OAuth access token for the FCM scope, cached until shortly before it expires. */
  async accessToken(): Promise<string> {
    if (this.token && this.token.until > Date.now()) return this.token.value;
    const now = Math.floor(Date.now() / 1000);
    const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
      iss: this.sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: this.sa.token_uri,
      iat: now,
      exp: now + 3600,
    })}`;
    let signature: string;
    try {
      signature = createSign('RSA-SHA256').update(unsigned).sign(this.sa.private_key, 'base64url');
    } catch {
      throw new Error('The service account private key could not be read');
    }
    const res = await this.fetch_(this.sa.token_uri!, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${unsigned}.${signature}`,
      }).toString(),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Google sign-in for Firebase failed: HTTP ${res.status}`);
    const json = (await res.json()) as { access_token: string; expires_in: number };
    this.token = { value: json.access_token, until: Date.now() + (json.expires_in - 120) * 1000 };
    return json.access_token;
  }

  /** The FCM message body for one push. */
  static message(m: PushMessage): Record<string, unknown> {
    const strings = (o: Record<string, unknown>) =>
      Object.fromEntries(
        Object.entries(o)
          .filter(([, v]) => v !== undefined && v !== null)
          .map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]),
      );
    const urgent = m.urgent || m.data.type === 'call' || m.data.priority === true;
    const ttl = m.call ? Math.max(1, m.call.ttlSeconds) : m.data.type === 'call' ? 60 : 86_400;
    if (m.platform === 'web')
      return {
        token: m.token,
        data: { payload: JSON.stringify(webPayload(m)) },
        webpush: { headers: { TTL: String(ttl), Urgency: urgent ? 'high' : 'normal' } },
      };
    const channelId = m.call ? 'calls' : (m.sound?.channelId ?? undefined);
    const sound = m.call
      ? 'sampconnect_ring.wav'
      : m.sound
        ? (m.sound.file ?? undefined)
        : 'default';
    return {
      token: m.token,
      notification: { title: m.title, body: m.body },
      data: strings({ ...m.data, title: m.title, body: m.body }),
      android: {
        priority: urgent ? 'HIGH' : 'NORMAL',
        ttl: `${ttl}s`,
        notification: {
          ...(channelId ? { channel_id: channelId } : {}),
          ...(sound ? { sound } : {}),
          ...(m.badge !== undefined ? { notification_count: m.badge } : {}),
          tag: webPayload(m).tag,
        },
      },
      apns: {
        headers: { 'apns-priority': urgent ? '10' : '5' },
        payload: {
          aps: {
            ...(sound ? { sound } : {}),
            ...(m.badge !== undefined ? { badge: m.badge } : {}),
          },
        },
      },
    };
  }

  async send(messages: PushMessage[]): Promise<PushSendResult> {
    const invalidTokens: string[] = [];
    const failed: { token: string; error: string }[] = [];
    const url = `https://fcm.googleapis.com/v1/projects/${this.sa.project_id}/messages:send`;
    await Promise.all(
      messages.map(async (m) => {
        try {
          await withRetry(async () => {
            const res = await this.fetch_(url, {
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                authorization: `Bearer ${await this.accessToken()}`,
              },
              body: JSON.stringify({ message: FcmPushProvider.message(m) }),
              signal: AbortSignal.timeout(10_000),
            });
            if (res.ok) return;
            const body = (await res.json().catch(() => ({}))) as {
              error?: { status?: string; details?: { errorCode?: string }[] };
            };
            const code = body.error?.details?.find((d) => d.errorCode)?.errorCode;
            throw Object.assign(new Error(code ?? body.error?.status ?? `HTTP ${res.status}`), {
              statusCode: res.status,
              fcmCode: code,
            });
          });
        } catch (e) {
          const code = (e as { fcmCode?: string }).fcmCode;
          const status = (e as { statusCode?: number }).statusCode;
          // The app was uninstalled, the browser unsubscribed, or the token is malformed.
          if (code === 'UNREGISTERED' || code === 'INVALID_ARGUMENT' || status === 404)
            invalidTokens.push(m.token);
          else {
            this.log.warn(`FCM push failed (${status ?? 'network'}): ${(e as Error).message}`);
            failed.push({ token: m.token, error: `Firebase: ${(e as Error).message}` });
          }
        }
      }),
    );
    return { invalidTokens, failed };
  }
}

export const FCM_PROVIDER: IntegrationProviderDef = {
  id: 'push.fcm',
  label: 'Firebase Cloud Messaging',
  description:
    'Push notifications through Google Firebase to browsers (Chrome, Edge, Firefox) and Android phones, including when SampConnect is closed. Without it, browsers still get notifications through the built-in Web Push.',
  category: 'communication',
  scopes: ['tenant', 'platform'],
  testable: true,
  fields: [
    {
      key: 'serviceAccount',
      label: 'Service account key (JSON)',
      type: 'secret',
      required: true,
      help: 'Firebase console → Project settings → Service accounts → Generate new private key. Paste the whole file.',
    },
    {
      key: 'apiKey',
      label: 'Web API key',
      type: 'string',
      required: true,
      help: 'Project settings → General → Your apps → Web app → apiKey.',
    },
    {
      key: 'appId',
      label: 'Web app ID',
      type: 'string',
      required: true,
      help: 'appId, like 1:123:web:abc.',
    },
    {
      key: 'messagingSenderId',
      label: 'Sender ID',
      type: 'string',
      required: true,
      help: 'Project settings → Cloud Messaging → Sender ID.',
    },
    {
      key: 'vapidKey',
      label: 'Web push certificate (key pair)',
      type: 'string',
      required: true,
      help: 'Project settings → Cloud Messaging → Web configuration → Generate key pair. Paste the public key.',
    },
    {
      key: 'showPreviews',
      label: 'Show message text in notifications',
      type: 'boolean',
      default: true,
    },
  ],
};

export const WEB_PUSH_PROVIDER: IntegrationProviderDef = {
  id: 'push.web',
  label: 'Browser notifications',
  description:
    'Desktop and mobile browser notifications through the browsers’ own push services (Web Push), also when SampConnect is closed. On by default: keys are generated for you the first time they are needed. Turn it off here to stop browser notifications for everyone in the organization.',
  category: 'communication',
  scopes: ['tenant', 'platform'],
  testable: true,
  fields: [
    {
      key: 'subject',
      label: 'Contact email',
      type: 'email',
      help: 'Browser push services use it to reach you about problems. Not shown to people. Leave empty to use this server’s address.',
    },
    {
      key: 'showPreviews',
      label: 'Show message text in notifications',
      type: 'boolean',
      default: true,
    },
    {
      key: 'publicKey',
      label: 'Public key (VAPID)',
      type: 'string',
      help: 'Leave empty to generate a key pair. Changing it signs every browser out of notifications.',
    },
    { key: 'privateKey', label: 'Private key (VAPID)', type: 'secret' },
  ],
};

function vapidSubject(subject: string) {
  return /^(mailto:|https:)/.test(subject) ? subject : `mailto:${subject}`;
}

export interface TenantPushProvider extends PushProvider {
  /** Whether message text may appear for a token from this provider. */
  showPreviewsFor(provider: string): boolean;
}

/** Sends each message through whichever configured provider accepts its token. */
class CompositePushProvider implements TenantPushProvider {
  readonly name: 'expo' | 'webpush' | 'fcm' | null;
  constructor(private readonly parts: { p: PushProvider; showPreviews: boolean }[]) {
    this.name = parts[0]?.p.name ?? null;
  }
  accepts(provider: string) {
    return this.parts.some((x) => x.p.accepts(provider));
  }
  showPreviewsFor(provider: string) {
    return this.parts.find((x) => x.p.accepts(provider))?.showPreviews ?? true;
  }
  /** Messages carry their provider in `data.__provider` (set by the caller via tokenProvider). */
  async send(messages: PushMessage[]): Promise<PushSendResult> {
    const invalidTokens: string[] = [];
    const failed: { token: string; error: string }[] = [];
    for (const { p } of this.parts) {
      const mine = messages.filter((m) => p.accepts(tokenProvider(m)));
      if (!mine.length) continue;
      const r = await p.send(mine.map(stripProvider));
      invalidTokens.push(...r.invalidTokens);
      failed.push(...(r.failed ?? []));
    }
    return { invalidTokens, failed };
  }
}

const PROVIDER_KEY = '__provider';
/** Tag a message with the provider its token belongs to (so a composite can route it). */
export function forProvider(m: PushMessage, provider: string, platform?: string): PushMessage {
  return {
    ...m,
    ...(platform ? { platform } : {}),
    data: { ...m.data, [PROVIDER_KEY]: provider },
  };
}
function tokenProvider(m: PushMessage) {
  return String(m.data[PROVIDER_KEY] ?? 'expo');
}
function stripProvider(m: PushMessage): PushMessage {
  const { [PROVIDER_KEY]: _drop, ...data } = m.data;
  return { ...m, data };
}

/**
 * Resolves push providers per tenant from the integration settings store
 * (`push.expo`, `push.web`, `push.fcm`), falling back to legacy env for Expo
 * (PUSH_PROVIDER=expo). Changes apply without a restart.
 *
 * Browser notifications (`push.web`) are on unless an admin turns them off: the first time
 * they are needed, a key pair is generated and saved as the platform's. Keys are always the
 * platform's, so one browser can carry a work account and a personal account at once (a
 * browser has one subscription per site, tied to one key).
 */
@Injectable()
export class PushProviders implements OnModuleInit {
  private readonly log = new Logger('PushProviders');
  constructor(
    private readonly settings: IntegrationSettingsService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    this.settings.attach('push.expo', {
      envFallback: (cfg) =>
        cfg.PUSH_PROVIDER === 'expo'
          ? { accessToken: cfg.EXPO_ACCESS_TOKEN ?? null, showPreviews: cfg.PUSH_SHOW_PREVIEWS }
          : null,
      // Valid credentials can read (empty) receipts; a bad access token gets 401.
      test: async (values) => {
        const url = this.cfg.EXPO_PUSH_URL.replace(/\/send$/, '/getReceipts');
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...(values.accessToken
              ? { authorization: `Bearer ${String(values.accessToken)}` }
              : {}),
          },
          body: JSON.stringify({ ids: [] }),
          signal: AbortSignal.timeout(10_000),
        });
        if (res.ok) return { ok: true, message: 'Expo Push accepted the credentials' };
        return { ok: false, message: `Expo Push answered HTTP ${res.status}` };
      },
    });
    this.settings.register(WEB_PUSH_PROVIDER, {
      test: async (values) => {
        if (!values.publicKey || !values.privateKey)
          return {
            ok: true,
            message: 'Keys will be generated the first time a browser asks to subscribe',
          };
        // Throws on a malformed key pair or subject.
        webpush.generateRequestDetails(
          { endpoint: 'https://push.example.invalid/x', keys: TEST_KEYS },
          null,
          {
            vapidDetails: {
              subject: vapidSubject(String(values.subject)),
              publicKey: String(values.publicKey),
              privateKey: String(values.privateKey),
            },
          },
        );
        return { ok: true, message: 'The key pair is valid and ready to sign notifications' };
      },
    });
    this.settings.register(FCM_PROVIDER, {
      // Signing in to Google with the service account proves the key works for this project.
      test: async (values) => {
        try {
          const p = new FcmPushProvider(values.serviceAccount, this.fcmFetch ?? undefined);
          await p.accessToken();
          const sa = parseServiceAccount(values.serviceAccount);
          return {
            ok: true,
            message: `Signed in to Firebase project ${sa.project_id}. Browsers and Android phones can now receive notifications through Firebase.`,
          };
        } catch (e) {
          return { ok: false, message: (e as Error).message };
        }
      },
    });
  }

  /** Default VAPID subject when nobody typed a contact address. */
  private defaultSubject(): string {
    const web = this.cfg.PUBLIC_WEB_URL;
    if (web?.startsWith('https://')) return web.replace(/\/+$/, '');
    const host = web ? new URL(web).hostname : '';
    return host && host.includes('.') && host !== 'localhost'
      ? `mailto:notifications@${host}`
      : 'mailto:notifications@sampconnect.invalid';
  }

  /** The platform's key pair, created (or adopted from the first tenant that had one) on first use. */
  private async platformKeys(adopt: Record<string, unknown> | null) {
    const p = await this.settings.get(null, WEB_PUSH_PROVIDER.id);
    if (p?.values.publicKey && p.values.privateKey)
      return { publicKey: String(p.values.publicKey), privateKey: String(p.values.privateKey) };
    const keys =
      adopt?.publicKey && adopt.privateKey
        ? { publicKey: String(adopt.publicKey), privateKey: String(adopt.privateKey) }
        : webpush.generateVAPIDKeys();
    await this.settings.save(
      { tenantId: null },
      WEB_PUSH_PROVIDER.id,
      {
        // A platform row nobody configured yet: on, with a default contact.
        enabled: p ? p.enabled : true,
        values: {
          ...(p?.values ?? {}),
          subject: p?.values.subject ? String(p.values.subject) : this.defaultSubject(),
          ...keys,
        },
      },
      null,
    );
    this.log.log('Saved the Web Push key pair for the platform');
    return keys;
  }

  /**
   * The tenant's Web Push settings with the platform key pair, or null when an admin turned
   * browser notifications off (for the organization, or for the whole platform).
   */
  async webVapid(tenantId: string): Promise<{
    subject: string;
    publicKey: string;
    privateKey: string;
    showPreviews: boolean;
  } | null> {
    const s = await this.settings.get(tenantId, WEB_PUSH_PROVIDER.id);
    if (s && !s.enabled) return null;
    const keys = await this.platformKeys(s?.source === 'tenant' ? s.values : null);
    const subject = s?.values.subject ? String(s.values.subject) : this.defaultSubject();
    return {
      subject: vapidSubject(subject),
      ...keys,
      showPreviews: s ? s.values.showPreviews !== false : true,
    };
  }

  /** Firebase settings for the tenant when an admin connected Firebase, else null. */
  async fcm(tenantId: string): Promise<{
    serviceAccount: unknown;
    web: {
      apiKey: string;
      projectId: string;
      appId: string;
      messagingSenderId: string;
      vapidKey: string;
    };
    showPreviews: boolean;
  } | null> {
    const s = await this.settings.get(tenantId, FCM_PROVIDER.id);
    if (!s?.enabled || !s.values.serviceAccount) return null;
    let projectId: string;
    try {
      projectId = parseServiceAccount(s.values.serviceAccount).project_id;
    } catch (e) {
      this.log.warn(`Firebase settings unusable: ${(e as Error).message}`);
      return null;
    }
    return {
      serviceAccount: s.values.serviceAccount,
      web: {
        apiKey: String(s.values.apiKey ?? ''),
        projectId,
        appId: String(s.values.appId ?? ''),
        messagingSenderId: String(s.values.messagingSenderId ?? ''),
        vapidKey: String(s.values.vapidKey ?? ''),
      },
      showPreviews: s.values.showPreviews !== false,
    };
  }

  private fcmCache = new Map<string, FcmPushProvider>();

  async forTenant(tenantId: string): Promise<TenantPushProvider> {
    const parts: { p: PushProvider; showPreviews: boolean }[] = [];
    const expo = await this.settings.get(tenantId, 'push.expo');
    if (expo?.enabled)
      parts.push({
        p: new ExpoPushProvider({
          EXPO_PUSH_URL: this.cfg.EXPO_PUSH_URL,
          EXPO_ACCESS_TOKEN: (expo.values.accessToken as string | null) ?? undefined,
        }),
        showPreviews: expo.values.showPreviews !== false,
      });
    const web = await this.webVapid(tenantId).catch((e: Error) => {
      this.log.warn(`Web Push keys unavailable: ${e.message}`);
      return null;
    });
    if (web)
      parts.push({
        p: new WebPushProvider(web, this.webSender ?? undefined),
        showPreviews: web.showPreviews,
      });
    const fcm = await this.fcm(tenantId).catch(() => null);
    if (fcm) {
      // Reuse the provider (and its cached Google token) while the key stays the same.
      const key = JSON.stringify(fcm.serviceAccount);
      let p = this.fcmCache.get(key);
      if (!p) {
        p = new FcmPushProvider(fcm.serviceAccount, this.fcmFetch ?? undefined);
        this.fcmCache.clear();
        this.fcmCache.set(key, p);
      }
      parts.push({ p, showPreviews: fcm.showPreviews });
    }
    return new CompositePushProvider(parts);
  }

  /** Tests swap the network send for a recorder. */
  webSender: WebPushSender | null = null;
  fcmFetch: FcmFetch | null = null;
}

/** A syntactically valid subscription key pair, used only to check VAPID settings offline. */
const TEST_KEYS = {
  p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
  auth: 'tBHItJI5svbpez7KI4CCXg',
};
