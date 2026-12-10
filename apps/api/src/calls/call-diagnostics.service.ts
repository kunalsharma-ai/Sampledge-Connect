import { randomBytes } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  tenantCan,
  type CallDiagnosticCheck,
  type CallDiagnosticSession,
  type CallServerDiagnostics,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { AppError } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { IntegrationSettingsService } from '../integration-settings/integration-settings.service.js';
import { PushProviders } from '../push/push-provider.js';
import { REDIS } from '../redis/redis.module.js';
import { CallsService } from './calls.service.js';
import { liveKitFromValues } from './livekit.js';
import { jitsiFromValues } from './jitsi.js';

/** Redis key: when a signed LiveKit webhook last arrived (ms since epoch). */
export const LAST_WEBHOOK_KEY = 'calls:livekit:last-webhook';

const PRIVATE_HOST =
  /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0|\[?::1\]?$|[a-z0-9-]+$)/i;

/**
 * "Why don't calls work?" Server-side checks of the call setup, each with what was found and
 * how to fix it, plus a private test room so an app can check media from its own network
 * (signalling, UDP, TCP, the TURN relay). Nothing here changes a setting.
 */
@Injectable()
export class CallDiagnosticsService {
  constructor(
    private readonly calls: CallsService,
    private readonly settings: IntegrationSettingsService,
    private readonly push: PushProviders,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async run(ctx: TenantContext): Promise<CallServerDiagnostics> {
    const admin = tenantCan(ctx, 'members.manage');
    const checks: CallDiagnosticCheck[] = [];
    const add = (c: CallDiagnosticCheck) => checks.push(admin ? c : { ...c, fix: undefined });
    const engine = await this.calls.engineFor(ctx.tenantId).catch(() => null);
    const lkRow = await this.settings.get(ctx.tenantId, 'livekit');
    const lk = lkRow?.enabled ? liveKitFromValues(lkRow.values) : null;
    const jitsiRow = await this.settings.get(ctx.tenantId, 'jitsi');
    const jitsi = jitsiRow?.enabled ? jitsiFromValues(jitsiRow.values) : null;
    const source = lkRow?.source === 'tenant' ? 'organization' : (lkRow?.source ?? null);

    if (!engine) {
      add({
        id: 'server',
        label: 'Call server',
        status: 'fail',
        detail:
          lkRow && !lkRow.enabled
            ? 'The LiveKit call server is saved in Integrations but switched off.'
            : 'No call server is set up, so calls are switched off.',
        fix: 'Open Integrations → Calls (LiveKit). On the standard install the public URL is your SampConnect address with wss:// (for example wss://connect.example.com), the API URL is http://livekit:7880, and the key and secret are the ones in environment/livekit.env. Press Test connection, then Save. Or remove the saved entry to use the values from environment/api.env.',
      });
    } else {
      add({
        id: 'server',
        label: 'Call server',
        status: 'ok',
        detail:
          engine === 'jitsi'
            ? `New calls run on Jitsi Meet${jitsi?.use === 'all' ? ' (set for every call)' : ' (LiveKit isn’t set up)'}.`
            : `New calls run on SampConnect’s own call server (LiveKit), set up ${source === 'organization' ? 'for this organization in Integrations' : source === 'platform' ? 'by the platform in Integrations' : 'in environment/api.env'}.`,
      });
    }

    if (lk) {
      // The address phones and browsers connect to.
      const site = this.cfg.PUBLIC_WEB_URL ? new URL(this.cfg.PUBLIC_WEB_URL) : null;
      let pub: URL | null = null;
      try {
        pub = new URL(lk.publicUrl);
      } catch {
        pub = null;
      }
      if (!pub || !/^wss?:$/.test(pub.protocol)) {
        add({
          id: 'address',
          label: 'Call address',
          status: 'fail',
          detail: `The call server’s public URL "${admin ? lk.publicUrl : 'saved'}" isn’t a ws:// or wss:// address.`,
          fix: 'Set the public URL in Integrations → Calls (LiveKit) to wss://<your SampConnect domain>.',
        });
      } else {
        const problems: string[] = [];
        const fixes: string[] = [];
        if (site?.protocol === 'https:' && pub.protocol === 'ws:') {
          problems.push('it uses ws:// on an https site, which browsers block');
          fixes.push(`use wss://${pub.host}`);
        }
        if (pub.port === '7880' || pub.port === '7881') {
          problems.push(`it points at port ${pub.port}, which isn’t published to the internet`);
          fixes.push('leave the port out: signalling goes through your domain at /rtc');
        }
        if (site && PRIVATE_HOST.test(pub.hostname) && !PRIVATE_HOST.test(site.hostname)) {
          problems.push(`"${pub.hostname}" can’t be reached from people’s devices`);
          fixes.push(`use wss://${site.host}`);
        }
        if (site && pub.hostname !== site.hostname && !problems.length) {
          problems.push(
            `it is on another address (${pub.host}) than the app (${site.host}); the web app only connects there when it was built with NEXT_PUBLIC_RTC_URL=${pub.origin}`,
          );
          fixes.push(
            `use wss://${site.host} (the gateway serves /rtc), or rebuild the web image with NEXT_PUBLIC_RTC_URL`,
          );
        }
        add(
          problems.length
            ? {
                id: 'address',
                label: 'Call address',
                status: problems.some((p) => p.includes('another address')) ? 'warn' : 'fail',
                detail: `The call address ${admin ? lk.publicUrl : ''} has a problem: ${problems.join('; ')}.`,
                fix: `${fixes.join('; ')}. Change it in Integrations → Calls (LiveKit)${source === 'env' ? ' or LIVEKIT_PUBLIC_URL in environment/api.env (or remove it there to use PUBLIC_WEB_URL)' : ''}.`,
              }
            : {
                id: 'address',
                label: 'Call address',
                status: 'ok',
                detail: admin
                  ? `Apps connect to ${lk.publicUrl}.`
                  : 'The call address looks right.',
              },
        );
      }

      // The API talks to LiveKit (create rooms, list who is in a call).
      add(await this.apiLink(lk.apiUrl, admin));
      // From outside: the domain's /rtc reaches LiveKit through the edge proxy and gateway.
      if (pub) add(await this.signalling(pub, admin));
      add(await this.webhooks());
    }

    // A Jitsi server that is saved but not used: say why, so it is never a silent LiveKit call.
    const notJitsi = await this.calls.whyNotJitsi(ctx.tenantId).catch(() => null);
    if (notJitsi) add({ id: 'jitsi-engine', label: 'Jitsi Meet', status: 'warn', ...notJitsi });

    if (jitsi && (engine === 'jitsi' || jitsi.use === 'all'))
      add(await this.jitsiReachable(jitsi.serverUrl, admin));

    const provider = await this.push.forTenant(ctx.tenantId).catch(() => null);
    add(
      provider?.name
        ? {
            id: 'push',
            label: 'Ringing when the app is closed',
            status: 'ok',
            detail:
              'Push notifications are set up, so phones and browsers ring even when SampConnect isn’t open.',
          }
        : {
            id: 'push',
            label: 'Ringing when the app is closed',
            status: 'warn',
            detail: 'Push notifications aren’t set up: calls ring only while SampConnect is open.',
            fix: 'Turn on Integrations → Mobile push (Expo) for phones and Integrations → Browser notifications for desktops.',
          },
    );

    return {
      engine,
      source,
      publicUrl: admin && lk ? lk.publicUrl : null,
      checks,
      checkedAt: new Date().toISOString(),
    };
  }

  /** A private room for the device test: only this person, closed 30 s after they leave. */
  async session(ctx: TenantContext): Promise<CallDiagnosticSession> {
    const sfu = await this.calls.sfu(ctx.tenantId);
    if (!sfu)
      throw new AppError(
        'UNAVAILABLE',
        'SampConnect’s own call server (LiveKit) isn’t set up, so there is nothing to test from this device.',
      );
    const room = `sc_${ctx.tenantId}_diag-${randomBytes(6).toString('hex')}`;
    try {
      await sfu.client.createRoom(room, { emptyTimeoutSeconds: 30, maxParticipants: 2 });
    } catch {
      throw new AppError(
        'UNAVAILABLE',
        'The API couldn’t reach the call server to open a test room. See the server checks above.',
      );
    }
    const { token, expiresAt } = await sfu.client.token({
      identity: `diag-${ctx.userId}`,
      name: 'Connection test',
      grant: { room, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true },
      ttlSeconds: 300,
    });
    const url = sfu.client.settings.publicUrl;
    return {
      url,
      token,
      expiresAt: expiresAt.toISOString(),
      siteAddresses: await this.addressesOf(url),
    };
  }

  /** What a URL's host name resolves to from this server ([] when it can't be looked up). */
  private async addressesOf(url: string): Promise<string[]> {
    try {
      const host = new URL(url).hostname.replace(/^\[|\]$/g, '');
      if (isIP(host)) return [host];
      const found = await Promise.race([
        lookup(host, { all: true }),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000)),
      ]);
      return [...new Set(found.map((a) => a.address))];
    } catch {
      return [];
    }
  }

  private async apiLink(apiUrl: string, admin: boolean): Promise<CallDiagnosticCheck> {
    try {
      const res = await fetch(`${apiUrl}/twirp/livekit.RoomService/ListRooms`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
        signal: AbortSignal.timeout(5000),
      });
      // Without a token LiveKit answers 401: it is there and listening.
      if (res.status === 401 || res.ok)
        return {
          id: 'api-link',
          label: 'API to call server',
          status: 'ok',
          detail: admin
            ? `The API reaches LiveKit at ${apiUrl}.`
            : 'The API reaches the call server.',
        };
      return {
        id: 'api-link',
        label: 'API to call server',
        status: 'fail',
        detail: `${admin ? apiUrl : 'The call server'} answered HTTP ${res.status}, which isn’t LiveKit.`,
        fix: 'The API URL in Integrations → Calls (LiveKit) (or LIVEKIT_API_URL) should be http://livekit:7880 on the standard install.',
      };
    } catch (e) {
      return {
        id: 'api-link',
        label: 'API to call server',
        status: 'fail',
        detail: `The API can’t reach the call server${admin ? ` at ${apiUrl}` : ''} (${(e as Error).message}).`,
        fix: 'Check that the livekit container is running (docker compose ps; docker compose logs livekit). On the standard install the API URL is http://livekit:7880.',
      };
    }
  }

  private async signalling(pub: URL, admin: boolean): Promise<CallDiagnosticCheck> {
    const url = `${pub.protocol === 'wss:' ? 'https:' : 'http:'}//${pub.host}${pub.pathname.replace(/\/$/, '')}/rtc/validate`;
    const label = 'Call signalling through your domain';
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(6000), redirect: 'manual' });
      const type = res.headers.get('content-type') ?? '';
      const text = (await res.text().catch(() => '')).slice(0, 200);
      // LiveKit answers its validate route itself: 401 "no permissions..." / "invalid token".
      const isLiveKit =
        (res.status === 401 || res.status === 200) && !type.includes('html') && text.length < 200;
      if (isLiveKit)
        return {
          id: 'signalling',
          label,
          status: 'ok',
          detail: `${admin ? url.replace('/validate', '') : 'The call address'} reaches LiveKit through your proxy.`,
        };
      if (res.status >= 300 && res.status < 400)
        return {
          id: 'signalling',
          label,
          status: 'fail',
          detail: `${admin ? url : 'The call address'} redirects (HTTP ${res.status}) instead of reaching the call server.`,
          fix: 'In Nginx Proxy Manager, the proxy host for your domain must send everything (including /rtc) to http://samp-connect:80, with Websockets Support switched on. Don’t add a separate location for /rtc.',
        };
      return {
        id: 'signalling',
        label,
        status: 'fail',
        detail: `${admin ? url : 'The call address'} answered HTTP ${res.status}${type.includes('html') ? ' with a web page' : ''}, not the call server.`,
        fix: 'Your domain must reach the samp-connect gateway (it sends /rtc to LiveKit). In Nginx Proxy Manager: Forward Hostname samp-connect, port 80, scheme http, Websockets Support on. If you use your own nginx, add proxy_set_header Upgrade $http_upgrade and Connection "upgrade".',
      };
    } catch (e) {
      return {
        id: 'signalling',
        label,
        status: 'warn',
        detail: `The server couldn’t open ${admin ? url : 'the call address'} itself (${(e as Error).message}). Some servers can’t reach their own public address; the device test below checks it from your network.`,
      };
    }
  }

  private async webhooks(): Promise<CallDiagnosticCheck> {
    const last = Number(await this.redis.get(LAST_WEBHOOK_KEY).catch(() => null)) || 0;
    if (last)
      return {
        id: 'webhooks',
        label: 'Call events from the call server',
        status: 'ok',
        detail: `The call server last reported events ${new Date(last).toISOString().replace('T', ' ').slice(0, 16)} UTC.`,
      };
    return {
      id: 'webhooks',
      label: 'Call events from the call server',
      status: 'warn',
      detail:
        'No events have arrived from the call server yet (normal before the first call). Without them calls still work; the API checks the call server every 10 seconds instead.',
      fix: "environment/livekit.env should have webhook: urls: ['http://api:4000/api/v1/calls/livekit/webhook'] and api_key matching LIVEKIT_API_KEY.",
    };
  }

  private async jitsiReachable(serverUrl: string, admin: boolean): Promise<CallDiagnosticCheck> {
    try {
      const res = await fetch(`${serverUrl.replace(/\/$/, '')}/config.js`, {
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok)
        return {
          id: 'jitsi',
          label: 'Jitsi Meet server',
          status: 'ok',
          detail: `${admin ? serverUrl : 'The Jitsi server'} is answering.`,
        };
      return {
        id: 'jitsi',
        label: 'Jitsi Meet server',
        status: 'fail',
        detail: `${admin ? serverUrl : 'The Jitsi server'} answered HTTP ${res.status}.`,
        fix: 'Check COMPOSE_PROFILES=jitsi in .env, that the jitsi containers are running, and that Nginx Proxy Manager sends the Jitsi host name to samp-connect port 8000 with Websockets on. Or set Jitsi to "only when LiveKit isn’t set up" so calls use LiveKit.',
      };
    } catch (e) {
      return {
        id: 'jitsi',
        label: 'Jitsi Meet server',
        status: 'warn',
        detail: `The server couldn’t open ${admin ? serverUrl : 'the Jitsi server'} (${(e as Error).message}).`,
        fix: 'If calls don’t open, check the Jitsi containers and its proxy host, or set Jitsi to "only when LiveKit isn’t set up".',
      };
    }
  }
}
