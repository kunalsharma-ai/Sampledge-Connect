'use client';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { ArrowRight } from 'lucide-react';
import { PublicFooter } from '@/components/public/public-footer';
import { PublicHeader } from '@/components/public/public-header';
import { Closing } from './closing';
import { SiteLink } from './page-film';
import { ALL_PAGES } from './pages';
import { openSupport } from './support-events';

/**
 * The frame of every page behind the home page: menu, an opening scene in the page's own colours
 * (`data-page` in app/site-pages.css), the page, where to go next, and the last scene.
 */
export function SitePageFrame({
  slug,
  title,
  lead,
  cta,
  ctaTo = '/signup',
  go = msg('Take a look'),
  art,
  next,
  children,
}: {
  slug: string;
  title: string;
  lead: string;
  /** The words on the sign-up button. Help pages have none: there, a person wants an answer first. */
  cta?: string;
  /** Where it leads: a personal account, or a workspace for a company. */
  ctaTo?: '/signup' | '/register';
  /** The words on the button to the page's own content. */
  go?: string;
  art?: React.ReactNode;
  next: string;
  children: React.ReactNode;
}) {
  const t = useT();
  const here = ALL_PAGES.find((p) => p.slug === slug)!;
  const then = ALL_PAGES.find((p) => p.slug === next)!;
  return (
    <div className="sc-site relative min-h-dvh overflow-x-clip bg-bg">
      <PublicHeader />
      <main>
        <section className="sc-open" data-page={slug}>
          <span className="sc-open__bg" aria-hidden />
          <div className="sc-open__in">
            <div className="sc-open__words">
              <nav aria-label={t('Breadcrumb')}>
                <ol className="sc-open__crumbs">
                  <li>
                    <SiteLink href="/">{t('Home')}</SiteLink>
                  </li>
                  <li aria-current="page">{t(here.name)}</li>
                </ol>
              </nav>
              <h1>{t(title)}</h1>
              <p>{t(lead)}</p>
              <div className="mt-8 flex flex-wrap gap-3">
                {cta ? (
                  <SiteLink
                    href={ctaTo}
                    film={t(ctaTo === '/signup' ? 'Join SampConnect' : 'Create your workspace')}
                    className="nx-btn nx-btn--main"
                  >
                    {t(cta)} <ArrowRight className="size-5 rtl:rotate-180" aria-hidden />
                  </SiteLink>
                ) : null}
                <a href="#story" className={cta ? 'nx-btn' : 'nx-btn nx-btn--main'}>
                  {t(go)}
                </a>
                {cta ? null : (
                  <button type="button" className="nx-btn" onClick={() => openSupport()}>
                    {t('Open support')}
                  </button>
                )}
              </div>
            </div>
            {art ? <div className="sc-open__art">{art}</div> : null}
          </div>
        </section>
        <div id="story" className="sc-day scroll-mt-16">
          {children}
        </div>
        <SiteLink
          href={`/${then.slug}`}
          film={t(then.name)}
          className="sc-next"
          data-page={then.slug}
        >
          <span className="sc-open__bg" aria-hidden />
          <span className="sc-next__in">
            <span>
              <small>{t('Up next')}</small>
              <b>{t(then.name)}</b>
              <span>{t(then.line)}</span>
            </span>
            <i>
              <ArrowRight aria-hidden />
            </i>
          </span>
        </SiteLink>
        <Closing />
      </main>
      <PublicFooter />
    </div>
  );
}
