'use client';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  ChartColumn,
  Gamepad2,
  type LucideIcon,
  Megaphone,
  MessageCircle,
  Newspaper,
  Rocket,
  Shirt,
  Target,
  Users,
  Video,
} from 'lucide-react';
import { useTurns } from './home-motion';
import { SiteLink } from './page-film';
import { Window } from './phone';
import type { DeskKey } from './screens';
import type { World } from './world-features';

interface Planet {
  w: World;
  icon: LucideIcon;
  name: string;
  title: string;
  body: string;
  desk: DeskKey;
  href: string;
}
/** Twelve real dashboards. The first four circle close to the logo, the others further out. */
export const PLANETS: readonly Planet[] = [
  { w: 'work', icon: ChartColumn, name: msg('Work'), title: msg('The month on one board'), body: msg('Messages, calls, meetings, files and tasks of a team, in numbers you can read.'), desk: 'analytics', href: '/work' }, // prettier-ignore
  { w: 'work', icon: MessageCircle, name: msg('Chat'), title: msg('Every conversation, newest first'), body: msg('Friends, colleagues, groups and channels share one inbox.'), desk: 'chat', href: '/communication' }, // prettier-ignore
  { w: 'work', icon: Video, name: msg('Meetings'), title: msg('See everybody at the same size'), body: msg('Video calls with screen sharing, raised hands and notes.'), desk: 'call', href: '/communication' }, // prettier-ignore
  { w: 'work', icon: BookOpen, name: msg('Notes'), title: msg('The thought, before it is gone'), body: msg('Pages with lists, tables and highlights, for yourself or to share.'), desk: 'note', href: '/digital-notebook' }, // prettier-ignore
  { w: 'connect', icon: Newspaper, name: msg('Social'), title: msg('What your people are up to'), body: msg('A feed of photos, videos, polls and stories from those you follow.'), desk: 'feed', href: '/networking' }, // prettier-ignore
  { w: 'business', icon: Megaphone, name: msg('Broadcasts'), title: msg('One message, every customer'), body: msg('Write it once, send it to those who said yes, and watch the answers.'), desk: 'broadcasts', href: '/broadcasting' }, // prettier-ignore
  { w: 'connect', icon: Briefcase, name: msg('Jobs'), title: msg('Pay and place, at a glance'), body: msg('Search, save and apply, or post a job of your own.'), desk: 'jobs', href: '/jobs' }, // prettier-ignore
  { w: 'connect', icon: Shirt, name: msg('Avatar'), title: msg('You, in any look'), body: msg('A 3D you that dances, sits in calls and answers with stickers.'), desk: 'avatar', href: '/avatar-studio' }, // prettier-ignore
  { w: 'business', icon: Target, name: msg('Campaigns'), title: msg('One goal, one clear result'), body: msg('Messages, links and workflows under one name, on one calendar.'), desk: 'campaigns', href: '/automation' }, // prettier-ignore
  { w: 'connect', icon: Rocket, name: msg('Learning'), title: msg('Out past Saturn'), body: msg('Planets, oceans, countries and languages to touch and turn.'), desk: 'solar', href: '/learning' }, // prettier-ignore
  { w: 'connect', icon: Gamepad2, name: msg('Games'), title: msg('One more round'), body: msg('Play alone or with friends, keep your streak and climb the table.'), desk: 'games', href: '/gaming' }, // prettier-ignore
  { w: 'connect', icon: Users, name: msg('Communities'), title: msg('People who like what you like'), body: msg('Join a group around one interest, or start your own.'), desk: 'communities', href: '/communities' }, // prettier-ignore
];
const INNER = 4;
/** Angle on its circle, in degrees: both circles are evenly filled and start apart. */
const angle = (i: number) => (i < INNER ? i * 90 - 45 : (i - INNER) * 45 - 90);

/** One connected world: the logo in the middle, twelve parts around it, and the screen of one. */
export function Universe() {
  const t = useT();
  const { ref, at, pick, going } = useTurns<HTMLDivElement>(PLANETS.length, 4200);
  const p = PLANETS[at]!;
  return (
    <section id="universe" className="uv sc-wall" aria-labelledby="universe-title">
      <div className="hp-in">
        <div className="uv__head">
          <h2 id="universe-title" className="hp-h2">
            {t('The SampConnect universe')}
          </h2>
          <p>{t('Twelve parts, one account. Press one and look at the real screen.')}</p>
        </div>
        <div ref={ref} className="uv__in" data-going={going || undefined}>
          <div className="uv__sky">
            <span className="uv__ring is-in" aria-hidden />
            <span className="uv__ring is-out" aria-hidden />
            <span className="uv__sun" aria-hidden>
              <img src="/icon.svg" alt="" width={96} height={96} loading="lazy" />
            </span>
            <ul>
              {PLANETS.map((x, i) => (
                <li
                  key={x.name}
                  data-w={x.w}
                  data-in={i < INNER || undefined}
                  style={{ '--a': `${angle(i)}deg` } as React.CSSProperties}
                >
                  <button type="button" aria-pressed={i === at} onClick={() => pick(i)}>
                    <i aria-hidden>
                      <x.icon />
                    </i>
                    <span>{t(x.name)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="uv__show" data-w={p.w}>
            <Window name={p.desk} title={t(p.name)} />
            <div key={p.name} className="uv__words">
              <h3>{t(p.title)}</h3>
              <p>{t(p.body)}</p>
              <SiteLink href={p.href} film={t(p.name)} className="nx-btn">
                {t('More about it')} <ArrowRight className="size-5 rtl:rotate-180" aria-hidden />
              </SiteLink>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
