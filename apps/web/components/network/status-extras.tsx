'use client';
import * as React from 'react';
import { Check, Pencil, Plus, Search, Send, Smile, Trash2, Users } from 'lucide-react';
import {
  uuidv7,
  type NetworkPerson,
  type ShareStatusResult,
  type StatusComment,
  type StatusList,
  type StatusViewerEntry,
} from '@sampledge/contracts';
import {
  Avatar,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  cn,
  useToast,
  PersonLink,
} from '@sampledge/ui';
import type { AvatarStickerMessage, Connection } from '@sampledge/contracts';
import { toApiUrl } from '@/lib/config';
import { useNet, useNetwork } from '@/lib/network';
import { relativeShort } from '../workspace/helpers';
import { errorText } from './ui';
import { AvatarStickerDialog, AvatarStickerView } from '../avatar/stickers';

const photo = (p: NetworkPerson) => (p.avatarUrl ? toApiUrl(p.avatarUrl) : null);

/** A compact emoji palette for status text and comments. */
export const STATUS_EMOJI = [
  '😀',
  '😂',
  '🥹',
  '😍',
  '🥰',
  '😎',
  '🤩',
  '🥳',
  '😇',
  '🤗',
  '🤔',
  '😴',
  '😢',
  '😭',
  '😤',
  '😡',
  '🤯',
  '😱',
  '🙌',
  '👏',
  '🙏',
  '💪',
  '👍',
  '👋',
  '❤️',
  '🧡',
  '💛',
  '💚',
  '💙',
  '💜',
  '🖤',
  '🤍',
  '💔',
  '💯',
  '✨',
  '🔥',
  '🎉',
  '🎊',
  '🎂',
  '🎁',
  '🏆',
  '🥇',
  '🚀',
  '💡',
  '📈',
  '📊',
  '💼',
  '📅',
  '☕',
  '🍕',
  '🍰',
  '🌴',
  '🌸',
  '🌈',
  '☀️',
  '🌙',
  '⭐',
  '⚡',
  '🎵',
  '🎧',
  '📷',
  '🎬',
  '✈️',
  '🏖️',
  '🏔️',
  '🏡',
  '🐶',
  '🐱',
  '⚽',
  '🏏',
  '🎮',
  '📚',
];

export function EmojiGrid({
  onPick,
  className,
}: {
  onPick: (e: string) => void;
  className?: string;
}) {
  return (
    <div
      role="listbox"
      aria-label="Emoji"
      className={cn(
        'grid grid-cols-12 gap-0.5 rounded-lg border border-border bg-surface p-1.5',
        className,
      )}
    >
      {STATUS_EMOJI.map((e) => (
        <button
          key={e}
          type="button"
          role="option"
          aria-selected={false}
          aria-label={e}
          onClick={() => onPick(e)}
          className="grid size-7 place-items-center rounded-md text-[18px] transition-transform hover:scale-125 hover:bg-surface-raised"
        >
          {e}
        </button>
      ))}
    </div>
  );
}

/** Pick people from your connections (search, tick, chips). */
export function PeoplePicker({
  value,
  onChange,
  label,
}: {
  value: string[];
  onChange: (ids: string[]) => void;
  label: string;
}) {
  const { data } = useNet<Connection[]>('/v1/network/connections', ['connections']);
  const [q, setQ] = React.useState('');
  const people = (data ?? []).map((c) => c.person);
  const shown = people.filter(
    (p) =>
      !q ||
      p.displayName.toLowerCase().includes(q.toLowerCase()) ||
      p.handle.includes(q.toLowerCase()),
  );
  const toggle = (id: string) =>
    onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <div className="flex flex-col gap-2" aria-label={label}>
      <div className="relative">
        <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search your connections"
          className="pl-8"
          aria-label={`${label}: search`}
        />
      </div>
      <div className="max-h-44 overflow-y-auto rounded-md border border-border">
        {shown.length === 0 ? (
          <p className="p-3 text-meta text-text-subtle">
            {people.length ? 'Nobody matches' : 'Connect with people first'}
          </p>
        ) : (
          shown.map((p) => {
            const on = value.includes(p.userId);
            return (
              <button
                key={p.userId}
                type="button"
                role="checkbox"
                aria-checked={on}
                onClick={() => toggle(p.userId)}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-surface-raised"
              >
                <Avatar name={p.displayName} who={p.userId} src={photo(p)} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label text-text">
                    <PersonLink userId={p.userId} name={p.displayName} />
                  </span>
                  <span className="block truncate text-meta text-text-subtle">@{p.handle}</span>
                </span>
                <span
                  className={cn(
                    'grid size-5 place-items-center rounded-full border',
                    on ? 'border-accent bg-accent text-accent-fg' : 'border-border-strong',
                  )}
                >
                  {on ? <Check className="size-3" /> : null}
                </span>
              </button>
            );
          })
        )}
      </div>
      <p className="text-meta text-text-subtle">{value.length} selected</p>
    </div>
  );
}

