'use client';
import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ChevronRight, MessageSquare, UserRoundPlus } from 'lucide-react';
import {
  VIBE_MOODS,
  type ConnectPeoplePage,
  type ConnectPost,
  type ConnectPostPage,
  type ConnectVibe,
} from '@sampledge/contracts';
import { Avatar, Button, cn, useToast } from '@sampledge/ui';
import { AnimatedLogo } from '@/components/brand';
import { useConnect, useConnectApi, useConnectData } from '@/lib/connect';
import { toApiUrl } from '@/lib/config';
import { SectionIcon } from '../section/section-identity';
import { useProfileViewer } from '../profile/profile-viewer';
import type { ModuleDef, ModuleId } from '../workspace/modules';
import { PostCard } from './posts';

const card = 'rounded-3xl border border-border bg-surface p-4 sm:p-5';

function greeting() {
  const h = new Date().getHours();
  return h < 5
    ? 'Good night'
    : h < 12
      ? 'Good morning'
      : h < 17
        ? 'Good afternoon'
        : 'Good evening';
}

/** Today's mood in one tap; Vibe has the rest. */
function Mood({ onMore }: { onMore: () => void }) {
  const api = useConnectApi();
  const { toast } = useToast();
  const { data, setData } = useConnectData<ConnectVibe>('vibe');
  const mine = data?.mine;
  return (
    <section aria-label="Your vibe today" className={card}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-label font-semibold text-text">
          {mine
            ? `Feeling ${VIBE_MOODS.find((m) => m.id === mine.mood)!.label.toLowerCase()} today`
            : 'How are you today?'}
        </h2>
        <Button size="sm" variant="ghost" onClick={onMore}>
          Vibe <ChevronRight className="rtl:-scale-x-100" />
        </Button>
      </div>
      <div className="mt-2 grid grid-cols-6 gap-1 sm:grid-cols-12">
        {VIBE_MOODS.map((m) => (
          <button
            key={m.id}
            type="button"
            title={m.label}
            aria-label={m.label}
            aria-pressed={mine?.mood === m.id}
            disabled={!data}
            onClick={() =>
              void api<ConnectVibe>('PUT', 'vibe/mood', {
                mood: m.id,
                seenBy: mine?.seenBy ?? 'connections',
              }).then(setData, (e: Error) =>
                toast({ title: 'That didn’t work', description: e.message, tone: 'danger' }),
              )
            }
            className={cn(
              'flex aspect-square items-center justify-center rounded-2xl text-2xl transition-transform hover:scale-110 motion-reduce:hover:scale-100',
              mine?.mood === m.id ? 'bg-accent-soft ring-2 ring-accent' : 'hover:bg-surface-raised',
            )}
          >
            {m.emoji}
          </button>
        ))}
      </div>
    </section>
  );
}

function Latest({ onMore }: { onMore: () => void }) {
  const { data } = useConnectData<ConnectPostPage>('publish?limit=2');
  const [changed, setChanged] = React.useState<Record<string, ConnectPost>>({});
  if (!data?.items.length) return null;
  return (
    <section aria-label="Official updates" className="flex flex-col gap-3">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-label font-semibold text-text">Official updates</h2>
        <Button size="sm" variant="ghost" onClick={onMore}>
          See all <ChevronRight className="rtl:-scale-x-100" />
        </Button>
      </div>
      {data.items.map((p) => (
        <PostCard
          key={p.postId}
          post={changed[p.postId] ?? p}
          source="Official team"
          onChange={(n) => setChanged((c) => ({ ...c, [n.postId]: n }))}
        />
      ))}
    </section>
  );
}

