import { existsSync, globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SITE_SETTINGS, HELP_FAQS, SITE_PRODUCTS, type SiteLive } from '@sampledge/contracts'; // prettier-ignore
import { ECOSYSTEM } from '../../components/site/ecosystem';
import { HELP_TOPICS, topicFaqs } from '../../components/site/help-topics';
import { ALL_PAGES } from '../../components/site/pages';
import { graphOf } from './seo';
import { SEO_PAGES } from './seo-pages';

const WEB = join(import.meta.dirname, '../..');
const live: SiteLive = { origin: 'https://sc.example', settings: DEFAULT_SITE_SETTINGS };
/** Pages without an account that are not the website: links to one thing, or parts of the app. */
const NOT_THE_WEBSITE =
  /^\/(activate|app|appeal|avatar|avatar-view|b|book|bookings|c|card|connect-app|console|design|e|embed|feedback|form|g|join|launch|links|n|network|oidc|open-full|p|play|points|preview|sampledge|share|shop|support|w|world|zone)(\/|$)/;

describe('search engines: every public page', () => {
  it('is in the list, so it can’t go live without its words', () => {
    const files = globSync('app/**/page.tsx', { cwd: WEB })
      .map((f) => `/${f.replace(/^app\/|\/?page\.tsx$|\([^)]*\)\//g, '')}`.replace(/(.)\/$/, '$1'))
      .filter((p) => !p.includes('[') && !NOT_THE_WEBSITE.test(p));
    const listed = SEO_PAGES.map((p) => p.path).sort();
    expect([...files, ...ALL_PAGES.map((p) => `/${p.slug}`)].sort()).toEqual(listed);
  });

  it('has a title and a description of its own, in the length results show', () => {
    const shown = SEO_PAGES.filter((p) => !p.hidden);
    for (const k of ['title', 'description'] as const)
      expect(new Set(shown.map((p) => p[k])).size, k).toBe(shown.length);
    for (const p of shown) {
      const title = p.kind === 'home' ? p.title : `${p.title} · SampConnect`;
      expect(title.length, `${p.path}: title`).toBeLessThanOrEqual(65);
      expect(p.description.length, `${p.path}: ${p.description.length}`).toBeLessThanOrEqual(165);
      expect(p.description.length, `${p.path}: ${p.description.length}`).toBeGreaterThanOrEqual(90);
      expect(p.path).toMatch(/^\/[a-z0-9-]*$/);
    }
  });

  it('has a picture to share and carries the extras', () => {
    for (const p of SEO_PAGES) {
      expect(existsSync(join(WEB, `public/site/share/${p.share}.jpg`)), p.share).toBe(true);
      if (ALL_PAGES.some((x) => `/${x.slug}` === p.path)) continue;
      const dir = join(WEB, 'app', p.path);
      const code = ['page.tsx', 'layout.tsx']
        .filter((f) => existsSync(join(dir, f)))
        .map((f) => readFileSync(join(dir, f), 'utf8'))
        .join('');
      expect(code, p.path).toContain(`pageMetadata('${p.path}')`);
      expect(code, p.path).toContain(`<SiteExtras path="${p.path}" />`);
    }
  });
});

describe('structured data', () => {
  it('claims only what the page shows', () => {
    const all = JSON.stringify(SEO_PAGES.map((p) => graphOf(p.path, live)));
    expect(all).not.toMatch(/ggregateRating|"Review"|telephone|"email"|sameAs/);
    const faq = graphOf('/faqs', live).find((n) => n['@type'] === 'FAQPage') as {
      mainEntity: unknown[];
    };
    const onPage = new Set(HELP_TOPICS.flatMap((t) => topicFaqs(t).map((f) => f.id)));
    expect(onPage.size).toBe(HELP_FAQS.length);
    expect(faq.mainEntity).toHaveLength(onPage.size);
  });
  it('is silent while the address is not known, and for hidden pages', () => {
    expect(graphOf('/', { ...live, origin: '' })).toEqual([]);
    expect(graphOf('/forgot-password', live)).toEqual([]);
  });
});

it('the Console can set the address of every product on the page', () => {
  expect(ECOSYSTEM.flatMap((g) => g.items.map((i) => i.name)).sort()).toEqual(
    [...SITE_PRODUCTS].sort(),
  );
});
