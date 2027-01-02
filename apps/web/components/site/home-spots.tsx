'use client';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { Live } from './home-motion';
import { SiteLink } from './page-film';
import { Phone, Photo, Screen, Window } from './phone';
import type { PhotoKey } from './screens';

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

function Words({
  title,
  body,
  href,
  film,
  more,
}: {
  title: string;
  body: string;
  href: string;
  film: string;
  more: string;
}) {
  return (
    <div className="sw__words">
      <h2 className="hp-h2">{title}</h2>
      <p>{body}</p>
      <SiteLink href={href} film={film} className="nx-btn">
        {more} <ArrowRight className="size-5 rtl:rotate-180" aria-hidden />
      </SiteLink>
    </div>
  );
}

/** Five parts people open the app for. Each is a place of its own, as wide as the window. */
export function Showcase({ games }: { games: number }) {
  const t = useT();
  return (
    <>
      <section className="sw" data-s="avatar" aria-label={t('3D Avatar Studio')}>
        <div className="hp-in">
          <Words
            title={t('Become anyone in 3D Avatar Studio')}
            body={t(
              'Pick a person, then change everything: face, hair, sari or cape. Dance, take a picture, or join a video call as your other self.',
            )}
            href="/avatar-studio"
            film={t('3D Avatar Studio')}
            more={t('Open the studio')}
          />
        </div>
        <Parade />
      </section>
      <section className="sw" data-s="jobs" aria-label={t('Jobs')}>
        <div className="hp-in">
          <Photo name="f-job" />
          <Words
            title={t('The next job may be in your pocket')}
            body={t(
              'See pay and place at a glance, apply in the app without sending a CV around, and talk to the person who hires. Hiring yourself? Post a job in seven short steps.',
            )}
            href="/jobs"
            film={t('Jobs')}
            more={t('Discover Career Opportunities')}
          />
          <Phone screens={['job-list']} />
        </div>
      </section>
      <section className="sw" data-s="games" aria-label={t('Games and rewards')}>
        <div className="hp-in">
          <Words
            title={t('{count} games. One more round?', { count: games })}
            body={t(
              '3D chess, night races, quizzes and word games, alone or with friends. Streaks, badges and SampCoins remember that you were there.',
            )}
            href="/gaming"
            film={t('Gaming')}
            more={t('See the games')}
          />
          <div className="sw__phones">
            {(['neon', 'chess', 'race', 'streaks'] as const).map((s) => (
              <span key={s}>
                <Screen screen={s} />
              </span>
            ))}
          </div>
        </div>
      </section>
      <section className="sw" data-s="learn" aria-label={t('Learning Hub')}>
        <div className="hp-in">
          <Window name="solar" title={t('Solar Explorer')} />
          <Words
            title={t('Fly to Saturn before breakfast')}
            body={t(
              'Turn the planets, dive into the ocean, spin the globe, read a free book or start a language.',
            )}
            href="/learning"
            film={t('Learning Hub')}
            more={t('Start exploring')}
          />
        </div>
      </section>
      <section className="sw" data-s="notes" aria-label={t('Notes and goals')}>
        <div className="hp-in">
          <Words
            title={t('Write it down. Then do it.')}
            body={t(
              'Notebooks like on paper, lists that get shorter, and a private place for habits and goals.',
            )}
            href="/digital-notebook"
            film={t('Digital Notebook')}
            more={t('Open a notebook')}
          />
          <Window name="note" title={t('Notebook')} />
          <Phone screens={['journey']} />
        </div>
      </section>
    </>
  );
}

const FOR: readonly {
  name: string;
  title: string;
  photo: PhotoKey;
  does: readonly string[];
  cta: string;
  href: string;
}[] = [
  {
    name: msg('For you'),
    title: msg('You want good company'),
    photo: 'laugh',
    does: [
      msg('Find people who like what you like'),
      msg('Play, learn and share your day'),
      msg('Decide for yourself who sees what'),
    ],
    cta: msg('Discover Connections'),
    href: '/connect',
  },
  {
    name: msg('Professionals'),
    title: msg('You work with others'),
    photo: 'lounge',
    does: [
      msg('Chat and call without leaving the page'),
      msg('Know who is there and what is due'),
      msg('Get a decision before lunch'),
    ],
    cta: msg('Explore Work'),
    href: '/work',
  },
  {
    name: msg('Businesses'),
    title: msg('You have customers'),
    photo: 'counter',
    does: [
      msg('Reach everyone who said yes with one message'),
      msg('Take orders and bookings while you sleep'),
      msg('Answer as a team, from one inbox'),
    ],
    cta: msg('Grow Your Business'),
    href: '/business',
  },
  {
    name: msg('Creators'),
    title: msg('You make things'),
    photo: 'f-creator',
    does: [
      msg('Post photos, videos, polls and stories'),
      msg('Go live and talk with who is watching'),
      msg('See which post people liked'),
    ],
    cta: msg('Start creating'),
    href: '/networking',
  },
  {
    name: msg('Students and job seekers'),
    title: msg('You are on your way'),
    photo: 'students',
    does: [
      msg('Learn a language, a country or a planet'),
      msg('Keep your notes with what you read'),
      msg('Find a first job and the person behind it'),
    ],
    cta: msg('Discover Career Opportunities'),
    href: '/jobs',
  },
];

/** Who it is for: five kinds of days. One at a time, so that each has room. */
export function WhoFor() {
  const t = useT();
  const [at, setAt] = React.useState(0);
  const f = FOR[at]!;
  return (
    <section className="wf" aria-labelledby="who-title">
      <div className="hp-in">
        <h2 id="who-title" className="hp-h2">
          {t('Made for the whole you')}
        </h2>
        <div className="wf__in">
          <ul className="wf__names">
            {FOR.map((x, i) => (
              <li key={x.name}>
                <button type="button" aria-pressed={i === at} onClick={() => setAt(i)}>
                  {t(x.name)}
                </button>
              </li>
            ))}
          </ul>
          <div key={f.name} className="wf__one" aria-live="polite">
            <Photo name={f.photo} />
            <div>
              <h3>{t(f.title)}</h3>
              <ul>
                {f.does.map((d) => (
                  <li key={d}>
                    <Check aria-hidden /> {t(d)}
                  </li>
                ))}
              </ul>
              <SiteLink href={f.href} film={t(f.name)} className="nx-btn nx-btn--main">
                {t(f.cta)} <ArrowRight className="size-5 rtl:rotate-180" aria-hidden />
              </SiteLink>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
