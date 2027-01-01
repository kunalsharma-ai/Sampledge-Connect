import type { Metadata } from 'next';
import { EMPTY_PAGE_SEO, HELP_FAQS, type SiteLive } from '@sampledge/contracts';
import { seoPage, type SeoPage } from './seo-pages';
import { siteLive, siteOrigin } from './settings';

const NAME = 'SampConnect';
export const SHARE = { width: 1200, height: 630 };

/** What a page says about itself: the words of the code, replaced by those of the Console. */
export function words(p: SeoPage, s: SiteLive) {
  const own = s.settings.seo.pages[p.path] ?? EMPTY_PAGE_SEO;
  const origin = siteOrigin(s);
  const title = own.title || p.title;
  const description = own.description || p.description;
  return {
    own,
    origin,
    title,
    description,
    url: origin + (p.path === '/' ? '/' : p.path),
    canonical: own.canonical || origin + (p.path === '/' ? '/' : p.path),
    image: `${origin}/site/share/${p.share}.jpg`,
    imageAlt: own.imageAlt || p.shareAlt,
    shareTitle: own.shareTitle || title,
    shareText: own.shareText || description,
    hidden: !!p.hidden || own.hidden,
  };
}

/** `export const generateMetadata = pageMetadata('/help')`, or called with the address. */
export async function metadataOf(path: string): Promise<Metadata> {
  const s = await siteLive();
  const p = seoPage(path);
  const w = words(p, s);
  const { google, bing } = s.settings.seo;
  // Without an origin (the image is being built) there is no address to name yet.
  const known = !!w.origin;
  return {
    ...(known ? { metadataBase: new URL(w.origin) } : {}),
    title: p.kind === 'home' || w.own.title ? { absolute: w.title } : w.title,
    description: w.description,
    ...(w.own.keywords ? { keywords: w.own.keywords } : {}),
    ...(known && !w.hidden ? { alternates: { canonical: w.canonical } } : {}),
    robots: w.hidden
      ? { index: false, follow: true }
      : { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 },
    ...(known
      ? {
          openGraph: {
            type: 'website' as const,
            siteName: NAME,
            locale: 'en_GB',
            url: w.canonical,
            title: w.shareTitle,
            description: w.shareText,
            images: [{ url: w.image, ...SHARE, alt: w.imageAlt }],
          },
          twitter: {
            card: 'summary_large_image' as const,
            title: w.shareTitle,
            description: w.shareText,
            images: [{ url: w.image, alt: w.imageAlt }],
          },
        }
      : {}),
    ...(google || bing
      ? {
          verification: {
            ...(google ? { google } : {}),
            ...(bing ? { other: { 'msvalidate.01': bing } } : {}),
          },
        }
      : {}),
  };
}
export const pageMetadata = (path: string) => () => metadataOf(path);

type Node = Record<string, unknown>;

/** Structured data (schema.org) of a page: only what the page shows and what is true. */
export function graphOf(path: string, s: SiteLive): Node[] {
  const p = seoPage(path);
  const w = words(p, s);
  if (!w.origin || w.hidden) return [];
  const org = `${w.origin}/#organization`;
  const site = `${w.origin}/#website`;
  const { contact: c } = s.settings;
  const reach = c.email || c.phone;
  const nodes: Node[] = [
    {
      '@type': 'Organization',
      '@id': org,
      name: NAME,
      ...(c.company ? { legalName: c.company } : {}),
      url: `${w.origin}/`,
      logo: {
        '@type': 'ImageObject',
        url: `${w.origin}/app-icons/original-512.png`,
        width: 512,
        height: 512,
      },
      ...(c.email ? { email: c.email } : {}),
      ...(c.phone ? { telephone: c.phone } : {}),
      ...(c.address ? { address: c.address.replace(/\s*\n\s*/g, ', ') } : {}),
      ...(c.profiles.length ? { sameAs: c.profiles } : {}),
      ...(reach
        ? {
            contactPoint: {
              '@type': 'ContactPoint',
              contactType: 'customer support',
              url: `${w.origin}/contact`,
              ...(c.email ? { email: c.email } : {}),
              ...(c.phone ? { telephone: c.phone } : {}),
            },
          }
        : {}),
    },
    {
      '@type': 'WebSite',
      '@id': site,
      name: NAME,
      url: `${w.origin}/`,
      publisher: { '@id': org },
    },
    {
      '@type': p.kind === 'contact' ? 'ContactPage' : p.kind === 'faqs' ? 'FAQPage' : 'WebPage',
      '@id': `${w.url}#page`,
      url: w.url,
      name: w.title,
      description: w.description,
      isPartOf: { '@id': site },
      primaryImageOfPage: { '@type': 'ImageObject', url: w.image, ...SHARE },
      ...(p.kind === 'home' ? { about: { '@id': `${w.origin}/#app` } } : {}),
      ...(p.kind === 'faqs'
        ? {
            mainEntity: HELP_FAQS.map((f) => ({
              '@type': 'Question',
              name: f.question,
              acceptedAnswer: { '@type': 'Answer', text: f.answer },
            })),
          }
        : {}),
    },
  ];
  if (p.kind === 'home' || p.path === '/discover')
    nodes.push({
      '@type': 'SoftwareApplication',
      '@id': `${w.origin}/#app`,
      name: NAME,
      applicationCategory: 'SocialNetworkingApplication',
      operatingSystem: 'Web',
      url: `${w.origin}/`,
      description: w.description,
      publisher: { '@id': org },
      // A personal account costs nothing; plans of companies are on /pricing.
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR', url: `${w.origin}/signup` },
    });
  if (p.path !== '/')
    nodes.push({
      '@type': 'BreadcrumbList',
      '@id': `${w.url}#path`,
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${w.origin}/` },
        { '@type': 'ListItem', position: 2, name: p.name, item: w.url },
      ],
    });
  return nodes;
}
