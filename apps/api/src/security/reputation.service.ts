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
/** The lists change a few times a day and are 15 MB: after a good load the next one waits. */
const FRESH_MS = 3 * HOUR;
const LINES_AT_ONCE = 20_000;
const MAX_PARTS = 20;
/**
 * Services where every page or name belongs to somebody else. A list that names the whole service
 * means some pages on it: those pages count, the service itself doesn't.
 */
const EVERYBODYS = new Set(
  'google.com sites.google.com docs.google.com drive.google.com forms.gle storage.googleapis.com firebasestorage.googleapis.com goo.gl notion.site notion.so canva.com linktr.ee medium.com wordpress.com blogspot.com weebly.com wixsite.com wix.com webflow.io framer.app framer.website carrd.co square.site godaddysites.com jimdosite.com strikingly.com github.com github.io gitlab.io vercel.app netlify.app pages.dev workers.dev r2.dev web.app firebaseapp.com herokuapp.com onrender.com glitch.me repl.co replit.app surge.sh azurewebsites.net web.core.windows.net cloudfront.net amazonaws.com s3.amazonaws.com appspot.com ipfs.io dweb.link typeform.com jotform.com dropbox.com sharepoint.com onedrive.live.com 1drv.ms bit.ly tinyurl.com t.co is.gd cutt.ly rebrand.ly rb.gy t.ly ow.ly qrco.de'.split(
    ' ',
  ),
);

@Injectable()
export class Reputation implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Reputation');
  private timer: NodeJS.Timeout | null = null;
  private loaded = { at: 0, urls: '' };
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

  private async fetchText(url: string): Promise<string> {
    const r = await safeFetch(url, { maxBytes: 40 * 1024 * 1024, timeoutMs: 60_000 });
    if (r.status !== 200) throw new Error(`answered ${r.status}`);
    return r.body.toString('utf8');
  }
  /** A list, or a file that names the files next to it which make up the list (".manifest.txt"). */
  private async listAt(url: string): Promise<string[]> {
    const text = await this.fetchText(url);
    if (!/\.manifest\.txt$/i.test(new URL(url).pathname)) return [text];
    const names = [...new Set(text.split('\n').map((s) => s.trim()))].filter((s) =>
      /^[\w.-]+\.txt$/.test(s),
    );
    if (!names.length || names.length > MAX_PARTS) throw new Error('the list of files is not one');
    const parts: string[] = [];
    for (const n of names) parts.push(await this.fetchText(new URL(n, url).toString()));
    return parts;
  }

  async loadFeeds() {
    const feeds = (await this.settings.platform()).feeds.filter((x) => x.enabled);
    const urls = feeds.map((f) => f.url).join(' ');
    if (urls === this.loaded.urls && Date.now() - this.loaded.at < FRESH_MS) return;
    const next = { hosts: new Set<string>(), urls: new Set<string>() };
    const state: typeof this.feedState = [];
    let failed = false;
    for (const f of feeds) {
      try {
        let n = 0;
        for (const part of await this.listAt(f.url)) {
          const lines = part.split('\n');
          for (let i = 0; i < lines.length; i += LINES_AT_ONCE) {
            n += readFeed(lines.slice(i, i + LINES_AT_ONCE).join('\n'), next);
            // Half a million lines: let messages through in between.
            await new Promise((r) => setImmediate(r));
          }
        }
        if (!n) throw new Error('no addresses in it');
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
    this.loaded = { at: failed ? 0 : Date.now(), urls };
  }

  /** `trusted`: somebody trusts this website by name, so only a single listed page counts. */
  onList(address: string, trusted = false): boolean {
    try {
      const u = new URL(address);
      const host = u.hostname.replace(/^www\./, '');
      const named = (h: string) => !EVERYBODYS.has(h) && this.listed.hosts.has(h);
      const front = u.pathname === '/' && !u.search;
      return (
        (!trusted && (named(host) || named(ownerDomain(host)))) ||
        (!(front && (trusted || EVERYBODYS.has(host))) && this.listed.urls.has(plainUrl(u)))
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
