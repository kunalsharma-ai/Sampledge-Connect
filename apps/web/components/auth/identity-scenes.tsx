'use client';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { useLoopStep } from '@/components/public/motion-bits';
import { Window } from '@/components/site/phone';
import type { DeskKey, PhotoKey } from '@/components/site/screens';
import '@/app/site.css';
import './identity-scenes.css';

/**
 * The picture beside the sign-in and sign-up forms, in the look of the public website: real
 * people, and the real screen of what waits behind the form. One scene for companies, one for
 * personal accounts. Its colours are fixed; the form beside it wears the visitor's own theme.
 */
export type AuthIdentity = 'organization' | 'personal';

const SCENES: Record<
  AuthIdentity,
  {
    title: string;
    photo: PhotoKey;
    at: string;
    views: readonly { name: string; desk: DeskKey }[];
  }
> = {
  organization: {
    title: msg('Your whole team, in one room'),
    photo: 'f-team',
    at: '50% 50%',
    views: [
      { name: msg('Messages and channels'), desk: 'chat' },
      { name: msg('Meetings with every face'), desk: 'call' },
      { name: msg('Projects and decisions'), desk: 'projects' },
      { name: msg('The month in numbers'), desk: 'analytics' },
    ],
  },
  personal: {
    title: msg('Your people are already here'),
    photo: 'f-friends',
    at: '60% 40%',
    views: [
      { name: msg('Moments of your friends'), desk: 'feed' },
      { name: msg('A 3D you, in any look'), desk: 'avatar' },
      { name: msg('Games, alone or together'), desk: 'games' },
      { name: msg('Jobs with the pay on top'), desk: 'jobs' },
    ],
  },
};

export function IdentityScene({
  identity,
  band,
}: {
  identity: AuthIdentity;
  /** The low version above the form on a phone: photo and title only. */
  band?: boolean;
}) {
  const t = useT();
  const s = SCENES[identity];
  const { ref, step } = useLoopStep(s.views.length, 3600, 0);
  const view = s.views[step % s.views.length]!;
  return (
    <div
      ref={ref}
      className={band ? 'sc-site sc-wall au is-band' : 'sc-site sc-wall au'}
      data-identity={identity}
    >
      <div className="au__top">
        <picture key={s.photo} className="au__photo" aria-hidden>
          <source
            srcSet={`/site/photos/${s.photo}-s.avif?v=1 960w, /site/photos/${s.photo}.avif?v=1 1920w`}
            sizes="(min-width: 1024px) 60vw, 100vw"
            type="image/avif"
          />
          <img
            src={`/site/photos/${s.photo}-s.webp?v=1`}
            width={1920}
            height={1080}
            alt=""
            decoding="async"
            draggable={false}
            style={{ objectPosition: s.at }}
          />
        </picture>
        <h2 className="sc-say">{t(s.title)}</h2>
      </div>
      <div className="au__in" hidden={band}>
        {band ? null : (
          <div className="au__screen" aria-hidden>
            <Window name={view.desk} title={t(view.name)} />
          </div>
        )}
        <ul>
          {s.views.map((v, i) => (
            <li key={v.name} data-on={i === step % s.views.length || undefined}>
              {t(v.name)}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
