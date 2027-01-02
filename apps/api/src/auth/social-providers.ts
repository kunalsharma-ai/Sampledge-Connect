import { Inject, Injectable, Logger } from '@nestjs/common';
import { createRemoteJWKSet } from 'jose';
import {
  BrokerProviderListSchema,
  signInGlyphKey,
  type SocialProvider,
} from '@sampledge/contracts';
import { AppError } from '../common/errors.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { SocialSettings } from './social-settings.js';

export interface Discovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  end_session_endpoint?: string;
}

export interface ProviderList {
  providers: SocialProvider[];
  /** Null when the list came from the server; the reason when it fell back. */
  error: string | null;
  fetchedAt: Date;
}

const LIST_TTL_MS = 60_000;
const DISCOVERY_TTL_MS = 3_600_000;

/** Keycloak's identity provider representation (the fields we read). */
interface KeycloakIdp {
  alias: string;
  displayName?: string;
  providerId?: string;
  enabled?: boolean;
  hideOnLogin?: boolean;
  config?: Record<string, string>;
}

/**
 * Reads the OIDC server: discovery, and the list of providers it currently offers.
 * The list is cached for a minute per API node, so a provider turned off on the server
 * disappears from every sign-in screen within about a minute, with no SampConnect change.
 */
@Injectable()
export class SocialProviderDirectory {
  private readonly log = new Logger('SocialProviders');
  private readonly discovery = new Map<string, { at: number; doc: Discovery }>();
  private list: { key: string; value: ProviderList } | null = null;
  /** The last list read successfully, used if the server can't be reached. */
  private lastGood: { key: string; providers: SocialProvider[] } | null = null;

  private readonly production: boolean;

  constructor(@Inject(APP_CONFIG) cfg: AppConfig) {
    this.production = cfg.NODE_ENV === 'production';
  }

  private readonly jwks = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
  /** The server's signing keys, read again when it signs with a new one. */
  keys(uri: string) {
    let k = this.jwks.get(uri);
    if (!k) this.jwks.set(uri, (k = createRemoteJWKSet(new URL(uri))));
    return k;
  }

  async discover(issuer: string, fresh = false): Promise<Discovery> {
    const iss = issuer.replace(/\/+$/, '');
    const hit = this.discovery.get(iss);
    if (!fresh && hit && Date.now() - hit.at < DISCOVERY_TTL_MS) return hit.doc;
    if (this.production && !iss.startsWith('https://'))
      throw new AppError('VALIDATION_FAILED', 'The issuer must use https');
    const res = await fetch(`${iss}/.well-known/openid-configuration`, {
      signal: AbortSignal.timeout(10_000),
      headers: { accept: 'application/json' },
    }).catch((e: Error) => {
      throw new AppError('VALIDATION_FAILED', `Couldn’t reach the OIDC server: ${e.message}`);
    });
    if (!res.ok)
      throw new AppError(
        'VALIDATION_FAILED',
        `No OpenID configuration at that issuer (HTTP ${res.status})`,
      );
    const doc = (await res.json()) as Partial<Discovery>;
    if (!doc.authorization_endpoint || !doc.token_endpoint || !doc.jwks_uri || !doc.issuer)
      throw new AppError('VALIDATION_FAILED', 'The OpenID configuration is missing endpoints');
    if (doc.issuer.replace(/\/+$/, '') !== iss)
      throw new AppError(
        'VALIDATION_FAILED',
        `The server calls itself ${doc.issuer}; use that as the issuer URL`,
      );
    this.discovery.set(iss, { at: Date.now(), doc: doc as Discovery });
    return doc as Discovery;
  }

  /** The providers the server offers now (enabled, in its order). */
  async providers(s: SocialSettings, fresh = false): Promise<ProviderList> {
    const key = JSON.stringify([s.issuer, s.clientId, s.listSource, s.listUrl, s.manualProviders]);
    if (
      !fresh &&
      this.list?.key === key &&
      Date.now() - this.list.value.fetchedAt.getTime() < LIST_TTL_MS
    )
      return this.list.value;
    let value: ProviderList;
    try {
      const providers =
        s.listSource === 'manual'
          ? this.manual(s)
          : s.listSource === 'endpoint'
            ? await this.fromEndpoint(s)
            : await this.fromKeycloak(s);
      this.lastGood = { key, providers };
      value = { providers, error: null, fetchedAt: new Date() };
    } catch (e) {
      const reason = e instanceof AppError ? e.message : (e as Error).message;
      this.log.warn(`Provider list unavailable: ${reason}`);
      // Keep offering what worked last; else what was typed; never break the password form.
      const fallback = this.lastGood?.key === key ? this.lastGood.providers : this.manual(s);
      value = { providers: fallback, error: reason, fetchedAt: new Date() };
    }
    this.list = { key, value };
    return value;
  }

  invalidate() {
    this.list = null;
  }

  private manual(s: SocialSettings): SocialProvider[] {
    return s.manualProviders.map((p) => ({
      id: p.id,
      name: p.name,
      icon: signInGlyphKey(p.id, p.name),
      iconUrl: null,
    }));
  }

