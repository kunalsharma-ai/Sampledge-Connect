import { createHash } from 'node:crypto';
import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type { IntegrationProviderDef, SecurityFindingCode } from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { runJob } from '../health/jobs.js';
import { IntegrationSettingsService } from '../integration-settings/integration-settings.service.js';
import { safeFetch } from '../link-previews/safe-fetch.js';
import { ownerDomain } from './link-inspect.js';
import { SecuritySettings } from './security-settings.service.js';

/**
 * Outside knowledge about websites and files (docs/security.md → Outside services). Lists are
 * downloaded and read here. The services below are off until a Console Admin turns one on, and
 * their screens say exactly what is sent: never a file, never a full address.
 */
const PROVIDERS: IntegrationProviderDef[] = [
  {
    id: 'security.webrisk',
    label: 'Google Web Risk',
    description:
      'Asks Google whether a link is known for malware or phishing. Privacy: Google receives only the first 4 bytes of a fingerprint of the address, never the address itself. Paid service of Google Cloud; its free sibling, Safe Browsing, may not be used commercially.',
    category: 'security',
    scopes: ['platform'],
    testable: true,
    fields: [{ key: 'apiKey', label: 'API key', type: 'secret', required: true }],
  },
  {
    id: 'security.virustotal',
    label: 'VirusTotal (fingerprints only)',
    description:
      'Asks VirusTotal whether a file is already known as malware. Privacy: VirusTotal receives the SHA-256 fingerprint of each file, never the file or its name. Needs a paid Premium key: the free key may not be used in a business product.',
    category: 'security',
    scopes: ['platform'],
    testable: true,
    fields: [{ key: 'apiKey', label: 'Premium API key', type: 'secret', required: true }],
  },
  {
    id: 'security.domainage',
    label: 'Website age (RDAP)',
    description:
      'Looks up when a website name was registered, because most phishing websites are days old. Privacy: the public registry service rdap.org receives the website name (example.com), never the full link.',
    category: 'security',
    scopes: ['platform'],
    testable: true,
    fields: [],
  },
];

const HOUR = 3_600_000;

