'use client';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import {
  Bell,
  CalendarCheck,
  Check,
  Clock,
  Flame,
  Gift,
  MessageCircle,
  UserPlus,
} from 'lucide-react';
import { Live } from './home-motion';
import type { World } from './world-features';

/* Small moving pictures of single features. Drawn with CSS, not controls: each stands still when
   it is off the screen, when motion is paused and with reduced motion. */

const Face = ({ who }: { who: string }) => (
  <img
    src={`/site/faces/${who}.webp`}
    width={224}
    height={224}
    alt=""
    loading="lazy"
    decoding="async"
  />
);
const at = (i: number) => ({ '--i': i }) as React.CSSProperties;

function Kanban() {
  const t = useT();
  return (
    <div className="ht-board">
      {[msg('To do'), msg('Doing'), msg('Done')].map((c, i) => (
        <div key={c}>
          <small>{t(c)}</small>
          {/* The first row is the lane of the card that moves: nothing else stands in it. */}
          <span>{i === 0 ? <i className="is-moving" /> : null}</span>
          <i />
          {i === 1 ? <i /> : null}
        </div>
      ))}
    </div>
  );
}
function Call() {
  return (
    <div className="ht-call">
      {['ananya', 'liam', 'meera', 'kofi'].map((w, i) => (
        <span key={w} style={at(i)}>
          <Face who={w} />
        </span>
      ))}
    </div>
  );
}
function Week() {
  return (
    <div className="ht-week">
      {Array.from({ length: 20 }, (_, i) => (
        <i
          key={i}
          data-on={[1, 3, 7, 8, 12, 14, 15, 18].includes(i) || undefined}
          style={at(i % 7)}
        />
      ))}
    </div>
  );
}
function Stamp() {
  const t = useT();
  return (
    <div className="ht-stamp">
      <p>
        <b>{t('New camera')}</b>
        <small>{t('Liam asks')}</small>
      </p>
      <em>
        <Check aria-hidden /> {t('Approved')}
      </em>
    </div>
  );
}
const HELLO = [
  ['en', 'Good morning'],
  ['hi', 'सुप्रभात'],
  ['es', 'Buenos días'],
  ['ja', 'おはよう'],
] as const;
function Translate() {
  return (
    <div className="ht-flip">
      {HELLO.map(([lang, w], i) => (
        <p key={lang} lang={lang} style={at(i)}>
          {w}
        </p>
      ))}
    </div>
  );
}
function Transcript() {
  return (
    <div className="ht-script">
      {['ananya', 'liam', 'meera'].map((w, i) => (
        <p key={w} style={at(i)}>
          <Face who={w} />
          <i />
        </p>
      ))}
    </div>
  );
}

function Rings() {
  return (
    <div className="ht-rings">
      {['yuna', 'kofi', 'sofia', 'zoe', 'omar'].map((w, i) => (
        <span key={w} style={at(i)}>
          <Face who={w} />
        </span>
      ))}
    </div>
  );
}
function Streak() {
  return (
    <div className="ht-streak">
      <Flame aria-hidden />
      <span>
        {Array.from({ length: 7 }, (_, i) => (
          <i key={i} style={at(i)} />
        ))}
      </span>
    </div>
  );
}
const LOOKS = ['ananya', 'captain', 'zoe', 'neko'];
function Looks() {
  return (
    <div className="ht-looks">
      {LOOKS.map((w, i) => (
        <img
          key={w}
          src={`/avatar3d/thumbs/person-${w}.webp`}
          width={180}
          height={260}
          alt=""
          loading="lazy"
          decoding="async"
          style={at(i)}
        />
      ))}
    </div>
  );
}
function Podium() {
  return (
    <div className="ht-podium">
      {['sofia', 'ananya', 'zoe'].map((w, i) => (
        <span key={w} style={at(i)}>
          <Face who={w} />
          <i>{[2, 1, 3][i]}</i>
        </span>
      ))}
    </div>
  );
}
function Pulse() {
  return (
    <div className="ht-pulse">
      <i />
      <i />
      <Face who="layla" />
    </div>
  );
}
function Words() {
  const t = useT();
  return (
    <div className="ht-cards">
      {[
        ['🪔', msg('Happy Diwali')],
        ['🎂', msg('Happy birthday')],
        ['🌙', msg('Eid Mubarak')],
      ].map(([e, w], i) => (
        <p key={w} style={at(i)}>
          <span aria-hidden>{e}</span>
          {t(w!)}
        </p>
      ))}
    </div>
  );
}