  private async fromEndpoint(s: SocialSettings): Promise<SocialProvider[]> {
    if (!s.listUrl) throw new AppError('VALIDATION_FAILED', 'Add the provider-list URL');
    if (this.production && !s.listUrl.startsWith('https://'))
      throw new AppError('VALIDATION_FAILED', 'The provider-list URL must use https');
    const res = await fetch(s.listUrl, {
      signal: AbortSignal.timeout(8_000),
      headers: {
        accept: 'application/json',
        ...(s.listToken ? { authorization: `Bearer ${s.listToken}` } : {}),
      },
    });
    if (!res.ok)
      throw new AppError('VALIDATION_FAILED', `Provider list answered HTTP ${res.status}`);
    const parsed = BrokerProviderListSchema.safeParse(await res.json().catch(() => null));
    if (!parsed.success)
      throw new AppError('VALIDATION_FAILED', 'The provider list isn’t in the agreed format');
    return parsed.data.providers
      .filter((p) => p.enabled && /^[A-Za-z0-9._-]{1,64}$/.test(p.id))
      .map((p, i) => ({ p, i }))
      .sort((a, b) => (a.p.display_order ?? 1e6 + a.i) - (b.p.display_order ?? 1e6 + b.i))
      .map(({ p }) => ({
        id: p.id,
        name: (p.name ?? p.id).slice(0, 60),
        icon: signInGlyphKey(p.icon, p.type, p.id, p.name),
        iconUrl: p.icon_url?.startsWith('https://') ? p.icon_url : null,
      }));
  }

  /**
   * Keycloak: the realm's identity providers through the admin API, read with this client's
   * own service account (client credentials; role realm-management → view-identity-providers).
   */
  private async fromKeycloak(s: SocialSettings): Promise<SocialProvider[]> {
    if (!s.clientSecret)
      throw new AppError(
        'VALIDATION_FAILED',
        'Reading Keycloak’s providers needs the client secret (a confidential client with a service account)',
      );
    const d = await this.discover(s.issuer);
    const tok = await fetch(d.token_endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'application/json',
        authorization: basicAuth(s.clientId, s.clientSecret),
      },
      body: new URLSearchParams({ grant_type: 'client_credentials' }),
      signal: AbortSignal.timeout(8_000),
    });
    const tb = (await tok.json().catch(() => ({}))) as { access_token?: string; error?: string };
    if (!tok.ok || !tb.access_token)
      throw new AppError(
        'VALIDATION_FAILED',
        `Keycloak refused the service account (${tb.error ?? `HTTP ${tok.status}`}). Turn on “Service accounts” for this client.`,
      );
    const i = s.issuer.lastIndexOf('/realms/');
    if (i < 0)
      throw new AppError('VALIDATION_FAILED', 'That issuer doesn’t look like a Keycloak realm');
    const url = `${s.issuer.slice(0, i)}/admin${s.issuer.slice(i)}/identity-provider/instances`;
    const res = await fetch(url, {
      headers: { accept: 'application/json', authorization: `Bearer ${tb.access_token}` },
      signal: AbortSignal.timeout(8_000),
    });
    if (res.status === 403)
      throw new AppError(
        'VALIDATION_FAILED',
        'Keycloak: give the service account the realm-management role view-identity-providers',
      );
    if (!res.ok) throw new AppError('VALIDATION_FAILED', `Keycloak answered HTTP ${res.status}`);
    const list = (await res.json()) as KeycloakIdp[];
    if (!Array.isArray(list)) throw new AppError('VALIDATION_FAILED', 'Unexpected Keycloak answer');
    return list
      .filter(
        (p) =>
          p.enabled !== false &&
          p.hideOnLogin !== true &&
          p.config?.hideOnLoginPage !== 'true' &&
          /^[A-Za-z0-9._-]{1,64}$/.test(p.alias),
      )
      .map((p, idx) => ({ p, idx, order: Number(p.config?.guiOrder ?? NaN) }))
      .sort(
        (a, b) =>
          (Number.isFinite(a.order) ? a.order : 1e6 + a.idx) -
          (Number.isFinite(b.order) ? b.order : 1e6 + b.idx),
      )
      .map(({ p }) => ({
        id: p.alias,
        name: (p.displayName || keycloakName(p.providerId) || p.alias).slice(0, 60),
        icon: signInGlyphKey(p.providerId, p.alias, p.displayName),
        iconUrl: null,
      }));
  }
}

export const basicAuth = (id: string, secret: string) =>
  'Basic ' +
  Buffer.from(`${encodeURIComponent(id)}:${encodeURIComponent(secret)}`).toString('base64');

function keycloakName(providerId?: string): string | null {
  const names: Record<string, string> = {
    google: 'Google',
    'linkedin-openid-connect': 'LinkedIn',
    linkedin: 'LinkedIn',
    facebook: 'Facebook',
    twitter: 'X',
    microsoft: 'Microsoft',
    github: 'GitHub',
    gitlab: 'GitLab',
    instagram: 'Instagram',
    apple: 'Apple',
    bitbucket: 'Bitbucket',
    paypal: 'PayPal',
    stackoverflow: 'Stack Overflow',
  };
  return providerId ? (names[providerId] ?? null) : null;
}
