import { PricingPage } from '@/components/public/pricing-page';
import { SiteExtras } from '@/components/site/site-extras';
import { pageMetadata } from '@/lib/site/seo';

export const generateMetadata = pageMetadata('/pricing');

export default function Page() {
  return (
    <>
      <PricingPage />
      <SiteExtras path="/pricing" />
    </>
  );
}
