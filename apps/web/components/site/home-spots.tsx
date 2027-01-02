'use client';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { Live } from './home-motion';
import { SiteLink } from './page-film';
import { DeskShot, Photo, Screen } from './phone';
import type { PhotoKey } from './screens';
import { WORLDS, type World } from './world-features';

export const PARADE = 'aarav ananya captain vikram neko meera nova liam sofia shadow kai yuna seraph amara kofi layla blaze omar grace raj pixel zoe nisha fae'.split(' '); // prettier-ignore

/** People made in the Avatar Studio, walking by. */
export function Parade() {
  return (
    <Live className="hp-parade" aria-hidden>
      {[0, 1].map((c) => (
        <div key={c}>
          {PARADE.map((w) => (
            <img
              key={w}
              src={`/avatar3d/thumbs/person-${w}.webp`}
              width={180}
              height={260}
              alt=""
              loading="lazy"
              decoding="async"
              draggable={false}
            />
          ))}
        </div>
      ))}
    </Live>
  );
}

function More({ href, film, children }: { href: string; film: string; children: string }) {
  return (
    <SiteLink href={href} film={film} className="hp-btn">
      {children} <ArrowRight className="size-5 rtl:rotate-180" aria-hidden />
    </SiteLink>
  );
}

/** Five things people open the app for, each in its own colours and letters. */
export function Spots({ games }: { games: number }) {
  const t = useT();
  return (
    <section className="hp-spots" aria-label={t('Worth a closer look')}>
      <div className="hp-in">
        <article data-s="avatar">
          <div>
            <h2 className="hp-h2">{t('Become anyone in 3D Avatar Studio')}</h2>
            <p>
              {t(
                'Pick a person, then change everything: face, hair, sari or cape. Dance, take a picture, or join a video call as your other self.',
              )}
            </p>
            <More href="/avatar-studio" film={t('3D Avatar Studio')}>
              {t('Open the studio')}
            </More>
          </div>
          <Parade />
        </article>
        <article data-s="games">
          <div>
            <h2 className="hp-h2">{t('{count} games. One more round?', { count: games })}</h2>
            <p>{t('3D chess, night races, quizzes and word games, alone or with friends.')}</p>
            <More href="/gaming" film={t('Gaming')}>
              {t('See the games')}
            </More>
          </div>
          <div className="hp-spots__phones">
            {(['neon', 'chess', 'race'] as const).map((s) => (
              <span key={s}>
                <Screen screen={s} />
              </span>
            ))}
          </div>
        </article>
        <article data-s="jobs">
          <div>
            <h2 className="hp-h2">{t('The next job may be in your pocket')}</h2>
            <p>
              {t(
                'See pay and place at a glance, apply in the app and talk to the person who hires.',
              )}
            </p>
            <More href="/jobs" film={t('Jobs')}>
              {t('How Jobs works')}
            </More>
          </div>
          <div className="hp-spots__desk">
            <DeskShot name="jobs" />
          </div>
        </article>
        <article data-s="notes">
          <div>
            <h2 className="hp-h2">{t('Write it down, read it slowly')}</h2>
            <p>{t('Notebooks like on paper, and a free library on the shelf next to them.')}</p>
            <More href="/digital-notebook" film={t('Digital Notebook')}>
              {t('Open a notebook')}
            </More>
          </div>
          <div className="hp-spots__desk">
            <DeskShot name="note" />
          </div>
        </article>
        <article data-s="learn">
          <div>
            <h2 className="hp-h2">{t('Fly to Saturn before breakfast')}</h2>
            <p>{t('Planets, oceans, countries and four languages, to touch and turn.')}</p>
            <More href="/learning" film={t('Learning')}>
              {t('Start exploring')}
            </More>
          </div>
          <div className="hp-spots__desk">
            <DeskShot name="solar" />
          </div>
        </article>
      </div>
    </section>
  );
}

const FOR: readonly { w: World; photo: PhotoKey; title: string; does: readonly string[] }[] = [
  {
    w: 'work',
    photo: 'developer',
    title: msg('You work in a team'),
    does: [
      msg('Chat and call without leaving the page'),
      msg('Know who is there and what is due'),
      msg('Get a decision before lunch'),
    ],
  },
  {
    w: 'connect',
    photo: 'laugh',
    title: msg('You want good company'),
    does: [
      msg('Find people who like what you like'),
      msg('Play, learn and share your day'),
      msg('Decide for yourself who sees what'),
    ],
  },
  {
    w: 'business',
    photo: 'counter',
    title: msg('You run a business'),
    does: [
      msg('Reach all your customers with one message'),
      msg('Take orders and bookings while you sleep'),
      msg('Answer as a team, from one inbox'),
    ],
  },
];

/** Who it is for: three people, three days, one app. */
export function WhoFor() {
  const t = useT();
  return (
    <section className="hp-who" aria-labelledby="who-title">
      <div className="hp-in">
        <h2 id="who-title" className="hp-h2">
          {t('Made for the whole you')}
        </h2>
        <ul>
          {FOR.map((f) => (
            <li key={f.w} data-w={f.w}>
              <Photo name={f.photo} />
              <h3 className={`hp-f-${f.w}`}>{t(f.title)}</h3>
              <ul>
                {f.does.map((d) => (
                  <li key={d}>
                    <Check aria-hidden />
                    {t(d)}
                  </li>
                ))}
              </ul>
              <SiteLink href={WORLDS.find((w) => w.key === f.w)!.href} film={t(f.title)}>
                {t('See {name}', { name: t(WORLDS.find((w) => w.key === f.w)!.name) })}
                <ArrowRight className="size-5 rtl:rotate-180" aria-hidden />
              </SiteLink>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
