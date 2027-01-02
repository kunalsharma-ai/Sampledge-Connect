'use client';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { OPENINGS } from './openings';
import { featurePage } from './pages';
import { Laptop, Phone, Photo } from './phone';
import type { DeskKey, PhotoKey } from './screens';
import { SitePageFrame } from './site-page';

/** The same part of the app on a computer, and the people it is for. */
const DESK_BAND: Record<string, { photo: PhotoKey; desk: DeskKey; title: string; body: string }> = {
  communication: {
    photo: 'hat',
    desk: 'call',
    title: msg('Every face at the same size'),
    body: msg(
      'On a computer there is room for everyone, with chat, notes and screen sharing one press away. Join from your phone when you have to leave.',
    ),
  },
  networking: {
    photo: 'sunset',
    desk: 'people',
    title: msg('Meet people, not profiles'),
    body: msg(
      'A large photo, a line about what they do, and a button to say hello. Everyone you know stands just below.',
    ),
  },
  communities: {
    photo: 'campfire',
    desk: 'trip',
    title: msg('From the chat to the mountain'),
    body: msg(
      'Plan the walk, share the photos and laugh about it for weeks. The best communities leave the screen now and then.',
    ),
  },
  gaming: {
    photo: 'street',
    desk: 'chess',
    title: msg('The board on the big screen'),
    body: msg(
      'Turn it, look at it from above, ask for a hint or take a move back against the computer. Or invite a friend and talk in the room chat.',
    ),
  },
  'digital-notebook': {
    photo: 'cafe',
    desk: 'note',
    title: msg('Room to think'),
    body: msg(
      'Notebooks, sections and pages stand side by side on a computer. Write there, and tick things off on your phone at the café.',
    ),
  },
  'e-books': {
    photo: 'reading',
    desk: 'ebooks',
    title: msg('A quiet hour for yourself'),
    body: msg(
      'Look for a book on the large shelf in the evening. Your phone opens it at the same page on the train.',
    ),
  },
  learning: {
    photo: 'table',
    desk: 'solar',
    title: msg('Better when somebody looks over your shoulder'),
    body: msg(
      'Open the planets on a computer, gather around it and let the questions come. That is how most good lessons start.',
    ),
  },
  'avatar-studio': {
    photo: 'laugh',
    desk: 'avatar',
    title: msg('The wardrobe on the big screen'),
    body: msg(
      'Turn yourself around on a computer, with every piece of clothing beside you. Your phone has the same studio, and the same you.',
    ),
  },
  jobs: {
    photo: 'developer',
    desk: 'jobs',
    title: msg('The pay, before the small talk'),
    body: msg(
      'New jobs stand on top with pay, place and type. Save one for later, share it with a friend, or apply right there.',
    ),
  },
  broadcasting: {
    photo: 'audience',
    desk: 'broadcasts',
    title: msg('The whole story of a message'),
    body: msg(
      'Every broadcast keeps its numbers: how many it reached, who pressed, who wrote back. Next time you know what people like to hear.',
    ),
  },
  automation: {
    photo: 'devs',
    desk: 'automation-flow',
    title: msg('You can see it think'),
    body: msg(
      'On a computer the whole workflow lies in front of you, from the first hello to the last question. No code, no manual.',
    ),
  },
};

const CTA: Record<string, string> = {
  communication: msg('Start connecting'),
  networking: msg('Discover your network'),
  communities: msg('Find your community'),
  gaming: msg('Play for free'),
  'avatar-studio': msg('Make yours for free'),
  jobs: msg('Discover Career Opportunities'),
  broadcasting: msg('Create your workspace'),
  automation: msg('Create your workspace'),
};

/** A page about one part of the app: its opening, the story beside the phone, the details. */
export function FeaturePage({ slug, games }: { slug: string; games: number }) {
  const t = useT();
  const p = featurePage(slug)!;
  const Art = OPENINGS[slug]!;
  const band = DESK_BAND[slug]!;
  return (
    <SitePageFrame
      slug={slug}
      title={p.h1}
      lead={p.lead}
      cta={CTA[slug] ?? msg('Create your free account')}
      ctaTo={slug === 'broadcasting' || slug === 'automation' ? '/register' : '/signup'}
      art={<Art />}
      next={p.next}
    >
      <div className="sc-tint sc-wall sc-day" data-page={slug}>
        <Story title={p.storyTitle} steps={p.story} />
      </div>
      <section className="sc-band" data-page={slug} aria-labelledby="band-title">
        <span className="sc-open__bg" aria-hidden />
        <div className="sc-band__in">
          <div>
            <Photo name={band.photo} />
            <h2 id="band-title" className="sc-h2">
              {t(band.title)}
            </h2>
            <p>{t(band.body)}</p>
          </div>
          <Laptop screens={[band.desk]} />
        </div>
      </section>
      <div className="sc-tint sc-wall is-deep sc-day" data-page={slug}>
        <section className="sc-sec" aria-labelledby="more-title">
          <h2 id="more-title" className="sc-h2">
            {t(p.moreTitle)}
          </h2>
          {slug === 'gaming' ? (
            <p className="sc-lead mt-5">
              {t('{count} games are ready to play, and new ones keep coming.', { count: games })}
            </p>
          ) : null}
          <dl className="sc-more">
            {p.more.map((m) => (
              <div key={m.title}>
                <dt className="sc-h4">{t(m.title)}</dt>
                <dd>{t(m.body)}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </SitePageFrame>
  );
}

/**
 * Steps on one side, a phone that stays and changes its screen on the other. On a phone every
 * step has a screen of its own, so nothing has to stay in place.
 */
function Story({
  title,
  steps,
}: {
  title: string;
  steps: NonNullable<ReturnType<typeof featurePage>>['story'];
}) {
  const t = useT();
  const [at, setAt] = React.useState(0);
  const items = React.useRef<(HTMLLIElement | null)[]>([]);
  React.useEffect(() => {
    const seen = new IntersectionObserver(
      (es) => {
        for (const e of es)
          if (e.isIntersecting) setAt(items.current.indexOf(e.target as HTMLLIElement));
      },
      { rootMargin: '-50% 0px -50% 0px' },
    );
    items.current.forEach((el) => el && seen.observe(el));
    return () => seen.disconnect();
  }, []);
  const screens = React.useMemo(() => steps.map((s) => s.screen), [steps]);
  return (
    <section className="sc-sec" aria-labelledby="story-title">
      <h2 id="story-title" className="sc-h2 max-w-[18ch]">
        {t(title)}
      </h2>
      <div className="sc-story">
        <ol>
          {steps.map((s, i) => (
            <li
              key={s.title}
              ref={(el) => {
                items.current[i] = el;
              }}
              data-on={i === at || undefined}
            >
              <h3>{t(s.title)}</h3>
              <p>{t(s.body)}</p>
              <Phone screens={[s.screen]} className="sc-story__own" />
            </li>
          ))}
        </ol>
        <div className="sc-story__side">
          <div className="sc-story__stage">
            <Phone screens={screens} active={at} />
          </div>
        </div>
      </div>
    </section>
  );
}
