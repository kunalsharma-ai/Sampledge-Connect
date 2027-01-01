import { z } from 'zod';

/**
 * The public website (docs/public-site.md → Settings): contact details, the support chat and form,
 * addresses of the other products, and everything for search engines. Kept in the database, changed
 * in the Console → Website. Every field is optional: what is empty is not shown, never made up.
 */

/** Products on the ecosystem page. Their words live with the page; only addresses are set here. */
export const SITE_PRODUCTS = [
  'SampForce',
  'SampTrek',
  'SampBidx',
  'SampCrew',
  'SampCode',
  'SampBuzz',
  'Talk2Tax',
  'SampMail',
  'Samplish',
  'Frequent Research',
  'Turn2Opinion',
  'MyFrequentRewards',
  'MyHealthOpinions',
] as const;
export type SiteProduct = (typeof SITE_PRODUCTS)[number];

const text = (max: number) => z.string().trim().max(max).default('');
const webUrl = z
  .string()
  .trim()
  .max(300)
  .refine((u) => {
    try {
      const x = new URL(u);
      return x.protocol === 'https:' && x.hostname.includes('.') && !x.username && !x.password;
    } catch {
      return false;
    }
  }, 'Use a full address that starts with https://');
const optionalUrl = z.union([z.literal(''), webUrl]).default('');
/** An address on this website: /features */
const sitePath = z
  .string()
  .trim()
  .max(200)
  .regex(/^\/(?!\/)[A-Za-z0-9\-._~/]*$/, 'Use an address on this website, like /features');
const code = (re: RegExp, example: string) =>
  z
    .string()
    .trim()
    .max(120)
    .refine((v) => v === '' || re.test(v), `This looks different from ${example}`)
    .default('');

/** Extra structured data of a page: JSON with a @type of schema.org. */
const jsonLd = z
  .string()
  .trim()
  .max(8000)
  .refine((v) => {
    if (!v) return true;
    try {
      const x: unknown = JSON.parse(v);
      const all = Array.isArray(x) ? x : [x];
      return all.length > 0 && all.every((y) => !!y && typeof y === 'object' && '@type' in y);
    } catch {
      return false;
    }
  }, 'Use JSON with a "@type"')
  .refine(
    (v) => !/"@type"\s*:\s*\[?\s*"(AggregateRating|Review|Rating)"|"(aggregateRating|review)"\s*:/i.test(v), // prettier-ignore
    'Ratings and reviews belong here only when visitors can read them on the page. The website shows none',
  )
  .default('');

export const SitePageSeoSchema = z.object({
  title: text(70),
  description: text(180),
  keywords: text(300),
  /** Another address that is the original of this page. Empty = the page itself. */
  canonical: optionalUrl,
  /** Keep the page out of search results and the sitemap. */
  hidden: z.boolean().default(false),
  shareTitle: text(90),
  shareText: text(200),
  /** What the shared picture shows, for people who can’t see it. */
  imageAlt: text(200),
  jsonLd,
});
export type SitePageSeo = z.output<typeof SitePageSeoSchema>;
export const EMPTY_PAGE_SEO: SitePageSeo = SitePageSeoSchema.parse({});

/** Places a redirect may never take over: they belong to the app. */
const TAKEN =
  /^\/($|(api|app|console|_next|oidc|login|signup|register|activate|forgot-password|reset-password|w|join|site|sw\.js)(\/|$))/;
export const SiteRedirectSchema = z
  .object({
    from: sitePath.refine((p) => !TAKEN.test(p), 'This address belongs to the app'),
    to: z.union([sitePath, webUrl]),
  })
  .refine((r) => r.from !== r.to, 'An address can’t lead to itself');
export type SiteRedirect = z.output<typeof SiteRedirectSchema>;

export const SiteSettingsSchema = z.object({
  contact: z
    .object({
      company: text(120),
      email: z.union([z.literal(''), z.email('Check the email address')]).default(''),
      phone: z
        .string()
        .trim()
        .refine(
          (v) => v === '' || /^\+[0-9][0-9 ()-]{6,24}$/.test(v),
          'Start with + and the country code',
        ) // prettier-ignore
        .default(''),
      /** Street, place and country, one line each. */
      address: text(400),
      hours: text(200),
      /** Official profiles elsewhere. */
      profiles: z.array(webUrl).max(12).default([]),
    })
    .prefault({}),
  support: z
    .object({
      /** The key of a website chat of a business (docs/website-chat.md). */
      chatKey: z
        .string()
        .trim()
        .refine((v) => v === '' || /^[A-Za-z0-9_-]{10,80}$/.test(v), 'This is not a chat key')
        .default(''),
      /** The address of a support page of a business (docs/support-tickets.md). */
      desk: z
        .string()
        .trim()
        .refine((v) => v === '' || /^[a-z0-9-]{2,80}$/.test(v), 'Only the last part of the address')
        .default(''),
      /** Shown only when somebody wrote it here, because a promise has to be kept. */
      answerTime: text(120),
    })
    .prefault({}),
  products: z.partialRecord(z.enum(SITE_PRODUCTS), optionalUrl).default({}),
  seo: z
    .object({
      /** https://connect.example.com. Empty = the address of this installation. */
      origin: optionalUrl.transform((u) => (u ? new URL(u).origin : '')),
      google: code(/^[A-Za-z0-9_-]{20,100}$/, 'the code Search Console shows'),
      bing: code(/^[A-Fa-f0-9]{32}$/, 'the 32 letters and numbers Bing shows'),
      ga4: code(/^G-[A-Z0-9]{4,20}$/, 'G-XXXXXXXXXX'),
      gtm: code(/^GTM-[A-Z0-9]{4,12}$/, 'GTM-XXXXXXX'),
      pages: z.record(sitePath, SitePageSeoSchema).default({}),
      redirects: z
        .array(SiteRedirectSchema)
        .max(200)
        .refine(
          (r) => new Set(r.map((x) => x.from)).size === r.length,
          'An old address is there twice',
        ) // prettier-ignore
        .refine((r) => {
          const from = new Set(r.map((x) => x.from));
          return !r.some((x) => from.has(x.to));
        }, 'One redirect leads to another. Point it to the last address')
        .default([]),
    })
    .prefault({}),
});
export type SiteSettings = z.output<typeof SiteSettingsSchema>;
export const DEFAULT_SITE_SETTINGS: SiteSettings = SiteSettingsSchema.parse({});

export const SaveSiteSettingsSchema = z.object({
  /** The version that was changed: somebody else’s later change is never overwritten. */
  rev: z.number().int().min(0),
  settings: SiteSettingsSchema,
});

/** GET /v1/site, for everyone. */
export interface SiteLive {
  settings: SiteSettings;
  /** The address of this installation. */
  origin: string;
}
/** GET and PUT /v1/platform/site, for the Console. */
export interface SiteAdmin extends SiteLive {
  rev: number;
  savedAt: string | null;
  savedBy: string | null;
  /** Whether the chosen chat and support page answer now. null = none chosen. */
  chat: { ok: boolean; name: string | null } | null;
  desk: { ok: boolean; name: string | null } | null;
}
