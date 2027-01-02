'use client';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import {
  BookOpen,
  Check,
  Clock,
  Flag,
  HelpCircle,
  Languages,
  Landmark,
  Leaf,
  Megaphone,
  MessageCircle,
  Music,
  Rocket,
  Telescope,
  UserPlus,
  Waves,
} from 'lucide-react';
import { useLoopStep } from '@/components/public/motion-bits';
import { Screen } from './phone';

/* The opening scene of each page. Pictures come from the app: the people are avatars made in its
   3D Avatar Studio, the books stand in its library. Nothing here is a control. */

const PEOPLE = 'ananya kofi layla liam meera omar sofia vikram yuna zoe'.split(' ');

function Face({ who, style }: { who: string; style?: React.CSSProperties }) {
  return (
    <img
      src={`/site/faces/${who}.webp`}
      width={224}
      height={224}
      alt=""
      decoding="async"
      draggable={false}
      className="sc-who"
      style={style}
    />
  );
}

/* A voice note that plays, and the talk it starts. */
const BARS = Array.from(
  { length: 46 },
  (_, i) =>
  Math.round(18 + 46 * Math.abs(Math.sin(i * 0.9) * Math.cos(i * 0.31)) + 26 * Math.sin((i / 45) * Math.PI)), // prettier-ignore
);
function Voices() {
  const t = useT();
  const wave = React.useRef<HTMLDivElement>(null);
  /** The sound rises under the pointer. */
  const move = (x: number | null) => {
    const el = wave.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    [...el.children].forEach((bar, i) => {
      const far = x === null ? 1 : Math.abs((x - r.left) / r.width - i / BARS.length) * 5;
      (bar as HTMLElement).style.setProperty('--near', String(1 + Math.max(0, 1 - far) * 0.7));
    });
  };
  return (
    <div className="sc-voices" role="img" aria-label={t('A voice note and the answers to it')}>
      <div className="sc-voices__say">
        <Face who="meera" />
        <div
          ref={wave}
          className="sc-voices__wave"
          onPointerMove={(e) => move(e.clientX)}
          onPointerLeave={() => move(null)}
        >
          {BARS.map((h, i) => (
            <i key={i} style={{ height: `${h}%`, animationDelay: `${(i % 9) * -0.17}s` }} />
          ))}
        </div>
      </div>
      <div className="sc-voices__say is-back">
        <p>{t('I can hear the sea!')}</p>
        <Face who="liam" />
      </div>
      <div className="sc-voices__say">
        <Face who="yuna" />
        <p>{t('Call us, we all want to see it')}</p>
      </div>
    </div>
  );
}

/* Ten people and the lines between them. */
const SPOTS = [
  [14, 20],
  [41, 11],
  [70, 17],
  [90, 40],
  [60, 42],
  [30, 42],
  [10, 62],
  [41, 72],
  [68, 76],
  [88, 84],
] as const;
const LINES = [[0, 1], [1, 2], [2, 3], [1, 4], [2, 4], [3, 4], [0, 5], [1, 5], [4, 5], [5, 6], [5, 7], [4, 7], [4, 8], [7, 8], [3, 9], [8, 9], [6, 7]] as const; // prettier-ignore
function Net() {
  const t = useT();
  return (
    <div className="sc-net" role="img" aria-label={t('Ten people, linked to each other')}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        {LINES.map(([a, b], i) => (
          <React.Fragment key={i}>
            <path
              pathLength={1}
              d={`M${SPOTS[a]} L${SPOTS[b]}`}
              style={{ animationDelay: `${0.3 + i * 0.07}s` }}
            />
            {i % 3 === 0 ? (
              <path
                pathLength={1}
                className="is-news"
                d={`M${SPOTS[a]} L${SPOTS[b]}`}
                style={{ animationDelay: `${i * 0.4}s` }}
              />
            ) : null}
          </React.Fragment>
        ))}
      </svg>
      {PEOPLE.map((who, i) => (
        <span key={who} style={{ left: `${SPOTS[i]![0]}%`, top: `${SPOTS[i]![1]}%` }}>
          <Face who={who} style={{ animationDelay: `${i * 0.08}s` }} />
        </span>
      ))}
    </div>
  );
}

