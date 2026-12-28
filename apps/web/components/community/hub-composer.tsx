'use client';
import * as React from 'react';
import { CalendarClock, ImagePlus, Paperclip, Plus, Siren, X } from 'lucide-react';
import {
  HUB_ADMIN_KINDS,
  HUB_ANNOUNCEMENTS,
  HUB_FILES_MAX,
  HUB_POLL_OPTIONS,
  HUB_WRITE_KINDS,
  HUB_POST_KIND_INFO,
  HUB_TEXT_MAX,
  HUB_TITLE_MAX,
  hubPostProblem,
  hubScheduleProblem,
  isUrgentAnnouncement,
  type HubAnnouncementCategory,
  uuidv7,
  type HubChannel,
  type HubPost,
  type HubPostKind,
  type WorldEvent,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Input, Switch, cn, useToast } from '@sampledge/ui';
import { useHubActions, useHubFiles } from '@/lib/community-hub';
import { toApiUrl } from '@/lib/config';
import { useEngine } from '@/lib/engine';
import { formatBytes } from '@/lib/uploads';
import { errorText } from '../network/ui';
import { PeoplePicker, selectClass } from '../workspace/work-ui';
import { useWorldList } from '@/lib/world';
import { EventCard, whenText } from '../calendy/world-card';
import { useHubEvents } from './hub-events';
import { KIND_ICON, QuotedPost } from './hub-post-card';
import { ChannelIcon, MentionBox, channelsIn, namedIn, useNameable } from './hub-ui';

/** How the composer opens. */
export interface Compose {
  channelId?: string | null;
  kind?: HubPostKind;
  files?: File[];
  /** Words to start with, such as a campaign's hashtag. */
  text?: string;
  edit?: HubPost;
  repost?: HubPost;
  /** An event of the calendar to tell people about. */
  event?: WorldEvent;
}

const EMPTY_POLL = { options: ['', ''], multiple: false, days: 7 as number | null };

/** What `<input type="datetime-local">` takes, in this device's time. */
export const localInput = (iso: string | null | undefined) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
export const isoOf = (local: string) => (local ? new Date(local).toISOString() : null);

