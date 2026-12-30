'use client';
import * as React from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  Building2,
  Check,
  FolderKanban,
  Globe,
  Lock,
  Plus,
  Users,
  type LucideIcon,
} from 'lucide-react';
import {
  HUB_CHANNEL_TYPE_INFO,
  HUB_LEVELS,
  HUB_LEVEL_INFO,
  compactCount,
  hubCover,
  hubMentionQuery,
  hubTextParts,
  type HubChannel,
  type HubChannelType,
  type HubPerson,
  type HubRule,
} from '@sampledge/contracts';
import { Avatar, Button, PersonLink, cn, useToast } from '@sampledge/ui';
import { useHubActions, type HubFocus } from '@/lib/community-hub';
import { toApiUrl } from '@/lib/config';
import { useEngine } from '@/lib/engine';
import { errorText } from '../network/ui';
import { MenuItem, PopMenu } from '../posts/bits';
import { GroupIconView, type IconDraft } from '../workspace/groups/group-icon';
import './hub.css';

export const CARD = 'rounded-2xl border border-border bg-surface shadow-sm';
export const TYPE_ICON: Record<HubChannelType, LucideIcon> = {
  company: Building2,
  department: Users,
  project: FolderKanban,
  community: Globe,
  private: Lock,
};

/** What every post and comment in the hub needs to know about the workspace. */
export const HubInfo = React.createContext<{
  rules: HubRule[];
  /** Runs every channel, so a limit can count everywhere. */
  manager: boolean;
  channels: HubChannel[];
  /** The library is on here. */
  library: boolean;
}>({ rules: [], manager: false, channels: [], library: false });

export function useRun() {
  const { toast } = useToast();
  return React.useCallback(
    async (work: Promise<unknown>, fail: string, ok?: string): Promise<boolean> => {
      try {
        await work;
        if (ok) toast({ title: ok, tone: 'success' });
        return true;
      } catch (e) {
        toast({ title: fail, description: errorText(e), tone: 'danger' });
        return false;
      }
    },
    [toast],
  );
}

export function PersonFace({
  person,
  size = 'md',
}: {
  person: HubPerson;
  size?: 'xs' | 'sm' | 'md';
}) {
  return (
    <Avatar
      name={person.name}
      src={person.avatarUrl ? toApiUrl(person.avatarUrl) : null}
      size={size}
      profileId={person.userId || null}
    />
  );
}

type IconOf = Pick<HubChannel, 'name' | 'type' | 'icon' | 'cover'>;

/** The channel's own icon, or its first letters on its cover colours. */
export function ChannelIcon({
  channel,
  size = 32,
  className,
}: {
  channel: Omit<IconOf, 'icon'> & { icon: IconOf['icon'] | IconDraft };
  size?: number;
  className?: string;
}) {
  const round = { borderRadius: size * 0.28 };
  if (channel.icon)
    return (
      <span className={cn('inline-flex shrink-0 overflow-hidden', className)} style={round}>
        <GroupIconView icon={channel.icon} size={size} className="!rounded-none" />
      </span>
    );
  const c = hubCover(channel.cover);
  const words = channel.name
    .trim()
    .split(/[\s_.-]+/)
    .filter(Boolean);
  const letters = words.length > 1 ? words[0]![0]! + words[1]![0]! : (words[0] ?? '?').slice(0, 2);
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex shrink-0 items-center justify-center font-bold text-white',
        className,
      )}
      style={{
        ...round,
        width: size,
        height: size,
        fontSize: size * 0.36,
        background: `linear-gradient(135deg, ${c.from}, ${c.via})`,
      }}
    >
      {letters.toUpperCase()}
    </span>
  );
}

export function Cover({
  channel,
  className,
  children,
}: {
  channel: Pick<HubChannel, 'cover' | 'coverUrl'>;
  className?: string;
  children?: React.ReactNode;
}) {
  const c = hubCover(channel.cover);
  return (
    <div
      className={cn('relative overflow-hidden', className)}
      style={{ background: `linear-gradient(120deg, ${c.from}, ${c.via} 55%, ${c.to})` }}
    >
      {channel.coverUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={toApiUrl(channel.coverUrl)}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        <span
          aria-hidden
          className="absolute -right-10 -top-16 size-56 rounded-full bg-white/10 blur-[1px]"
        />
      )}
      {children}
    </div>
  );
}

export function TypeBadge({ type }: { type: HubChannelType }) {
  const Icon = TYPE_ICON[type];
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-surface-raised px-2 py-0.5 text-meta text-text-muted">
      <Icon className="size-3" aria-hidden />
      {HUB_CHANNEL_TYPE_INFO[type].label}
    </span>
  );
}

export const count = (n: number, one: string, many = `${one}s`) =>
  `${compactCount(n)} ${n === 1 ? one : many}`;

