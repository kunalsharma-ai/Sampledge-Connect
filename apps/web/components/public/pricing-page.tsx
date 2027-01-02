'use client';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { ArrowRight, Check, Plus, UserPlus } from 'lucide-react';
import { Closing } from '@/components/site/closing';
import { Live } from '@/components/site/home-motion';
import { SiteLink } from '@/components/site/page-film';
import '@/app/site.css';
import '@/app/site-pages.css';
import { PricingSection } from './pricing';
import { PublicFooter } from './public-footer';
import { PublicHeader } from './public-header';

const FAQ = [
  {
    q: msg('Do guests pay?'),
    a: msg(
      'No. You pay per member of your workspace. Guests you invite to chats and meetings are free.',
    ),
  },
  {
    q: msg('Is there a free trial?'),
    a: msg(
      'Plans with a trial show the number of days on the card. You can also create a workspace and try it first.',
    ),
  },
  {
    q: msg('Where is our data kept?'),
    a: msg(
      'On servers you control. Each organization’s data is kept in its own isolated space and is never shared with other organizations.',
    ),
  },
  {
    q: msg('Can we use our own brand?'),
    a: msg('Yes. Your name, logo and colours across the app, the sign-in page and guest emails.'),
  },
  {
    q: msg('Which devices does it work on?'),
    a: msg(
      'In the browser, as an installed desktop app, and in the phone app. Everything you do syncs across all of them.',
    ),
  },
  {
    q: msg('Which languages are available?'),
    a: msg('37 languages, including right-to-left languages. Each person picks their own.'),
  },
];

const Face = ({ who, i }: { who: string; i: number }) => (
  <img
    src={`/site/faces/${who}.webp`}
    width={224}
    height={224}
    alt=""
    decoding="async"
    style={{ '--i': i } as React.CSSProperties}
  />
);

/** How it is counted, as a picture: members have a seat, guests come and go and cost nothing. */
function Seats() {
  const t = useT();
  return (
    <Live
      className="pr-seats"
      role="img"
      aria-label={t('Five members in the plan, and three guests who are free')}
    >
      <div>
        <b>{t('Your team')}</b>
        <span>
          {['ananya', 'liam', 'meera', 'kofi', 'yuna'].map((w, i) => (
            <Face key={w} who={w} i={i} />
          ))}
        </span>
        <small>
          <Check aria-hidden /> {t('One price per member')}
        </small>
      </div>
      <div className="is-free">
        <b>{t('Your guests')}</b>
        <span>
          {['sofia', 'omar', 'zoe'].map((w, i) => (
            <Face key={w} who={w} i={i} />
          ))}
          <i>
            <UserPlus aria-hidden />
          </i>
        </span>
        <small>
          <Check aria-hidden /> {t('Free, however many come')}
        </small>
      </div>
    </Live>
  );
}

export function PricingPage() {
  const t = useT();
  return (
    <div className="sc-site relative min-h-dvh overflow-x-clip bg-bg">
      <PublicHeader />
      <main>
        <section className="sc-open" data-page="pricing">
          <span className="sc-open__bg" aria-hidden />
          <div className="sc-open__in">
            <div className="sc-open__words">
              <h1>{t('You pay for your team. Never for your guests.')}</h1>
              <p>
                {t(
                  'Companies get a workspace of their own, and pay for its members. Your personal account is free.',
                )}
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <a href="#pricing" className="nx-btn nx-btn--main">
                  {t('See the plans')}
                </a>
                <SiteLink href="/signup" film={t('Join SampConnect')} className="nx-btn">
                  {t('Create a free personal account')}{' '}
                  <ArrowRight className="size-5 rtl:rotate-180" aria-hidden />
                </SiteLink>
              </div>
            </div>
            <div className="sc-open__art">
              <Seats />
            </div>
          </div>
        </section>
        <div className="sc-day">
          <PricingSection />
        </div>
        <div className="pr-faq sc-day">
          <section className="sc-sec" aria-labelledby="faq-title">
            <h2 id="faq-title" className="sc-h2">
              {t('Good to know')}
            </h2>
            <div>
              {FAQ.map((f, i) => (
                <details key={f.q} name="pricing-faq" open={i === 0}>
                  <summary>
                    {t(f.q)} <Plus aria-hidden />
                  </summary>
                  <p>{t(f.a)}</p>
                </details>
              ))}
            </div>
          </section>
        </div>
        <Closing />
      </main>
      <PublicFooter />
    </div>
  );
}
