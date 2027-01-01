'use client';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { ArrowRight } from 'lucide-react';
import { PublicFooter } from '@/components/public/public-footer';
import { PublicHeader } from '@/components/public/public-header';
import { Closing } from './closing';
import { SiteLink } from './page-film';
import { ALL_PAGES } from './pages';

/**
 * The frame of every page behind the home page: menu, an opening scene in the page's own colours
 * (`data-page` in app/site-pages.css), the page, where to go next, and the last scene.
 */
export function SitePageFrame({
  slug,
  title,
  lead,
  cta,
  art,
  next,
  children,
}: {
  slug: string;
  title: string;
  lead: string;
  /** The words on the sign-up button. */
  cta: string;
  art?: React.ReactNode;
  next: string;
  children: React.ReactNode;
}) {
  const t = useT();
  const here = ALL_PAGES.find((p) => p.slug === slug)!;
  const then = ALL_PAGES.find((p) => p.slug === next)!;
  return (
    <div className="sc-site relative min-h-dvh overflow-x-clip bg-bg">
      <PublicHeader solid />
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
                <SiteLink
                  href="/signup"
                  film={t('Join SampConnect')}
                  className="sc-cta sc-cta--main"
                >
                  {t(cta)} <ArrowRight className="size-5 rtl:rotate-180" aria-hidden />
                </SiteLink>
                <a href="#story" className="sc-cta">
                  {t('Take a look')}
                </a>
              </div>
            </div>
            {art ? <div className="sc-open__art">{art}</div> : null}
          </div>
        </section>
        <div id="story" className="scroll-mt-16">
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
