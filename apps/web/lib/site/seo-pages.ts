import { FEATURE_PAGES, HELP_PAGES, MAIN_PAGES, WORLD_PAGES } from '../../components/site/pages';

/**
 * Every public page with its words for search engines and shared links. A page that is not here is
 * not in the sitemap and fails `seo-pages.test.ts`, so a new page can't forget them
 * (docs/public-site.md → Search engines). The Console → Website can replace the words.
 */
export interface SeoPage {
  path: string;
  name: string;
  title: string;
  description: string;
  /** /site/share/<share>.jpg, 1200 x 630: what the page looks like. */
  share: string;
  shareAlt: string;
  kind: 'home' | 'page' | 'feature' | 'help' | 'faqs' | 'contact' | 'account' | 'legal';
  /** For people who are told to come here, not for search results. */
  hidden?: boolean;
}

const from = (
  list: readonly { slug: string; name: string; seo: { title: string; description: string } }[],
  kind: (slug: string) => SeoPage['kind'],
): SeoPage[] =>
  list.map((p) => ({
    path: `/${p.slug}`,
    name: p.name,
    ...p.seo,
    share: p.slug,
    shareAlt: `The page “${p.name}” of SampConnect`,
    kind: kind(p.slug),
  }));
const account = (
  path: string,
  name: string,
  title: string,
  description: string,
  hidden = false,
): SeoPage => ({
  path,
  name,
  title,
  description,
  share: 'home',
  shareAlt:
    'The words Work, Connect and Business, each in its own letters and colour, above photos of people',
  kind: 'account',
  hidden,
});

export const SEO_PAGES: readonly SeoPage[] = [
  {
    ...account(
      '/',
      'Home',
      'SampConnect: work, social and business in one app',
      'One app for your team, your friends and your customers: chat, calls, projects, communities, games, jobs, 3D avatars, broadcasts, automation and a shop.',
    ),
    kind: 'home',
  },
  ...from(WORLD_PAGES, () => 'page'),
  ...from(MAIN_PAGES, () => 'page'),
  ...from(FEATURE_PAGES, () => 'feature'),
  ...from(HELP_PAGES, (s) => (s === 'faqs' ? 'faqs' : s === 'contact' ? 'contact' : 'help')),
  {
    ...account(
      '/pricing',
      'Pricing',
      'Pricing for companies and teams',
      'Plans for companies that want their own SampConnect workspace. Personal accounts are free, and guests in your calls and chats never count as members.',
    ),
    kind: 'page',
  },
  {
    ...account(
      '/terms',
      'Terms and privacy',
      'Terms of service and privacy policy',
      'The terms of service, the rules for offers and the privacy policy of SampConnect in plain language, with their version and date.',
    ),
    kind: 'legal',
  },
  account(
    '/signup',
    'Create an account',
    'Create your free personal account',
    'Join SampConnect with a free personal account. Find people, send messages, call, play games, take notes and learn, on the web and on your phone.',
  ),
  account(
    '/login',
    'Sign in',
    'Sign in to your account',
    'Sign in to SampConnect with your personal account or your company’s workspace. Forgot your password or your workspace? You get help right there.',
  ),
  account(
    '/register',
    'Create a workspace',
    'Create a workspace for your company',
    'Set up a SampConnect workspace for your company: chat, calls, meetings, tasks and files for your team, under your own name and rules.',
  ),
  account('/forgot-password', 'Forgot password', 'Forgot your password', 'Get a link to choose a new password for SampConnect.', true), // prettier-ignore
  account('/reset-password', 'New password', 'Choose a new password', 'Choose a new password for SampConnect.', true), // prettier-ignore
];
export const seoPage = (path: string) => SEO_PAGES.find((p) => p.path === path)!;