function Sent() {
  const t = useT();
  return (
    <div className="ht-sent">
      {(
        [
          [msg('Sent'), '100%'],
          [msg('Read'), '76%'],
          [msg('Clicked'), '34%'],
        ] as const
      ).map(([l, w], i) => (
        <p key={l} style={{ ...at(i), '--w': w } as React.CSSProperties}>
          <small>{t(l)}</small>
          <i />
        </p>
      ))}
    </div>
  );
}
function Flow() {
  const t = useT();
  return (
    <ol className="ht-flow">
      {(
        [
          [UserPlus, msg('New customer')],
          [Clock, msg('Wait 2 days')],
          [MessageCircle, msg('Say hello')],
        ] as const
      ).map(([Icon, l], i) => (
        <li key={l} style={at(i)}>
          <Icon aria-hidden /> {t(l)}
        </li>
      ))}
    </ol>
  );
}
function Bot() {
  const t = useT();
  return (
    <div className="ht-bot">
      <p>{t('Hi! What can I do for you?')}</p>
      <span>
        <i>{t('Opening times')}</i>
        <i>{t('Book a visit')}</i>
      </span>
      <p className="is-me">{t('Book a visit')}</p>
    </div>
  );
}
function Steps() {
  const t = useT();
  return (
    <ol className="ht-steps">
      {[msg('New'), msg('Packed'), msg('On the way'), msg('Arrived')].map((l, i) => (
        <li key={l} style={at(i)}>
          <i>
            <Check aria-hidden />
          </i>
          <small>{t(l)}</small>
        </li>
      ))}
    </ol>
  );
}
function Slots() {
  return (
    <div className="ht-slots">
      {['10:00', '11:30', '13:00', '14:30', '16:00', '17:30'].map((x, i) => (
        <span key={x} data-on={[1, 2, 4].includes(i) || undefined} style={at(i)}>
          {x}
        </span>
      ))}
      <CalendarCheck aria-hidden />
    </div>
  );
}
function Points() {
  return (
    <div className="ht-points">
      <Gift aria-hidden />
      <span>
        {Array.from({ length: 10 }, (_, i) => (
          <i key={i} style={at(i)} />
        ))}
      </span>
      <Bell aria-hidden />
    </div>
  );
}

const TILES: Record<World, readonly { art: React.ComponentType; title: string; body: string }[]> = {
  work: [
    { art: Kanban, title: msg('Boards that move'), body: msg('Everyone sees what is next and what is done.') }, // prettier-ignore
    { art: Call, title: msg('Calls with every face'), body: msg('With screen sharing, hand raising and notes.') }, // prettier-ignore
    { art: Week, title: msg('A week you can read'), body: msg('Free times, invitations and booking links.') }, // prettier-ignore
    { art: Stamp, title: msg('Decisions in order'), body: msg('The right people say yes, one after the other.') }, // prettier-ignore
    { art: Translate, title: msg('Every language at work'), body: msg('Read any message in your own.') }, // prettier-ignore
    { art: Transcript, title: msg('Who said what'), body: msg('Recordings with a written record of every voice.') }, // prettier-ignore
  ],
  connect: [
    { art: Rings, title: msg('Stories'), body: msg('A day in pictures, gone tomorrow.') },
    { art: Streak, title: msg('Streaks'), body: msg('Seven days in a row feel good.') },
    { art: Looks, title: msg('Every version of you'), body: msg('Sari, hoodie, cape or wings.') },
    { art: Podium, title: msg('Rankings'), body: msg('Your place among friends this week.') },
    { art: Pulse, title: msg('LIVE NOW'), body: msg('See who is up for a chat this minute.') },
    { art: Words, title: msg('Greeting cards'), body: msg('For festivals, birthdays and big days.') }, // prettier-ignore
  ],
  business: [
    { art: Sent, title: msg('Broadcasts, live'), body: msg('See who got it, read it and pressed.') }, // prettier-ignore
    { art: Flow, title: msg('Automation'), body: msg('Draw it once, and it works every day.') },
    { art: Bot, title: msg('Chatbot'), body: msg('Your answers, and your people behind it.') },
    { art: Steps, title: msg('Orders'), body: msg('Customers follow every step.') },
    { art: Slots, title: msg('Bookings'), body: msg('Free times sell themselves.') },
    { art: Points, title: msg('Loyalty'), body: msg('Ten points, one reward, many returns.') },
  ],
};

export function WorldTiles({ world }: { world: World }) {
  const t = useT();
  return (
    <ul className="hp-tiles">
      {TILES[world].map(({ art: Art, title, body }) => (
        <Live as="li" key={title}>
          <div className="hp-tiles__art" aria-hidden>
            <Art />
          </div>
          <h3 className={`hp-f-${world}`}>{t(title)}</h3>
          <p>{t(body)}</p>
        </Live>
      ))}
    </ul>
  );
}