/** Follow, and once following, how loud the channel is. */
export function FollowButton({
  channel,
  size = 'sm',
}: {
  channel: HubChannel;
  size?: 'sm' | 'md';
}) {
  const act = useHubActions();
  const run = useRun();
  const [busy, setBusy] = React.useState(false);
  const [draft, setDraft] = React.useState<HubChannel['me'] | null>(null);
  React.useEffect(() => setDraft(null), [channel.me]);
  const me = draft ?? channel.me;
  const change = async (b: { follow?: boolean; level?: HubChannel['me']['level'] }) => {
    setBusy(true);
    setDraft({ ...me, following: b.follow ?? me.following, level: b.level ?? me.level });
    if (!(await run(act.follow(channel.channelId, b), 'Couldn’t change that'))) setDraft(null);
    setBusy(false);
  };
  if (!me.following)
    return (
      <Button
        size={size}
        variant="outline"
        disabled={busy || channel.archived}
        onClick={() => void change({ follow: true })}
        aria-label={`Follow ${channel.name}`}
      >
        <Plus /> Follow
      </Button>
    );
  const LevelIcon = me.level === 'muted' ? BellOff : me.level === 'all' ? BellRing : Bell;
  return (
    <PopMenu
      trigger={({ open, toggle }) => (
        <Button
          size={size}
          variant="secondary"
          onClick={toggle}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-label={`Following ${channel.name}, ${HUB_LEVEL_INFO[me.level].label}`}
        >
          <LevelIcon /> Following
        </Button>
      )}
      className="w-64"
    >
      {(close) => (
        <>
          {HUB_LEVELS.map((l) => (
            <MenuItem
              key={l}
              icon={me.level === l ? Check : NoIcon}
              hint={HUB_LEVEL_INFO[l].hint}
              onClick={() => {
                close();
                void change({ level: l });
              }}
            >
              {HUB_LEVEL_INFO[l].label}
            </MenuItem>
          ))}
          <hr className="my-1 border-border" />
          <MenuItem
            danger
            onClick={() => {
              close();
              void change({ follow: false });
            }}
          >
            Stop following
          </MenuItem>
        </>
      )}
    </PopMenu>
  );
}
const NoIcon = ({ className }: { className?: string }) => <span className={className} />;

