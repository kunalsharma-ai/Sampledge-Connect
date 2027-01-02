'use client';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import {
  ArrowRight,
  ChartColumn,
  Check,
  Inbox,
  type LucideIcon,
  Megaphone,
  Target,
  Workflow,
} from 'lucide-react';
import { useTurns } from './home-motion';
import { WorldTiles } from './home-tiles';
import { SiteLink } from './page-film';
import { Window } from './phone';
import type { DeskKey } from './screens';

const STEPS: readonly {
  icon: LucideIcon;
  name: string;
  title: string;
  facts: readonly string[];
  desk: DeskKey;
  href: string;
}[] = [
  {
    icon: Target,
    name: msg('Plan'),
    title: msg('Put the campaign on the calendar'),
    facts: [
      msg('One goal, dates, an owner and a budget'),
      msg('Tracked links and QR codes'),
      msg('Compare two campaigns side by side'),
    ],
    desk: 'campaign-calendar',
    href: '/automation',
  },
  {
    icon: Megaphone,
    name: msg('Broadcast'),
    title: msg('Send it to everyone who said yes'),
    facts: [
      msg('SampConnect, and your own email, SMS and WhatsApp accounts'),
      msg('Now, or at the hour you choose'),
      msg('One press to stop, for every customer'),
    ],
    desk: 'broadcasts',
    href: '/broadcasting',
  },
  {
    icon: Workflow,
    name: msg('Automate'),
    title: msg('Let the follow-up happen by itself'),
    facts: [
      msg('When this happens, do that: built from blocks'),
      msg('Waits, questions and a yes or a no'),
      msg('Test it with one contact before it goes live'),
    ],
    desk: 'automation-flow',
    href: '/automation',
  },
  {
    icon: Inbox,
    name: msg('Answer'),
    title: msg('Every reply lands in one inbox'),
    facts: [
      msg('The whole team answers from the same place'),
      msg('The customer and their orders beside the chat'),
      msg('A chatbot with your words, until a person takes over'),
    ],
    desk: 'inbox',
    href: '/business#inbox',
  },
  {
    icon: ChartColumn,
    name: msg('Measure'),
    title: msg('Know what worked'),
    facts: [
      msg('Sent, read, clicked and answered'),
      msg('Sales, bookings and new customers'),
      msg('This month next to the last'),
    ],
    desk: 'reports',
    href: '/business#reports',
  },
];

/** Business as a command centre: five stations on one line, one big real screen. */
export function Command() {
  const t = useT();
  const { ref, at, pick, going } = useTurns<HTMLDivElement>(STEPS.length, 5200);
  const s = STEPS[at]!;
  return (
    <section id="business" className="cc sc-wall" data-w="business" aria-labelledby="command-title">
      <div className="hp-in">
        <div className="cc__head">
          <h2 id="command-title" className="hp-h2 hp-f-business">
            {t('Your business command centre')}
          </h2>
          <div>
            <p>
              {t(
                'From the first idea to the last order, in one line. Plan it, send it, let it run, answer and count.',
              )}
            </p>
            <SiteLink href="/business" film={t('Business')} className="nx-btn nx-btn--main">
              {t('Grow Your Business')} <ArrowRight className="size-5 rtl:rotate-180" aria-hidden />
            </SiteLink>
          </div>
        </div>
        <div ref={ref} className="cc__in" data-going={going || undefined}>
          <ol className="cc__line">
            {STEPS.map((x, i) => (
              <li key={x.name} data-done={i < at || undefined}>
                <button type="button" aria-pressed={i === at} onClick={() => pick(i)}>
                  <i aria-hidden>
                    <x.icon />
                  </i>
                  <span>{t(x.name)}</span>
                </button>
              </li>
            ))}
          </ol>
          <div className="cc__show">
            <Window name={s.desk} title={t(s.name)} />
            <div key={s.name} className="cc__words">
              <h3>{t(s.title)}</h3>
              <ul>
                {s.facts.map((f, i) => (
                  <li key={f} style={{ '--i': i } as React.CSSProperties}>
                    <Check aria-hidden /> {t(f)}
                  </li>
                ))}
              </ul>
              <SiteLink href={s.href} film={t(s.name)} className="nx-btn">
                {t('More about it')} <ArrowRight className="size-5 rtl:rotate-180" aria-hidden />
              </SiteLink>
            </div>
          </div>
        </div>
        <WorldTiles world="business" />
      </div>
    </section>
  );
}