function NewPeople({ onMore }: { onMore: () => void }) {
  const { data } = useConnectData<ConnectPeoplePage>('people?sort=newest&limit=12');
  const { openProfile } = useProfileViewer();
  const people = data?.items.filter((p) => p.relationship.connection !== 'connected').slice(0, 6);
  if (!people?.length) return null;
  return (
    <section aria-label="New here" className={card}>
      <h2 className="text-label font-semibold text-text">New here</h2>
      <ul className="mt-2 flex flex-col">
        {people.map(({ person }) => (
          <li key={person.userId}>
            <button
              type="button"
              onClick={() => openProfile(person.userId)}
              className="flex w-full min-w-0 items-center gap-3 rounded-xl px-1 py-2 text-start hover:bg-surface-raised"
            >
              <Avatar
                name={person.displayName}
                src={person.avatarUrl ? toApiUrl(person.avatarUrl) : null}
                size="sm"
              />
              <span className="min-w-0">
                <span className="block truncate text-label text-text">{person.displayName}</span>
                <span className="block truncate text-meta text-text-subtle">@{person.handle}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <Button variant="secondary" size="sm" className="mt-2 w-full" onClick={onMore}>
        Find people
      </Button>
    </section>
  );
}

/** My Space: who you are here, what waits for you, and every open section one tap away. */
export function ConnectHome({
  name,
  avatar,
  modules,
  unread,
  requests,
  onOpen,
}: {
  name: string;
  avatar?: string | null;
  modules: ModuleDef[];
  unread: number;
  requests: number;
  onOpen: (id: ModuleId) => void;
}) {
  const connect = useConnect()!;
  const reduce = useReducedMotion();
  const waits = [
    {
      id: 'messages' as const,
      icon: MessageSquare,
      n: unread,
      some: unread === 1 ? 'unread message' : 'unread messages',
      none: 'No unread messages',
      on: connect.has('messages'),
    },
    {
      id: 'people' as const,
      icon: UserRoundPlus,
      n: requests,
      some: requests === 1 ? 'person wants to connect' : 'people want to connect',
      none: 'No new requests',
      on: connect.has('network'),
    },
  ].filter((w) => w.on);
  const tiles = modules.filter((m) => !m.hidden && m.id !== 'network-home');
  return (
    <main
      data-testid="connect-home"
      className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-24 pt-4 sm:px-6 sm:pt-6 md:pb-8"
    >
      <h1 className="sr-only">My Space</h1>
      <div className="mx-auto grid max-w-6xl gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <section
          aria-label="You"
          className="relative overflow-hidden rounded-3xl bg-[linear-gradient(120deg,#0B4F3B,#0F6B4F_45%,#0F766E)] p-5 text-white sm:p-7 xl:col-span-2"
        >
          {[
            ['-top-16 end-10 size-52', 8],
            ['-bottom-24 end-52 size-64', 11],
          ].map(([place, s]) => (
            <motion.span
              key={place}
              aria-hidden
              className={cn('absolute rounded-full bg-white/10', place as string)}
              animate={reduce ? undefined : { y: [0, 14, 0] }}
              transition={{ duration: s as number, repeat: Infinity, ease: 'easeInOut' }}
            />
          ))}
          <div className="relative flex flex-wrap items-center gap-4">
            <AnimatedLogo mode="intro" className="order-first size-14 sm:order-last sm:size-20" />
            <span className="rounded-full bg-white/25 p-1">
              <Avatar name={name} src={avatar ?? null} size="lg" />
            </span>
            <div className="min-w-0 flex-1 basis-48">
              <p className="break-words font-display text-h2 font-bold">
                {greeting()}, {name.split(' ')[0]}!
              </p>
              <p className="text-label font-normal text-white/90">
                Welcome to SampConnect, your digital engagement space
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpen('profile')}
              className="min-h-11 rounded-full bg-white px-5 text-label font-semibold text-[#0F6B4F] hover:bg-white/90"
            >
              My profile
            </button>
          </div>
        </section>
        <div className="flex min-w-0 flex-col gap-4">
          {waits.length ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {waits.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => onOpen(w.id)}
                  className={cn(
                    card,
                    'flex items-center gap-3 text-start transition-shadow hover:shadow-md',
                  )}
                >
                  <span
                    className={cn(
                      'flex size-11 shrink-0 items-center justify-center rounded-2xl',
                      w.n ? 'bg-accent text-accent-fg' : 'bg-surface-raised text-text-muted',
                    )}
                  >
                    <w.icon className="size-5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1 text-label text-text">
                    {w.n ? `${w.n} ${w.some}` : w.none}
                  </span>
                  <ChevronRight
                    className="size-4 shrink-0 text-text-subtle rtl:-scale-x-100"
                    aria-hidden
                  />
                </button>
              ))}
            </div>
          ) : null}
          {connect.has('vibe') ? <Mood onMore={() => onOpen('vibe')} /> : null}
          <section aria-label="Explore" className={card}>
            <h2 className="text-label font-semibold text-text">Explore</h2>
            <ul className="mt-3 grid grid-cols-3 gap-1 sm:grid-cols-5">
              {tiles.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => onOpen(m.id)}
                    className="flex h-full w-full flex-col items-center gap-2 rounded-2xl p-2.5 text-center text-[12.5px] leading-tight text-text transition-colors hover:bg-surface-raised"
                  >
                    <SectionIcon
                      section={m.id}
                      icon={m.icon}
                      size={40}
                      space="network"
                      interactive
                    />
                    {m.label}
                  </button>
                </li>
              ))}
            </ul>
          </section>
          {connect.has('publish') ? <Latest onMore={() => onOpen('publish')} /> : null}
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          {connect.has('network') ? <NewPeople onMore={() => onOpen('people')} /> : null}
        </div>
      </div>
    </main>
  );
}
