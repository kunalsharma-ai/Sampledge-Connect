import { SiteExtras } from '@/components/site/site-extras';
import { pageMetadata } from '@/lib/site/seo';

export const generateMetadata = pageMetadata('/forgot-password');
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <SiteExtras path="/forgot-password" />
    </>
  );
}