/* The same ten people, in a different circle for every interest. */
const CIRCLES = [
  { name: msg('Early Morning Runners'), who: [0, 2, 3, 6, 9] },
  { name: msg('Chess After Work'), who: [1, 3, 5, 7] },
  { name: msg('Learn Hindi Together'), who: [0, 4, 5, 8, 9] },
  { name: msg('Book Table'), who: [2, 4, 6, 7, 8] },
];
function Circles() {
  const t = useT();
  const { ref, step } = useLoopStep(CIRCLES.length, 2600, 0);
  const c = CIRCLES[step]!;
  return (
    <div
      ref={ref}
      className="sc-circle"
      role="img"
      aria-label={t('The same people meet in different communities')}
    >
      <p key={c.name}>{t(c.name)}</p>
      {PEOPLE.map((who, i) => {
        const a = (i / PEOPLE.length) * Math.PI * 2 - Math.PI / 2;
        return (
          <span
            key={who}
            data-in={c.who.includes(i) || undefined}
            style={{
              left: `${(50 + Math.cos(a) * 41).toFixed(2)}%`,
              top: `${(50 + Math.sin(a) * 41).toFixed(2)}%`,
            }}
          >
            <Face who={who} />
          </span>
        );
      })}
    </div>
  );
}

function Arcade() {
  return (
    <div className="sc-arcade">
      <span className="sc-arcade__floor" aria-hidden />
      {(['chess', 'neon', 'race'] as const).map((s) => (
        <div key={s} className="sc-phone">
          <div className="sc-phone__glass">
            <Screen screen={s} eager />
          </div>
        </div>
      ))}
    </div>
  );
}

const TODO = [msg('Book the boat'), msg('Ask Omar about Sunday'), msg('Pack the blue tent')];
function Paper() {
  const t = useT();
  return (
    <div className="sc-paper" role="img" aria-label={t('A notebook page that fills itself')}>
      <b>{t('The island weekend')}</b>
      {TODO.map((x, i) => (
        <span key={x} style={{ '--i': i } as React.CSSProperties}>
          <i>
            <Check aria-hidden />
          </i>
          <em>{t(x)}</em>
        </span>
      ))}
      <p>
        <mark>{t('Leave early, the light is best at seven.')}</mark>
      </p>
    </div>
  );
}

