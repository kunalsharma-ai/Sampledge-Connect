'use client';
import * as React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, Eye, EyeOff, HeartPulse, Megaphone, Users, UsersRound } from 'lucide-react';
import {
  VIBE_MOODS,
  type ConnectCommunity,
  type ConnectReaction,
  type ConnectVibe,
  type VibeMoodId,
} from '@sampledge/contracts';
import { Avatar, Button, StateView, cn, useToast } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { useConnectApi, useConnectData } from '@/lib/connect';
import { ScreenHeader, Tabs } from '../network/ui';
import { useProfileViewer } from '../profile/profile-viewer';
import { PostFeed, ReactionPicker } from './posts';

/** A section of Connect: its header, and one column that scrolls. */
export function ConnectScreen({
  children,
  wide,
  ...head
}: {
  section: string;
  icon: React.ComponentProps<typeof ScreenHeader>['icon'];
  title: string;
  subtitle: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <main className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0">
      <ScreenHeader {...head} />
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 py-4 sm:px-6 sm:py-6">
        <div className={cn('mx-auto flex flex-col gap-4', wide ? 'max-w-6xl' : 'max-w-2xl')}>
          {children}
        </div>
      </div>
    </main>
  );
}

/** Publish: what the platform's team tells everyone. Members read, react, vote and save. */
export function PublishScreen() {
  const [tab, setTab] = React.useState<'all' | 'saved'>('all');
  return (
    <ConnectScreen
      section="publish"
      icon={Megaphone}
      title="Publish"
      subtitle="Official updates from the team"
    >
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { id: 'all', label: 'All updates' },
          { id: 'saved', label: 'Saved' },
        ]}
      />
      <PostFeed
        key={tab}
        path={tab === 'saved' ? 'publish?saved=1' : 'publish'}
        source="Official team"
        empty={
          tab === 'saved'
            ? {
                title: 'Nothing saved yet',
                description: 'Tap the bookmark on an update to keep it here.',
              }
            : { title: 'No updates yet', description: 'News from the team will appear here.' }
        }
      />
    </ConnectScreen>
  );
}

const moodOf = (id: VibeMoodId) => VIBE_MOODS.find((m) => m.id === id)!;

