'use client';
import * as React from 'react';
import { motion } from 'motion/react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  AtSign,
  BellOff,
  CheckSquare,
  ChevronRight,
  Hash,
  MessagesSquare,
  Lock,
  MoreHorizontal,
  Plus,
  Search,
  Settings2,
  Star,
  Users,
  X,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { SectionIcon } from '../section/section-identity';
import {
  CHAT_FILTER_LABEL,
  chatFilterCounts,
  inChatFilter,
  type ChatFilter,
  PERSONAL_SPACE_LABEL,
  PERSONAL_SPACE_NAME,
  PERSONAL_SPACE_SUBTITLE,
  type Conversation,
  type SearchResponse,
} from '@sampledge/contracts';
import { useProfileViewer } from '../profile/profile-viewer';
import { Avatar, Button, Kbd, Skeleton, Tooltip, UnreadCounter, cn, useToast } from '@sampledge/ui';
import { useEngine, type DirectoryEntry } from '@/lib/engine';
import { useAuth } from '@/lib/auth';
import { apiRequest } from '@/lib/api';
import { useArchive, useFavourite } from '@/lib/chat-spaces';
import { openLifecycle } from '@/lib/message-lifecycle';
import { avatarOf, conversationTitle, relativeShort } from './helpers';
import { FeatureHelp } from '../feature-help';
import { ArchiveSettingsDialog, PersonalSpaceIcon } from './chat-spaces';

type View = 'main' | 'archived';

