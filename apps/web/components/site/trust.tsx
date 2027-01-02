'use client';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import { ArrowRight, Ban, Eye, Flag, KeyRound, Link2, type LucideIcon, MonitorSmartphone } from 'lucide-react'; // prettier-ignore
import { Live } from './home-motion';
import { SiteLink } from './page-film';
import '@/app/home-scenes.css';

/** Each line is something the product does today (docs/security.md, docs/safety.md). */
const FACTS: readonly { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: KeyRound,
    title: msg('Two steps to sign in'),
    body: msg('A code from your authenticator app, if you switch it on.'),
  },
  {
    icon: MonitorSmartphone,
    title: msg('Your devices, in one list'),
    body: msg('Sign any of them out with one press.'),
  },
  {
    icon: Eye,
    title: msg('You decide who sees you'),
    body: msg('Photo, birthday, last seen and more, one by one.'),
  },
  {
    icon: Ban,
    title: msg('Block means block'),
    body: msg('No messages, no calls and no look at your profile.'),
  },
  {
    icon: Flag,
    title: msg('Report, and a person looks'),
    body: msg('The other side is not told who it was.'),
  },
  {
    icon: Link2,
    title: msg('Links are checked'),
    body: msg('Dangerous ones are blocked or come with a warning.'),
  },
];

/** The shield with its turning rings. Used here and at the top of /safety. */
export function Shield() {
  return (
    <Live className="tr-shield" aria-hidden>
      <svg viewBox="0 0 400 400" fill="none">
        <defs>
          <linearGradient id="tr-a" x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#fdc943" />
            <stop offset=".55" stopColor="#1b9262" />
            <stop offset="1" stopColor="#c4693d" />
          </linearGradient>
        </defs>
        <circle cx="200" cy="200" r="186" className="is-a" />
        <circle cx="200" cy="200" r="158" className="is-b" />
        <circle cx="200" cy="200" r="130" className="is-c" />
        <path
          d="M200 104l76 28v62c0 50-32 84-76 104-44-20-76-54-76-104v-62z"
          fill="url(#tr-a)"
          className="is-body"
        />
        <path d="M166 200l25 26 46-50" className="is-check" />
      </svg>
    </Live>
  );
}

/** Security and privacy on the home page. */
export function Trust() {
  const t = useT();
  return (
    <section id="security" className="tr sc-wall" aria-labelledby="trust-title">
      <div className="hp-in">
        <Shield />
        <div>
          <h2 id="trust-title" className="hp-h2">
            {t('Open to the world. Closed when you say so.')}
          </h2>
          <ul>
            {FACTS.map((f) => (
              <li key={f.title}>
                <f.icon aria-hidden />
                <b>{t(f.title)}</b>
                <span>{t(f.body)}</span>
              </li>
            ))}
          </ul>
          <SiteLink href="/safety" film={t('Security and privacy')} className="nx-btn">
            {t('How we protect you')} <ArrowRight className="size-5 rtl:rotate-180" aria-hidden />
          </SiteLink>
        </div>
      </div>
    </section>
  );
}
