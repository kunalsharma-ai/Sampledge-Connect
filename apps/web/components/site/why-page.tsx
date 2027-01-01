'use client';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import { Photo } from './phone';
import { SitePageFrame } from './site-page';
import { Together } from './together';

/* What changes, in daily life. Nothing here is about a named product of somebody else. */
const ROWS = [
  [
    msg('You want to play a game with a friend'),
    msg('Find a game you both have, make two accounts, send a code.'),
    msg('Press Play in your chat. The board opens for both of you.'),
  ],
  [
    msg('You have an idea during a call'),
    msg('Open another app, and hope you find the note later.'),
    msg('Write it in the call notes. They stay with the meeting.'),
  ],
  [
    msg('You read a line worth keeping'),
    msg('Take a picture of the screen and lose it among your photos.'),
    msg('Mark it. It waits in My Notes, with the page it came from.'),
  ],
  [
    msg('You meet someone interesting'),
    msg('Swap numbers, then search for them somewhere else.'),
    msg('Connect, and the chat is open.'),
  ],
  [
    msg('You change your privacy'),
    msg('Once for every app, each in a different place.'),
    msg('Once.'),
  ],
  [
    msg('You want to know what is new'),
    msg('A number on every icon.'),
    msg('One bell, one inbox, and quiet hours that count for all of it.'),
  ],
] as const;

const NOT = [
  {
    title: msg('Not a feed that never ends'),
    body: msg('You choose the order of your feed, and who is in it.'),
  },
  {
    title: msg('Not pay to win'),
    body: msg('SampCoins can’t be bought. Everyone starts a game equal.'),
  },
  {
    title: msg('Not a guess about your message'),
    body: msg('“Delivered” appears when the server has confirmed it, not before.'),
  },
  {
    title: msg('Not only for work, not only for fun'),
    body: msg('A company can have its own workspace. Your private side stays yours.'),
  },
];

export function WhyPage() {
  const t = useT();
  return (
    <SitePageFrame
      slug="why-sampconnect"
      title={msg('One app, because life is one')}
      lead={msg(
        'Most apps do one thing and leave the rest to you. We asked what happens when they know each other.',
      )}
      cta={msg('Join SampConnect')}
      art={<Photo name="wall" />}
      next="ecosystem"
    >
      <Together />
      <section className="sc-sec !pt-0" aria-labelledby="days-title">
        <h2 id="days-title" className="sc-h2">
          {t('The same day, twice')}
        </h2>
        <table className="sc-twice">
          <thead>
            <tr>
              <th scope="col">{t('The moment')}</th>
              <th scope="col">{t('With separate apps')}</th>
              <th scope="col">{t('With SampConnect')}</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map(([when, apart, one]) => (
              <tr key={when}>
                <th scope="row">{t(when)}</th>
                <td data-label={t('With separate apps')}>{t(apart)}</td>
                <td data-label={t('With SampConnect')}>{t(one)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="sc-sec !pt-0" aria-labelledby="not-title">
        <h2 id="not-title" className="sc-h2">
          {t('What it is not')}
        </h2>
        <dl className="sc-more is-two">
          {NOT.map((m) => (
            <div key={m.title}>
              <dt className="sc-h4">{t(m.title)}</dt>
              <dd>{t(m.body)}</dd>
            </div>
          ))}
        </dl>
      </section>
    </SitePageFrame>
  );
}
