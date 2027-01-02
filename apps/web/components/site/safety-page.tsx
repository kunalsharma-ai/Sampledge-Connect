'use client';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import { Check } from 'lucide-react';
import { SiteLink } from './page-film';
import { Window } from './phone';
import { SitePageFrame } from './site-page';
import { Shield } from './trust';

/** Each line is something the product does today: docs/safety.md, security.md, sign-in.md, profiles.md. */
const PARTS = [
  {
    id: 'privacy',
    desk: 'safety',
    title: msg('Your privacy is yours to set'),
    points: [
      msg(
        'Choose who sees your photo, birthday, phone number, last seen and other details, one by one.',
      ),
      msg('Make your account private, and people ask before they follow you.'),
      msg(
        'Work and private life stay apart: nothing from a company’s workspace shows on your network profile.',
      ),
      msg('What you learn, read and write in your notes is private until you share it.'),
    ],
  },
  {
    id: 'account',
    desk: 'security',
    title: msg('Your account stays yours'),
    points: [
      msg(
        'Two-step sign-in with an authenticator app, and recovery codes for the day you lose your phone.',
      ),
      msg('A message when somebody signs in from a new device.'),
      msg('A list of your devices. Sign any of them out with one press.'),
      msg('We never ask for your password or a one-time code, not in a chat and not by email.'),
    ],
  },
  {
    id: 'reporting',
    desk: undefined,
    title: msg('Block and report'),
    points: [
      msg(
        'Every profile has Block. A blocked person can’t message you, call you or see your profile.',
      ),
      msg(
        'Report a message, post, comment, community or person. Reviewers see what you reported, and the other person is not told who it was.',
      ),
      msg('Accounts that keep breaking the rules are warned, then suspended.'),
      msg('Whoever is suspended can appeal, and a person decides.'),
    ],
  },
  {
    id: 'checks',
    desk: undefined,
    title: msg('Checked before it arrives'),
    points: [
      msg(
        'Our own rules look at public posts, messages and file names before others see them. No outside service reads along.',
      ),
      msg(
        'Files are checked for hidden programs and dangerous types, and suspicious ones are kept back.',
      ),
      msg('Dangerous links are blocked or come with a warning.'),
      msg('If somebody writes that they are in distress, they see where to find help.'),
    ],
  },
] as const;

const RULES = [
  {
    title: msg('Be kind'),
    body: msg('No bullying, threats or hate, in public or in a private chat.'),
  },
  {
    title: msg('Be yourself'),
    body: msg('Don’t pretend to be another person or a company you don’t belong to.'),
  },
  {
    title: msg('Keep people safe'),
    body: msg('No sexual content, violence or anything that harms children. Ever.'),
  },
  {
    title: msg('Respect private things'),
    body: msg('Don’t share other people’s photos, numbers or messages without asking.'),
  },
  {
    title: msg('No spam, no tricks'),
    body: msg('No scams, no mass messages, no links that lead somewhere else than they say.'),
  },
  {
    title: msg('Share what you may share'),
    body: msg('Post your own work, or work you have the right to use.'),
  },
];

export function SafetyPage() {
  const t = useT();
  return (
    <SitePageFrame
      slug="safety"
      title={msg('Your space. Your rules.')}
      lead={msg(
        'Good company needs trust. Here is what protects you on SampConnect, what we ask of everybody, and what we don’t promise.',
      )}
      cta={msg('Join SampConnect')}
      art={<Shield />}
      next="help"
    >
      <section className="sc-sec" aria-labelledby="safe-title">
        <h2 id="safe-title" className="sc-h2">
          {t('What protects you')}
        </h2>
        <div className="sf">
          {PARTS.map((p) => (
            <article key={p.id} id={p.id} data-wide={p.desk ? '' : undefined}>
              <div>
                <h3>{t(p.title)}</h3>
                <ul>
                  {p.points.map((x) => (
                    <li key={x}>
                      <Check aria-hidden /> {t(x)}
                    </li>
                  ))}
                </ul>
              </div>
              {p.desk ? <Window name={p.desk} title={t(p.title)} /> : null}
            </article>
          ))}
        </div>
      </section>
      <section id="rules" className="sc-sec scroll-mt-16 !pt-0" aria-labelledby="rules-title">
        <h2 id="rules-title" className="sc-h2">
          {t('Community rules')}
        </h2>
        <p className="sc-lead mt-4">
          {t(
            'Six short rules for everybody, everywhere on SampConnect. The full text is in the terms.',
          )}
        </p>
        <dl className="sc-more">
          {RULES.map((r) => (
            <div key={r.title}>
              <dt className="sc-h4">{t(r.title)}</dt>
              <dd>{t(r.body)}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="sc-sec !pt-0" aria-labelledby="honest-title">
        <div className="sc-card sf-honest">
          <h2 id="honest-title" className="sc-h2 !text-[30px]">
            {t('What we don’t promise')}
          </h2>
          <p className="sc-lead mt-4">
            {t(
              'Messages are not end-to-end encrypted. They travel over an encrypted connection, and our servers can process them, because search, safety checks and using several devices need that. No check finds everything, so please report what we miss.',
            )}
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <SiteLink href="/terms#privacy" film={t('Privacy Policy')} className="nx-btn">
              {t('Privacy Policy')}
            </SiteLink>
            <SiteLink href="/terms" film={t('Terms of Service')} className="nx-btn">
              {t('Terms of Service')}
            </SiteLink>
            <SiteLink href="/contact" film={t('Contact us')} className="nx-btn">
              {t('Contact us')}
            </SiteLink>
          </div>
        </div>
      </section>
    </SitePageFrame>
  );
}
