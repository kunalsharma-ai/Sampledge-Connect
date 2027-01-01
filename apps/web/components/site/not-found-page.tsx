'use client';
import { useT } from '@sampledge/i18n/react';
import { PublicHeader } from '@/components/public/public-header';
import { PublicFooter } from '@/components/public/public-footer';
import { SiteLink } from './page-film';
import { Photo } from './phone';

/** An address that leads nowhere: say so, and show the way on. */
export function NotFoundPage() {
  const t = useT();
  return (
    <div className="sc-site relative min-h-dvh overflow-x-clip bg-bg">
      <PublicHeader solid />
      <main className="sc-open" data-page="features">
        <span className="sc-open__bg" aria-hidden />
        <div className="sc-open__in">
          <div className="sc-open__words">
            <h1>{t('This path ends here')}</h1>
            <p>
              {t(
                'There is no page at this address. It may have moved, or a letter in the link went missing.',
              )}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <SiteLink href="/" film={t('Home')} className="sc-cta sc-cta--main">
                {t('Back to the start')}
              </SiteLink>
              <SiteLink href="/help" film={t('Help Centre')} className="sc-cta">
                {t('Help Centre')}
              </SiteLink>
            </div>
          </div>
          <div className="sc-open__art">
            <Photo name="hikers" />
          </div>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