/** Write, edit or share a post. A post that is out only lets its words change. */
export function HubComposer({
  start,
  channels,
  guidelines,
  departments,
  onClose,
  onDone,
}: {
  start: Compose;
  channels: HubChannel[];
  guidelines: string;
  departments: { departmentId: string; name: string }[];
  onClose: () => void;
  onDone: (p: HubPost | null) => void;
}) {
  const act = useHubActions();
  const { toast } = useToast();
  const { directory } = useEngine();
  const old = start.edit;
  const live = old?.status === 'published';
  const clientId = React.useRef(uuidv7());
  const writable = channels.filter((c) => c.can.post);
  const [channelId, setChannelId] = React.useState(
    old?.channel.channelId ??
      writable.find((c) => c.channelId === start.channelId)?.channelId ??
      (writable.length === 1 ? writable[0]!.channelId : ''),
  );
  const [kind, setKind] = React.useState<HubPostKind>(old?.kind ?? start.kind ?? 'update');
  const [title, setTitle] = React.useState(old?.title ?? '');
  const [text, setText] = React.useState(old?.text ?? start.text ?? '');
  const [comments, setComments] = React.useState(old?.commentsOn ?? true);
  const [peopleIds, setPeople] = React.useState(old?.people.map((p) => p.userId) ?? []);
  const [poll, setPoll] = React.useState(
    old?.poll
      ? {
          options: old.poll.options.map((o) => o.text),
          multiple: old.poll.multiple,
          days: 7 as number | null,
        }
      : EMPTY_POLL,
  );
  const [notice, setNotice] = React.useState(() => {
    const a = old?.announcement;
    return {
      category: (a?.category ?? 'general') as HubAnnouncementCategory,
      until: localInput(a?.expiresAt),
      mustAck: a?.mustAck ?? false,
      chosen: !!a?.target,
      groupIds: a?.target?.groupIds ?? [],
      userIds: a?.target?.userIds ?? [],
    };
  });
  const [event, setEvent] = React.useState<WorldEvent | null>(old?.event ?? start.event ?? null);
  const events = useHubEvents();
  const [when, setWhen] = React.useState(localInput(old?.publishAt));
  const [later, setLater] = React.useState(!!old?.publishAt);
  const [busy, setBusy] = React.useState<'draft' | 'post' | null>(null);
  const [problem, setProblem] = React.useState<string | null>(null);
  const files = useHubFiles(
    old?.media.map((m) => ({
      key: m.attachmentId,
      name: m.fileName,
      type: m.mimeType,
      size: m.sizeBytes,
      preview: m.url && m.mimeType.startsWith('image/') ? toApiUrl(m.url) : null,
      progress: 1,
      attachmentId: m.attachmentId,
      alt: m.alt,
      error: null,
    })),
  );
  const photos = React.useRef<HTMLInputElement>(null);
  const docs = React.useRef<HTMLInputElement>(null);
  const added = React.useRef(false);
  const { add } = files;
  React.useEffect(() => {
    // Once, also when React runs effects twice in development.
    if (added.current) return;
    added.current = true;
    start.files?.slice(0, HUB_FILES_MAX).forEach((f) => void add(f));
  }, [start.files, add]);

  const channel = channels.find((c) => c.channelId === channelId) ?? null;
  const people = useNameable(channelId || null, channel?.visibility !== 'invite');
  const kinds = HUB_WRITE_KINDS.filter(
    (k) => !HUB_ADMIN_KINDS.includes(k) || channel?.can.announce,
  );
  React.useEffect(() => {
    if (channel && HUB_ADMIN_KINDS.includes(kind) && !channel.can.announce) setKind('update');
  }, [channel, kind]);
  const urgent = isUrgentAnnouncement(notice.category);
  React.useEffect(() => {
    // Another channel, where this person may not send urgent notices.
    if (urgent && channel && !channel.can.urgent) setNotice((n) => ({ ...n, category: 'general' }));
  }, [urgent, channel]);

  const comingUp = useWorldList<WorldEvent>(
    kind === 'event' && !live ? '/discover?list=work&limit=50' : null,
  );

  const dirty =
    !live &&
    (!!title.trim() ||
      text.trim() !== (start.text ?? '').trim() ||
      files.items.length > 0 ||
      (kind === 'event' && !!event) ||
      poll.options.some((o) => o.trim()));

  const addFiles = (list: FileList | null) => {
    const room = HUB_FILES_MAX - files.items.length;
    const all = [...(list ?? [])];
    if (all.length > room)
      toast({ title: `A post can have up to ${HUB_FILES_MAX} files`, tone: 'info' });
    all.slice(0, room).forEach((f) => void files.add(f));
  };

  const save = async (how: 'draft' | 'post') => {
    setProblem(null);
    if (!channelId) return setProblem('Choose a channel first.');
    if (files.busy) return setProblem('Wait until the files are uploaded.');
    if (files.failed) return setProblem('A file couldn’t be uploaded. Remove it or add it again.');
    const options = poll.options.map((o) => o.trim()).filter(Boolean);
    const words = { title: title.trim(), text: text.trim() };
    if (how === 'post') {
      const p = hubPostProblem({
        ...words,
        kind,
        files: files.items.length,
        poll: { options },
        people: peopleIds.length,
        repost: !!start.repost || !!old?.repost,
        event: !!event,
      });
      if (p) return setProblem(p);
      if (
        kind === 'notice' &&
        !live &&
        notice.chosen &&
        !notice.groupIds.length &&
        !notice.userIds.length
      )
        return setProblem('Choose who the announcement is for.');
      if (later && !live) {
        const bad = hubScheduleProblem(new Date(when));
        if (bad) return setProblem(bad);
      }
    }
    const publishAt = how === 'post' && later && !live ? isoOf(when) : null;
    const mentionIds = namedIn(words.text, people);
    const channelIds = channelsIn(words.text, channels);
    const body = {
      channelId,
      kind,
      ...words,
      mentionIds,
      channelIds,
      comments,
      peopleIds: kind === 'appreciation' ? peopleIds : [],
      media: files.items.map((f) => ({ attachmentId: f.attachmentId!, alt: f.alt })),
      announcement:
        kind === 'notice'
          ? {
              category: notice.category,
              expiresAt: isoOf(notice.until),
              mustAck: notice.mustAck,
              target:
                notice.chosen && notice.groupIds.length + notice.userIds.length
                  ? { groupIds: notice.groupIds, userIds: notice.userIds }
                  : null,
            }
          : null,
      eventId: kind === 'event' ? (event?.eventId ?? null) : null,
      poll: kind === 'poll' && options.length >= HUB_POLL_OPTIONS.min ? { ...poll, options } : null,
    };
    setBusy(how);
    try {
      const saved = live
        ? await act.updatePost(old!.postId, {
            ...words,
            mentionIds,
            channelIds,
            comments,
            ...(kind === 'notice' ? { expiresAt: isoOf(notice.until) } : {}),
          })
        : old
          ? await act.updatePost(old.postId, {
              ...body,
              ...(publishAt || how === 'draft' ? { publishAt } : { publish: true as const }),
            })
          : await act.createPost({
              ...body,
              clientId: clientId.current,
              repostOf: start.repost?.postId ?? null,
              draft: how === 'draft',
              publishAt,
            });
      toast({
        title: !saved
          ? 'It goes out when you’re back online'
          : live
            ? 'Saved'
            : how === 'draft'
              ? 'Saved in Drafts'
              : publishAt
                ? 'Scheduled. It goes out by itself.'
                : `Posted in ${channel?.name ?? 'the channel'}`,
        tone: 'success',
      });
      onDone(saved);
      onClose();
    } catch (e) {
      setProblem(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const Kind = KIND_ICON[kind];
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent
        title={
          live
            ? 'Edit your post'
            : start.repost
              ? 'Share this post'
              : old
                ? old.status === 'scheduled'
                  ? 'Your scheduled post'
                  : 'Your draft'
                : 'New post'
        }
        className="flex w-[min(680px,calc(100vw-1rem))] flex-col overflow-hidden p-0"
        titleClassName="px-5 pt-5"
        bodyClassName="mt-3 flex min-h-0 flex-col"
        onInteractOutside={(e) => dirty && e.preventDefault()}
        data-testid="hub-composer"
      >
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-4">
          {live ? null : (
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex min-w-0 flex-1 items-center gap-2 text-label text-text-muted">
                {channel ? <ChannelIcon channel={channel} size={28} /> : null}
                <span className="sr-only">Channel</span>
                <select
                  className={cn(selectClass, 'min-w-40')}
                  value={channelId}
                  onChange={(e) => setChannelId(e.target.value)}
                >
                  <option value="">Choose a channel</option>
                  {writable.map((c) => (
                    <option key={c.channelId} value={c.channelId}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              {start.repost ? null : (
                <label className="flex items-center gap-2 text-text-muted">
                  <Kind className="size-[18px] shrink-0 text-accent" aria-hidden />
                  <span className="sr-only">Kind of post</span>
                  <select
                    className={cn(selectClass, 'w-auto')}
                    value={kind}
                    onChange={(e) => setKind(e.target.value as HubPostKind)}
                  >
                    {kinds.map((k) => (
                      <option key={k} value={k}>
                        {HUB_POST_KIND_INFO[k].label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}
          {writable.length || live ? null : (
            <p className="rounded-lg bg-warning/10 px-3 py-2 text-label font-normal text-warning">
              You can’t post in any channel yet. Join one in Discover first.
            </p>
          )}
          {start.repost ? null : (
            <Input
              value={title}
              maxLength={HUB_TITLE_MAX}
              onChange={(e) => setTitle(e.target.value)}
              aria-label="Headline"
              placeholder={kind === 'poll' ? 'Your question' : 'Headline (optional)'}
            />
          )}
          <MentionBox
            value={text}
            onChange={setText}
            people={people}
            channels={channels}
            maxLength={HUB_TEXT_MAX}
            aria-label="Your post"
            placeholder={
              start.repost
                ? 'Add your own words (optional)'
                : `${HUB_POST_KIND_INFO[kind].placeholder.replace(/(\w)$/, '$1.')} Use @ for people and channels, # for topics.`
            }
            className="min-h-28"
            autoFocus
          />

          {kind === 'poll' && !live ? (
            <fieldset className="space-y-2 rounded-xl border border-border p-3">
              <legend className="px-1 text-label text-text">Choices</legend>
              {poll.options.map((o, i) => (
                <div key={i} className="flex gap-2">
                  <Input
                    value={o}
                    maxLength={120}
                    aria-label={`Choice ${i + 1}`}
                    placeholder={`Choice ${i + 1}`}
                    onChange={(e) =>
                      setPoll({
                        ...poll,
                        options: poll.options.map((x, k) => (k === i ? e.target.value : x)),
                      })
                    }
                  />
                  {poll.options.length > HUB_POLL_OPTIONS.min ? (
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Remove choice ${i + 1}`}
                      onClick={() =>
                        setPoll({ ...poll, options: poll.options.filter((_, k) => k !== i) })
                      }
                    >
                      <X />
                    </Button>
                  ) : null}
                </div>
              ))}
              {poll.options.length < HUB_POLL_OPTIONS.max ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setPoll({ ...poll, options: [...poll.options, ''] })}
                >
                  <Plus /> Add a choice
                </Button>
              ) : null}
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-1 text-label font-normal text-text">
                <label className="flex items-center gap-2">
                  <Switch
                    label="Several answers"
                    checked={poll.multiple}
                    onChange={(multiple) => setPoll({ ...poll, multiple })}
                  />
                  Several answers
                </label>
                <label className="flex items-center gap-2">
                  Open for
                  <select
                    className={cn(selectClass, 'w-auto')}
                    value={poll.days ?? ''}
                    onChange={(e) =>
                      setPoll({ ...poll, days: e.target.value ? Number(e.target.value) : null })
                    }
                  >
                    <option value={1}>1 day</option>
                    <option value={3}>3 days</option>
                    <option value={7}>1 week</option>
                    <option value={14}>2 weeks</option>
                    <option value={30}>30 days</option>
                    <option value="">Until I close it</option>
                  </select>
                </label>
              </div>
            </fieldset>
          ) : null}

          {kind === 'appreciation' && !live ? (
            <div className="rounded-xl border border-border p-3">
              <p className="mb-2 text-label text-text">
                Who is it for?{' '}
                <span className="font-normal text-text-subtle">
                  {peopleIds.map((id) => directory.get(id)?.displayName).join(', ')}
                </span>
              </p>
              <PeoplePicker
                candidates={people.map((p) => p.userId)}
                picked={peopleIds}
                onChange={(ids) => setPeople(ids.slice(0, 20))}
                directory={directory}
                label="People to thank"
              />
            </div>
          ) : null}

          {kind === 'notice' && !start.repost ? (
            <fieldset
              className="space-y-3 rounded-xl border border-border p-3"
              data-testid="hub-notice"
            >
              <legend className="px-1 text-label text-text">Announcement</legend>
              {live ? null : (
                <>
                  <div role="radiogroup" aria-label="Kind" className="flex flex-wrap gap-1.5">
                    {HUB_ANNOUNCEMENTS.filter(
                      (a) => a.tone !== 'urgent' || channel?.can.urgent,
                    ).map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        role="radio"
                        aria-checked={notice.category === a.id}
                        onClick={() => setNotice({ ...notice, category: a.id })}
                        className={cn(
                          'h-8 rounded-full border px-3 text-meta font-medium',
                          notice.category === a.id
                            ? 'border-accent bg-accent-soft text-text'
                            : 'border-border text-text-muted hover:text-text',
                        )}
                      >
                        {a.emoji} {a.label}
                      </button>
                    ))}
                  </div>
                  {urgent ? (
                    <p className="flex gap-2 rounded-lg bg-danger/10 px-3 py-2 text-label font-normal text-text">
                      <Siren className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
                      Everyone it is for is told at once, also people who muted the channel or
                      turned on do not disturb. It stays on top of their screen until they read it.
                    </p>
                  ) : null}
                  <label className="block text-label text-text">
                    Who it is for
                    <select
                      className={cn(selectClass, 'mt-1')}
                      value={notice.chosen ? 'chosen' : 'all'}
                      onChange={(e) =>
                        setNotice({ ...notice, chosen: e.target.value === 'chosen' })
                      }
                    >
                      <option value="all">
                        Everyone who follows {channel?.name ?? 'the channel'}
                      </option>
                      <option value="chosen">Only teams and people I choose</option>
                    </select>
                  </label>
                  {notice.chosen ? (
                    <div className="space-y-3">
                      {departments.length ? (
                        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Teams">
                          {departments.map((d) => {
                            const on = notice.groupIds.includes(d.departmentId);
                            return (
                              <button
                                key={d.departmentId}
                                type="button"
                                aria-pressed={on}
                                onClick={() =>
                                  setNotice({
                                    ...notice,
                                    groupIds: on
                                      ? notice.groupIds.filter((x) => x !== d.departmentId)
                                      : [...notice.groupIds, d.departmentId],
                                  })
                                }
                                className={cn(
                                  'h-8 rounded-full border px-3 text-meta font-medium',
                                  on
                                    ? 'border-accent bg-accent-soft text-text'
                                    : 'border-border text-text-muted hover:text-text',
                                )}
                              >
                                {d.name}
                              </button>
                            );
                          })}
                        </div>
                      ) : null}
                      <PeoplePicker
                        candidates={people.map((p) => p.userId)}
                        picked={notice.userIds}
                        onChange={(userIds) => setNotice({ ...notice, userIds })}
                        directory={directory}
                        label="People it is for"
                      />
                      <p className="text-meta text-text-subtle">
                        Nobody else sees it, and it can’t be shared. People who can’t open this
                        channel don’t get it.
                      </p>
                    </div>
                  ) : null}
                  <label className="flex items-center gap-2 text-label font-normal text-text">
                    <Switch
                      label="Ask people to confirm that they read it"
                      checked={notice.mustAck}
                      onChange={(mustAck) => setNotice({ ...notice, mustAck })}
                    />
                    Ask people to confirm that they read it
                  </label>
                </>
              )}
              <label className="block text-label text-text">
                Ends <span className="font-normal text-text-subtle">(optional)</span>
                <Input
                  type="datetime-local"
                  className="mt-1"
                  value={notice.until}
                  onChange={(e) => setNotice({ ...notice, until: e.target.value })}
                />
              </label>
            </fieldset>
          ) : null}

          {kind === 'event' && !live ? (
            <div
              className="space-y-3 rounded-xl border border-border p-3"
              data-testid="hub-event-pick"
            >
              <div className="flex flex-wrap items-end gap-2">
                <label className="min-w-48 flex-1 text-label text-text">
                  Which event?
                  <select
                    className={cn(selectClass, 'mt-1')}
                    value={event?.eventId ?? ''}
                    onChange={(e) =>
                      setEvent(
                        comingUp.items?.find((x) => x.eventId === e.target.value) ??
                          (e.target.value ? event : null),
                      )
                    }
                  >
                    <option value="">
                      {comingUp.items
                        ? comingUp.items.length
                          ? 'Choose an event'
                          : 'No events coming up'
                        : 'Loading events'}
                    </option>
                    {event && !comingUp.items?.some((x) => x.eventId === event.eventId) ? (
                      <option value={event.eventId}>{event.title}</option>
                    ) : null}
                    {comingUp.items?.map((e) => (
                      <option key={e.eventId} value={e.eventId}>
                        {e.title}, {whenText(e)}
                      </option>
                    ))}
                  </select>
                </label>
                {events?.create ? (
                  <Button variant="outline" onClick={() => events.create!(setEvent)}>
                    <Plus /> New event
                  </Button>
                ) : null}
              </div>
              {event ? <EventCard e={event} onOpen={() => undefined} /> : null}
              <p className="text-meta text-text-subtle">
                Only people the event is shared with see it in the post.
              </p>
            </div>
          ) : null}

          {later && !live ? (
            <div className="flex flex-wrap items-end gap-2 rounded-xl border border-border p-3">
              <label className="min-w-48 flex-1 text-label text-text">
                Goes out on
                <Input
                  type="datetime-local"
                  className="mt-1"
                  value={when}
                  min={localInput(new Date().toISOString())}
                  onChange={(e) => setWhen(e.target.value)}
                />
              </label>
              <Button
                variant="ghost"
                onClick={() => {
                  setLater(false);
                  setWhen('');
                }}
              >
                Post now instead
              </Button>
              <p className="w-full text-meta text-text-subtle">
                Your time ({Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/_/g, ' ')}).
                Only you see it until then.
              </p>
            </div>
          ) : null}

          {files.items.length ? (
            <ul className="grid gap-2 sm:grid-cols-2" aria-label="Files">
              {files.items.map((f) => (
                <li
                  key={f.key}
                  className="flex gap-3 rounded-xl border border-border bg-surface-raised p-2"
                >
                  {f.preview && !f.type.startsWith('video/') ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={f.preview}
                      alt=""
                      className="size-16 shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <span className="flex size-16 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
                      <Paperclip className="size-5" aria-hidden />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-label text-text">{f.name}</p>
                    {f.error ? (
                      <p className="text-meta text-danger">{f.error}</p>
                    ) : !f.attachmentId ? (
                      <p className="text-meta text-text-subtle">
                        Uploading {Math.round(f.progress * 100)}%
                      </p>
                    ) : f.type.startsWith('image/') && !live ? (
                      <input
                        value={f.alt}
                        maxLength={300}
                        onChange={(e) => files.patch(f.key, { alt: e.target.value })}
                        aria-label={`Describe ${f.name}`}
                        placeholder="Describe the picture"
                        className="mt-1 w-full rounded border border-border bg-surface px-2 py-1 text-meta text-text"
                      />
                    ) : (
                      <p className="text-meta text-text-subtle">{formatBytes(f.size)}</p>
                    )}
                  </div>
                  {live ? null : (
                    <button
                      type="button"
                      aria-label={`Remove ${f.name}`}
                      onClick={() => files.remove(f.key)}
                      className="self-start rounded p-1 text-text-subtle hover:text-text"
                    >
                      <X className="size-4" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : null}
          {start.repost ? <QuotedPost post={start.repost} go={() => undefined} /> : null}
          {guidelines && !live ? (
            <details className="text-meta text-text-subtle">
              <summary className="cursor-pointer font-medium">Community guidelines</summary>
              <p className="mt-1 whitespace-pre-wrap">{guidelines}</p>
            </details>
          ) : null}
        </div>

        {problem ? (
          <p
            role="alert"
            className="border-t border-border bg-danger/10 px-5 py-2 text-label font-normal text-text"
          >
            {problem}
          </p>
        ) : null}
        <footer className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-3">
          {live || start.repost ? null : (
            <>
              <input
                ref={photos}
                type="file"
                accept="image/*,video/*"
                multiple
                hidden
                data-testid="hub-photos"
                onChange={(e) => {
                  addFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              <input
                ref={docs}
                type="file"
                multiple
                hidden
                onChange={(e) => {
                  addFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              <Button
                size="icon"
                variant="ghost"
                aria-label="Add photos or videos"
                onClick={() => photos.current?.click()}
              >
                <ImagePlus />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label="Add a file"
                onClick={() => docs.current?.click()}
              >
                <Paperclip />
              </Button>
            </>
          )}
          {live ? null : (
            <Button
              size="icon"
              variant={later ? 'secondary' : 'ghost'}
              aria-label="Schedule it for later"
              aria-pressed={later}
              onClick={() => {
                if (!later && !when)
                  setWhen(localInput(new Date(Date.now() + 3_600_000).toISOString()));
                setLater(!later);
              }}
            >
              <CalendarClock />
            </Button>
          )}
          <label className="flex items-center gap-2 text-label font-normal text-text-muted">
            <Switch checked={comments} onChange={setComments} label="Comments" /> Comments
          </label>
          <span className="ml-auto flex gap-2">
            {live || start.repost ? null : (
              <Button
                variant="ghost"
                disabled={!dirty || !!busy}
                loading={busy === 'draft'}
                onClick={() => void save('draft')}
              >
                Save draft
              </Button>
            )}
            <Button disabled={!!busy} loading={busy === 'post'} onClick={() => void save('post')}>
              {live ? 'Save' : later ? 'Schedule' : start.repost ? 'Share' : 'Post'}
            </Button>
          </span>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
