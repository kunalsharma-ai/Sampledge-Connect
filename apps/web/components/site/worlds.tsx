'use client';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { Check, Gamepad2, Globe2, MessageCircle, NotebookPen, Users } from 'lucide-react';
import { Phone, Screen } from './phone';
import { SCREENS, type ScreenKey } from './screens';

interface World {
  id: string;
  icon: typeof Users;
  name: string;
  title: string;
  body: string;
  points: readonly string[];
  screens: readonly ScreenKey[];
}

/** Everything named here is in the app today; docs/public-site.md says where to check it. */
export const WORLDS: readonly World[] = [
  {
    id: 'communication',
    icon: MessageCircle,
    name: msg('Communication'),
    title: msg('Say it, show it, or just call'),
    body: msg(
      'Private chats, groups and channels, with voice and video calls one press away. Messages wait on your device when the network drops and go out when it returns.',
    ),
    points: [
      msg('Voice and video calls with screen sharing'),
      msg('Voice notes, files, polls and reactions'),
      msg('Ticks that show sent, delivered and read'),
      msg('3D avatar and backgrounds for video'),
    ],
    screens: ['chat', 'call', 'messages'],
  },
  {
    id: 'networking',
    icon: Users,
    name: msg('Networking'),
    title: msg('Meet people you would have missed'),
    body: msg(
      'Search by name, skill, company or city. Follow, connect, and share posts and stories with exactly the people you choose.',
    ),
    points: [
      msg('Profiles for work and for life'),
      msg('Posts, stories, reels and articles'),
      msg('Communities and channels'),
      msg('Block and report on every profile'),
    ],
    screens: ['people', 'feed', 'group'],
  },
  {
    id: 'gaming',
    icon: Gamepad2,
    name: msg('Gaming'),
    title: msg('Your move'),
    body: msg(
      'Board games, races, puzzles and quizzes, made for SampConnect. Play alone, against the computer, or with friends in a room.',
    ),
    points: [
      msg('3D chess, racing and runner games'),
      msg('Brain Arena for memory, logic and speed'),
      msg('Daily challenges and leaderboards'),
      msg('Invite a friend from any chat'),
    ],
    screens: ['games', 'chess', 'neon', 'race'],
  },
  {
    id: 'notebook',
    icon: NotebookPen,
    name: msg('Digital notebook'),
    title: msg('Think on paper that keeps up'),
    body: msg(
      'Coloured notebooks with sections and pages. Write, tick off, highlight, record a voice note, and share a page when it is ready.',
    ),
    points: [
      msg('Headings, checklists, tables and highlights'),
      msg('Voice notes that are written down for you'),
      msg('Private until you share it'),
      msg('Found again with one search'),
    ],
    screens: ['note', 'notebooks', 'mynotes'],
  },
  {
    id: 'learning',
    icon: Globe2,
    name: msg('Learning'),
    title: msg('Stay curious'),
    body: msg(
      'Turn the Earth, fly past the planets, learn your first words of a language, or read one of thousands of free books.',
    ),
    points: [
      msg('World Explorer and Solar Explorer'),
      msg('Free E-Book Library'),
      msg('Language Universe (in beta)'),
      msg('Learning subjects with quizzes'),
    ],
    screens: ['globe', 'ebooks', 'languages', 'solar'],
  },
];

/** Five worlds, one phone: choose a world, then a screen. */
export function Worlds() {
  const t = useT();
  const [at, setAt] = React.useState(0);
  const [shown, setShown] = React.useState(0);
  const tabs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const w = WORLDS[at]!;
  const open = (i: number, focus?: boolean) => {
    const n = (i + WORLDS.length) % WORLDS.length;
    setAt(n);
    setShown(0);
    if (focus) tabs.current[n]?.focus();
    tabs.current[n]?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  };
  return (
    <section id="features" aria-labelledby="worlds-title" className="sc-sec scroll-mt-16">
      <div className="mx-auto max-w-3xl text-center">
        <h2 id="worlds-title" className="sc-h2">
          {t('Learn, explore, play and connect')}
        </h2>
        <p className="sc-lead mx-auto mt-5">
          {t(
            'Five worlds share one app. Step into one and look around: these are its real screens.',
          )}
        </p>
      </div>
      <div role="tablist" aria-label={t('Worlds')} className="sc-worlds__tabs">
        {WORLDS.map((x, i) => (
          <button
            key={x.id}
            ref={(el) => {
              tabs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`world-tab-${x.id}`}
            aria-selected={i === at}
            aria-controls="world-panel"
            tabIndex={i === at ? 0 : -1}
            onClick={() => open(i)}
            onKeyDown={(e) => {
              const rtl = document.documentElement.dir === 'rtl' ? -1 : 1;
              const to = {
                ArrowRight: at + rtl,
                ArrowLeft: at - rtl,
                Home: 0,
                End: WORLDS.length - 1,
              }[e.key];
              if (to === undefined) return;
              e.preventDefault();
              open(to, true);
            }}
          >
            <x.icon aria-hidden /> {t(x.name)}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id="world-panel"
        aria-labelledby={`world-tab-${w.id}`}
        className="sc-world"
        data-world={w.id}
      >
        <span key={`${w.id}-art`} className="sc-world__art" aria-hidden />
        <div key={w.id} className="sc-world__words">
          <h3>{t(w.title)}</h3>
          <p>{t(w.body)}</p>
          <ul>
            {w.points.map((p) => (
              <li key={p}>
                <Check aria-hidden /> {t(p)}
              </li>
            ))}
          </ul>
        </div>
        <div key={`${w.id}-phone`} className="sc-world__phone">
          <Phone screens={w.screens} active={shown} />
        </div>
        <div className="sc-world__shots" role="group" aria-label={t('Screens')}>
          {w.screens.map((s, i) => (
            <button
              key={s}
              type="button"
              aria-pressed={i === shown}
              aria-label={t(SCREENS[s])}
              onClick={() => setShown(i)}
            >
              <Screen screen={s} decorative />
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