/** Create and edit custom groups such as "Close friends". Synced to all your devices. */
export function StatusGroupsDialog({
  open,
  onOpenChange,
  seed,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** Open straight on a new group with this name (MySpace's Social Circles templates). */
  seed?: { name: string; emoji: string } | null;
}) {
  const net = useNetwork();
  const { toast } = useToast();
  const { data: lists } = useNet<StatusList[]>('/v1/network/status-lists', ['statusLists']);
  const [editing, setEditing] = React.useState<StatusList | 'new' | null>(null);
  const [name, setName] = React.useState('');
  const [emoji, setEmoji] = React.useState('💚');
  const [ids, setIds] = React.useState<string[]>([]);
  const start = (l: StatusList | 'new') => {
    setEditing(l);
    setName(l === 'new' ? 'Close friends' : l.name);
    setEmoji(l === 'new' ? '💚' : l.emoji);
    setIds(l === 'new' ? [] : l.members.map((m) => m.userId));
  };
  React.useEffect(() => {
    if (!open) return setEditing(null);
    if (!seed) return;
    setEditing('new');
    setName(seed.name);
    setEmoji(seed.emoji);
    setIds([]);
  }, [open, seed]);
  const save = async () => {
    try {
      if (editing === 'new')
        await net.act({
          method: 'POST',
          path: '/v1/network/status-lists',
          body: { clientListId: uuidv7(), name, emoji, userIds: ids },
          label: `New group ${name}`,
          scopes: ['statusLists'],
        });
      else if (editing)
        await net.act({
          method: 'PATCH',
          path: `/v1/network/status-lists/${editing.listId}`,
          body: { name, emoji, userIds: ids },
          label: `Update group ${name}`,
          scopes: ['statusLists'],
        });
      setEditing(null);
    } catch (e) {
      toast({ title: 'Couldn’t save the group', description: errorText(e), tone: 'danger' });
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={editing ? (editing === 'new' ? 'New group' : `Edit ${editing.name}`) : 'Your groups'}
        description="Share a status with just these people. Groups are private to you."
      >
        {editing ? (
          <div className="flex flex-col gap-4">
            <div className="flex gap-2">
              <Field label="Emoji" htmlFor="grp-emoji">
                <Input
                  id="grp-emoji"
                  value={emoji}
                  onChange={(e) => setEmoji(e.target.value.slice(0, 4))}
                  className="w-16 text-center text-[20px]"
                />
              </Field>
              <div className="flex-1">
                <Field label="Name" htmlFor="grp-name">
                  <Input
                    id="grp-name"
                    value={name}
                    maxLength={40}
                    onChange={(e) => setName(e.target.value)}
                  />
                </Field>
              </div>
            </div>
            <PeoplePicker value={ids} onChange={setIds} label="Members" />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setEditing(null)}>
                Back
              </Button>
              <Button onClick={() => void save()} disabled={!name.trim()}>
                Save group
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {(lists ?? []).map((l) => (
              <div
                key={l.listId}
                className="flex items-center gap-3 rounded-lg border border-border px-3 py-2"
              >
                <span className="text-[22px]">{l.emoji}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label text-text">{l.name}</span>
                  <span className="block text-meta text-text-subtle">
                    {l.members.length} {l.members.length === 1 ? 'person' : 'people'}
                  </span>
                </span>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Edit ${l.name}`}
                  onClick={() => start(l)}
                >
                  <Pencil />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Delete ${l.name}`}
                  onClick={() =>
                    void net.act({
                      method: 'DELETE',
                      path: `/v1/network/status-lists/${l.listId}`,
                      label: `Delete group ${l.name}`,
                      scopes: ['statusLists'],
                    })
                  }
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
            {(lists ?? []).length === 0 ? (
              <p className="flex items-center gap-2 rounded-lg bg-surface-raised p-3 text-meta text-text-muted">
                <Users className="size-4" /> No groups yet. Make one for close friends, family or
                your team.
              </p>
            ) : null}
            <Button variant="secondary" className="mt-2 self-start" onClick={() => start('new')}>
              <Plus /> New group
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Comments under a status, inside the viewer (dark surface). */
export function CommentsPanel({
  statusId,
  allowComments,
  onFocusChange,
}: {
  statusId: string;
  allowComments: boolean;
  onFocusChange?: (typing: boolean) => void;
}) {
  const net = useNetwork();
  const { toast } = useToast();
  const { data } = useNet<StatusComment[]>(`/v1/network/statuses/${statusId}/comments`, [
    'statuses',
  ]);
  const [text, setText] = React.useState('');
  const [emoji, setEmoji] = React.useState(false);
  const [stickers, setStickers] = React.useState(false);
  const end = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    // Braces: scrollIntoView returns a promise in new browsers, and an effect may not.
    void end.current?.scrollIntoView({ block: 'end' });
  }, [data?.length]);
  const send = async (sticker?: AvatarStickerMessage, stickerText?: string) => {
    const t = stickerText ?? text.trim();
    if (!t) return;
    if (!sticker) setText('');
    try {
      await net.act({
        method: 'POST',
        path: `/v1/network/statuses/${statusId}/comments`,
        body: {
          clientCommentId: uuidv7(),
          text: t,
          ...(sticker ? { avatarSticker: sticker } : {}),
        },
        label: 'Comment on status',
        scopes: ['statuses'],
      });
    } catch (e) {
      toast({ title: 'Couldn’t comment', description: errorText(e), tone: 'danger' });
    }
  };
  return (
    <div className="flex max-h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-1">
        {(data ?? []).length === 0 ? (
          <p className="py-6 text-center text-meta text-white/60">
            No comments yet. Say something nice.
          </p>
        ) : (
          (data ?? []).map((c) => (
            <div key={c.commentId} className="group flex items-start gap-2 py-1.5">
              <Avatar
                profileId={c.author.userId}
                name={c.author.displayName}
                src={photo(c.author)}
                size="sm"
              />
              <div className="min-w-0 flex-1 rounded-2xl bg-white/10 px-3 py-1.5">
                <p className="text-meta font-semibold text-white">
                  <PersonLink userId={c.author.userId} name={c.author.displayName} />{' '}
                  <span className="font-normal text-white/50">{relativeShort(c.createdAt)}</span>
                </p>
                {c.avatarSticker ? (
                  <AvatarStickerView sticker={c.avatarSticker} className="w-24" />
                ) : (
                  <p className="whitespace-pre-wrap text-label font-normal text-white [overflow-wrap:anywhere]">
                    {c.text}
                  </p>
                )}
              </div>
              {c.canDelete ? (
                <button
                  aria-label="Delete comment"
                  onClick={() =>
                    void net.act({
                      method: 'DELETE',
                      path: `/v1/network/statuses/${statusId}/comments/${c.commentId}`,
                      label: 'Delete comment',
                      scopes: ['statuses'],
                    })
                  }
                  className="mt-1 rounded-full p-1 text-white/40 opacity-0 hover:bg-white/10 hover:text-white group-hover:opacity-100 focus:opacity-100"
                >
                  <Trash2 className="size-3.5" />
                </button>
              ) : null}
            </div>
          ))
        )}
        <div ref={end} />
      </div>
      {allowComments ? (
        <>
          {emoji ? (
            <EmojiGrid
              className="mt-2 border-white/10 bg-black/60 [&_button:hover]:bg-white/10"
              onPick={(e) => setText((t) => t + e)}
            />
          ) : null}
          <form
            className="mt-2 flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <button
              type="button"
              aria-label="Emoji"
              onClick={() => setEmoji(!emoji)}
              className="rounded-full p-2 text-[18px] hover:bg-white/10"
            >
              😊
            </button>
            <button
              type="button"
              aria-label="Send an avatar sticker"
              title="Avatar stickers"
              onClick={() => setStickers(true)}
              className="rounded-full p-2 text-white/80 hover:bg-white/10"
              data-testid="avatar-sticker-button"
            >
              <Smile className="size-5" />
            </button>
            <Input
              value={text}
              maxLength={500}
              onFocus={() => onFocusChange?.(true)}
              onBlur={() => onFocusChange?.(false)}
              onChange={(e) => setText(e.target.value)}
              placeholder="Add a comment…"
              aria-label="Add a comment"
              className="border-white/20 bg-white/10 text-white placeholder:text-white/50"
            />
            <Button type="submit" size="icon" aria-label="Post comment" disabled={!text.trim()}>
              <Send />
            </Button>
          </form>
        </>
      ) : (
        <p className="mt-2 text-center text-meta text-white/50">Comments are off for this status</p>
      )}
      <AvatarStickerDialog
        open={stickers}
        onOpenChange={setStickers}
        onSend={(t, sticker) => send(sticker, t)}
      />
    </div>
  );
}

/** Who viewed your status, with each person's like and reaction. */
export function ViewersPanel({
  viewers,
  total = 0,
}: {
  viewers: StatusViewerEntry[] | null;
  /** Everybody who looked, also the ones who keep that to themselves. */
  total?: number;
}) {
  if (!viewers) return <p className="py-6 text-center text-meta text-white/60">Loading…</p>;
  const unnamed = Math.max(0, total - viewers.length);
  if (viewers.length === 0 && !unnamed)
    return <p className="py-6 text-center text-meta text-white/60">No views yet</p>;
  return (
    <div className="overflow-y-auto">
      {viewers.map((v) => (
        <div key={v.person.userId} className="flex items-center gap-2.5 py-1.5">
          <Avatar
            profileId={v.person.userId}
            name={v.person.displayName}
            src={photo(v.person)}
            size="sm"
          />
          <span className="min-w-0 flex-1">
            <PersonLink
              userId={v.person.userId}
              name={v.person.displayName}
              className="block truncate text-label text-white"
            />
            <span className="block text-meta text-white/50">{relativeShort(v.viewedAt)} ago</span>
          </span>
          {v.reaction ? <span className="text-[20px]">{v.reaction}</span> : null}
          {v.liked ? <span aria-label="Liked">❤️</span> : null}
        </div>
      ))}
      {unnamed ? (
        <p className="py-2 text-center text-meta text-white/60">
          {viewers.length ? 'And ' : ''}
          {unnamed} {unnamed === 1 ? 'person who keeps' : 'people who keep'} their views private
        </p>
      ) : null}
    </div>
  );
}

/** Send a status to people's direct messages (only those who can see it receive it). */
export function ShareStatusDialog({
  statusId,
  open,
  onOpenChange,
}: {
  statusId: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const net = useNetwork();
  const { toast } = useToast();
  const [ids, setIds] = React.useState<string[]>([]);
  const [note, setNote] = React.useState('');
  const send = async () => {
    try {
      const r = await net.act<ShareStatusResult>({
        method: 'POST',
        path: `/v1/network/statuses/${statusId}/share`,
        body: { clientActionId: uuidv7(), userIds: ids, note },
        label: 'Share status',
        scopes: [],
      });
      toast({
        title: r === null ? 'Share queued' : `Shared with ${r.sent.length}`,
        description:
          r && r.skipped.length
            ? `${r.skipped.length} can’t see this status, so it wasn’t sent to them.`
            : 'It’s in your direct messages.',
        tone: 'success',
      });
      setIds([]);
      setNote('');
      onOpenChange(false);
    } catch (e) {
      toast({ title: 'Couldn’t share', description: errorText(e), tone: 'danger' });
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Share status"
        description="Sent to their direct messages. People who can’t see this status won’t get it."
      >
        <div className="flex flex-col gap-3">
          <PeoplePicker value={ids} onChange={setIds} label="Send to" />
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Add a note (optional)"
          />
          <div className="flex justify-end">
            <Button onClick={() => void send()} disabled={ids.length === 0}>
              <Send /> Send
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
