'use client';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { ArrowRight, Pause, Play } from 'lucide-react';
import { usePaused, useTurns } from './home-motion';
import { SiteLink } from './page-film';
import { WORLDS, WORLD_FEATURES, type World } from './world-features';

const SHOTS: Record<World, { photo: string; chips: readonly string[] }> = {
  work: {
    photo: 'highfive',
    chips: [msg('Chat and calls'), msg('Projects and tasks'), msg('Approvals')],
  },
  connect: {
    photo: 'skyline',
    chips: [msg('3D Avatar Studio'), msg('Games'), msg('Jobs')],
  },
  business: {
    photo: 'shopkeeper',
    chips: [msg('Broadcasts'), msg('Automation'), msg('Shop and bookings')],
  },
};

/** The first view: three words in three voices, and a door to each world. */
export function HomeHero() {
  const t = useT();
  const { ref, at, pick } = useTurns<HTMLUListElement>(WORLDS.length, 4200);
  return (
    <section className="hp-hero" aria-labelledby="hero-title">
      <h1 id="hero-title" className="hp-hero__h1">
        {WORLDS.map((w, i) => (
          <span
            key={w.key}
            className={`hp-f-${w.key}`}
            data-w={w.key}
            data-on={i === at || undefined}
          >
            {t(w.name)}.
          </span>
        ))}
      </h1>
      <div className="hp-hero__row">
        <p>
          {t(
            'One free app for your team, your friends and your customers. Everything they need is in the same place, and it all feels like a chat.',
          )}
        </p>
        <div>
          <SiteLink href="/signup" film={t('Join SampConnect')} className="hp-btn hp-btn--main">
            {t('Join SampConnect')} <ArrowRight className="size-5 rtl:rotate-180" aria-hidden />
          </SiteLink>
          <a href="#tour" className="hp-btn">
            {t('Try the tour')}
          </a>
        </div>
      </div>
      <ul ref={ref} className="hp-doors">
        {WORLDS.map((w, i) => {
          const s = SHOTS[w.key];
          return (
            <li
              key={w.key}
              data-w={w.key}
              data-on={i === at || undefined}
              onPointerEnter={(e) => (e.pointerType === 'mouse' ? pick(i) : undefined)}
              onFocus={() => pick(i)}
            >
              <SiteLink href={w.href} film={t(w.name)}>
                <picture aria-hidden>
                  <source
                    srcSet={`/site/photos/${s.photo}-s.avif?v=1 800w, /site/photos/${s.photo}.avif?v=1 1600w`}
                    sizes="(min-width: 768px) 55vw, 100vw"
                    type="image/avif"
                  />
                  <img
                    src={`/site/photos/${s.photo}-s.webp?v=1`}
                    srcSet={`/site/photos/${s.photo}-s.webp?v=1 800w, /site/photos/${s.photo}.webp?v=1 1600w`}
                    sizes="(min-width: 768px) 55vw, 100vw"
                    width={1600}
                    height={1067}
                    alt=""
                    fetchPriority={i === 0 ? 'high' : undefined}
                    decoding="async"
                    draggable={false}
                  />
                </picture>
                <span className="hp-doors__words">
                  <b className={`hp-f-${w.key}`}>{t(w.name)}</b>
                  <span>{t(w.line)}</span>
                  <span className="hp-doors__chips">
                    {s.chips.map((c) => (
                      <i key={c}>{t(c)}</i>
                    ))}
                  </span>
                </span>
                <span className="hp-doors__go" aria-hidden>
                  <ArrowRight className="rtl:rotate-180" />
                </span>
              </SiteLink>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Two lines of everything there is, each name in the letters of its world. */
export function Ribbon() {
  const t = useT();
  const { paused, setPaused } = usePaused();
  const rows = [0, 1].map((r) => WORLD_FEATURES.filter((_, i) => i % 2 === r));
  return (
    <section className="hp-ribbon" aria-label={t('What is inside')}>
      {rows.map((row, r) => (
        <div key={r} className="hp-ribbon__row" data-back={r === 1 || undefined}>
          {[0, 1].map((copy) => (
            <ul key={copy} aria-hidden={copy === 1 || undefined}>
              {row.map((f) => (
                <li key={f.id} data-w={f.world}>
                  <f.icon aria-hidden />
                  <span className={`hp-f-${f.world}`}>{t(f.name)}</span>
                </li>
              ))}
            </ul>
          ))}
        </div>
      ))}
      <button
        type="button"
        className="hp-ribbon__pause"
        aria-pressed={paused}
        onClick={() => setPaused(!paused)}
      >
        {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
        {t('Pause motion')}
      </button>
    </section>
  );
}
