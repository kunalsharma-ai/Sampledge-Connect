import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { HUB_GAMES } from '@sampledge/contracts';
import { ALL_PAGES, featurePage } from '@/components/site/pages';
import { FeaturePage } from '@/components/site/feature-page';
import { DiscoverPage } from '@/components/site/discover-page';
import { EcosystemPage } from '@/components/site/ecosystem-page';
import { FeaturesPage } from '@/components/site/features-page';
import { WorldPage } from '@/components/site/world-page';
import { WORLDS } from '@/components/site/world-features';
import { WhyPage } from '@/components/site/why-page';
import { AboutPage } from '@/components/site/about-page';
import { ContactPage } from '@/components/site/contact-page';
import { FaqsPage } from '@/components/site/faqs-page';
import { HelpPage } from '@/components/site/help-page';
import { SafetyPage } from '@/components/site/safety-page';
import { SiteExtras } from '@/components/site/site-extras';
import { metadataOf } from '@/lib/site/seo';
import { siteLive } from '@/lib/site/settings';
import '../../site.css';
import '../../site-pages.css';

/** Every public page in components/site/pages.ts, and nothing else: other addresses are a 404. */
export const dynamicParams = false;
export const generateStaticParams = () => ALL_PAGES.map((p) => ({ page: p.slug }));

type Props = { params: Promise<{ page: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { page } = await params;
  return ALL_PAGES.some((p) => p.slug === page) ? metadataOf(`/${page}`) : {};
}

const MAIN = {
  about: AboutPage,
  discover: DiscoverPage,
  features: FeaturesPage,
  'why-sampconnect': WhyPage,
  help: HelpPage,
  faqs: FaqsPage,
  safety: SafetyPage,
};

async function content(page: string) {
  const Main = MAIN[page as keyof typeof MAIN];
  if (Main) return <Main />;
  const world = WORLDS.find((w) => w.key === page)?.key;
  if (world) return <WorldPage world={world} />;
  if (featurePage(page)) return <FeaturePage slug={page} games={HUB_GAMES.length} />;
  const { settings } = await siteLive();
  if (page === 'ecosystem') return <EcosystemPage addresses={settings.products} />;
  if (page === 'contact')
    return <ContactPage contact={settings.contact} support={settings.support} />;
  return notFound();
}

export default async function Page({ params }: Props) {
  const { page } = await params;
  return (
    <>
      {await content(page)}
      <SiteExtras path={`/${page}`} />
    </>
  );
}