@Injectable()
export class Reputation implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Reputation');
  private timer: NodeJS.Timeout | null = null;
  private listed = { hosts: new Set<string>(), urls: new Set<string>() };
  feedState: { name: string; entries: number; at: string; error: string | null }[] = [];

  constructor(
    private readonly integrations: IntegrationSettingsService,
    private readonly settings: SecuritySettings,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    const [webrisk, virustotal, age] = PROVIDERS as [
      IntegrationProviderDef,
      IntegrationProviderDef,
      IntegrationProviderDef,
    ];
    this.integrations.register(webrisk, {
      test: async (v) => {
        // Google's own test address.
        const bad = await this.webRisk(
          'http://testsafebrowsing.appspot.com/s/malware.html',
          String(v.apiKey),
        );
        return {
          ok: true,
          message: bad ? 'Web Risk answered and knows its test address.' : 'Web Risk answered.',
        };
      },
    });
    this.integrations.register(virustotal, {
      test: async (v) => {
        const eicar = '275a021bbfb6489e54d471899f7db9d1663fc695ec2fe2a2c4538aabf651fd0f';
        const n = await this.virusTotal(eicar, String(v.apiKey));
        return {
          ok: n > 0,
          message: n > 0 ? 'VirusTotal answered.' : 'VirusTotal doesn’t know its test file.',
        };
      },
    });
    this.integrations.register(age, {
      test: async () => {
        const at = await this.registeredAt('example.com');
        return {
          ok: !!at,
          message: at ? 'The registry answered.' : 'No answer from the registry.',
        };
      },
    });
    if (this.cfg.NODE_ENV === 'test') return;
    const load = () => void runJob('security.feeds', () => this.loadFeeds());
    load();
    this.timer = setInterval(load, HOUR);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  // ─── lists of dangerous websites ──────────────────────────────────────────

  async loadFeeds() {
    const next = { hosts: new Set<string>(), urls: new Set<string>() };
    const state: typeof this.feedState = [];
    let failed = false;
    for (const f of (await this.settings.platform()).feeds.filter((x) => x.enabled)) {
      try {
        const r = await safeFetch(f.url, { maxBytes: 40 * 1024 * 1024, timeoutMs: 30_000 });
        if (r.status !== 200) throw new Error(`answered ${r.status}`);
        const n = readFeed(r.body.toString('utf8'), next);
        state.push({ name: f.name, entries: n, at: new Date().toISOString(), error: null });
      } catch (e) {
        failed = true;
        state.push({
          name: f.name,
          entries: 0,
          at: new Date().toISOString(),
          error: (e as Error).message,
        });
        this.log.warn(`List "${f.name}" could not be loaded: ${(e as Error).message}`);
      }
    }
    // A list that can't be reached today still counts as it was yesterday.
    if (failed) {
      this.listed.hosts.forEach((h) => next.hosts.add(h));
      this.listed.urls.forEach((u) => next.urls.add(u));
    }
    this.listed = next;
    this.feedState = state;
  }

  onList(address: string): boolean {
    try {
      const u = new URL(address);
      const host = u.hostname.replace(/^www\./, '');
      return (
        this.listed.hosts.has(host) ||
        this.listed.hosts.has(ownerDomain(host)) ||
        this.listed.urls.has(plainUrl(u))
      );
    } catch {
      return false;
    }
  }

  // ─── outside services ─────────────────────────────────────────────────────

  private async key(id: string): Promise<string | null> {
    const s = await this.integrations.get(null, id).catch(() => null);
    return s?.enabled ? String(s.values.apiKey ?? 'on') : null;
  }

  /** Asked for every address on the way. A service that fails changes nothing: the own checks stand. */
  async link(hops: string[], newDays: number): Promise<SecurityFindingCode[]> {
    const out = new Set<SecurityFindingCode>();
    const quiet = async (job: () => Promise<void>) =>
      job().catch((e: Error) => this.log.warn(`Reputation service: ${e.message}`));
    await Promise.all([
      quiet(async () => {
        const k = await this.key('security.webrisk');
        if (k) for (const h of hops) if (await this.webRisk(h, k)) out.add('reputation');
      }),
      quiet(async () => {
        if (!(await this.key('security.domainage'))) return;
        const at = await this.registeredAt(ownerDomain(new URL(hops.at(-1)!).hostname));
        if (at && Date.now() - at.getTime() < newDays * 86_400_000) out.add('new_domain');
      }),
    ]);
    return [...out];
  }

  async file(sha256: string): Promise<boolean> {
    const k = await this.key('security.virustotal');
    if (!k) return false;
    return this.virusTotal(sha256, k).then(
      (n) => n >= 3,
      (e: Error) => {
        this.log.warn(`VirusTotal: ${e.message}`);
        return false;
      },
    );
  }

  private async get(url: string, headers: Record<string, string> = {}) {
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(5000) });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`answered ${r.status}`);
    return (await r.json()) as unknown;
  }

  private async webRisk(address: string, apiKey: string): Promise<boolean> {
    for (const e of webRiskExpressions(address)) {
      const hash = createHash('sha256').update(e).digest();
      const q = new URLSearchParams({
        hashPrefix: hash.subarray(0, 4).toString('base64'),
        key: apiKey,
      });
      for (const t of ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE'])
        q.append('threatTypes', t);
      const r = (await this.get(`https://webrisk.googleapis.com/v1/hashes:search?${q}`)) as {
        threats?: { hash: string }[];
      } | null;
      if (r?.threats?.some((t) => Buffer.from(t.hash, 'base64').equals(hash))) return true;
    }
    return false;
  }

  private async virusTotal(sha256: string, apiKey: string): Promise<number> {
    const r = (await this.get(`https://www.virustotal.com/api/v3/files/${sha256}`, {
      'x-apikey': apiKey,
    })) as { data?: { attributes?: { last_analysis_stats?: { malicious?: number } } } } | null;
    return r?.data?.attributes?.last_analysis_stats?.malicious ?? 0;
  }

  private async registeredAt(domain: string): Promise<Date | null> {
    const r = (await this.get(`https://rdap.org/domain/${encodeURIComponent(domain)}`)) as {
      events?: { eventAction?: string; eventDate?: string }[];
    } | null;
    const at = r?.events?.find((e) => e.eventAction === 'registration')?.eventDate;
    return at ? new Date(at) : null;
  }
}

const plainUrl = (u: URL) => `${u.hostname.replace(/^www\./, '')}${u.pathname}${u.search}`;

/** One address, website or hosts-file line per row; "#" starts a comment. Returns the count. */
export function readFeed(text: string, into: { hosts: Set<string>; urls: Set<string> }): number {
  let n = 0;
  for (const line of text.split('\n')) {
    const s = line
      .replace(/#.*$/, '')
      .trim()
      .replace(/^(0\.0\.0\.0|127\.0\.0\.1)\s+/, '');
    if (!s || /\s/.test(s)) continue;
    if (/^https?:\/\//i.test(s)) {
      try {
        into.urls.add(plainUrl(new URL(s)));
        n++;
      } catch {
        /* not an address */
      }
    } else if (/^[a-z0-9.-]+\.[a-z0-9-]{2,}$/i.test(s) && s !== 'localhost.localdomain') {
      into.hosts.add(s.toLowerCase().replace(/^www\./, ''));
      n++;
    }
  }
  return n;
}

/** Google's list of host and path combinations to look up for one address. */
export function webRiskExpressions(address: string): string[] {
  const u = new URL(address);
  const labels = u.hostname.split('.');
  const hosts = new Set([u.hostname]);
  if (!/^[\d.]+$/.test(u.hostname))
    for (let i = Math.max(1, labels.length - 5); i < labels.length - 1; i++)
      hosts.add(labels.slice(i).join('.'));
  const parts = u.pathname.split('/').slice(1, -1);
  const paths = new Set([u.pathname + u.search, u.pathname, '/']);
  let p = '/';
  for (const x of parts.slice(0, 3)) paths.add((p += `${x}/`));
  return [...hosts].flatMap((h) => [...paths].map((x) => h + x));
}
