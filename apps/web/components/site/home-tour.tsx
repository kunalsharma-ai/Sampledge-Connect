'use client';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { ArrowRight, Headphones, Search } from 'lucide-react';
import { Live } from './home-motion';
import { SiteLink } from './page-film';
import { DeskShot, Screen } from './phone';
import { openSupport } from './support-events';
import {
  WORLDS,
  WORLD_FEATURES,
  WORLD_ICONS,
  featuresOf,
  type World,
  type WorldFeature,
} from './world-features';

const ASK: Record<World, string> = {
  work: msg('Show me {name} for my team'),
  connect: msg('I want to see {name}'),
  business: msg('What can {name} do for my business?'),
};

/**
 * The tour: the app's own look, where every conversation is about one feature. The answers are
 * written by us and always the same, and the page says so; "a real person" opens the support chat.
 */
export function HomeTour() {
  const t = useT();
  const [id, setId] = React.useState('avatar');
  const [q, setQ] = React.useState('');
  const chat = React.useRef<HTMLDivElement>(null);
  const f = WORLD_FEATURES.find((x) => x.id === id)!;
  const [world, setWorld] = React.useState<World>(f.world);
  const word = q.trim().toLowerCase();
  const list = word
    ? WORLD_FEATURES.filter((x) => `${t(x.name)} ${t(x.line)}`.toLowerCase().includes(word))
    : featuresOf(world);
  const mine = featuresOf(f.world);
  const from = mine.indexOf(f);
  const after = [1, 2, 3].map((n) => mine[(from + n) % mine.length]!);
  const open = (x: WorldFeature) => {
    setId(x.id);
    setWorld(x.world);
    // On a phone the conversation is below the list: bring it into view.
    if (window.matchMedia('(max-width: 899px)').matches)
      chat.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  return (
    <section id="tour" className="hp-tour" aria-labelledby="tour-title">
      <div className="hp-in">
        <div className="hp-tour__head">
          <h2 id="tour-title" className="hp-h2">
            {t('Everything is one chat away')}
          </h2>
          <p>
            {t(
              'Press any name, as you would in the app, and it tells you what it does. There are {count} of them.',
              { count: WORLD_FEATURES.length },
            )}
          </p>
        </div>
        <Live once className="hp-app" data-w={f.world}>
          <div className="hp-app__rail" role="group" aria-label={t('Work, Connect or Business')}>
            <img src="/icon.svg" alt="" width={44} height={44} className="hp-app__logo" />
            {WORLDS.map((w) => {
              const Icon = WORLD_ICONS[w.key];
              return (
                <button
                  key={w.key}
                  type="button"
                  data-w={w.key}
                  aria-pressed={!word && world === w.key}
                  onClick={() => {
                    setQ('');
                    setWorld(w.key);
                  }}
                >
                  <Icon aria-hidden />
                  <span>{t(w.name)}</span>
                </button>
              );
            })}
          </div>
          <div className="hp-app__list">
            <label className="hp-app__find">
              <Search aria-hidden />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t('Find a feature')}
                aria-label={t('Find a feature')}
              />
            </label>
            <ul>
              {list.map((x) => (
                <li key={x.id}>
                  <button
                    type="button"
                    data-w={x.world}
                    aria-current={x.id === id || undefined}
                    onClick={() => open(x)}
                  >
                    <i aria-hidden>
                      <x.icon />
                    </i>
                    <span>
                      <b>{t(x.name)}</b>
                      <small>{t(x.line)}</small>
                    </span>
                  </button>
                </li>
              ))}
              {list.length ? null : (
                <li className="hp-app__none">{t('Nothing with this name. Try another word.')}</li>
              )}
            </ul>
          </div>
          <div ref={chat} className="hp-app__chat">
            <div className="hp-app__bar" data-w={f.world}>
              <i aria-hidden>
                <f.icon />
              </i>
              <span>
                <b>{t(f.name)}</b>
                <small>{t('Guided tour, written by our team')}</small>
              </span>
              <button type="button" onClick={() => openSupport()}>
                <Headphones aria-hidden />
                <span>{t('Ask a real person')}</span>
              </button>
            </div>
            <div key={f.id} className="hp-talk" data-w={f.world} aria-live="polite">
              <p className="hp-talk__me">{t(ASK[f.world], { name: t(f.name) })}</p>
              {f.say.map((s, i) => (
                <div key={s} className="hp-talk__it" style={{ '--i': i } as React.CSSProperties}>
                  <i aria-hidden>
                    <b />
                    <b />
                    <b />
                  </i>
                  <p>{t(s)}</p>
                </div>
              ))}
              <div
                className="hp-talk__shot"
                data-kind={f.desk ? 'desk' : f.phone ? 'phone' : 'sign'}
              >
                {f.desk ? (
                  <DeskShot name={f.desk} />
                ) : f.phone ? (
                  <Screen screen={f.phone} />
                ) : (
                  <span className={`hp-f-${f.world}`}>
                    <f.icon aria-hidden />
                    {t(f.line)}
                  </span>
                )}
              </div>
              <div className="hp-talk__next">
                {after.map((x) => (
                  <button key={x.id} type="button" onClick={() => open(x)}>
                    {t(x.name)}
                  </button>
                ))}
                {f.href ? (
                  <SiteLink href={f.href} film={t(f.name)}>
                    {t('More about it')}
                    <ArrowRight className="rtl:rotate-180" aria-hidden />
                  </SiteLink>
                ) : null}
              </div>
            </div>
          </div>
        </Live>
      </div>
    </section>
  );
}
