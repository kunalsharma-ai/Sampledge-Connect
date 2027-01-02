'use client';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { ArrowRight } from 'lucide-react';
import { useTurns } from './home-motion';
import { WorldTiles } from './home-tiles';
import { SiteLink } from './page-film';
import { Laptop, Phone } from './phone';
import type { DeskKey, ScreenKey } from './screens';
import { WORLDS, type World } from './world-features';

interface Shot {
  title: string;
  body: string;
  desk: DeskKey;
  phone: ScreenKey;
}
export const PILLARS: Record<World, { title: string; lead: string; shots: readonly Shot[] }> = {
  work: {
    title: msg('The workday, without the ten open tabs'),
    lead: msg(
      'Talk, plan, decide and write it down in one app. Every screen here is the real thing, on a computer and on a phone.',
    ),
    shots: [
      { title: msg('Messages'), body: msg('Chats, groups and channels, newest first.'), desk: 'chat', phone: 'chat' }, // prettier-ignore
      { title: msg('Team status'), body: msg('Who is there right now.'), desk: 'status', phone: 'status' }, // prettier-ignore
      { title: msg('Calendar'), body: msg('Meetings, free times and booking links.'), desk: 'calendar', phone: 'calendar' }, // prettier-ignore
      { title: msg('Approvals'), body: msg('Say yes from wherever you are.'), desk: 'approvals', phone: 'approvals' }, // prettier-ignore
      { title: msg('Work Analytics'), body: msg('The month on one board.'), desk: 'analytics', phone: 'analytics' }, // prettier-ignore
    ],
  },
  connect: {
    title: msg('Your people, your fun, your stage'),
    lead: msg(
      'Meet someone new, beat an old friend at chess, learn a language or find your next job. This side belongs to you.',
    ),
    shots: [
      { title: msg('Feed'), body: msg('Moments of the people you like.'), desk: 'feed', phone: 'feed' }, // prettier-ignore
      { title: msg('LIVE NOW'), body: msg('Say hi while they are here.'), desk: 'live', phone: 'live' }, // prettier-ignore
      { title: msg('3D Avatar Studio'), body: msg('You, in any look you like.'), desk: 'avatar', phone: 'avatar-studio' }, // prettier-ignore
      { title: msg('Jobs'), body: msg('Find work or find people.'), desk: 'jobs', phone: 'jobs' }, // prettier-ignore
      { title: msg('Rankings'), body: msg('Who leads this week?'), desk: 'rankings', phone: 'rankings' }, // prettier-ignore
    ],
  },
  business: {
    title: msg('Customers write. You sell.'),
    lead: msg(
      'Send broadcasts, let automation follow up, open a shop, take bookings and answer everyone from one inbox.',
    ),
    shots: [
      { title: msg('Broadcasts'), body: msg('Sent, read, clicked: live.'), desk: 'broadcasts', phone: 'broadcasts' }, // prettier-ignore
      { title: msg('Automation'), body: msg('When this happens, do that.'), desk: 'automation', phone: 'automation' }, // prettier-ignore
      { title: msg('Campaigns'), body: msg('One goal, one clear result.'), desk: 'campaigns', phone: 'campaigns' }, // prettier-ignore
      { title: msg('Customers and deals'), body: msg('From the first hello to won.'), desk: 'pipeline', phone: 'pipeline' }, // prettier-ignore
      { title: msg('Shop and orders'), body: msg('From the shelf to the door.'), desk: 'orders', phone: 'shop' }, // prettier-ignore
      { title: msg('Bookings'), body: msg('The week fills itself.'), desk: 'bookings', phone: 'bookings' }, // prettier-ignore
    ],
  },
};

/** One world: its words, its real screens one after the other, and six small moving features. */
export function Pillar({ world, page }: { world: World; page?: boolean }) {
  const t = useT();
  const p = PILLARS[world];
  const w = WORLDS.find((x) => x.key === world)!;
  const { ref, at, pick, going } = useTurns<HTMLDivElement>(p.shots.length, 4600);
  const id = React.useId();
  const desks = React.useMemo(() => p.shots.map((s) => s.desk), [p]);
  const phones = React.useMemo(() => p.shots.map((s) => s.phone), [p]);
  return (
    <section id={world} className="hp-pillar sc-wall" data-w={world} aria-labelledby={`${id}-t`}>
      <div className="hp-in">
        <div className="hp-pillar__head">
          {page ? null : <p className={`hp-pillar__word hp-f-${world}`}>{t(w.name)}</p>}
          <div>
            <h2 id={`${id}-t`} className={`hp-h2 hp-f-${world}`}>
              {t(p.title)}
            </h2>
            <p>{t(p.lead)}</p>
            {page ? null : (
              <SiteLink href={w.href} film={t(w.name)} className="nx-btn nx-btn--main">
                {t('All of {name}', { name: t(w.name) })}
                <ArrowRight className="size-5 rtl:rotate-180" aria-hidden />
              </SiteLink>
            )}
          </div>
        </div>
        <div ref={ref} className="hp-show" data-going={going || undefined}>
          <ul className="hp-show__tabs">
            {p.shots.map((s, i) => (
              <li key={s.title}>
                <button type="button" aria-pressed={i === at} onClick={() => pick(i)}>
                  <b>{t(s.title)}</b>
                  <small>{t(s.body)}</small>
                  <i aria-hidden />
                </button>
              </li>
            ))}
          </ul>
          <div className="hp-show__set">
            <Laptop screens={desks} active={at} />
            <Phone screens={phones} active={at} />
          </div>
        </div>
        <WorldTiles world={world} />
      </div>
    </section>
  );
}
