'use client';
import * as React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  MapPin,
  Send,
  Sparkles,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { SuggestedPerson, SuggestionReason } from '@sampledge/contracts';
import { Avatar, Button } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { useNet } from '@/lib/network';
import { useProfileViewer } from '../profile/profile-viewer';
import { MainAction, useAct } from './everyone';

const ICON: Partial<Record<SuggestionReason, typeof Users>> = {
  mutual: Users,
  invite: Send,
  follows_you: UserPlus,
  city: MapPin,
  country: MapPin,
};
/** Covers when a person has no colour of their own. */
const COVER = ['#0F766E', '#7C3AED', '#DB2777', '#2563EB', '#EA580C', '#16A34A'];

function Card({
  s,
  at,
  onMessage,
}: {
  s: SuggestedPerson;
  at: number;
  onMessage: ((id: string) => void) | null;
}) {
  const { openProfile } = useProfileViewer();
  const act = useAct();
  const Icon = ICON[s.reasons[0] ?? 'explore'] ?? Sparkles;
  const { person } = s;
  const color = person.avatarColor ?? COVER[at % COVER.length]!;
  return (
    <article
      aria-label={person.displayName}
      data-testid="suggestion"
      className="group relative flex h-full flex-col overflow-hidden rounded-3xl border border-border bg-surface shadow-sm transition-[transform,box-shadow] duration-200 hover:-translate-y-1 hover:shadow-lg motion-reduce:hover:translate-y-0"
    >
      <div
        aria-hidden
        className="h-20"
        style={{
          background: `radial-gradient(circle at 85% 15%, rgba(255,255,255,.45), transparent 45%), linear-gradient(125deg, ${color}, color-mix(in srgb, ${color} 45%, #F5B83D))`,
        }}
      />
      <button
        type="button"
        aria-label={`Don’t suggest ${person.displayName}`}
        title="Don’t suggest"
        onClick={() =>
          void act('DELETE', `suggestions/${person.userId}`, `Hide ${person.displayName}`, [
            'connections',
          ])
        }
        className="absolute end-1.5 top-1.5 grid size-9 place-items-center rounded-full bg-black/35 text-white transition-colors hover:bg-black/60"
      >
        <X className="size-4" aria-hidden />
      </button>
      <button
        type="button"
        onClick={() => openProfile(person.userId)}
        className="-mt-12 flex min-w-0 flex-1 flex-col items-center px-3 text-center"
      >
        <span className="rounded-full bg-surface p-1 transition-transform duration-200 group-hover:scale-105 motion-reduce:group-hover:scale-100">
          <Avatar
            name={person.displayName}
            src={person.avatarUrl ? toApiUrl(person.avatarUrl) : null}
            size="lg"
            className="[&>span:first-child]:size-20 [&>span:first-child]:text-h3"
          />
        </span>
        <span className="mt-1.5 line-clamp-2 break-words text-label font-bold leading-tight text-text">
          {person.displayName}
        </span>
        {s.card.location ? (
          <span className="mt-0.5 line-clamp-1 break-words text-[12px] text-text-muted">
            {[s.card.city, s.card.city ? null : s.card.location].filter(Boolean).join('')}
          </span>
        ) : null}
        <span className="mt-2 inline-flex max-w-full items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-[12px] font-medium text-text">
          <Icon className="size-3.5 shrink-0 text-accent" aria-hidden />
          <span className="truncate">{s.reason}</span>
        </span>
      </button>
      <div className="p-3">
        <MainAction
          person={person}
          relation={s.relationship}
          onMessage={onMessage}
          onChanged={() => undefined}
        />
      </div>
    </article>
  );
}

/**
 * People you may know (docs/discovery.md): cards that slide, each with why this person, one button
 * to connect and one to put them away for good. The next one moves up at once.
 */
export function PeopleYouMayKnow({
  onMessage,
  onMore,
}: {
  onMessage: ((id: string) => void) | null;
  /** Shows "See all", where the list of everyone is on another page. */
  onMore?: () => void;
}) {
  const { data } = useNet<SuggestedPerson[]>('/v1/network/suggestions', [
    'connections',
    'requests',
    'blocks',
    'profile',
  ]);
  const reduce = useReducedMotion();
  const row = React.useRef<HTMLUListElement>(null);
  const slide = (way: 1 | -1) =>
    row.current?.scrollBy({
      left: way * row.current.clientWidth * 0.8,
      behavior: reduce ? 'auto' : 'smooth',
    });
  if (!data?.length) return null;
  return (
    <section
      aria-label="People you may know"
      className="min-w-0 overflow-hidden rounded-3xl border border-border bg-gradient-to-br from-accent-soft via-surface to-surface p-3 sm:p-4"
    >
      <div className="mb-3 flex items-center gap-2 px-1">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-1.5 text-body font-bold text-text">
            <Sparkles className="size-[18px] shrink-0 text-accent" aria-hidden /> People you may
            know
          </h2>
          <p className="text-meta text-text-muted">Say hello and grow your network</p>
        </div>
        {onMore ? (
          <Button size="sm" variant="ghost" onClick={onMore}>
            See all
          </Button>
        ) : null}
        <span className="hidden gap-1 sm:flex">
          <Button size="icon-sm" variant="secondary" aria-label="Back" onClick={() => slide(-1)}>
            <ChevronLeft className="rtl:-scale-x-100" />
          </Button>
          <Button size="icon-sm" variant="secondary" aria-label="More" onClick={() => slide(1)}>
            <ChevronRight className="rtl:-scale-x-100" />
          </Button>
        </span>
      </div>
      <ul ref={row} className="flex snap-x gap-3 overflow-x-auto px-0.5 pb-2 pt-1">
        <AnimatePresence initial={!reduce} mode="popLayout">
          {data.slice(0, 20).map((s, i) => (
            <motion.li
              key={s.person.userId}
              layout={reduce ? false : 'position'}
              initial={{ opacity: 0, y: 24, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -30, scale: 0.85 }}
              transition={{ duration: 0.32, delay: Math.min(i, 7) * 0.05 }}
              className="w-[10.5rem] shrink-0 snap-start sm:w-48"
            >
              <Card s={s} at={i} onMessage={onMessage} />
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </section>
  );
}
