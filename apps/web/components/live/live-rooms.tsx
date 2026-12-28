'use client';
import * as React from 'react';
import {
  Bell,
  BellOff,
  Pencil,
  Plus,
  Radio,
  Repeat,
  Send,
  Share2,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  LIVE_AUDIENCES,
  LIVE_CATEGORIES,
  LIVE_DESCRIPTION_MAX,
  LIVE_POST_MAX,
  LIVE_ROOM_IDEAS,
  liveCategoryLabel,
  liveCount,
  uuidv7,
  type LiveAudience,
  type LiveCategory,
  type LiveCommunityRoom,
  type LivePast,
  type LiveRoomPostPage,
  type LiveSetup,
} from '@sampledge/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  Switch,
  Textarea,
  cn,
  useToast,
} from '@sampledge/ui';
import { liveError, useLiveApi, useLiveData, useLiveLater, useLiveQueued } from '@/lib/live';
import { PersonLine } from '../network/ui';
import { CARD, LANGUAGES, SELECT, useKnownPeople } from './go-live';
import {
  EventCard,
  GRID,
  LiveSearch,
  LoadingCards,
  PastRow,
  RoomCard,
  Section,
  liveChip,
  liveWhen,
  roomTimes,
  type LiveNav,
} from './live-cards';
import { ZoneSelect, ownZone } from './live-plans';
import { ShareLiveDialog } from './live-share';
import { ModeratorList } from './live-together';
import { AudienceTag, CATEGORY_LOOK, LiveBadge, LiveState } from './live-ui';