const BOOKS = [
  ['godan', 'gita', 'karmabhumi', 'rangbhumi', 'ashtavakra'],
  ['manas', 'nirmala', 'mahabharat', 'sevasadan', 'chanakya'],
];
function Shelf() {
  const t = useT();
  return (
    <div className="sc-shelf" role="img" aria-label={t('Two shelves with ten free books')}>
      {BOOKS.map((row, r) => (
        <div key={r}>
          {row.map((b, i) => (
            <img
              key={b}
              src={`/site/books/${b}.webp`}
              width={286}
              height={430}
              alt=""
              decoding="async"
              style={{ animationDelay: `${(r * 5 + i) * 0.07}s` }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

const ORBITS = [
  [Rocket, Waves, Landmark, Leaf],
  [Languages, Telescope, Music, Flag, BookOpen],
];
function Orbit() {
  const t = useT();
  return (
    <div className="sc-earth" role="img" aria-label={t('The Earth with subjects around it')}>
      <img src="/site/globe.webp" width={720} height={720} alt="" decoding="async" />
      {ORBITS.map((icons, o) => (
        <div key={o} className="sc-earth__ring" data-o={o}>
          {icons.map((Icon, i) => (
            <span key={i} style={{ rotate: `${(i / icons.length) * 360}deg` }}>
              <i style={{ rotate: `${(-i / icons.length) * 360}deg` }}>
                <Icon aria-hidden />
              </i>
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

/* One stage, and everybody you could be. */
const ROLES = ['ananya', 'captain', 'vikram', 'neko', 'sofia', 'seraph'];
function Stage() {
  const t = useT();
  const { ref, step } = useLoopStep(ROLES.length, 2200, 0);
  return (
    <div
      ref={ref}
      className="sc-stage"
      role="img"
      aria-label={t('One person in six looks, from a sari to a pair of wings')}
    >
      {ROLES.map((w, i) => (
        <img
          key={w}
          src={`/avatar3d/thumbs/person-${w}.webp`}
          width={180}
          height={260}
          alt=""
          decoding="async"
          data-on={i === step || undefined}
        />
      ))}
      <span>
        {ROLES.map((w, i) => (
          <i key={w} data-on={i === step || undefined}>
            <img
              src={`/avatar3d/thumbs/person-${w}.webp`}
              width={180}
              height={260}
              alt=""
              decoding="async"
            />
          </i>
        ))}
      </span>
    </div>
  );
}

/* A job and its person find each other. */
function Match() {
  const t = useT();
  return (
    <div className="sc-match" role="img" aria-label={t('A job, and the person who fits it')}>
      <div>
        <b>{t('Brand designer')}</b>
        <small>{t('Mumbai, hybrid, full-time')}</small>
        <span>
          <i>{t('Branding')}</i>
          <i>{t('Layout')}</i>
        </span>
      </div>
      <div>
        <Face who="yuna" />
        <span>
          <i>{t('Branding')}</i>
          <i>{t('Layout')}</i>
          <i>{t('Korean')}</i>
        </span>
      </div>
      <p>
        <Check aria-hidden /> {t('You both said “Branding”')}
      </p>
    </div>
  );
}

/* One message leaves, and face after face answers. */
const HEAR = ['sofia', 'kofi', 'meera', 'omar', 'yuna', 'liam', 'zoe', 'vikram'];
function Reach() {
  const t = useT();
  return (
    <div className="sc-wave" role="img" aria-label={t('One message that reaches eight people')}>
      {[0, 1, 2].map((i) => (
        <b key={i} style={{ '--i': i } as React.CSSProperties} />
      ))}
      <i>
        <Megaphone />
      </i>
      {HEAR.map((w, i) => (
        <span key={w} style={{ '--i': i, '--a': `${i * 45 - 90}deg` } as React.CSSProperties}>
          <Face who={w} />
          <em>
            <Check />
          </em>
        </span>
      ))}
    </div>
  );
}

/* A workflow that runs: the light goes from block to block. */
function Blocks() {
  const t = useT();
  return (
    <div className="sc-blocks" role="img" aria-label={t('A workflow: welcome, wait, ask')}>
      {(
        [
          [UserPlus, msg('New customer'), msg('It starts here')],
          [MessageCircle, msg('Say hello'), msg('With their first name')],
          [Clock, msg('Wait 2 days'), msg('Nobody likes to be rushed')],
          [HelpCircle, msg('Did they answer?'), msg('Yes or no')],
        ] as const
      ).map(([Icon, title, line], i) => (
        <div key={title} style={{ '--i': i } as React.CSSProperties}>
          <i>
            <Icon />
          </i>
          <p>
            <b>{t(title)}</b>
            <small>{t(line)}</small>
          </p>
        </div>
      ))}
      <section>
        <p>{t('Yes: thank them')}</p>
        <p>{t('No: tell the team')}</p>
      </section>
    </div>
  );
}

export const OPENINGS: Record<string, React.ComponentType> = {
  communication: Voices,
  networking: Net,
  communities: Circles,
  gaming: Arcade,
  'digital-notebook': Paper,
  'e-books': Shelf,
  learning: Orbit,
  'avatar-studio': Stage,
  jobs: Match,
  broadcasting: Reach,
  automation: Blocks,
};