/** Words with people, channels, hashtags and links you can open. */
export function HubText({
  text,
  mentions,
  channels,
  go,
  className,
}: {
  text: string;
  mentions: HubPerson[];
  channels?: Pick<HubChannel, 'channelId' | 'name'>[];
  go: (f: HubFocus) => void;
  className?: string;
}) {
  const parts = React.useMemo(
    () => hubTextParts(text, mentions, channels),
    [text, mentions, channels],
  );
  const look = 'font-medium text-accent hover:underline';
  return (
    <span className={cn('whitespace-pre-wrap break-words', className)}>
      {parts.map((p, i) =>
        p.t === 'text' ? (
          p.text
        ) : p.t === 'person' ? (
          <PersonLink key={i} userId={p.userId} name={p.text.slice(1)} className={look}>
            {p.text}
          </PersonLink>
        ) : p.t === 'tag' || p.t === 'channel' ? (
          <button
            key={i}
            type="button"
            className={look}
            onClick={() =>
              go(
                p.t === 'channel'
                  ? { view: 'channel', channelId: p.channelId }
                  : { view: 'tag', tag: p.text.slice(1).toLowerCase() },
              )
            }
          >
            {p.text}
          </button>
        ) : (
          <a
            key={i}
            href={p.text}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="break-all text-accent hover:underline"
          >
            {p.text.replace(/^https?:\/\//, '')}
          </a>
        ),
      )}
    </span>
  );
}

/** People who can be named in a channel: everyone at work, or just the members of a private one. */
export function useNameable(channelId: string | null, open: boolean) {
  const { directory, db } = useEngine();
  const [members, setMembers] = React.useState<string[] | null>(null);
  React.useEffect(() => {
    let on = true;
    setMembers(null);
    if (channelId && !open)
      void db.conversations.get(channelId).then((c) => on && setMembers(c?.memberIds ?? []));
    return () => {
      on = false;
    };
  }, [db, channelId, open]);
  return React.useMemo(
    () => [...directory.values()].filter((p) => open || members?.includes(p.userId)),
    [directory, members, open],
  );
}

/** A growing text box that offers people, and channels where they can be named, after `@`. */
export function MentionBox({
  value,
  onChange,
  people,
  channels,
  onSubmit,
  className,
  ...rest
}: {
  value: string;
  onChange: (v: string) => void;
  people: {
    userId: string;
    displayName: string;
    title?: string | null;
    avatarUrl?: string | null;
  }[];
  channels?: HubChannel[];
  /** Enter sends (Shift+Enter makes a line). Leave out for long texts. */
  onSubmit?: () => void;
} & Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange' | 'onSubmit'>) {
  const ref = React.useRef<HTMLTextAreaElement>(null);
  const list = React.useId();
  const [query, setQuery] = React.useState<ReturnType<typeof hubMentionQuery>>(null);
  const [at, setAt] = React.useState(0);
  const names = React.useRef<HTMLUListElement>(null);
  const caret = React.useRef<number | null>(null);
  const found = React.useMemo(() => {
    if (!query) return [];
    const q = query.query.toLowerCase();
    const starts = (n: string) => Number(!n.toLowerCase().startsWith(q));
    const first = <T,>(all: T[], name: (x: T) => string, most: number) =>
      all
        .filter((x) => name(x).toLowerCase().includes(q))
        .sort((a, b) => starts(name(a)) - starts(name(b)))
        .slice(0, most);
    return [
      ...first(people, (p) => p.displayName, 6).map((p) => ({
        id: p.userId,
        name: p.displayName,
        face: (
          <Avatar
            name={p.displayName}
            who={p.userId}
            src={p.avatarUrl ? toApiUrl(p.avatarUrl) : null}
            size="xs"
          />
        ),
      })),
      ...first(channels ?? [], (c) => c.name, 3).map((c) => ({
        id: c.channelId,
        name: c.name,
        face: <ChannelIcon channel={c} size={24} />,
      })),
    ];
  }, [query, people, channels]);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${Math.min(el.scrollHeight + 2, 360)}px`;
    if (caret.current !== null) {
      el.setSelectionRange(caret.current, caret.current);
      caret.current = null;
    }
  }, [value]);
  // In a dialog that scrolls, the names would open below its edge.
  const shown = found.length > 0;
  React.useEffect(() => {
    if (shown) names.current?.scrollIntoView({ block: 'nearest' });
  }, [shown]);
  const pick = (name: string) => {
    if (!query || !ref.current) return;
    const end = query.start + 1 + query.query.length;
    onChange(`${value.slice(0, query.start)}@${name} ${value.slice(end)}`);
    caret.current = query.start + name.length + 2;
    setQuery(null);
    ref.current.focus();
  };
  return (
    <div className="relative min-w-0 flex-1">
      <textarea
        {...rest}
        ref={ref}
        rows={1}
        value={value}
        role="combobox"
        aria-expanded={found.length > 0}
        aria-controls={list}
        aria-autocomplete="list"
        onChange={(e) => {
          onChange(e.target.value);
          setQuery(hubMentionQuery(e.target.value, e.target.selectionStart));
          setAt(0);
        }}
        onBlur={() => setTimeout(() => setQuery(null), 150)}
        onKeyDown={(e) => {
          if (found.length) {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const step = e.key === 'ArrowDown' ? 1 : found.length - 1;
              return setAt((i) => (i + step) % found.length);
            }
            if (e.key === 'Enter' || e.key === 'Tab') {
              e.preventDefault();
              return pick(found[at]!.name);
            }
            if (e.key === 'Escape') {
              e.stopPropagation();
              return setQuery(null);
            }
          }
          if (onSubmit && e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            onSubmit();
          }
        }}
        className={cn(
          'block w-full resize-none rounded-lg border border-border bg-surface px-3 py-2 text-body text-text placeholder:text-text-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
          className,
        )}
      />
      {found.length ? (
        <ul
          ref={names}
          id={list}
          role="listbox"
          aria-label={channels ? 'People and channels' : 'People'}
          className="absolute left-0 top-full z-50 mt-1 w-72 max-w-full overflow-hidden rounded-lg border border-border bg-surface p-1 shadow-lg"
        >
          {found.map((p, i) => (
            <li key={p.id} role="option" aria-selected={i === at}>
              <button
                type="button"
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(p.name)}
                className={cn(
                  'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-label text-text',
                  i === at ? 'bg-accent-soft' : 'hover:bg-surface-raised',
                )}
              >
                {p.face}
                <span className="truncate">{p.name}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** The people really named in a text, so a name that was deleted again isn't told. */
export const namedIn = (text: string, people: { userId: string; displayName: string }[]) => {
  const all = people.map((p) => ({ userId: p.userId, name: p.displayName }));
  return [...new Set(hubTextParts(text, all).flatMap((p) => (p.t === 'person' ? [p.userId] : [])))];
};

/** The channels really named in a text. */
export const channelsIn = (text: string, channels: HubChannel[]) => [
  ...new Set(
    hubTextParts(text, [], channels).flatMap((p) => (p.t === 'channel' ? [p.channelId] : [])),
  ),
];

/** Friendly blank screens. */
export function HubEmpty({
  icon: Icon,
  title,
  text,
  action,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  action?: React.ReactNode;
}) {
  return (
    <div className={cn(CARD, 'sc-hub-in flex flex-col items-center px-6 py-12 text-center')}>
      <span className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-accent-soft text-accent">
        <Icon className="size-8" aria-hidden />
      </span>
      <h3 className="text-h3 text-text">{title}</h3>
      <p className="mt-1 max-w-sm text-label font-normal text-text-muted">{text}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function PostSkeleton() {
  return (
    <div className={cn(CARD, 'p-4')} aria-hidden>
      <div className="flex gap-3">
        <span className="size-10 animate-pulse rounded-full bg-surface-raised" />
        <span className="flex-1 space-y-2 pt-1">
          <span className="block h-3 w-40 animate-pulse rounded bg-surface-raised" />
          <span className="block h-3 w-24 animate-pulse rounded bg-surface-raised" />
        </span>
      </div>
      <span className="mt-4 block h-3 w-full animate-pulse rounded bg-surface-raised" />
      <span className="mt-2 block h-3 w-2/3 animate-pulse rounded bg-surface-raised" />
    </div>
  );
}
