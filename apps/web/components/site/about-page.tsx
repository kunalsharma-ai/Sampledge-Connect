'use client';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import { ArrowRight } from 'lucide-react';
import { SiteLink } from './page-film';
import { Photo } from './phone';
import type { PhotoKey } from './screens';
import { SitePageFrame } from './site-page';
import { WORLDS, type World } from './world-features';

const FACE: Record<World, { photo: PhotoKey; body: string }> = {
  work: {
    photo: 'devs',
    body: msg('For the hours with colleagues: talk, plan, decide, and find it again tomorrow.'),
  },
  connect: {
    photo: 'dusk',
    body: msg('For the hours that are yours: friends, games, learning, and maybe a new job.'),
  },
  business: {
    photo: 'counter',
    body: msg('For the people who sell something: reach customers, answer them, look after them.'),
  },
};

/* What we hold on to. Each is visible in the product today. */
const BELIEFS = [
  {
    title: msg('People first, screens second'),
    body: msg('An app is good when you put it away with a smile. You set quiet hours and limits.'),
  },
  {
    title: msg('Honest to the last tick'),
    body: msg('“Delivered” means delivered. We also write down what we don’t promise.'),
  },
  {
    title: msg('Your language is the right one'),
    body: msg('37 languages to choose from, also those that are read from right to left.'),
  },
  {
    title: msg('One account, two sides'),
    body: msg('What belongs to your company stays there. What is private stays with you.'),
  },
  {
    title: msg('A person on the other end'),
    body: msg('Questions to our support are answered by people, not by a robot with a name.'),
  },
  {
    title: msg('The same everywhere'),
    body: msg('Start on the computer and go on with the phone. Everything comes along.'),
  },
];

export function AboutPage() {
  const t = useT();
  return (
    <SitePageFrame
      slug="about"
      title={msg('We like it when people get together')}
      lead={msg(
        'SampConnect is made by Sampledge. It started with a simple wish: one place where work gets done, friends stay close and a business finds its customers.',
      )}
      cta={msg('Join SampConnect')}
      go={msg('Read on')}
      art={<Photo name="beach" className="hp-world__photo" />}
      next="why-sampconnect"
    >
      <section className="sc-sec" aria-labelledby="sides-title">
        <h2 id="sides-title" className="sc-h2 max-w-[16ch]">
          {t('One app with three good sides')}
        </h2>
        <ul className="ab-sides">
          {WORLDS.map((w) => (
            <li key={w.key} data-w={w.key}>
              <Photo name={FACE[w.key].photo} />
              <h3 className={`hp-f-${w.key}`}>{t(w.name)}</h3>
              <p>{t(FACE[w.key].body)}</p>
              <SiteLink href={w.href} film={t(w.name)}>
                {t('All of {name}', { name: t(w.name) })}{' '}
                <ArrowRight className="rtl:rotate-180" aria-hidden />
              </SiteLink>
            </li>
          ))}
        </ul>
      </section>
      <div className="sc-tint sc-wall sc-day" data-page="about">
        <section className="sc-sec" aria-labelledby="believe-title">
          <h2 id="believe-title" className="sc-h2">
            {t('What we hold on to')}
          </h2>
          <dl className="sc-more">
            {BELIEFS.map((b) => (
              <div key={b.title}>
                <dt className="sc-h4">{t(b.title)}</dt>
                <dd>{t(b.body)}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-10 flex flex-wrap gap-3">
            <SiteLink href="/ecosystem" film={t('Our ecosystem')} className="nx-btn">
              {t('See our other products')}
            </SiteLink>
            <SiteLink href="/contact" film={t('Contact us')} className="nx-btn">
              {t('Write to our team')}
            </SiteLink>
          </div>
        </section>
      </div>
    </SitePageFrame>
  );
}