/** Vibe: today's mood, your connections' moods, and the team's question of the day. */
export function VibeScreen() {
  const api = useConnectApi();
  const { toast } = useToast();
  const { openProfile } = useProfileViewer();
  const reduce = useReducedMotion();
  const { data, setData, error, reload } = useConnectData<ConnectVibe>('vibe');
  const [busy, setBusy] = React.useState(false);
  const act = async (method: string, path: string, body?: unknown) => {
    if (busy) return;
    setBusy(true);
    try {
      setData(await api<ConnectVibe>(method, path, body));
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const mine = data?.mine ?? null;
  const seenBy = mine?.seenBy ?? 'connections';
  return (
    <ConnectScreen
      section="vibe"
      icon={HeartPulse}
      title="Vibe"
      subtitle="Your mood today, and how your connections feel"
    >
      {error && !data ? (
        <StateView
          state="error"
          title="This could not load"
          description={error}
          action={<Button onClick={() => void reload()}>Try again</Button>}
        />
      ) : (
        <>
          <section
            aria-label="Your vibe today"
            className="rounded-3xl border border-border bg-gradient-to-br from-accent-soft to-surface p-4 sm:p-5"
          >
            <div className="flex items-center gap-4">
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={mine?.mood ?? 'none'}
                  aria-hidden
                  initial={reduce ? false : { scale: 0.3, rotate: -30, opacity: 0 }}
                  animate={{ scale: 1, rotate: 0, opacity: 1 }}
                  exit={{ scale: 0.5, opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 16 }}
                  className="flex size-16 shrink-0 items-center justify-center rounded-full bg-surface text-4xl shadow-md"
                >
                  {mine ? moodOf(mine.mood).emoji : '✨'}
                </motion.span>
              </AnimatePresence>
              <div className="min-w-0">
                <h2 className="font-display text-h3 text-text">
                  {mine ? `Feeling ${moodOf(mine.mood).label.toLowerCase()}` : 'How are you today?'}
                </h2>
                <p className="text-meta text-text-muted">
                  {mine
                    ? seenBy === 'me'
                      ? 'Only you see it. It clears tomorrow.'
                      : `Your connections see it until tomorrow.${mine.cheers ? ` ${mine.cheers} cheered you.` : ''}`
                    : 'Pick one. It clears tomorrow.'}
                </p>
              </div>
            </div>
            <div
              role="radiogroup"
              aria-label="Mood"
              className="mt-4 grid grid-cols-4 gap-2 sm:grid-cols-6"
            >
              {VIBE_MOODS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={mine?.mood === m.id}
                  disabled={!data}
                  onClick={() => void act('PUT', 'vibe/mood', { mood: m.id, seenBy })}
                  className={cn(
                    'flex min-h-[72px] flex-col items-center justify-center gap-1 rounded-2xl border bg-surface text-[12px] text-text transition-transform hover:-translate-y-0.5 motion-reduce:hover:translate-y-0',
                    mine?.mood === m.id ? 'border-accent ring-2 ring-accent' : 'border-border',
                  )}
                >
                  <span aria-hidden className="text-2xl leading-none">
                    {m.emoji}
                  </span>
                  {m.label}
                </button>
              ))}
            </div>
            {mine ? (
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    void act('PUT', 'vibe/mood', {
                      mood: mine.mood,
                      seenBy: seenBy === 'me' ? 'connections' : 'me',
                    })
                  }
                >
                  {seenBy === 'me' ? <Eye /> : <EyeOff />}
                  {seenBy === 'me' ? 'Show my connections' : 'Keep it to myself'}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void act('DELETE', 'vibe/mood')}>
                  Clear
                </Button>
              </div>
            ) : null}
          </section>
          <section aria-label="Your connections today">
            <h2 className="mb-2 px-1 text-label font-semibold text-text">Your connections today</h2>
            {!data ? (
              <div
                role="status"
                aria-label="Loading"
                className="h-20 animate-pulse rounded-2xl bg-surface-raised motion-reduce:animate-none"
              />
            ) : data.people.length ? (
              <ul className="grid gap-2 sm:grid-cols-2">
                {data.people.map((p) => (
                  <li
                    key={p.person.userId}
                    className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-3"
                  >
                    <button
                      type="button"
                      onClick={() => openProfile(p.person.userId)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-start"
                    >
                      <span className="relative shrink-0">
                        <Avatar
                          name={p.person.displayName}
                          src={p.person.avatarUrl ? toApiUrl(p.person.avatarUrl) : null}
                          size="md"
                        />
                        <span
                          aria-hidden
                          className="absolute -bottom-1 -end-1 text-lg leading-none"
                        >
                          {moodOf(p.mood).emoji}
                        </span>
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-label text-text">
                          {p.person.displayName}
                        </span>
                        <span className="block text-meta text-text-muted">
                          {moodOf(p.mood).label}
                        </span>
                      </span>
                    </button>
                    <ReactionPicker
                      mine={p.myCheer}
                      align="end"
                      label={`Cheer ${p.person.displayName}`}
                      onPick={(e: ConnectReaction | null) =>
                        e && void act('PUT', `vibe/people/${p.person.userId}/cheer`, { emoji: e })
                      }
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-2xl border border-dashed border-border p-5 text-center text-label font-normal text-text-muted">
                None of your connections shared a mood yet today.
              </p>
            )}
          </section>
          <section aria-label="Questions from the team">
            <h2 className="mb-2 px-1 text-label font-semibold text-text">
              Questions from the team
            </h2>
            <PostFeed
              path="vibe/questions"
              source="Official team"
              empty={{ title: 'No question today', description: 'The next one will appear here.' }}
            />
          </section>
        </>
      )}
    </ConnectScreen>
  );
}

/** Communities: made by the team. Members join, read, react and vote. */
export function ConnectCommunitiesScreen() {
  const api = useConnectApi();
  const { toast } = useToast();
  const { data, setData, error, reload } = useConnectData<{ items: ConnectCommunity[] }>(
    'communities',
  );
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const open = data?.items.find((c) => c.communityId === openId) ?? null;
  const setJoined = async (c: ConnectCommunity) => {
    setBusy(c.communityId);
    try {
      const r = await api<{ joined: boolean }>(
        'POST',
        `communities/${c.communityId}/${c.joined ? 'leave' : 'join'}`,
      );
      setData(
        (d) =>
          d && {
            items: d.items.map((x) =>
              x.communityId === c.communityId
                ? { ...x, joined: r.joined, members: x.members + (r.joined ? 1 : -1) }
                : x,
            ),
          },
      );
      if (r.joined) setOpenId(c.communityId);
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };
  const members = (n: number) => `${n} member${n === 1 ? '' : 's'}`;
  return (
    <ConnectScreen
      section="communities"
      icon={UsersRound}
      title="Communities"
      subtitle="Places run by the team. Join the ones you like."
      wide={!open}
    >
      {open ? (
        <>
          <section className="flex flex-wrap items-center gap-4 rounded-3xl border border-border bg-surface p-4 sm:p-5">
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Back to all communities"
              onClick={() => setOpenId(null)}
            >
              <ArrowLeft />
            </Button>
            <span aria-hidden className="text-4xl">
              {open.emoji}
            </span>
            <div className="min-w-0 flex-1 basis-40">
              <h2 className="break-words font-display text-h3 text-text">{open.name}</h2>
              <p className="break-words text-meta text-text-muted">{open.description}</p>
              <p className="mt-0.5 flex items-center gap-1 text-meta text-text-subtle">
                <Users className="size-3.5" aria-hidden /> {members(open.members)}
              </p>
            </div>
            <Button
              variant={open.joined ? 'secondary' : 'primary'}
              disabled={busy === open.communityId}
              onClick={() => void setJoined(open)}
            >
              {open.joined ? 'Leave' : 'Join'}
            </Button>
          </section>
          {open.joined ? (
            <PostFeed
              path={`communities/${open.communityId}/posts`}
              source={open.name}
              empty={{ title: 'No posts yet', description: 'The team posts here soon.' }}
            />
          ) : (
            <StateView
              state="empty"
              title="Join to see the posts"
              description="Only members of this community see what is posted here."
            />
          )}
        </>
      ) : error && !data ? (
        <StateView
          state="error"
          title="This could not load"
          description={error}
          action={<Button onClick={() => void reload()}>Try again</Button>}
        />
      ) : !data ? (
        <StateView state="loading" title="Loading communities" />
      ) : !data.items.length ? (
        <StateView
          state="empty"
          title="No communities yet"
          description="When the team opens one, you can join it here."
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.items.map((c) => (
            <li
              key={c.communityId}
              className="flex flex-col rounded-3xl border border-border bg-surface p-4 transition-shadow hover:shadow-md"
            >
              <button
                type="button"
                onClick={() => setOpenId(c.communityId)}
                className="flex flex-1 flex-col items-start gap-2 text-start"
              >
                <span
                  aria-hidden
                  className="flex size-14 items-center justify-center rounded-2xl bg-accent-soft text-3xl"
                >
                  {c.emoji}
                </span>
                <span className="break-words font-display text-h3 text-text">{c.name}</span>
                <span className="line-clamp-3 break-words text-meta text-text-muted">
                  {c.description}
                </span>
              </button>
              <div className="mt-3 flex items-center justify-between gap-2">
                <span className="text-meta text-text-subtle">{members(c.members)}</span>
                <Button
                  size="sm"
                  variant={c.joined ? 'secondary' : 'primary'}
                  disabled={busy === c.communityId}
                  onClick={() => (c.joined ? setOpenId(c.communityId) : void setJoined(c))}
                >
                  {c.joined ? 'Open' : 'Join'}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </ConnectScreen>
  );
}
