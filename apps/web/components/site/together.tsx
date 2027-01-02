'use client';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import {
  BookOpen,
  Gamepad2,
  Globe2,
  ListChecks,
  MessageCircle,
  NotebookPen,
  Users,
  Video,
} from 'lucide-react';
import { useInView } from 'motion/react';
import { cn } from '@sampledge/ui';
import { AnimatedLogo } from '@/components/brand';

/* Apart: where each window lies (% of the square) and how it leans. Together: a ring. */
const THINGS = [
  { icon: MessageCircle, label: msg('Chat'), c: '#08734b', at: [-36, -36, -5] },
  { icon: Video, label: msg('Calls'), c: '#05724a', at: [2, -39, 4] },
  { icon: Users, label: msg('Network'), c: '#9e4717', at: [38, -30, -3] },
  { icon: Gamepad2, label: msg('Games'), c: '#97400d', at: [-39, 1, 5] },
  { icon: NotebookPen, label: msg('Notebook'), c: '#036c45', at: [39, 6, 6] },
  { icon: BookOpen, label: msg('E-books'), c: '#8e3700', at: [-33, 38, -4] },
  { icon: Globe2, label: msg('Learning'), c: '#017149', at: [4, 36, 3] },
  { icon: ListChecks, label: msg('Tasks'), c: '#001e14', at: [38, 40, -6] },
] as const;

const ROWS = [
  {
    title: msg('One account'),
    body: msg('You sign in once. Your name, photo and privacy choices are the same everywhere.'),
  },
  {
    title: msg('One inbox and one bell'),
    body: msg(
      'A message, a missed call, a chess move and a friend request all arrive in the same place.',
    ),
  },
  {
    title: msg('Things lead to each other'),
    body: msg(
      'Invite a friend to a game from your chat. Take notes during a call. Share what you read.',
    ),
  },
  {
    title: msg('Every screen you own'),
    body: msg('Start on the computer and carry on with your phone. It is the same account.'),
  },
];

/** "Why SampConnect is different": eight separate apps become one, as often as you like. */
export function Together() {
  const t = useT();
  const ref = React.useRef<HTMLDivElement>(null);
  const near = useInView(ref, { once: true, amount: 0.6 });
  const [picked, setPicked] = React.useState<boolean | null>(null);
  const [auto, setAuto] = React.useState(false);
  React.useEffect(() => {
    if (!near) return;
    const id = window.setTimeout(() => setAuto(true), 900);
    return () => window.clearTimeout(id);
  }, [near]);
  const one = picked ?? auto;
  return (
    <section aria-labelledby="why-title" className="sc-sec">
      <div className="grid items-center gap-12 lg:grid-cols-2 lg:gap-20">
        <div>
          <h2 id="why-title" className="sc-h2">
            {t('Connect beyond communication')}
          </h2>
          <p className="sc-lead mt-5">
            {t(
              'Most days are spread over many apps: one to talk, one to meet people, one to write, one to play. SampConnect keeps them together, so they can help each other.',
            )}
          </p>
          <dl className="mt-9 grid gap-x-8 gap-y-7 sm:grid-cols-2">
            {ROWS.map((r) => (
              <div key={r.title} className="border-t-2 border-accent pt-4">
                <dt className="sc-h4">{t(r.title)}</dt>
                <dd className="mt-1.5 text-label font-normal text-text-muted">{t(r.body)}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div>
          <div
            ref={ref}
            className="sc-together"
            data-one={one || undefined}
            role="img"
            aria-label={
              one
                ? t('Chat, calls, people, games, notes, books, learning and tasks around one logo')
                : t('Eight separate apps, each with its own sign-in')
            }
          >
            <div className="sc-together__hub">
              {one ? <AnimatedLogo mode="intro" tile={false} className="size-full" /> : null}
            </div>
            {THINGS.map((x, i) => {
              const a = (i / THINGS.length) * Math.PI * 2 - Math.PI / 2;
              return (
                <div
                  key={x.label}
                  className="sc-together__app"
                  style={
                    {
                      '--ax': x.at[0],
                      '--ay': x.at[1],
                      '--ar': `${x.at[2]}deg`,
                      '--bx': (Math.cos(a) * 38).toFixed(2),
                      '--by': (Math.sin(a) * 38).toFixed(2),
                      '--c': x.c,
                      transitionDelay: `${i * 45}ms`,
                    } as React.CSSProperties
                  }
                >
                  <span className="sc-together__icon">
                    <x.icon aria-hidden />
                  </span>
                  <b>{t(x.label)}</b>
                  <small>{t('Sign in')}</small>
                </div>
              );
            })}
          </div>
          <div
            className="mx-auto mt-6 flex w-fit rounded-full border border-border bg-surface p-1"
            role="group"
            aria-label={t('Compare')}
          >
            {[false, true].map((v) => (
              <button
                key={String(v)}
                type="button"
                aria-pressed={one === v}
                onClick={() => setPicked(v)}
                className={cn(
                  'min-h-11 rounded-full px-5 text-label transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  one === v ? 'bg-accent text-accent-fg' : 'text-text-muted hover:text-text',
                )}
              >
                {v ? t('With SampConnect') : t('Separate apps')}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
