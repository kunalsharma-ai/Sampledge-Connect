import type { IntegrationProviderDef, SocialListSource } from '@sampledge/contracts';
import type { IntegrationSettingsService } from '../integration-settings/integration-settings.service.js';

/**
 * Social sign-in through the platform's own OpenID Connect server (docs/social-login.md).
 * Platform-wide: one identity server for every space. Stored in the database like every other
 * integration (Console → Integrations → Social sign-in), never in env.
 */
export const SOCIAL_PROVIDER_DEF: IntegrationProviderDef = {
  id: 'auth.social',
  label: 'Social sign-in (your OIDC server)',
  description:
    'Continue with Google, LinkedIn, Facebook, X, Apple, Microsoft and more, brokered by your own OpenID Connect server (Keycloak or any OIDC broker). Add or remove providers on that server; the sign-in screens follow.',
  category: 'identity',
  scopes: ['platform'],
  testable: true,
  fields: [
    {
      key: 'issuer',
      label: 'Issuer URL',
      type: 'url',
      required: true,
      placeholder: 'https://id.example.com/realms/sampconnect',
      help: 'SampConnect reads <issuer>/.well-known/openid-configuration.',
    },
    { key: 'clientId', label: 'Client ID', type: 'string', required: true, default: 'sampconnect' },
    {
      key: 'clientSecret',
      label: 'Client secret',
      type: 'secret',
      help: 'From your OIDC server. Leave empty only for a public client (PKCE only).',
    },
    {
      key: 'listSource',
      label: 'Where the list of providers comes from',
      type: 'select',
      default: 'keycloak',
      options: [
        { value: 'keycloak', label: 'Keycloak: read the realm’s identity providers' },
        { value: 'endpoint', label: 'A provider-list URL your OIDC team serves' },
        { value: 'manual', label: 'Typed here (no list on the server)' },
      ],
      help: 'Keycloak: give this client a service account with the view-identity-providers role. Other servers: see docs/social-login.md for the list format.',
    },
    {
      key: 'listUrl',
      label: 'Provider-list URL',
      type: 'url',
      placeholder: 'https://id.example.com/sampconnect/providers',
      help: 'Only for “A provider-list URL”. Keycloak is found from the issuer.',
    },
    {
      key: 'listToken',
      label: 'Provider-list access token',
      type: 'secret',
      help: 'Optional, for a provider-list URL that needs a Bearer token.',
    },
    {
      key: 'manualProviders',
      label: 'Providers (typed)',
      type: 'string',
      placeholder: 'google:Google, linkedin:LinkedIn, facebook:Facebook, x:X, apple:Apple',
      help: 'alias:Name pairs, comma separated, in button order. Used when the list is typed here, and as a fallback if the server list can’t be read.',
    },
    {
      key: 'hintParam',
      label: 'Provider hint parameter',
      type: 'string',
      default: 'kc_idp_hint',
      help: 'Sent with the provider alias so your server skips its own picker. kc_idp_hint for Keycloak.',
    },
    {
      key: 'providerClaim',
      label: 'Provider claim in the ID token',
      type: 'string',
      default: 'identity_provider',
      help: 'The claim naming which provider the person used. Falls back to the button they pressed.',
    },
    {
      key: 'scopes',
      label: 'Scopes',
      type: 'string',
      default: 'openid email profile',
    },
    {
      key: 'otherLabel',
      label: '“More ways” button',
      type: 'string',
      default: '',
      placeholder: 'More ways to sign in',
      help: 'Optional. Opens your server’s own sign-in page with every option. Empty hides it.',
    },
    {
      key: 'allowSignUp',
      label: 'Create personal accounts on first sign-in',
      type: 'boolean',
      default: true,
      help: 'Off: only people who already linked a provider can use it.',
    },
    {
      key: 'sampledge',
      label: 'This is the Sampledge account server',
      type: 'boolean',
      default: false,
      help: 'On: the sign-in page shows “Continue with Sampledge account”, and nobody gets a new account by signing in. Set by the Master Console. See docs/sampledge-account.md.',
    },
    {
      key: 'endProviderSession',
      label: 'Sign out of the OIDC server too',
      type: 'boolean',
      default: false,
      help: 'On: signing out of SampConnect after a social sign-in also ends the session on your OIDC server.',
    },
    {
      key: 'termsUrl',
      label: 'Terms of Service URL',
      type: 'url',
      placeholder: 'https://sampconnect.com/terms',
      help: 'Shown on the sign-up step. Empty uses SampConnect’s /terms page.',
    },
    {
      key: 'privacyUrl',
      label: 'Privacy Policy URL',
      type: 'url',
      placeholder: 'https://sampconnect.com/privacy',
    },
  ],
};

export interface SocialSettings {
  issuer: string;
  clientId: string;
  clientSecret: string | null;
  listSource: SocialListSource;
  listUrl: string | null;
  listToken: string | null;
  manualProviders: { id: string; name: string }[];
  hintParam: string;
  providerClaim: string;
  scopes: string;
  otherLabel: string | null;
  allowSignUp: boolean;
  /** The server of the one Sampledge account (docs/sampledge-account.md). */
  sampledge: boolean;
  endProviderSession: boolean;
  termsUrl: string | null;
  privacyUrl: string | null;
}

/** "google:Google, linkedin:LinkedIn, x" → [{id, name}]. */
export function parseManualProviders(raw: string): { id: string; name: string }[] {
  return raw
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => {
      const [id, ...rest] = x.split(':');
      const alias = (id ?? '').trim();
      const name = rest.join(':').trim();
      return { id: alias, name: name || alias.charAt(0).toUpperCase() + alias.slice(1) };
    })
    .filter((p) => /^[A-Za-z0-9._-]{1,64}$/.test(p.id));
}

/** The platform's social sign-in settings, or null when off or incomplete. */
export async function readSocialSettings(
  settings: IntegrationSettingsService,
): Promise<SocialSettings | null> {
  const s = await settings.get(null, SOCIAL_PROVIDER_DEF.id).catch(() => null);
  const v = s?.values;
  if (!s?.enabled || !v?.issuer || !v.clientId) return null;
  const src = String(v.listSource ?? 'keycloak');
  const opt = (x: unknown) => (typeof x === 'string' && x.trim() ? x.trim() : null);
  return {
    issuer: String(v.issuer).replace(/\/+$/, ''),
    clientId: String(v.clientId),
    clientSecret: opt(v.clientSecret),
    listSource: (['keycloak', 'endpoint', 'manual'].includes(src)
      ? src
      : 'keycloak') as SocialListSource,
    listUrl: opt(v.listUrl),
    listToken: opt(v.listToken),
    manualProviders: parseManualProviders(String(v.manualProviders ?? '')),
    hintParam: opt(v.hintParam) ?? 'kc_idp_hint',
    providerClaim: opt(v.providerClaim) ?? 'identity_provider',
    scopes: opt(v.scopes) ?? 'openid email profile',
    otherLabel: opt(v.otherLabel),
    // A Sampledge account opens what somebody has; it never makes a new account here.
    allowSignUp: v.allowSignUp !== false && v.sampledge !== true,
    sampledge: v.sampledge === true,
    endProviderSession: v.endProviderSession === true,
    termsUrl: opt(v.termsUrl),
    privacyUrl: opt(v.privacyUrl),
  };
}
