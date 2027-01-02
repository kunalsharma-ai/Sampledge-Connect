'use client';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { ArrowRight } from 'lucide-react';
import { MotionStage } from './home-motion';
import { Pillar } from './home-pillar';
import { SiteLink } from './page-film';
import { WORLD_PAGES } from './pages';
import { DeskShot, Photo } from './phone';
import type { PhotoKey } from './screens';
import { SitePageFrame } from './site-page';
import { featuresOf, type World } from './world-features';
import '@/app/home.css';

const LOOK: Record<World, { photo: PhotoKey; cta: string; all: string; note?: string }> = {
  work: {
    photo: 'crew',
    cta: msg('Bring your team'),
    all: msg('Everything for work'),
  },
  connect: {
    photo: 'feast',
    cta: msg('Join for free'),
    all: msg('Everything to enjoy'),
  },
  business: {
    photo: 'shopkeeper',
    cta: msg('Create your workspace'),
    all: msg('Everything for your business'),
    note: msg(
      'Business is part of a company workspace: its owner decides who works with it. Email, SMS and WhatsApp messages go out through accounts of your own that you connect once.',
    ),
  },
};

/** The page of one world: its real screens, then every feature with what it does. */
export function WorldPage({ world }: { world: World }) {
  const t = useT();
  const p = WORLD_PAGES.find((x) => x.slug === world)!;
  const look = LOOK[world];
  const list = featuresOf(world);
  return (
    <MotionStage className="hp">
      <SitePageFrame
        slug={world}
        title={p.h1}
        lead={p.lead}
        cta={look.cta}
        ctaTo={world === 'connect' ? '/signup' : '/register'}
        art={<Photo name={look.photo} className="hp-world__photo" />}
        next={p.next}
      >
        <Pillar world={world} page />
        <section className="hp-all" data-w={world} aria-labelledby="all-title">
          <div className="hp-in">
            <h2 id="all-title" className={`hp-h2 hp-f-${world}`}>
              {t(look.all)}
            </h2>
            {look.note ? <p className="hp-all__note">{t(look.note)}</p> : null}
            {[list.filter((f) => f.desk), list.filter((f) => !f.desk)].map((part, i) => (
              <ul key={i}>
                {part.map((f) => (
                  <li key={f.id} id={f.id} data-shot={f.desk ? '' : undefined}>
                    <div className="hp-all__head">
                      <i aria-hidden>
                        <f.icon />
                      </i>
                      <h3 className={`hp-f-${world}`}>{t(f.name)}</h3>
                    </div>
                    <p>
                      {t(f.say[0])} {t(f.say[1])}
                    </p>
                    {f.href && f.href !== `/${world}` ? (
                      <SiteLink href={f.href} film={t(f.name)}>
                        {t('More about it')} <ArrowRight className="rtl:rotate-180" aria-hidden />
                      </SiteLink>
                    ) : null}
                    {f.desk ? (
                      <div className="hp-all__shot">
                        <DeskShot name={f.desk} />
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            ))}
            <p className="hp-all__note">
              {t(
                'The screens show Riverside Studio, a company we made up to have something to show.',
              )}
            </p>
          </div>
        </section>
      </SitePageFrame>
    </MotionStage>
  );
}