export function RoomsTab({ nav, setup }: { nav: LiveNav; setup: LiveSetup | null }) {
  const { data, error, reload } = useLiveData<{ rooms: LiveCommunityRoom[] }>('/rooms', 60_000);
  const [q, setQ] = React.useState('');
  const [making, setMaking] = React.useState<{ name: string; category: LiveCategory } | null>(null);
  const rooms = (data?.rooms ?? []).filter((r) =>
    `${r.name} ${r.description} ${liveCategoryLabel(r.category)}`
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  );
  const may = !!setup?.rooms;
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <LiveSearch value={q} onChange={setQ} label="Search rooms" />
        {may ? (
          <Button
            className="ms-auto"
            onClick={() => setMaking({ name: '', category: 'discussion' })}
            data-testid="live-new-room"
          >
            <Plus /> New room
          </Button>
        ) : null}
      </div>
      {may ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-meta text-text-muted">Start with an idea</span>
          {LIVE_ROOM_IDEAS.map((i) => (
            <button
              key={i.name}
              type="button"
              className={liveChip(false)}
              onClick={() => setMaking({ ...i })}
            >
              {i.name}
            </button>
          ))}
        </div>
      ) : null}
      {rooms.length ? (
        <div className={GRID}>
          {rooms.map((r) => (
            <RoomCard key={r.roomId} room={r} onOpen={() => nav.room(r.roomId)} />
          ))}
        </div>
      ) : error && !data ? (
        <LiveState
          kind="error"
          title="Couldn’t load rooms"
          description={error}
          action={{ label: 'Try again', onClick: () => void reload() }}
        />
      ) : data ? (
        <LiveState
          kind="empty"
          title={q ? 'Nothing matches' : 'No rooms yet'}
          description="A room brings the same people together again and again: its own times, followers and discussion."
        />
      ) : (
        <LoadingCards />
      )}
      {making && setup ? (
        <RoomDialog
          setup={setup}
          start={making}
          onClose={() => setMaking(null)}
          onSaved={(r) => {
            setMaking(null);
            if (r) nav.room(r.roomId);
          }}
        />
      ) : null}
    </div>
  );
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function RoomDialog({
  room,
  start,
  setup,
  onClose,
  onSaved,
}: {
  room?: LiveCommunityRoom;
  start?: { name: string; category: LiveCategory };
  setup: LiveSetup;
  onClose: () => void;
  /** Null: kept here until there is a connection. */
  onSaved: (r: LiveCommunityRoom | null) => void;
}) {
  const later = useLiveLater();
  const { toast } = useToast();
  const id = React.useId();
  const [v, setV] = React.useState({
    name: room?.name ?? start?.name ?? '',
    description: room?.description ?? '',
    category: room?.category ?? start?.category ?? ('discussion' as LiveCategory),
    language: room?.language ?? setup.last?.language ?? 'en',
    audience:
      room?.audience ??
      ((setup.audiences.includes('public') ? 'public' : 'followers') as LiveAudience),
  });
  const [weekly, setWeekly] = React.useState(room ? !!room.times : true);
  const [times, setTimes] = React.useState(
    room?.times ?? { weekdays: [5], time: '19:00', timeZone: ownZone(), minutes: 60 },
  );
  const [busy, setBusy] = React.useState(false);
  const clientRoomId = React.useRef(uuidv7());
  const set = (p: Partial<typeof v>) => setV((x) => ({ ...x, ...p }));
  const ok = v.name.trim().length >= 2 && (!weekly || (times.weekdays.length && times.time));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={room ? 'Change the room' : 'New community room'}
        className="w-[min(600px,calc(100vw-2rem))]"
        data-testid="live-room-dialog"
      >
        <form
          className="max-h-[70vh] space-y-4 overflow-y-auto px-1"
          onSubmit={(e) => {
            e.preventDefault();
            setBusy(true);
            const body = { ...v, times: weekly ? times : null };
            void (
              room
                ? later<LiveCommunityRoom>(
                    'PATCH',
                    `/rooms/${room.roomId}`,
                    `Change the room “${v.name}”`,
                    body,
                  )
                : later<LiveCommunityRoom>('POST', '/rooms', `New room “${v.name}”`, {
                    ...body,
                    clientRoomId: clientRoomId.current,
                  })
            )
              .then((saved) => {
                if (!saved)
                  toast({
                    title: 'Kept on this device',
                    description: 'It is sent when you are connected again.',
                  });
                onSaved(saved);
              })
              .catch((err) => toast({ title: liveError(err), tone: 'danger' }))
              .finally(() => setBusy(false));
          }}
        >
          <Field label="Name" htmlFor={`${id}-n`}>
            <Input
              id={`${id}-n`}
              value={v.name}
              maxLength={60}
              onChange={(e) => set({ name: e.target.value })}
            />
          </Field>
          <Field label="What is it about? (optional)" htmlFor={`${id}-d`}>
            <Textarea
              id={`${id}-d`}
              rows={2}
              value={v.description}
              maxLength={LIVE_DESCRIPTION_MAX}
              onChange={(e) => set({ description: e.target.value })}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Category" htmlFor={`${id}-c`}>
              <select
                id={`${id}-c`}
                className={SELECT}
                value={v.category}
                onChange={(e) => set({ category: e.target.value as LiveCategory })}
              >
                {LIVE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Language" htmlFor={`${id}-l`}>
              <select
                id={`${id}-l`}
                className={SELECT}
                value={v.language}
                onChange={(e) => set({ language: e.target.value })}
              >
                {LANGUAGES.map((l) => (
                  <option key={l} value={l}>
                    {new Intl.DisplayNames('en', { type: 'language' }).of(l)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Who can join" htmlFor={`${id}-a`}>
              <select
                id={`${id}-a`}
                className={SELECT}
                value={v.audience}
                onChange={(e) => set({ audience: e.target.value as LiveAudience })}
              >
                {LIVE_AUDIENCES.filter(
                  (a) => setup.audiences.includes(a.id) && a.id !== 'group' && a.id !== 'private',
                ).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="flex items-center gap-3">
            <span className="flex-1 text-label text-text">
              Every week at a fixed time
              <span className="block text-meta font-normal text-text-muted">
                The next broadcast is planned for you, and followers are told
              </span>
            </span>
            <Switch label="Every week at a fixed time" checked={weekly} onChange={setWeekly} />
          </div>
          {weekly ? (
            <div className="space-y-3 rounded-xl border border-border p-3">
              <div className="flex flex-wrap gap-2" role="group" aria-label="Days">
                {DAYS.map((d, i) => {
                  const on = times.weekdays.includes(i);
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={on}
                      className={liveChip(on)}
                      onClick={() =>
                        setTimes((t) => ({
                          ...t,
                          weekdays: on
                            ? t.weekdays.filter((x) => x !== i)
                            : [...t.weekdays, i].sort(),
                        }))
                      }
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Time" htmlFor={`${id}-t`}>
                  <Input
                    id={`${id}-t`}
                    type="time"
                    value={times.time}
                    onChange={(e) => setTimes((t) => ({ ...t, time: e.target.value }))}
                  />
                </Field>
                <Field label="Minutes" htmlFor={`${id}-m`}>
                  <Input
                    id={`${id}-m`}
                    type="number"
                    min={5}
                    max={setup.maxMinutes}
                    value={times.minutes || ''}
                    onChange={(e) => setTimes((t) => ({ ...t, minutes: Number(e.target.value) }))}
                  />
                </Field>
                <Field label="Time zone" htmlFor={`${id}-z`}>
                  <ZoneSelect
                    id={`${id}-z`}
                    value={times.timeZone}
                    onChange={(timeZone) => setTimes((t) => ({ ...t, timeZone }))}
                  />
                </Field>
              </div>
            </div>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={busy} disabled={!ok} data-testid="live-room-save">
              {room ? 'Save' : 'Create room'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── one room ───────────────────────────────────────────────────────────────

export function RoomPage({
  id,
  nav,
  setup,
  onGone,
}: {
  id: string;
  nav: LiveNav;
  setup: LiveSetup | null;
  onGone: () => void;
}) {
  const api = useLiveApi();
  const { toast } = useToast();
  const { data, error, reload } = useLiveData<LiveCommunityRoom>(`/rooms/${id}`, 30_000);
  const later = useLiveLater();
  const queued = useLiveQueued();
  const past = useLiveData<{ items: LivePast[] }>(`/rooms/${id}/past`);
  const known = useKnownPeople();
  const [open, setOpen] = React.useState<'edit' | 'mods' | 'share' | 'delete' | null>(null);
  const run = (what: () => Promise<unknown>) =>
    what()
      .then(() => reload())
      .catch((e) => toast({ title: liveError(e), tone: 'danger' }));
  if (!data)
    return error ? (
      <LiveState
        kind="error"
        title="This room can’t be opened"
        description={error}
        action={{ label: 'Try again', onClick: () => void reload() }}
      />
    ) : (
      <div className="h-64 animate-pulse rounded-2xl bg-surface-raised" role="status" />
    );
  const follow = queued.findLast((a) => a.path.endsWith(`/rooms/${id}/follow`));
  // A follow that waits for a connection shows here already.
  const r = follow ? { ...data, following: follow.method === 'PUT' } : data;
  return (
    <div className="mx-auto max-w-5xl space-y-6" data-testid="live-room-page">
      <div
        className={cn(
          'rounded-3xl bg-gradient-to-br p-5 text-white sm:p-7',
          CATEGORY_LOOK[r.category],
        )}
      >
        <div className="flex flex-wrap items-start gap-4">
          <div className="min-w-0 flex-1 space-y-1">
            <h2 className="font-display text-h1 text-white">{r.name}</h2>
            {r.description ? <p className="text-label font-normal">{r.description}</p> : null}
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-meta">
              <span>{liveCategoryLabel(r.category)}</span>
              <AudienceTag audience={r.audience} />
              <span>{liveCount(r.followers)} following</span>
              <span>
                {r.sessions} {r.sessions === 1 ? 'broadcast' : 'broadcasts'} so far
              </span>
            </p>
            <p className="flex items-center gap-1 text-meta">
              <Repeat className="size-3.5" aria-hidden /> {roomTimes(r)}
            </p>
          </div>
          {r.liveId ? <LiveBadge /> : null}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {r.liveId ? (
            <Button
              className="bg-white text-[#0b1220] hover:bg-white/90"
              onClick={() => nav.watch(r.liveId!)}
            >
              <Radio /> Watch now
            </Button>
          ) : r.mayHost ? (
            <Button
              className="bg-white text-[#0b1220] hover:bg-white/90"
              onClick={() => nav.go({ room: r, event: r.next?.isHost ? r.next : undefined })}
              data-testid="live-room-go"
            >
              <Radio /> Go live in this room
            </Button>
          ) : null}
          {r.isOwner ? null : (
            <Button
              className="bg-white/15 text-white hover:bg-white/25"
              onClick={() =>
                void run(() =>
                  later(
                    r.following ? 'DELETE' : 'PUT',
                    `/rooms/${id}/follow`,
                    `${r.following ? 'Unfollow' : 'Follow'} “${r.name}”`,
                  ),
                )
              }
              data-testid="live-room-follow"
            >
              {r.following ? <BellOff /> : <Bell />} {r.following ? 'Unfollow' : 'Follow'}
            </Button>
          )}
          <Button
            className="bg-white/15 text-white hover:bg-white/25"
            onClick={() => setOpen('share')}
          >
            <Share2 /> Share
          </Button>
          {r.isOwner ? (
            <>
              <Button
                className="bg-white/15 text-white hover:bg-white/25"
                onClick={() => setOpen('mods')}
              >
                <ShieldCheck /> Moderators
              </Button>
              <Button
                className="bg-white/15 text-white hover:bg-white/25"
                onClick={() => setOpen('edit')}
              >
                <Pencil /> Change
              </Button>
              <Button
                className="bg-white/15 text-white hover:bg-white/25"
                onClick={() => setOpen('delete')}
              >
                <Trash2 /> Delete
              </Button>
            </>
          ) : null}
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Posts id={id} />
        <div className="space-y-6">
          {r.next ? (
            <Section title="Next" hint={liveWhen(r.next.startsAt)}>
              <EventCard event={r.next} onOpen={() => nav.event(r.next!.eventId)} />
            </Section>
          ) : null}
          <Section title="Who runs it">
            <div className={cn(CARD, 'space-y-3')}>
              <PersonLine person={r.owner} size="sm" />
              {r.moderators.map((m) => (
                <PersonLine key={m.person.userId} person={m.person} size="sm" />
              ))}
            </div>
          </Section>
          <Section title="Earlier">
            {past.data?.items.length ? (
              <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
                {past.data.items.map((p) => (
                  <PastRow key={p.liveId} past={p} nav={nav} />
                ))}
              </ul>
            ) : (
              <p className="text-label font-normal text-text-muted">
                Broadcasts of this room appear here.
              </p>
            )}
          </Section>
        </div>
      </div>
      {open === 'edit' && setup ? (
        <RoomDialog
          room={r}
          setup={setup}
          onClose={() => setOpen(null)}
          onSaved={() => {
            setOpen(null);
            void reload();
          }}
        />
      ) : null}
      {open === 'share' ? (
        <ShareLiveDialog
          id={id}
          title={r.name}
          limited={r.audience !== 'public'}
          onClose={() => setOpen(null)}
        />
      ) : null}
      {open === 'mods' ? (
        <Dialog open onOpenChange={(o) => !o && setOpen(null)}>
          <DialogContent
            title="Moderators of this room"
            description="They can also start its broadcasts."
          >
            <ModeratorList
              list={r.moderators}
              people={{ here: [], known: known ?? [] }}
              onSet={(userId, rights) =>
                run(() => api.req('PUT', `/rooms/${id}/moderators/${userId}`, { rights }))
              }
            />
          </DialogContent>
        </Dialog>
      ) : null}
      {open === 'delete' ? (
        <Dialog open onOpenChange={(o) => !o && setOpen(null)}>
          <DialogContent
            title={`Delete ${r.name}?`}
            description="Its discussion and planned broadcasts are erased for everyone. This can’t be undone."
          >
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setOpen(null)}>
                Keep it
              </Button>
              <Button
                variant="danger"
                onClick={() =>
                  void api
                    .req('DELETE', `/rooms/${id}`)
                    .then(onGone)
                    .catch((e) => toast({ title: liveError(e), tone: 'danger' }))
                }
              >
                Delete
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

function Posts({ id }: { id: string }) {
  const api = useLiveApi();
  const later = useLiveLater();
  const waiting = useLiveQueued().filter(
    (a) => a.method === 'POST' && a.path.endsWith(`/rooms/${id}/posts`),
  );
  const { toast } = useToast();
  const { data, reload } = useLiveData<LiveRoomPostPage>(`/rooms/${id}/posts`, 15_000);
  const [older, setOlder] = React.useState<LiveRoomPostPage | null>(null);
  const [text, setText] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const clientPostId = React.useRef(uuidv7());
  const posts = [
    ...(data?.posts ?? []),
    ...(older?.posts ?? []).filter((p) => !data?.posts.some((x) => x.postId === p.postId)),
  ];
  const next = older ? older.next : data?.next;
  const fail = (e: unknown) => toast({ title: liveError(e), tone: 'danger' });
  return (
    <Section title="Discussion">
      <form
        className={cn(CARD, 'space-y-3')}
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          setBusy(true);
          void later('POST', `/rooms/${id}/posts`, `Post “${text.trim().slice(0, 40)}”`, {
            clientPostId: clientPostId.current,
            text,
          })
            .then(() => {
              setText('');
              clientPostId.current = uuidv7();
              return reload();
            })
            .catch(fail)
            .finally(() => setBusy(false));
        }}
      >
        <Textarea
          rows={2}
          value={text}
          maxLength={LIVE_POST_MAX}
          onChange={(e) => setText(e.target.value)}
          placeholder="Write to everyone in this room"
          aria-label="Write to everyone in this room"
          data-testid="live-room-text"
        />
        <div className="flex justify-end">
          <Button type="submit" size="sm" loading={busy} disabled={!text.trim()}>
            <Send /> Post
          </Button>
        </div>
      </form>
      {waiting.map((a) => (
        <div key={a.id} className={cn(CARD, 'opacity-80')} data-testid="live-room-waiting">
          <p className="whitespace-pre-wrap break-words text-label font-normal text-text">
            {(a.body as { text: string }).text}
          </p>
          <p className="mt-1 text-meta text-text-muted">
            {a.state === 'failed'
              ? `Not sent. ${a.lastError}`
              : 'Sent when you are connected again'}
          </p>
        </div>
      ))}
      {posts.length ? (
        <ul className="space-y-3">
          {posts.map((p) => (
            <li key={p.postId} className={CARD} data-testid="live-room-post">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <PersonLine person={p.author} size="sm" />
                </div>
                <time dateTime={p.createdAt} className="shrink-0 text-meta text-text-subtle">
                  {liveWhen(p.createdAt)}
                </time>
                {p.canDelete ? (
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Delete this post"
                    title="Delete"
                    onClick={() =>
                      void api
                        .req('DELETE', `/rooms/${id}/posts/${p.postId}`)
                        .then(() => {
                          setOlder(
                            (o) =>
                              o && { ...o, posts: o.posts.filter((x) => x.postId !== p.postId) },
                          );
                          return reload();
                        })
                        .catch(fail)
                    }
                  >
                    <Trash2 />
                  </Button>
                ) : null}
              </div>
              <p className="mt-2 whitespace-pre-wrap break-words text-label font-normal text-text">
                {p.text}
              </p>
            </li>
          ))}
        </ul>
      ) : data ? (
        <p className="text-label font-normal text-text-muted">Nobody has written yet.</p>
      ) : null}
      {next ? (
        <Button
          variant="secondary"
          onClick={() =>
            void api
              .req<LiveRoomPostPage>('GET', `/rooms/${id}/posts?before=${encodeURIComponent(next)}`)
              .then((p) =>
                setOlder((o) => ({ posts: [...(o?.posts ?? []), ...p.posts], next: p.next })),
              )
              .catch(fail)
          }
        >
          Show earlier posts
        </Button>
      ) : null}
    </Section>
  );
}