export function ConversationList({
  conversations,
  activeId,
  onSelect,
  me,
  directory,
  unread,
  onNew,
  onOpenPalette,
  filter,
}: {
  conversations: Conversation[] | undefined;
  activeId: string | null;
  onSelect: (id: string) => void;
  me: string;
  directory: Map<string, DirectoryEntry>;
  unread: Map<string, number>;
  onNew: () => void;
  onOpenPalette: () => void;
  filter: 'all' | 'channels';
}) {
  const [q, setQ] = React.useState('');
  const [view, setView] = React.useState<View>('main');
  const [selecting, setSelecting] = React.useState(false);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [settings, setSettings] = React.useState(false);
  const [chip, setChip] = React.useState<Exclude<ChatFilter, 'archived'>>('all');
  const archive = useArchive();
  const favourite = useFavourite();
  const { toast } = useToast();
  const { state } = useEngine();

  React.useEffect(() => {
    setSelecting(false);
    setSelected(new Set());
  }, [view, filter]);

  // Delete chat (for me) hides it until a new message arrives.
  const all = (conversations ?? []).filter((c) => !c.myDeletedAt);
  const personal = all.find((c) => c.kind === 'personal') ?? null;
  const archived = all.filter((c) => c.kind !== 'personal' && !!c.myArchivedAt);
  const archivedUnread = archived.reduce((n, c) => n + (unread.get(c.conversationId) ?? 0), 0);
  const matches = (c: Conversation) =>
    !q || conversationTitle(c, me, directory).toLowerCase().includes(q.toLowerCase());
  const byRecent = (a: Conversation, b: Conversation) =>
    (b.lastMessageAt ?? b.createdAt).localeCompare(a.lastMessageAt ?? a.createdAt);

  const counts = chatFilterCounts(all, me, (c) => unread.get(c.conversationId) ?? 0);
  const chipOn = view === 'main' && filter === 'all' ? chip : 'all';
  const list = (view === 'archived' ? archived : all)
    .filter((c) => c.kind !== 'personal')
    .filter((c) => (view === 'archived' ? true : !c.myArchivedAt))
    .filter((c) =>
      view === 'archived' || chipOn === 'all'
        ? true
        : inChatFilter(c, chipOn, unread.get(c.conversationId) ?? 0),
    )
    .filter((c) => (filter === 'channels' ? c.kind.startsWith('channel') : true))
    .filter(matches)
    .sort(byRecent);

  const sections: { title: string; items: Conversation[] }[] =
    view === 'archived'
      ? [{ title: 'Archived chats', items: list }]
      : chipOn !== 'all'
        ? [
            {
              title:
                chipOn === 'groups'
                  ? `${counts.groups} groups and channels · ${counts.groupsCreated} created by you`
                  : chipOn === 'unread'
                    ? `${counts.unread} unread chats · ${counts.unreadMessages} messages`
                    : `${counts.favourites} favourites`,
              items: list,
            },
          ]
        : [
            { title: 'Channels', items: list.filter((c) => c.kind.startsWith('channel')) },
            { title: 'Direct messages', items: list.filter((c) => c.kind === 'dm') },
            { title: 'Groups', items: list.filter((c) => c.kind === 'group') },
          ];
  const shownSections = sections.filter((s) => s.items.length > 0);
  const showPersonal =
    view === 'main' &&
    filter === 'all' &&
    (chipOn === 'all' || (chipOn === 'favourites' && !!personal?.myFavouriteAt)) &&
    !!personal &&
    (!q || `${PERSONAL_SPACE_NAME} personal notes`.toLowerCase().includes(q.toLowerCase()));
  const showArchivedEntry =
    view === 'main' && filter === 'all' && chipOn === 'all' && archived.length > 0 && !q;

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const applyBulk = async () => {
    const ids = [...selected];
    if (!ids.length) return;
    const toArchive = view === 'main';
    await archive(ids, toArchive);
    toast({
      title: toArchive
        ? `${ids.length} chat${ids.length === 1 ? '' : 's'} archived`
        : `${ids.length} chat${ids.length === 1 ? '' : 's'} restored`,
      tone: 'success',
    });
    setSelecting(false);
    setSelected(new Set());
  };
  const archiveOne = async (c: Conversation, on: boolean) => {
    await archive([c.conversationId], on);
    toast({
      title: on ? 'Chat archived' : 'Chat restored to your list',
      description: on ? 'Find it in Archived at the top of your chats.' : undefined,
      tone: 'success',
    });
  };

  return (
    <aside
      aria-label="Conversations"
      data-app-sidebar
      className="flex h-full w-full flex-col border-r border-border bg-surface/60 backdrop-blur-xl lg:w-[320px] lg:shrink-0"
    >
      <div className="flex h-[60px] items-center justify-between gap-2 px-4">
        {view === 'archived' ? (
          <div className="flex min-w-0 items-center gap-2">
            <button
              onClick={() => setView('main')}
              aria-label="Back to all chats"
              className="-ml-1 rounded-sm p-1 text-text-muted hover:bg-surface-raised hover:text-text"
            >
              <ArrowLeft className="size-4" />
            </button>
            <h2 className="font-display text-h3 text-text">Archived Chats</h2>
          </div>
        ) : (
          <div className="flex min-w-0 items-center gap-2">
            <SectionIcon
              section={filter === 'channels' ? 'channels' : 'messages'}
              icon={filter === 'channels' ? Hash : MessagesSquare}
              size={30}
              interactive
            />
            <h2 className="truncate whitespace-nowrap font-display text-h3 text-text">
              {filter === 'channels' ? 'Teams & Channels' : 'Messages'}
            </h2>
            <FeatureHelp id={filter === 'channels' ? 'channels' : 'messages'} />
          </div>
        )}
        <div className="flex items-center gap-1">
          {view === 'archived' ? (
            <Tooltip content="Chat settings" side="bottom">
              <button
                onClick={() => setSettings(true)}
                aria-label="Chat settings"
                className="flex size-8 items-center justify-center rounded-md text-text-muted hover:bg-surface-raised hover:text-text"
              >
                <Settings2 className="size-4" />
              </button>
            </Tooltip>
          ) : null}
          <Tooltip content="Recently Deleted" side="bottom">
            <button
              onClick={() => openLifecycle({ kind: 'recently-deleted' })}
              aria-label="Recently Deleted"
              data-testid="open-recently-deleted"
              className="flex size-8 items-center justify-center rounded-md text-text-muted hover:bg-surface-raised hover:text-text"
            >
              <RotateCcw className="size-4" />
            </button>
          </Tooltip>
          <Tooltip content={selecting ? 'Cancel selection' : 'Select chats'} side="bottom">
            <button
              onClick={() => {
                setSelecting(!selecting);
                setSelected(new Set());
              }}
              aria-label={selecting ? 'Cancel selection' : 'Select chats'}
              aria-pressed={selecting}
              className={cn(
                'flex size-8 items-center justify-center rounded-md text-text-muted hover:bg-surface-raised hover:text-text',
                selecting && 'bg-accent-soft text-accent',
              )}
            >
              {selecting ? <X className="size-4" /> : <CheckSquare className="size-4" />}
            </button>
          </Tooltip>
          {view === 'main' ? (
            <Tooltip content="New conversation" side="bottom">
              <button
                onClick={onNew}
                aria-label="New conversation"
                className="flex size-8 items-center justify-center rounded-md bg-accent-soft text-accent transition-transform hover:-translate-y-px"
              >
                <Plus className="size-4" />
              </button>
            </Tooltip>
          ) : null}
        </div>
      </div>
      <div className="px-4 pb-3">
        <div className="flex h-9 items-center gap-2 rounded-md border border-border bg-surface-sunken px-2.5 focus-within:border-accent">
          <Search className="size-4 text-text-subtle" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={view === 'archived' ? 'Search archived chats' : 'Find a conversation'}
            aria-label={view === 'archived' ? 'Search archived chats' : 'Find a conversation'}
            className="h-full min-w-0 flex-1 bg-transparent text-label font-normal text-text outline-none placeholder:text-text-subtle"
          />
          {view === 'main' ? (
            <button
              onClick={onOpenPalette}
              className="hidden sm:block"
              aria-label="⌘K Open command palette"
              title="Open command palette"
            >
              <Kbd>⌘K</Kbd>
            </button>
          ) : null}
        </div>
      </div>
      {view === 'main' && filter === 'all' ? (
        <div
          role="tablist"
          aria-label="Filter chats"
          className="flex gap-1.5 overflow-x-auto px-4 pb-3 [scrollbar-width:none]"
        >
          {(['all', 'unread', 'favourites', 'groups', 'archived'] as const).map((f) => {
            const n =
              f === 'unread'
                ? counts.unread
                : f === 'favourites'
                  ? counts.favourites
                  : f === 'groups'
                    ? counts.groups
                    : f === 'archived'
                      ? counts.archived
                      : 0;
            const on = f !== 'archived' && chip === f;
            return (
              <button
                key={f}
                role="tab"
                aria-selected={on}
                onClick={() => (f === 'archived' ? setView('archived') : setChip(f))}
                title={
                  f === 'groups'
                    ? `${counts.groups} groups and channels, ${counts.groupsCreated} created by you`
                    : undefined
                }
                className={cn(
                  'flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-meta transition-colors',
                  on
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border text-text-muted hover:bg-surface-raised hover:text-text',
                )}
              >
                {f === 'favourites' ? <Star className="size-3" /> : null}
                {f === 'archived' ? <Archive className="size-3" /> : null}
                {CHAT_FILTER_LABEL[f]}
                {f !== 'all' && n > 0 ? (
                  <span
                    className={cn(
                      'rounded-full px-1.5 text-[10px] font-semibold',
                      on ? 'bg-accent text-accent-fg' : 'bg-surface-raised text-text-muted',
                    )}
                  >
                    {n}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
      {view === 'archived' ? (
        <p className="px-5 pb-2 text-meta text-text-subtle">
          Only you see these. Messages and files stay as they are.
        </p>
      ) : null}
      <div className="flex-1 overflow-y-auto px-2 pb-4">
        {conversations === undefined ? (
          <div className="space-y-2 px-2">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-14" />
            ))}
          </div>
        ) : (
          <>
            {showPersonal || showArchivedEntry ? (
              <ul className="mb-2 flex flex-col gap-0.5" aria-label="Chat spaces">
                {showPersonal ? (
                  <li>
                    <button
                      onClick={() => onSelect(personal!.conversationId)}
                      aria-current={personal!.conversationId === activeId ? 'true' : undefined}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left transition-colors',
                        personal!.conversationId === activeId
                          ? 'border border-border-strong bg-surface-raised shadow-sm'
                          : 'hover:bg-surface-raised',
                      )}
                    >
                      <PersonalSpaceIcon me={me} directory={directory} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2 text-label text-text">
                          <span className="truncate">{PERSONAL_SPACE_NAME}</span>
                          <span className="shrink-0 text-meta text-text-subtle">
                            {relativeShort(personal!.lastMessageAt)}
                          </span>
                        </span>
                        <span className="flex items-center gap-1.5 truncate text-meta text-text-subtle">
                          <span className="shrink-0 rounded-full bg-accent-soft px-1.5 text-[10px] font-semibold text-text">
                            {PERSONAL_SPACE_LABEL}
                          </span>
                          <span className="truncate">{PERSONAL_SPACE_SUBTITLE}</span>
                        </span>
                      </span>
                    </button>
                  </li>
                ) : null}
                {showArchivedEntry ? (
                  <li>
                    <button
                      onClick={() => setView('archived')}
                      className="flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left transition-colors hover:bg-surface-raised"
                    >
                      <span className="flex size-8 items-center justify-center rounded-md border border-border bg-surface-sunken text-text-muted">
                        <Archive className="size-3.5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-label text-text">Archived</span>
                        <span className="block truncate text-meta text-text-subtle">
                          {archived.length} chat{archived.length === 1 ? '' : 's'}
                        </span>
                      </span>
                      <UnreadCounter count={archivedUnread} />
                      <ChevronRight className="size-4 text-text-subtle" />
                    </button>
                  </li>
                ) : null}
              </ul>
            ) : null}
            {shownSections.length === 0 ? (
              <p className="px-3 py-8 text-center text-label font-normal text-text-subtle">
                {view === 'archived'
                  ? q
                    ? 'No archived chats match.'
                    : 'No archived chats. Archive a chat from its ⋯ menu.'
                  : chipOn === 'unread'
                    ? 'You’re all caught up.'
                    : chipOn === 'favourites'
                      ? 'No favourites yet. Add one from a chat’s ⋯ menu.'
                      : chipOn === 'groups'
                        ? 'No groups yet.'
                        : q
                          ? 'No conversations match.'
                          : 'No conversations yet. Start one with +.'}
              </p>
            ) : (
              shownSections.map((s) => (
                <div key={s.title} className="mb-3">
                  <p className="px-3 pb-1 pt-2 text-overline uppercase text-text-subtle">
                    {s.title}
                  </p>
                  <ul className="flex flex-col gap-0.5">
                    {s.items.map((c) => (
                      <Row
                        key={c.conversationId}
                        c={c}
                        me={me}
                        directory={directory}
                        active={c.conversationId === activeId}
                        count={unread.get(c.conversationId) ?? 0}
                        selecting={selecting}
                        selected={selected.has(c.conversationId)}
                        onClick={() =>
                          selecting ? toggle(c.conversationId) : onSelect(c.conversationId)
                        }
                        onArchive={(on) => void archiveOne(c, on)}
                        onFavourite={(on) => {
                          void favourite([c.conversationId], on);
                          toast({
                            title: on ? 'Added to favourites' : 'Removed from favourites',
                            tone: 'success',
                          });
                        }}
                        onSelectMode={() => {
                          setSelecting(true);
                          setSelected(new Set([c.conversationId]));
                        }}
                      />
                    ))}
                  </ul>
                </div>
              ))
            )}
            {view === 'archived' && q.trim().length >= 2 && state.connectivity === 'online' ? (
              <ArchivedMessageSearch q={q.trim()} onOpen={onSelect} />
            ) : null}
          </>
        )}
      </div>
      {selecting ? (
        <div className="flex items-center gap-2 border-t border-border bg-surface px-4 py-3">
          <span className="flex-1 text-label text-text">{selected.size} selected</span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setSelected(new Set(list.map((c) => c.conversationId)))}
          >
            All
          </Button>
          {view === 'main' ? (
            <Button
              size="sm"
              variant="secondary"
              disabled={!selected.size}
              aria-label="Add selected to favourites"
              onClick={() => {
                void favourite([...selected], true);
                toast({ title: `${selected.size} added to favourites`, tone: 'success' });
                setSelecting(false);
                setSelected(new Set());
              }}
            >
              <Star className="size-4" />
            </Button>
          ) : null}
          <Button size="sm" disabled={!selected.size} onClick={() => void applyBulk()}>
            {view === 'main' ? (
              <>
                <Archive className="size-4" /> Archive
              </>
            ) : (
              <>
                <ArchiveRestore className="size-4" /> Restore
              </>
            )}
          </Button>
        </div>
      ) : null}
      <ArchiveSettingsDialog open={settings} onOpenChange={setSettings} />
    </aside>
  );
}

function Row({
  c,
  me,
  directory,
  active,
  count,
  selecting,
  selected,
  onClick,
  onArchive,
  onFavourite,
  onSelectMode,
}: {
  c: Conversation;
  me: string;
  directory: Map<string, DirectoryEntry>;
  active: boolean;
  count: number;
  selecting: boolean;
  selected: boolean;
  onClick: () => void;
  onArchive: (on: boolean) => void;
  onFavourite: (on: boolean) => void;
  onSelectMode: () => void;
}) {
  const [menu, setMenu] = React.useState(false);
  const ref = React.useRef<HTMLLIElement>(null);
  React.useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setMenu(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menu]);
  const title = conversationTitle(c, me, directory);
  const other = c.kind === 'dm' ? c.memberIds.find((id) => id !== me) : undefined;
  const { previewProfile } = useProfileViewer();
  const canArchive = c.myRole !== null;
  return (
    <li ref={ref} className="sc-row-in group relative">
      <button
        onClick={onClick}
        onContextMenu={(e) => {
          if (!canArchive) return;
          e.preventDefault();
          setMenu(true);
        }}
        aria-current={active ? 'true' : undefined}
        role={selecting ? 'checkbox' : undefined}
        aria-checked={selecting ? selected : undefined}
        className={cn(
          'relative flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left transition-colors duration-[var(--sc-duration-fast)]',
          active && !selecting ? 'text-text' : 'hover:bg-surface-raised',
          selected && 'bg-accent-soft/60',
        )}
      >
        {active && !selecting ? (
          <motion.span
            layoutId="conv-active"
            className="sc-active-pill absolute inset-0 rounded-md border border-border-strong bg-surface-raised shadow-sm"
            transition={{ type: 'spring', stiffness: 500, damping: 40 }}
          />
        ) : null}
        {selecting ? (
          <span
            aria-hidden
            className={cn(
              'relative flex size-5 shrink-0 items-center justify-center rounded border',
              selected ? 'border-accent bg-accent text-accent-fg' : 'border-border-strong',
            )}
          >
            {selected ? '✓' : null}
          </span>
        ) : null}
        <span className="relative">
          {c.kind === 'dm' ? (
            <span
              role="button"
              tabIndex={-1}
              aria-label={`${title}, open profile`}
              data-testid="row-avatar"
              className="block rounded-full transition hover:scale-105 hover:ring-2 hover:ring-accent/60"
              onClick={(e) => {
                if (selecting || !other) return;
                e.stopPropagation();
                previewProfile(other);
              }}
            >
              <Avatar name={title} src={avatarOf(other, directory)} size="sm" userId={other} />
            </span>
          ) : (
            <SectionIcon
              section={c.kind === 'group' ? 'communities' : 'channels'}
              icon={c.kind === 'channel_private' ? Lock : c.kind === 'group' ? Users : Hash}
              size={32}
              muted={!active}
            />
          )}
        </span>
        <span className="relative min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span
              className={cn(
                'truncate text-label',
                count > 0 ? 'text-text' : 'font-medium text-text-muted',
                active && 'text-text',
              )}
            >
              {title}
            </span>
            <span className="flex shrink-0 items-center gap-1 text-meta text-text-subtle">
              {c.myNotifyLevel === 'none' ? (
                <BellOff aria-label="Muted" className="size-3" />
              ) : c.myNotifyLevel === 'mentions' ? (
                <AtSign aria-label="Mentions only" className="size-3" />
              ) : null}
              {c.myFavouriteAt ? (
                <Star aria-label="Favourite" className="size-3 fill-current text-warning" />
              ) : null}
              {c.myArchivedAt ? <Archive aria-label="Archived" className="size-3" /> : null}
              <span className="group-hover:invisible">{relativeShort(c.lastMessageAt)}</span>
            </span>
          </span>
          <span className="flex items-center justify-between gap-2">
            <span className="truncate text-meta text-text-subtle">
              {c.myRole === null
                ? 'Preview · not joined'
                : c.archivedAt
                  ? 'Archived by your organization'
                  : c.kind === 'dm'
                    ? (other && directory.get(other)?.title) || 'Direct message'
                    : (c.topic ?? `${c.memberIds.length} members`)}
            </span>
            <UnreadCounter count={count} />
          </span>
        </span>
      </button>
      {canArchive && !selecting ? (
        <button
          onClick={() => setMenu(!menu)}
          aria-label={`More for ${title}`}
          aria-haspopup="menu"
          aria-expanded={menu}
          className={cn(
            'absolute right-2 top-2 flex size-6 items-center justify-center rounded-sm bg-surface text-text-muted opacity-0 shadow-sm hover:text-text focus:opacity-100 group-hover:opacity-100',
            menu && 'opacity-100',
          )}
        >
          <MoreHorizontal className="size-4" />
        </button>
      ) : null}
      {menu ? (
        <div
          role="menu"
          className="absolute right-2 top-9 z-30 w-48 overflow-hidden rounded-md border border-border bg-surface py-1 shadow-lg"
        >
          <button
            role="menuitem"
            onClick={() => {
              setMenu(false);
              onArchive(!c.myArchivedAt);
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-label text-text hover:bg-surface-raised"
          >
            {c.myArchivedAt ? (
              <>
                <ArchiveRestore className="size-4" /> Unarchive chat
              </>
            ) : (
              <>
                <Archive className="size-4" /> Archive chat
              </>
            )}
          </button>
          <button
            role="menuitem"
            onClick={() => {
              setMenu(false);
              onFavourite(!c.myFavouriteAt);
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-label text-text hover:bg-surface-raised"
          >
            <Star className="size-4" />
            {c.myFavouriteAt ? 'Remove from favourites' : 'Add to favourites'}
          </button>
          <button
            role="menuitem"
            onClick={() => {
              setMenu(false);
              onSelectMode();
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-label text-text hover:bg-surface-raised"
          >
            <CheckSquare className="size-4" /> Select chats
          </button>
          {c.kind === 'personal' ? null : (
            <button
              role="menuitem"
              data-testid="row-delete-chat"
              onClick={() => {
                setMenu(false);
                openLifecycle({ kind: 'delete-chat', conversation: c });
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-label text-danger hover:bg-surface-raised"
            >
              <Trash2 className="size-4" /> Delete chat
            </button>
          )}
        </div>
      ) : null}
    </li>
  );
}

/** Messages inside your archived chats (server search, scope=archived). */
function ArchivedMessageSearch({ q, onOpen }: { q: string; onOpen: (id: string) => void }) {
  const { getAccessToken } = useAuth();
  const [hits, setHits] = React.useState<SearchResponse['messages']['items'] | null>(null);
  React.useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      try {
        const p = new URLSearchParams({ q, limit: '20' });
        const r = await apiRequest<SearchResponse>(
          'GET',
          `/v1/conversations/my-archive/search?${p}`,
          {
            token: await getAccessToken(),
          },
        );
        if (live) setHits(r.messages.items);
      } catch {
        if (live) setHits([]);
      }
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, getAccessToken]);
  if (!hits?.length) return null;
  return (
    <div className="mb-3">
      <p className="px-3 pb-1 pt-2 text-overline uppercase text-text-subtle">Messages</p>
      <ul className="flex flex-col gap-0.5">
        {hits.map((m) => (
          <li key={m.messageId}>
            <button
              onClick={() => onOpen(m.conversationId)}
              className="flex w-full flex-col rounded-md px-3 py-2 text-left hover:bg-surface-raised"
            >
              <span className="line-clamp-2 text-label text-text">{m.snippet}</span>
              <span className="text-meta text-text-subtle">{relativeShort(m.createdAt)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
