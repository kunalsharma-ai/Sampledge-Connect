'use client';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { SiteLink } from './page-film';
import { Phone, Photo } from './phone';
import type { PhotoKey, ScreenKey } from './screens';

/* Moments, not quotes: nobody in a photo is given a name or a sentence. */
const STORIES: readonly {
  when: string;
  title: string;
  body: string;
  photo: PhotoKey;
  screen: ScreenKey;
  href: string;
  more: string;
}[] = [
  {
    when: msg('Friday evening'),
    title: msg('The old group is back together'),
    body: msg(
      'Somebody finds the class photo and opens a group. By ten o’clock it is a video call, and nobody wants to hang up first.',
    ),
    photo: 'dusk',
    screen: 'group',
    href: '/communication',
    more: msg('Chats and calls'),
  },
  {
    when: msg('Sunday, above the clouds'),
    title: msg('A view worth sharing'),
    body: msg(
      'One photo, posted from the top. The people who follow you see it before you are down again.',
    ),
    photo: 'hikers',
    screen: 'feed',
    href: '/networking',
    more: msg('Posts and stories'),
  },
  {
    when: msg('Tuesday, 16:00'),
    title: msg('The study group that stayed'),
    body: msg(
      'First the exam, then a language, then a trip. They still meet, on the same notebook page.',
    ),
    photo: 'students',
    screen: 'courses',
    href: '/learning',
    more: msg('Learning Hub'),
  },
  {
    when: msg('Monday morning'),
    title: msg('The interview that felt like a talk'),
    body: msg(
      'The pay was on the page, the application took a few minutes, and the invitation came into the chat.',
    ),
    photo: 'interview',
    screen: 'job-open',
    href: '/jobs',
    more: msg('Jobs'),
  },
  {
    when: msg('Any night, after eleven'),
    title: msg('One more round. Really the last.'),
    body: msg(
      'Three cities, one chess board, and a streak that nobody wants to be the one to break.',
    ),
    photo: 'campfire',
    screen: 'chess-invite',
    href: '/gaming',
    more: msg('Games and rewards'),
  },
  {
    when: msg('A long summer'),
    title: msg('Strangers in June, friends in August'),
    body: msg(
      'They liked the same thing and joined the same community. The rest happened by itself.',
    ),
    photo: 'beach',
    screen: 'communities',
    href: '/communities',
    more: msg('Communities'),
  },
];

/** Connect, told by six moments. The row moves by hand, by wheel, by key and by the two buttons. */
export function Stories() {
  const t = useT();
  const row = React.useRef<HTMLUListElement>(null);
  const [edge, setEdge] = React.useState<'start' | 'end' | ''>('start');
  const look = () => {
    const r = row.current!;
    const x = Math.abs(r.scrollLeft);
    setEdge(x < 8 ? 'start' : x > r.scrollWidth - r.clientWidth - 8 ? 'end' : '');
  };
  const go = (by: number) => {
    const r = row.current!;
    const rtl = getComputedStyle(r).direction === 'rtl' ? -1 : 1;
    const one = (r.children[1] as HTMLElement).offsetLeft - (r.children[0] as HTMLElement).offsetLeft; // prettier-ignore
    r.scrollBy({ left: by * rtl * Math.abs(one), behavior: 'smooth' });
  };
  return (
    <section id="connect" className="st" data-w="connect" aria-labelledby="stories-title">
      <div className="hp-in st__head">
        <div>
          <h2 id="stories-title" className="hp-h2 hp-f-connect">
            {t('Connect is made of moments')}
          </h2>
          <p>
            {t(
              'Not followers. People. Here is what an ordinary week can look like when everybody is one press away.',
            )}
          </p>
        </div>
        <div className="st__go">
          <button
            type="button"
            aria-label={t('Earlier moments')}
            disabled={edge === 'start'}
            onClick={() => go(-1)}
          >
            <ArrowLeft className="rtl:rotate-180" aria-hidden />
          </button>
          <button
            type="button"
            aria-label={t('More moments')}
            disabled={edge === 'end'}
            onClick={() => go(1)}
          >
            <ArrowRight className="rtl:rotate-180" aria-hidden />
          </button>
        </div>
      </div>
      <ul ref={row} className="st__row" onScroll={look} tabIndex={0} aria-label={t('Moments')}>
        {STORIES.map((s) => (
          <li key={s.title}>
            <Photo name={s.photo} />
            <div className="st__words">
              <time>{t(s.when)}</time>
              <h3 className="hp-f-connect">{t(s.title)}</h3>
              <p>{t(s.body)}</p>
              <SiteLink href={s.href} film={t(s.more)}>
                {t(s.more)} <ArrowRight className="rtl:rotate-180" aria-hidden />
              </SiteLink>
            </div>
            <Phone screens={[s.screen]} />
          </li>
        ))}
      </ul>
      <div className="hp-in st__all">
        <SiteLink href="/connect" film={t('Connect')} className="nx-btn">
          {t('Discover Connections')} <ArrowRight className="size-5 rtl:rotate-180" aria-hidden />
        </SiteLink>
      </div>
    </section>
  );
}
