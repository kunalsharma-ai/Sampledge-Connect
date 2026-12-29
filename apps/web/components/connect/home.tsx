'use client';
import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ChevronRight, MessageSquare, UserRoundPlus } from 'lucide-react';
import { Avatar, cn } from '@sampledge/ui';
import { AnimatedLogo } from '@/components/brand';
import { useConnect } from '@/lib/connect';
import { PeopleYouMayKnow } from '../network/suggestions';
import type { ModuleId } from '../workspace/modules';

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

/** My Space: who you are here, what waits for you, and who you may know. */
export function ConnectHome({
  name,
  avatar,
  unread,
  requests,
  onOpen,
}: {
  name: string;
  avatar?: string | null;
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
  return (
    <main
      data-testid="connect-home"
      className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-24 pt-4 sm:px-6 sm:pt-6 md:pb-8"
    >
      <h1 className="sr-only">My Space</h1>
      <div className="mx-auto grid max-w-6xl gap-4">
        <section
          aria-label="You"
          className="relative overflow-hidden rounded-3xl bg-[linear-gradient(120deg,#0B4F3B,#0F6B4F_45%,#0F766E)] p-5 text-white sm:p-7"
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
                {greeting()},{' '}
                <span className="bg-gradient-to-r from-[#FFE9A8] via-[#FFC94D] to-[#FFE9A8] bg-clip-text text-transparent">
                  {name.split(' ')[0]}!
                </span>
              </p>
              <p className="text-label font-normal text-white/90">
                Your people are here. Let’s make today shine.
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
          {connect.has('network') ? (
            <PeopleYouMayKnow onMessage={null} onMore={() => onOpen('people')} />
          ) : null}
        </div>
      </div>
    </main>
  );
}
