'use client';
import * as React from 'react';
import { ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import type { ConnectPeoplePage, SuggestedPerson } from '@sampledge/contracts';
import { Avatar, Button, StateView } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { useNet } from '@/lib/network';
import { useProfileViewer } from '../profile/profile-viewer';
import { useAct } from './connect';
import { PeopleSkeleton, PersonTile, TILES } from './person-card';

type OnMessage = ((id: string) => void) | null;
const CHANGES: Parameters<typeof useNet>[1] = [
  'connections',
  'requests',
  'blocks',
  'profile',
  'config',
];

/** A row of cards that slides, with a title and arrows on a computer. */
function Shelf({
  title,
  hint,
  onMore,
  children,
  testId,
}: {
  title: string;
  hint?: string;
  onMore?: () => void;
  children: React.ReactNode;
  testId?: string;
}) {
  const row = React.useRef<HTMLUListElement>(null);
  const slide = (way: 1 | -1) =>
    row.current?.scrollBy({
      left: way * row.current.clientWidth * 0.85,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  return (
    <section aria-label={title} className="min-w-0" data-testid={testId}>
      <div className="mb-2 flex items-end gap-2 px-1">
        <div className="min-w-0 flex-1">
          <h2 className="text-label font-semibold text-text">{title}</h2>
          {hint ? <p className="text-meta text-text-muted">{hint}</p> : null}
        </div>
        {onMore ? (
          <Button size="sm" variant="ghost" onClick={onMore}>
            See all
          </Button>
        ) : null}
        <span className="hidden gap-1 sm:flex">
          <Button
            size="icon-sm"
            variant="ghost"
            className="rounded-full"
            aria-label={`${title}, back`}
            onClick={() => slide(-1)}
          >
            <ChevronLeft className="rtl:-scale-x-100" />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            className="rounded-full"
            aria-label={`${title}, more`}
            onClick={() => slide(1)}
          >
            <ChevronRight className="rtl:-scale-x-100" />
          </Button>
        </span>
      </div>
      <ul
        ref={row}
        className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2 pt-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </ul>
    </section>
  );
}

const CELL = 'w-[11.5rem] shrink-0 snap-start sm:w-[12.5rem]';
const LIKE_YOU = new Set(['interests', 'skills', 'industry', 'title', 'school']);

/**
 * People you may know and people like you (docs/discovery.md): each with why, one button to connect
 * and one to put them away for good.
 */
export function PeopleYouMayKnow({
  onMessage,
  onMore,
  split = false,
}: {
  onMessage: OnMessage;
  /** Shows "See all", where the list of everyone is on another page. */
  onMore?: () => void;
  /** People with the same interests get a row of their own. */
  split?: boolean;
}) {
  const { data } = useNet<SuggestedPerson[]>('/v1/network/suggestions', CHANGES);
  const act = useAct();
  if (!data?.length) return null;
  const like = split ? data.filter((s) => LIKE_YOU.has(s.reasons[0] ?? '')) : [];
  // A row with one or two people says nothing: they stay with the others.
  const alike = like.length >= 3 ? like : [];
  const know = data.filter((s) => !alike.includes(s));
  const cards = (list: SuggestedPerson[]) =>
    list.map((s) => (
      <li key={s.person.userId} className={CELL}>
        <PersonTile
          person={s.person}
          relation={s.relationship}
          card={s.card}
          reason={s.reason}
          onMessage={onMessage}
          onDismiss={() =>
            void act('DELETE', `suggestions/${s.person.userId}`, `Hide ${s.person.displayName}`, [
              'connections',
            ])
          }
        />
      </li>
    ));
  return (
    <>
      {know.length ? (
        <Shelf title="People you may know" onMore={onMore} testId="suggestions">
          {cards(know)}
        </Shelf>
      ) : null}
      {alike.length ? (
        <Shelf title="Like you" hint="Similar interests, skills and work" testId="similar">
          {cards(alike)}
        </Shelf>
      ) : null}
    </>
  );
}

/** Everybody suggested to you, as cards on a page of their own. */
export function SuggestedPage({
  onMessage,
  onProfile,
  onDiscover,
}: {
  onMessage: OnMessage;
  onProfile: () => void;
  onDiscover: () => void;
}) {
  const { data, loading } = useNet<SuggestedPerson[]>('/v1/network/suggestions', CHANGES);
  const act = useAct();
  return (
    <section aria-label="Suggested connections" data-testid="suggested-page">
      <div className="mb-3 flex flex-wrap items-end gap-x-4 gap-y-2 px-1">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-body font-semibold text-text">Suggested connections</h2>
          <p className="text-meta text-text-muted">
            From the interests, skills, work and place on your profile, and who you both know.
          </p>
        </div>
        <Button size="sm" variant="secondary" className="rounded-full" onClick={onProfile}>
          <Sparkles /> Improve my suggestions
        </Button>
      </div>
      {data?.length ? (
        <ul className={TILES}>
          {data.map((s) => (
            <li key={s.person.userId}>
              <PersonTile
                person={s.person}
                relation={s.relationship}
                card={s.card}
                reason={s.reason}
                onMessage={onMessage}
                onDismiss={() =>
                  void act(
                    'DELETE',
                    `suggestions/${s.person.userId}`,
                    `Hide ${s.person.displayName}`,
                    ['connections'],
                  )
                }
              />
            </li>
          ))}
        </ul>
      ) : loading ? (
        <PeopleSkeleton tiles />
      ) : (
        <StateView
          state="empty"
          title="No suggestions yet"
          description="Add interests and skills to your profile, or look through everyone."
          action={<Button onClick={onDiscover}>Discover people</Button>}
        />
      )}
    </section>
  );
}

/** Who was here lately, as small round photos. Only people who show it. */
export function RecentlyActive() {
  const { data } = useNet<ConnectPeoplePage['items']>('/v1/network/active', [
    'connections',
    'blocks',
    'config',
  ]);
  const { openProfile } = useProfileViewer();
  if (!data?.length) return null;
  return (
    <Shelf title="Recently active" testId="recently-active">
      {data.map(({ person }) => (
        <li key={person.userId} className="w-[4.75rem] shrink-0 snap-start">
          <button
            type="button"
            onClick={() => openProfile(person.userId)}
            className="flex w-full flex-col items-center gap-1.5 rounded-xl text-center"
          >
            <span className="rounded-full bg-gradient-to-tr from-accent to-accent-2 p-[2px]">
              <span className="block rounded-full bg-surface p-[2px]">
                <Avatar
                  name={person.displayName}
                  src={person.avatarUrl ? toApiUrl(person.avatarUrl) : null}
                  userId={person.userId}
                  profile={false}
                  size="lg"
                />
              </span>
            </span>
            <span className="line-clamp-1 w-full break-all text-[12px] text-text">
              {person.displayName.split(' ')[0]}
            </span>
          </button>
        </li>
      ))}
    </Shelf>
  );
}
