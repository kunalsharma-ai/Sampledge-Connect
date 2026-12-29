'use client';
import * as React from 'react';
import { useConnect } from '@/lib/connect';
import { isFileDrag, readDrop, type DropPayload } from './chat-drop';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  AtSign,
  BellOff,
  Building2,
  Globe,
  CheckSquare,
  ChevronRight,
  Eraser,
  ListFilter,
  Hash,
  MessageCircle,
  MessagesSquare,
  MoreHorizontal,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings2,
  Star,
  X,
  RotateCcw,
  Trash2,
  Eye,
  EyeOff,
  FolderInput,
  Mail,
  MailOpen,
  PencilLine,
} from 'lucide-react';
import { SectionIcon } from '../section/section-identity';
import {
  INBOX_FILTER_LABEL,
  appChatSide,
  pickSideChat,
  type PartnerProduct,
  compareInbox,
  inInboxFilter,
  type InboxFilter,
  type InboxOrigin,
  PERSONAL_SPACE_LABEL,
  PERSONAL_SPACE_NAME,
  PERSONAL_SPACE_SUBTITLE,
  type Conversation,
  MAX_PINNED_CHATS,
  type ProfilePeopleList,
  type SearchResponse,
  clashingNames,
  colleagueKey,
  foldSamePerson,
  laterOf,
  chatSections,
  isHiddenChat,
  MAX_CHAT_NICKNAME,
  MAX_SECTION_NAME,
  type SetMyChatViewRequest,
} from '@sampledge/contracts';
import { useProfileViewer } from '../profile/profile-viewer';
import {
  Avatar,
  Button,
  Dialog,
  DialogContent,
  Kbd,
  Skeleton,
  Tooltip,
  TypingIndicator,
  UnreadCounter,
  cn,
  useToast,
  ZonePanel,
  useZoneSurface,
} from '@sampledge/ui';
import { useT } from '@sampledge/i18n/react';
import { useEngine, type DirectoryEntry } from '@/lib/engine';
import { useAuth } from '@/lib/auth';
import { useTypingActivity, useTypingIds } from '@/lib/typing';
import { memoLatest } from '@/lib/memo-latest';
import { apiRequest } from '@/lib/api';
import { toApiUrl } from '@/lib/config';
import { chatActionsFor, useChatPrefs } from '@/lib/chat-spaces';
import { useAccountView } from '@/lib/auth';
import { otherSpaceOf, useAccountEntry } from '@/lib/accounts';
import { openLifecycle } from '@/lib/message-lifecycle';
import { lastModeOf } from '@/lib/social-side';
import { lastSideOf, sideName, sideVars } from '@/lib/app-chats';
import { useViaApp } from '@/lib/company-apps';
import { usePartnerApps } from '@/lib/partner-apps';
import { SideTile } from './chat-dock';
import { avatarOf, conversationTitle, nameOf, relativeShort } from './helpers';
import { useFriendFlames, type FriendFlame } from '@/lib/streaks';
import { FeatureHelp } from '../feature-help';
import { ArchiveSettingsDialog, PersonalSpaceIcon } from './chat-spaces';
import { GroupIconView } from './groups/group-icon';
import { useMyEntitlements } from '../plans/usage';
import { featureUsable } from '@sampledge/contracts';
import { StatusTag } from '../safety/account-status';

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
  onMessagePerson,
  onOpenOther,
  onDropFiles,
  top,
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
  /** Opens your chat with someone (created if needed): People results in the search. */
  onMessagePerson?: (userId: string) => void;
  /** Opens a chat of your other account (it comes on screen). docs/unified-app.md */
  onOpenOther?: (conversationId: string) => void;
  /** Files dropped on a chat in the list: open it with them ready to send (docs/file-sharing.md). */
  onDropFiles?: (conversationId: string, payload: DropPayload) => void;
  /** Always first in the list, whatever is searched or filtered. */
  top?: React.ReactNode;
}) {
  // Admin switch (Settings → Plans): own sections and names for chats (docs/messaging.md).
  const t = useT();
  const sectionsOn = featureUsable(
    useMyEntitlements({ skipUsage: true }),
    'messaging.chat_sections',
  );
  const [q, setQ] = React.useState('');
  const [view, setView] = React.useState<View>('main');
  const [selecting, setSelecting] = React.useState(false);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [settings, setSettings] = React.useState(false);
  // The chats of one Samp app (docs/app-chats.md); inside an app there is only that app.
  const [appOn, setAppOn] = React.useState<PartnerProduct | null>(null);
  const via = useViaApp();
  const [chip, setChip] = React.useState<Exclude<InboxFilter, 'archived'>>('all');
  const [naming, setNaming] = React.useState<{ item: Item; field: 'nickname' | 'section' } | null>(
    null,
  );
  // Filter chips are hidden unless you turn them on (Kunal 2026-12-18), synced per person.
  const { prefs: chatPrefs, set: setChatPrefs } = useChatPrefs();
  const chipsShown = chatPrefs.showFilters === true;
  const { toast } = useToast();
  const { state, db, engine } = useEngine();
  const connect = useConnect();
  const account = useAccountView();
  const here = account.space;
  // One inbox (docs/unified-app.md): chats of your other account sit in the same list, by time.
  const other = useAccountEntry(account.dual ? otherSpaceOf(here) : null);
  const networkEntry = useAccountEntry(account.dual ? 'network' : null);
  const colleagues = networkEntry?.colleagues;
  // Friend streaks (docs/streaks.md): a flame beside 1:1 chats you keep going together.
  const flames = useFriendFlames();

  React.useEffect(() => {
    setSelecting(false);
    setSelected(new Set());
  }, [view, filter]);

  const ownActions = React.useMemo(() => chatActionsFor({ db, engine }), [db, engine]);
  const otherDb = other?.db;
  const otherEngine = other?.engine;
  const otherActions = React.useMemo(
    () => (otherDb && otherEngine ? chatActionsFor({ db: otherDb, engine: otherEngine }) : null),
    [otherDb, otherEngine],
  );

  /** Internal (your organization) or External (SampConnect Network, unless a colleague). */
  const originOf = React.useCallback(
    (c: Conversation, space: 'work' | 'network', myId: string): InboxOrigin => {
      if (space === 'work') return 'internal';
      if (!account.dual) return 'external';
      const others = c.memberIds.filter((id) => id !== myId);
      return others.length > 0 && others.every((id) => colleagues?.has(id))
        ? 'internal'
        : 'external';
    },
    [account.dual, colleagues],
  );

  const items = React.useMemo<Item[]>(() => {
    const out: Item[] = (conversations ?? [])
      // Delete chat (for me) hides it until a new message arrives. A game room's own chat
      // lives inside the game (docs/games-hub.md → Chat inside a game), not in the inbox.
      .filter((c) => !c.myDeletedAt && !c.gameRoomId)
      .map((c) => ({
        c,
        own: true,
        space: here,
        me,
        directory,
        count: unread.get(c.conversationId) ?? 0,
        origin: originOf(c, here, me),
      }));
    if (other && filter === 'all')
      for (const c of other.conversations)
        if (!c.myDeletedAt && c.kind !== 'personal' && !c.gameRoomId)
          out.push({
            c,
            own: false,
            space: other.space,
            me: other.me,
            directory: other.directory,
            count: other.unread.get(c.conversationId) ?? 0,
            origin: originOf(c, other.space, other.me),
          });
    // The first chat of a person is the row's own: the one still in the list, pinned, then the newest
    // (someone can have a chat in each Samp app; docs/app-chats.md).
    out.sort(
      (a, b) =>
        Number(!!a.c.myArchivedAt) - Number(!!b.c.myArchivedAt) ||
        Number(!!b.c.myPinnedAt) - Number(!!a.c.myPinnedAt) ||
        (b.c.lastMessageAt ?? '').localeCompare(a.c.lastMessageAt ?? ''),
    );
    // One person = one chat: a colleague's Network chat folds under their work chat, with its
    // unread count and latest activity (docs/unified-app.md → One chat per person).
    return foldSamePerson(
      out,
      (i) => ({
        space: i.space,
        conversationId: i.c.conversationId,
        kind: i.c.kind,
        memberIds: i.c.memberIds,
        me: i.me,
        socialOf: i.c.socialOf,
      }),
      colleagues ?? NO_COLLEAGUES,
    ).map(({ primary, twins }) => {
      const peer =
        primary.space === 'network'
          ? colleagueKey(
              {
                space: 'network',
                conversationId: primary.c.conversationId,
                kind: primary.c.kind,
                memberIds: primary.c.memberIds,
                me: primary.me,
              },
              colleagues ?? NO_COLLEAGUES,
            )
          : null;
      if (!twins.length) return peer ? { ...primary, workPeer: peer } : primary;
      return {
        ...primary,
        ownLast: primary.c.lastMessageAt,
        c: {
          ...primary.c,
          lastMessageAt: twins.reduce(
            (t, x) => laterOf(t, x.c.lastMessageAt),
            primary.c.lastMessageAt,
          ),
        },
        count: twins.reduce((n, x) => n + x.count, primary.count),
        origin: twins.some((x) => x.space !== primary.space)
          ? ('internal' as const)
          : primary.origin,
        twins,
      };
    });
  }, [conversations, here, me, directory, unread, other, filter, originOf, colleagues]);

  const personal =
    items.find((i) => i.own && i.c.kind === 'personal' && !i.c.myDeletedAt)?.c ?? null;
  const archivedItems = items.filter((i) => i.c.kind !== 'personal' && !!i.c.myArchivedAt);
  const archivedUnread = archivedItems.reduce((n, i) => n + i.count, 0);
  const matches = (i: Item) =>
    !q || conversationTitle(i.c, i.me, i.directory).toLowerCase().includes(q.toLowerCase());

  const joined = items.filter((i) => i.c.myRole !== null && i.c.kind !== 'personal');
  const countOf = (f: InboxFilter) =>
    joined.filter((i) => inInboxFilter(i.c, i.origin, f, i.count)).length;
  const counts: Record<InboxFilter, number> & { unreadMessages: number } = {
    all: countOf('all'),
    unread: countOf('unread'),
    read: countOf('read'),
    personal: countOf('personal'),
    unreadMessages: joined.filter((i) => !i.c.myArchivedAt).reduce((n, i) => n + i.count, 0),
    internal: countOf('internal'),
    external: countOf('external'),
    groups: countOf('groups'),
    pinned: countOf('pinned'),
    favourites: countOf('favourites'),
    muted: countOf('muted'),
    hidden: countOf('hidden'),
    archived: countOf('archived'),
  };
  const chipOn = view === 'main' && filter === 'all' ? chip : 'all';
  const samps = usePartnerApps();
  const appCounts =
    via || view !== 'main' || filter !== 'all'
      ? []
      : samps
          .map(({ key: app }) => ({
            app,
            n: joined.filter(
              (i) => !i.c.myArchivedAt && chatsOf(i).some((x) => x.c.app === app && inUse(x)),
            ).length,
          }))
          .filter((x) => x.n > 0);
  const appFilter = appCounts.some((x) => x.app === appOn) ? appOn : null;
  const list = (view === 'archived' ? archivedItems : items)
    .filter((i) => i.c.kind !== 'personal')
    .filter((i) => (view === 'archived' ? true : !i.c.myArchivedAt))
    .filter((i) =>
      view === 'archived' || chipOn === 'all'
        ? true
        : inInboxFilter(i.c, i.origin, chipOn, i.count),
    )
    .filter((i) => (filter === 'channels' ? i.c.kind.startsWith('channel') : true))
    .filter((i) => !appFilter || chatsOf(i).some((x) => x.c.app === appFilter))
    // Hidden chats come back with their next message; search and the Hidden chip find them.
    .filter((i) => view === 'archived' || chipOn === 'hidden' || !!q || !isHiddenChat(i.c))
    .filter(matches)
    .sort((a, b) => compareInbox(a.c, b.c));

  // Two different people with the same name: each row says who it is (docs/unified-app.md).
  const peerOf = (i: Item) => i.c.memberIds.find((id) => id !== i.me);
  const personKeyOf = (i: Item) =>
    i.c.kind !== 'dm'
      ? null
      : i.space === 'work'
        ? (peerOf(i) ?? null)
        : (i.workPeer ?? `net:${peerOf(i) ?? ''}`);
  const clash = clashingNames(
    list.map((i) => ({
      title: conversationTitle(i.c, i.me, i.directory),
      personKey: personKeyOf(i),
    })),
  );
  const whoIs = (i: Item): string | null => {
    if (!clash.has(conversationTitle(i.c, i.me, i.directory).trim().toLowerCase())) return null;
    const d = i.directory.get(peerOf(i) ?? '');
    if (i.space === 'network' && !i.workPeer)
      return [d?.handle ? `@${d.handle}` : null, d?.title].filter(Boolean).join(' · ') || null;
    return [d?.title || d?.department || 'Colleague', 'Your organization'].join(' · ');
  };

  const emptyText =
    view === 'archived'
      ? q
        ? 'No archived chats match.'
        : 'No archived chats. Archive a chat from its ⋯ menu.'
      : q
        ? 'No conversations match.'
        : chipOn === 'unread'
          ? 'You’re all caught up.'
          : chipOn === 'favourites'
            ? 'No favourites yet. Add one from a chat’s ⋯ menu.'
            : chipOn === 'pinned'
              ? 'No pinned chats. Pin one from its ⋯ menu to keep it on top.'
              : chipOn === 'groups'
                ? 'No groups yet.'
                : chipOn === 'external'
                  ? 'No chats with people outside your company yet. Find them in People.'
                  : chipOn === 'internal'
                    ? 'No chats with your colleagues yet.'
                    : chipOn === 'muted'
                      ? 'No muted chats.'
                      : chipOn === 'hidden'
                        ? 'No hidden chats. Hide one from its ⋯ menu; it comes back with its next message.'
                        : 'No conversations yet. Start one with +.';
  // Pinned chats on top under their own heading, then every chat by its latest message.
  const pinnedItems = view === 'main' ? list.filter((i) => !!i.c.myPinnedAt) : [];
  const restItems = view === 'main' ? list.filter((i) => !i.c.myPinnedAt) : list;
  // Groups sort with every other chat by their latest message, like WhatsApp (Kunal, 16 Dec
  // 2026: a group with new activity must never sit below older chats). Pinned stay on top.
  // Your own sections (Teams custom sections) sit under Pinned, A to Z, while you browse.
  const sectioned = view === 'main' && chipOn === 'all' && filter === 'all' && !q;
  const sectionNames = sectioned ? chatSections(restItems.map((i) => i.c)) : [];
  const otherItems = sectioned ? restItems.filter((i) => !i.c.mySection) : restItems;
  const sections: { key: string; title: string | null; items: Item[] }[] =
    view === 'archived'
      ? [{ key: 'archived', title: 'Archived chats', items: list }]
      : [
          { key: 'pinned', title: 'Pinned', items: pinnedItems },
          ...sectionNames.map((name) => ({
            key: `section:${name}`,
            title: name,
            items: restItems.filter((i) => i.c.mySection === name),
          })),
          {
            key: 'rest',
            title:
              pinnedItems.length || sectionNames.length
                ? 'All chats'
                : chipOn === 'unread'
                  ? `${counts.unread} unread chats · ${counts.unreadMessages} messages`
                  : null,
            items: otherItems,
          },
        ];
  const shownSections = sections.filter((s) => s.items.length > 0);
  const showPersonal =
    view === 'main' &&
    filter === 'all' &&
    (chipOn === 'all' || (chipOn === 'favourites' && !!personal?.myFavouriteAt)) &&
    !!personal &&
    (!q || `${PERSONAL_SPACE_NAME} personal notes`.toLowerCase().includes(q.toLowerCase()));
  const showArchivedEntry =
    view === 'main' && filter === 'all' && chipOn === 'all' && archivedItems.length > 0 && !q;
  const pinnedCount = joined.filter((i) => !!i.c.myPinnedAt && !i.c.myArchivedAt).length;
  const actionsOf = (i: Item) => (i.own ? ownActions : (otherActions ?? ownActions));
  const keyOf = (i: Item) => `${i.space}:${i.c.conversationId}`;

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const selectedItems = () => list.filter((i) => selected.has(keyOf(i)));
  // Bulk read / unread: if any selected chat is unread, the button marks them all read.
  const bulkUnread = list.some(
    (i) => selected.has(keyOf(i)) && (i.count > 0 || !!i.c.myMarkedUnreadAt),
  );
  const applyBulk = async () => {
    const chosen = selectedItems();
    const ids = chosen.map((i) => i.c.conversationId);
    if (!ids.length) return;
    const toArchive = view === 'main';
    for (const i of chosen)
      for (const x of [i, ...(i.twins ?? [])])
        await actionsOf(x).archive(x.c.conversationId, toArchive);
    toast({
      title: toArchive
        ? `${ids.length} chat${ids.length === 1 ? '' : 's'} archived`
        : `${ids.length} chat${ids.length === 1 ? '' : 's'} restored`,
      tone: 'success',
    });
    setSelecting(false);
    setSelected(new Set());
  };
  const archiveOne = async (i: Item, on: boolean) => {
    await actionsOf(i).archive(i.c.conversationId, on);
    for (const t of i.twins ?? []) await actionsOf(t).archive(t.c.conversationId, on);
    toast({
      title: on ? 'Chat archived' : 'Chat restored to your list',
      description: on ? 'Find it in Archived at the top of your chats.' : undefined,
      tone: 'success',
    });
  };
  const pinOne = async (i: Item, on: boolean) => {
    if (on && pinnedCount >= MAX_PINNED_CHATS)
      return toast({
        title: `You can pin up to ${MAX_PINNED_CHATS} chats`,
        description: 'Unpin one to pin another.',
        tone: 'danger',
      });
    // One row per person: unpinning it lets go of every chat behind it.
    for (const x of on ? [i] : chatsOf(i))
      if (on || x.c.myPinnedAt) await actionsOf(x).pin(x.c.conversationId, on);
    toast({ title: on ? 'Pinned to the top' : 'Unpinned', tone: 'success' });
  };
  // Opening a chat you marked unread clears the mark (on every device). Marking the chat
  // you are in keeps it marked until you open it again.
  const activeItem = items.find((i) => i.own && i.c.conversationId === activeId);
  const markedActive = !!(activeItem?.c.myMarkedUnreadAt || activeItem?.c.myUnreadFrom);
  const openedRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!activeId || !activeItem) return;
    if (openedRef.current === activeId) return;
    openedRef.current = activeId;
    if (markedActive) void ownActions.view(activeId, { markedUnread: false });
  }, [activeId, activeItem, markedActive, ownActions]);
  const open = (i: Item) => {
    if (selecting) return toggle(keyOf(i));
    // Work and Social side in one row: open the side with something new, else the one you left
    // it on (docs/messaging.md → Work and Social mode).
    const work = chatsOf(i).filter((x) => x.space === 'work');
    const inApp = appFilter ? work.find((x) => x.c.app === appFilter) : undefined;
    if (inApp)
      return inApp.own ? onSelect(inApp.c.conversationId) : onOpenOther?.(inApp.c.conversationId);
    const social = i.twins?.find((x) => x.space === 'network');
    const left = pickOf(work);
    const fresh = social ? i.count - social.count > 0 : false;
    const to =
      social && (social.count > 0 ? !fresh : !fresh && lastModeOf(i.c.conversationId) === 'social')
        ? social
        : (left ?? i);
    if (to.own) return onSelect(to.c.conversationId);
    onOpenOther?.(to.c.conversationId);
  };

  return (
    <ZonePanel
      as="aside"
      zone="list"
      aria-label="Conversations"
      data-app-sidebar
      className="flex h-full w-full flex-col border-r border-border bg-surface/60 backdrop-blur-xl"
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
              {filter === 'channels' ? 'Community Hub' : 'Messages'}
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
            data-shortcut="app.findHere"
            placeholder={view === 'archived' ? 'Search archived chats' : 'Find a conversation'}
            aria-label={view === 'archived' ? 'Search archived chats' : 'Find a conversation'}
            className="h-full min-w-0 flex-1 bg-transparent text-label font-normal text-text outline-none placeholder:text-text-subtle"
          />
          {view === 'main' && filter === 'all' ? (
            <Tooltip content={chipsShown ? 'Hide filters' : 'Show filters'} side="bottom">
              <button
                type="button"
                onClick={() => void setChatPrefs({ ...chatPrefs, showFilters: !chipsShown })}
                aria-label={chipsShown ? 'Hide filters' : 'Show filters'}
                aria-pressed={chipsShown}
                data-testid="toggle-chat-filters"
                className={cn(
                  'relative flex size-6 shrink-0 items-center justify-center rounded-sm text-text-subtle hover:bg-surface-raised hover:text-text',
                  chipsShown && 'bg-accent-soft text-accent',
                )}
              >
                <ListFilter className="size-3.5" />
                {!chipsShown && chip !== 'all' ? (
                  <span
                    aria-hidden
                    className="absolute -right-0.5 -top-0.5 size-1.5 rounded-full bg-accent"
                  />
                ) : null}
              </button>
            </Tooltip>
          ) : null}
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
      {appCounts.length ? (
        <div
          role="group"
          aria-label={t('Chats by app')}
          data-testid="app-chips"
          className="flex flex-wrap gap-1.5 px-4 pb-3"
        >
          <button
            type="button"
            aria-pressed={!appFilter}
            onClick={() => setAppOn(null)}
            className={cn(
              'flex h-7 items-center rounded-full border px-3 text-meta font-semibold transition-colors',
              appFilter
                ? 'border-border text-text-muted hover:bg-surface-raised hover:text-text'
                : 'border-border-strong bg-surface-raised text-text',
            )}
          >
            {t('All')}
          </button>
          {appCounts.map(({ app, n }) => (
            <button
              key={app}
              type="button"
              aria-pressed={appFilter === app}
              aria-label={t('{app}: {n} chats', { app: sideName(app), n })}
              title={sideName(app)}
              data-testid={`app-chip-${app}`}
              onClick={() => setAppOn(appFilter === app ? null : app)}
              style={sideVars(app)}
              className={cn(
                'flex h-7 items-center gap-1.5 rounded-full border pl-1 pr-2.5 text-meta font-semibold transition-[background-color,color,border-color]',
                appFilter === app
                  ? 'sc-side-fill border-transparent text-white'
                  : 'border-border text-text-muted hover:bg-surface-raised hover:text-text',
              )}
            >
              <SideTile side={app} size={20} />
              {appFilter === app ? sideName(app) : null}
              <span>{n}</span>
            </button>
          ))}
        </div>
      ) : null}
      {view === 'main' && filter === 'all' && !chipsShown && chip !== 'all' ? (
        <div className="flex items-center gap-2 px-4 pb-3" data-testid="active-chat-filter">
          <span className="text-meta text-text-subtle">Showing</span>
          <button
            type="button"
            onClick={() => setChip('all')}
            aria-label={`Clear filter: ${INBOX_FILTER_LABEL[chip]}`}
            className="flex items-center gap-1 rounded-full border border-accent bg-accent-soft px-2.5 py-0.5 text-meta text-accent hover:bg-accent-soft/70"
          >
            {INBOX_FILTER_LABEL[chip]}
            <X className="size-3" />
          </button>
        </div>
      ) : null}
      {view === 'main' && filter === 'all' && chipsShown ? (
        <div role="tablist" aria-label="Filter chats" className="flex flex-wrap gap-1.5 px-4 pb-3">
          {(
            [
              'all',
              'unread',
              'read',
              'personal',
              ...(account.dual || counts.external > 0 ? (['internal', 'external'] as const) : []),
              'groups',
              'pinned',
              'favourites',
              'muted',
              ...(counts.hidden > 0 || chip === 'hidden' ? (['hidden'] as const) : []),
              'archived',
            ] as const
          ).map((f) => {
            const n = f === 'all' || f === 'read' ? 0 : counts[f];
            const on = f !== 'archived' && chip === f;
            return (
              <button
                key={f}
                role="tab"
                aria-selected={on}
                data-testid={`inbox-chip-${f}`}
                onClick={() => (f === 'archived' ? setView('archived') : setChip(f))}
                title={
                  f === 'internal'
                    ? 'Chats with people in your company'
                    : f === 'external'
                      ? 'Chats with people outside your company'
                      : f === 'groups'
                        ? 'Groups and channels'
                        : f === 'personal'
                          ? 'One-to-one chats'
                          : f === 'read'
                            ? 'Chats with nothing unread'
                            : undefined
                }
                className={cn(
                  'flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-meta transition-colors',
                  on
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border text-text-muted hover:bg-surface-raised hover:text-text',
                )}
              >
                {f === 'pinned' ? <Pin className="size-3" /> : null}
                {f === 'muted' ? <BellOff className="size-3" /> : null}
                {f === 'hidden' ? <EyeOff className="size-3" /> : null}
                {f === 'external' ? <Globe className="size-3" /> : null}
                {f === 'internal' ? <Building2 className="size-3" /> : null}
                {f === 'favourites' ? <Star className="size-3" /> : null}
                {f === 'archived' ? <Archive className="size-3" /> : null}
                {INBOX_FILTER_LABEL[f]}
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
        {view === 'main' ? top : null}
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
                          {archivedItems.length} chat{archivedItems.length === 1 ? '' : 's'}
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
                {emptyText}
              </p>
            ) : (
              shownSections.map((sec) => (
                <div key={sec.key} className="mb-3">
                  {sec.title ? (
                    <p className="flex items-center gap-1.5 px-3 pb-1 pt-2 text-overline uppercase text-text-subtle">
                      {sec.key === 'pinned' ? <Pin className="size-3" aria-hidden /> : null}
                      {sec.title}
                    </p>
                  ) : null}
                  <ul className="flex flex-col gap-0.5">
                    {sec.items.map((i) => (
                      <ChatRow
                        key={keyOf(i)}
                        c={i.c}
                        me={i.me}
                        directory={i.directory}
                        own={i.own}
                        origin={i.origin}
                        showOrigin={!connect && (account.dual || i.origin === 'external')}
                        whoIs={whoIs(i)}
                        app={via || i.c.kind !== 'dm' ? null : (appFilter ?? latestApp(i))}
                        active={[i, ...(i.twins ?? [])].some(
                          (x) => x.own && x.c.conversationId === activeId,
                        )}
                        flame={i.c.kind === 'dm' ? flames.get(i.c.conversationId) : undefined}
                        count={i.count}
                        selecting={selecting}
                        selected={selected.has(keyOf(i))}
                        onClick={() => open(i)}
                        onDropFiles={
                          onDropFiles && i.own && i.c.myRole !== null && !i.c.archivedAt
                            ? (p) => {
                                const to = pickOf(chatsOf(i).filter((x) => x.own)) ?? i;
                                onDropFiles(to.c.conversationId, p);
                              }
                            : undefined
                        }
                        onArchive={(on) => void archiveOne(i, on)}
                        onFavourite={(on) => {
                          for (const x of on ? [i] : chatsOf(i))
                            void actionsOf(x).favourite(x.c.conversationId, on);
                          toast({
                            title: on ? 'Added to favourites' : 'Removed from favourites',
                            tone: 'success',
                          });
                        }}
                        onPin={(on) => void pinOne(i, on)}
                        onView={(patch) => {
                          void actionsOf(i).view(i.c.conversationId, patch);
                          // Read means both sides; the other settings belong to the Work side.
                          if (patch.markedUnread === false)
                            for (const x of i.twins ?? [])
                              void actionsOf(x).view(x.c.conversationId, patch);
                        }}
                        onRename={
                          sectionsOn ? () => setNaming({ item: i, field: 'nickname' }) : undefined
                        }
                        onSection={
                          sectionsOn ? () => setNaming({ item: i, field: 'section' }) : undefined
                        }
                        onRemove={(kind) =>
                          openLifecycle({
                            kind,
                            conversation: i.c,
                            name: conversationTitle(i.c, i.me, i.directory),
                            sides: [i, ...(i.twins ?? [])].map((x) => ({
                              mode:
                                x.space !== 'work'
                                  ? ('social' as const)
                                  : x.c.app || chatsOf(i).some((y) => y.c.app)
                                    ? appChatSide(x.c)
                                    : ('work' as const),
                              clear: () => actionsOf(x).clearChat(x.c.conversationId),
                              remove: () => actionsOf(x).deleteChat(x.c.conversationId),
                              ...(x.own ? { ownId: x.c.conversationId } : {}),
                            })),
                          })
                        }
                      />
                    ))}
                  </ul>
                </div>
              ))
            )}
            {view === 'main' && filter === 'all' && q.trim() && onMessagePerson ? (
              <PeopleSearch
                q={q.trim()}
                me={me}
                directory={directory}
                conversations={items.filter((i) => i.own).map((i) => i.c)}
                onMessage={(id) => {
                  setQ('');
                  onMessagePerson(id);
                }}
              />
            ) : null}
            {view === 'archived' && q.trim().length >= 2 && state.online ? (
              <ArchivedMessageSearch q={q.trim()} onOpen={onSelect} />
            ) : null}
          </>
        )}
      </div>
      {selecting ? (
        <div className="flex items-center gap-2 border-t border-border bg-surface px-4 py-3">
          <span className="flex-1 text-label text-text">{selected.size} selected</span>
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set(list.map(keyOf)))}>
            All
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={!selected.size}
            aria-label={bulkUnread ? 'Mark selected as read' : 'Mark selected as unread'}
            data-testid="bulk-read-toggle"
            onClick={() => {
              const chosen = selectedItems().filter((i) => i.c.kind !== 'personal');
              for (const i of chosen)
                void actionsOf(i).view(i.c.conversationId, { markedUnread: !bulkUnread });
              toast({
                title: `${chosen.length} chat${chosen.length === 1 ? '' : 's'} marked as ${bulkUnread ? 'read' : 'unread'}`,
                tone: 'success',
              });
              setSelecting(false);
              setSelected(new Set());
            }}
          >
            {bulkUnread ? <MailOpen className="size-4" /> : <Mail className="size-4" />}
          </Button>
          {view === 'main' ? (
            <Button
              size="sm"
              variant="secondary"
              disabled={!selected.size}
              aria-label="Add selected to favourites"
              onClick={() => {
                for (const i of selectedItems())
                  void actionsOf(i).favourite(i.c.conversationId, true);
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
      <ChatNameDialog
        field={naming?.field ?? null}
        title={
          naming ? conversationTitle(naming.item.c, naming.item.me, naming.item.directory) : ''
        }
        initial={
          naming
            ? ((naming.field === 'nickname' ? naming.item.c.myNickname : naming.item.c.mySection) ??
              '')
            : ''
        }
        sections={chatSections(items.map((i) => i.c))}
        onClose={() => setNaming(null)}
        onSave={(value) => {
          if (!naming) return;
          void actionsOf(naming.item).view(naming.item.c.conversationId, {
            [naming.field]: value || null,
          });
          toast({
            title:
              naming.field === 'nickname'
                ? value
                  ? 'Renamed for you'
                  : 'Original name back'
                : value
                  ? `Moved to ${value}`
                  : 'Taken out of its section',
            tone: 'success',
          });
          setNaming(null);
        }}
      />
    </ZonePanel>
  );
}

/** Rename for me / Move to section: one small box, with your sections to pick from. */
function ChatNameDialog({
  field,
  title,
  initial,
  sections,
  onClose,
  onSave,
}: {
  field: 'nickname' | 'section' | null;
  title: string;
  initial: string;
  sections: string[];
  onClose: () => void;
  onSave: (value: string) => void;
}) {
  const [value, setValue] = React.useState(initial);
  React.useEffect(() => setValue(initial), [initial, field]);
  const nick = field === 'nickname';
  return (
    <Dialog open={field !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={nick ? 'Rename for me' : 'Move to section'}
        description={
          nick
            ? `Only you see this name for “${title}”. Leave it empty to use the original.`
            : `Group “${title}” with other chats in your own section. Only you see sections.`
        }
      >
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            onSave(value.trim());
          }}
        >
          <input
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            maxLength={nick ? MAX_CHAT_NICKNAME : MAX_SECTION_NAME}
            placeholder={nick ? title : 'Section name, e.g. Clients'}
            aria-label={nick ? 'Your name for this chat' : 'Section name'}
            data-testid="chat-name-input"
            className="h-10 rounded-md border border-border bg-surface px-3 text-body outline-none focus:border-accent"
          />
          {!nick && sections.length ? (
            <div className="flex flex-wrap gap-1.5" aria-label="Your sections">
              {sections.map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => onSave(name)}
                  className={cn(
                    'rounded-full border px-2.5 py-1 text-meta',
                    name === initial
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border text-text-muted hover:bg-surface-raised',
                  )}
                >
                  {name}
                </button>
              ))}
            </div>
          ) : null}
          <div className="flex justify-end gap-2">
            {initial ? (
              <Button type="button" variant="ghost" onClick={() => onSave('')}>
                {nick ? 'Use original name' : 'Remove from section'}
              </Button>
            ) : null}
            <Button type="submit">Save</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const NO_COLLEAGUES: ReadonlyMap<string, string> = new Map();

interface Item {
  /** The same person's other chats (their Network chat), folded into this row. */
  twins?: Item[];
  /** When this chat itself was last written in (`c.lastMessageAt` is the whole row's). */
  ownLast?: string | null;
  /**
   * A colleague's Network chat with no work chat yet: their work user id. Opening the row
   * starts the work chat, so the person keeps one chat.
   */
  workPeer?: string | null;
  c: Conversation;
  /** A chat of the account on screen (false: the other account's, opened there). */
  own: boolean;
  space: 'work' | 'network';
  me: string;
  directory: Map<string, DirectoryEntry>;
  count: number;
  origin: InboxOrigin;
}

/** The row's chats: its own and the ones folded into it. */
const chatsOf = (i: Item): Item[] => [i, ...(i.twins ?? [])];
/** Its own unread count (a row's `count` adds up every chat behind it). */
const ownCount = (i: Item) => i.count - (i.twins ?? []).reduce((n, x) => n + x.count, 0);
const inUse = (i: Item) => !!i.c.lastMessageAt || ownCount(i) > 0;
/** The work chat a tap opens: something unread, else the side it was left on, else the newest. */
const pickOf = (work: Item[]): Item | null => {
  if (work.length < 2) return work[0] ?? null;
  const peer = work[0]!.c.memberIds.find((id) => id !== work[0]!.me);
  return (
    pickSideChat(
      work.map((i) => ({
        i,
        app: i.c.app,
        unread: ownCount(i),
        lastMessageAt: i.ownLast ?? i.c.lastMessageAt ?? null,
      })),
      peer ? lastSideOf(peer) : null,
    )?.i ?? null
  );
};
/** The app shown on the row: the chat with something new, else the newest one. */
const latestApp = (i: Item): PartnerProduct | null =>
  pickSideChat(
    chatsOf(i).map((x) => ({
      app: x.c.app,
      unread: ownCount(x),
      lastMessageAt: x.ownLast ?? x.c.lastMessageAt ?? null,
    })),
    null,
  )?.app ?? null;

/** Redraws only when its own chat changes, not with every message elsewhere. */
const ChatRow = memoLatest(Row, ['c']);

function Row({
  c,
  app = null,
  me,
  directory,
  own = true,
  origin = 'internal',
  showOrigin = false,
  onPin,
  active,
  count,
  selecting,
  selected,
  onClick,
  onArchive,
  onFavourite,
  flame,
  whoIs = null,
  onDropFiles,
  onView,
  onRename,
  onSection,
  onRemove,
}: {
  /** The Samp app its newest chat belongs to (docs/app-chats.md). */
  app?: PartnerProduct | null;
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
  own?: boolean;
  origin?: InboxOrigin;
  /** Label the row Internal / External (when both accounts share the inbox). */
  showOrigin?: boolean;
  onPin?: (on: boolean) => void;
  /** Friend streak with this person (1:1 chats only). */
  flame?: FriendFlame;
  /** Shown instead of the usual second line when another chat has the same name. */
  whoIs?: string | null;
  /** Drop files on this row to share them here. */
  onDropFiles?: (p: DropPayload) => void;
  /** Your own view of the chat: mark unread, hide (docs/messaging.md → Your chat list). */
  onView?: (patch: SetMyChatViewRequest) => void;
  /** Rename for me / Move to section: opens the name box. */
  onRename?: () => void;
  onSection?: () => void;
  /** Clear chat or Delete chat, for me only: opens the confirmation. */
  onRemove: (kind: 'clear-chat' | 'delete-chat') => void;
}) {
  const zone = useZoneSurface();
  const [menu, setMenu] = React.useState(false);
  const [dropOver, setDropOver] = React.useState(false);
  const ref = React.useRef<HTMLLIElement>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);
  const moreRef = React.useRef<HTMLButtonElement>(null);
  // The menu floats above everything (issue #199): it is drawn in a layer of its own at the
  // page level, so the rows below, the list's scroll edge and the panels beside it can't cover
  // or clip it. It opens upwards when there's no room below.
  const [pos, setPos] = React.useState<{ top: number; left: number; up: boolean } | null>(null);
  const place = React.useCallback(() => {
    const anchor = moreRef.current ?? ref.current;
    if (!anchor) return;
    const r = anchor.getBoundingClientRect();
    const h = menuRef.current?.offsetHeight ?? 180;
    const up = r.bottom + 6 + h > window.innerHeight - 8 && r.top - 6 - h > 8;
    setPos({
      top: up ? r.top - 6 - h : r.bottom + 6,
      left: Math.max(8, Math.min(r.right - 192, window.innerWidth - 200)),
      up,
    });
  }, []);
  React.useLayoutEffect(() => {
    if (!menu) return setPos(null);
    place();
    // Measure again once the menu is drawn (its real height decides up or down).
    const raf = requestAnimationFrame(place);
    return () => cancelAnimationFrame(raf);
  }, [menu, place]);
  React.useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) =>
      !ref.current?.contains(e.target as Node) &&
      !menuRef.current?.contains(e.target as Node) &&
      setMenu(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false);
    const onMove = () => setMenu(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onMove);
    // Scrolling the list moves the row away from the menu: close it, like a native menu.
    document.addEventListener('scroll', onMove, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onMove);
      document.removeEventListener('scroll', onMove, true);
    };
  }, [menu]);
  const title = conversationTitle(c, me, directory);
  const other = c.kind === 'dm' ? c.memberIds.find((id) => id !== me) : undefined;
  const { previewProfile } = useProfileViewer();
  // WhatsApp/Instagram: the second line turns into animated "typing…" while someone writes.
  const { engine } = useEngine();
  const typerIds = useTypingIds(engine, c.conversationId).filter((id) => id !== me);
  const doing = useTypingActivity(engine, c.conversationId, typerIds);
  const typers = typerIds.map((id) => nameOf(id, directory).split(' ')[0]!);
  const canArchive = c.myRole !== null;
  const isUnread = count > 0 || !!c.myMarkedUnreadAt;
  // Touch screens (tablet, phone browser): swipe right for read / unread, left to archive.
  // Only a clearly sideways drag counts, so scrolling the list is untouched.
  const swipe = React.useRef<{ x: number; y: number; on: boolean } | null>(null);
  const [dx, setDx] = React.useState(0);
  const swipeable = canArchive && !selecting && c.kind !== 'personal';
  const touch = swipeable
    ? {
        onTouchStart: (e: React.TouchEvent) => {
          const t = e.touches[0]!;
          swipe.current = { x: t.clientX, y: t.clientY, on: false };
        },
        onTouchMove: (e: React.TouchEvent) => {
          const s0 = swipe.current;
          if (!s0) return;
          const t = e.touches[0]!;
          const mx = t.clientX - s0.x;
          const my = t.clientY - s0.y;
          if (!s0.on) {
            if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) return (swipe.current = null);
            if (Math.abs(mx) < 12) return;
            s0.on = true;
          }
          setDx(Math.max(-96, Math.min(96, mx)));
        },
        onTouchEnd: () => {
          const done = swipe.current?.on ? dx : 0;
          swipe.current = null;
          setDx(0);
          if (done >= 64 && onView) onView({ markedUnread: !isUnread });
          else if (done <= -64) onArchive(!c.myArchivedAt);
        },
      }
    : {};
  return (
    <li
      ref={ref}
      data-unread={isUnread ? (count > 0 ? 'new' : 'marked') : undefined}
      className={cn(
        'sc-row-in group relative rounded-md',
        dropOver && 'ring-2 ring-accent ring-offset-1 ring-offset-surface',
      )}
      onDragOver={
        onDropFiles
          ? (e) => {
              if (!isFileDrag(e.dataTransfer)) return;
              e.preventDefault();
              e.stopPropagation();
              e.dataTransfer.dropEffect = 'copy';
              if (!dropOver) setDropOver(true);
            }
          : undefined
      }
      onDragLeave={onDropFiles ? () => setDropOver(false) : undefined}
      onDrop={
        onDropFiles
          ? (e) => {
              if (!isFileDrag(e.dataTransfer)) return;
              e.preventDefault();
              e.stopPropagation();
              setDropOver(false);
              const p = readDrop(e.dataTransfer);
              if (p) onDropFiles(p);
            }
          : undefined
      }
    >
      {dropOver ? (
        <span className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-md bg-accent text-label font-semibold text-accent-fg">
          Drop to share with {conversationTitle(c, me, directory)}
        </span>
      ) : null}
      {dx !== 0 ? (
        <span
          aria-hidden
          className={cn(
            'absolute inset-0 flex items-center rounded-md px-4 text-meta font-semibold text-accent-fg',
            dx > 0 ? 'justify-start bg-accent' : 'justify-end bg-text-muted',
          )}
        >
          {dx > 0 ? (
            <>
              {isUnread ? (
                <MailOpen className="mr-1.5 size-4" />
              ) : (
                <Mail className="mr-1.5 size-4" />
              )}
              {isUnread ? 'Read' : 'Unread'}
            </>
          ) : (
            <>
              <Archive className="mr-1.5 size-4" />
              {c.myArchivedAt ? 'Restore' : 'Archive'}
            </>
          )}
        </span>
      ) : null}
      <button
        {...touch}
        style={dx ? { transform: `translateX(${dx}px)` } : undefined}
        onClick={onClick}
        onContextMenu={(e) => {
          if (!canArchive) return;
          e.preventDefault();
          setMenu(true);
        }}
        aria-current={active ? 'true' : undefined}
        data-conversation-item={selecting ? undefined : ''}
        role={selecting ? 'checkbox' : undefined}
        aria-checked={selecting ? selected : undefined}
        className={cn(
          'relative flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left transition-[background-color,transform] duration-[var(--sc-duration-fast)]',
          active && !selecting ? 'text-text' : 'hover:bg-surface-raised',
          dx !== 0 && 'bg-surface',
          // Unread chats stand out (docs/read-unread.md): a soft tint and bold text.
          isUnread && !active && !selected && 'bg-accent-soft/40',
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
                if (selecting || !other || !own) return;
                e.stopPropagation();
                previewProfile(other);
              }}
            >
              <Avatar name={title} src={avatarOf(other, directory)} size="sm" userId={other} />
            </span>
          ) : (
            <GroupIconView icon={c.icon} kind={c.kind} size={32} muted={!active} />
          )}
          {app ? (
            <span
              key={app}
              data-testid="row-app"
              data-app={app}
              className="sc-pop-in pointer-events-none absolute -bottom-1 -left-2 rounded-md ring-2 ring-surface"
            >
              <SideTile side={app} size={18} />
            </span>
          ) : null}
        </span>
        <span className="relative min-w-0 flex-1">
          <span className="flex items-baseline gap-1.5">
            <span
              className={cn(
                'truncate text-label',
                isUnread ? 'font-semibold text-text' : 'font-medium text-text-muted',
                active && 'text-text',
              )}
            >
              {title}
            </span>
            {other ? <StatusTag userId={other} /> : null}
            {flame && flame.days > 0 ? (
              <span
                data-testid="chat-flame"
                title={
                  flame.atRisk
                    ? `${flame.days}-day streak: message each other today to keep it`
                    : `${flame.days}-day streak together`
                }
                className={cn(
                  'flex shrink-0 items-center gap-0.5 text-meta font-semibold text-text',
                  flame.atRisk && 'animate-pulse',
                )}
              >
                <span aria-hidden className={flame.atRisk ? undefined : 'sc-flame'}>
                  {flame.atRisk ? '⏳' : '🔥'}
                </span>
                {flame.days}
                <span className="sr-only">
                  {flame.atRisk ? 'day streak, ends today' : 'day streak'}
                </span>
              </span>
            ) : null}
            <span className="ml-auto flex shrink-0 items-center gap-1 text-meta text-text-subtle">
              {c.myNotifyLevel === 'none' ? (
                <BellOff aria-label="Muted" className="size-3" />
              ) : c.myNotifyLevel === 'mentions' ? (
                <AtSign aria-label="Mentions only" className="size-3" />
              ) : null}
              {c.myPinnedAt ? <Pin aria-label="Pinned" className="size-3 text-accent" /> : null}
              {c.myFavouriteAt ? (
                <Star aria-label="Favourite" className="size-3 fill-current text-warning" />
              ) : null}
              {c.myArchivedAt ? <Archive aria-label="Archived" className="size-3" /> : null}
              <span className="group-hover:invisible">{relativeShort(c.lastMessageAt)}</span>
            </span>
          </span>
          <span className="flex items-center justify-between gap-2">
            <span
              className={cn(
                'flex min-w-0 items-center gap-1.5 truncate text-meta',
                isUnread ? 'font-medium text-text' : 'text-text-subtle',
              )}
            >
              {showOrigin ? <OriginChip origin={origin} kind={c.kind} /> : null}
              {app ? (
                <span className="shrink-0 font-semibold text-text">{sideName(app)}</span>
              ) : null}
              {typers.length && c.myRole !== null ? (
                <TypingIndicator
                  names={typers}
                  direct={c.kind === 'dm'}
                  activity={doing}
                  className="text-meta"
                />
              ) : (
                <span className="truncate">
                  {c.myRole === null
                    ? 'Preview · not joined'
                    : c.archivedAt
                      ? 'Archived by your organization'
                      : c.kind === 'dm'
                        ? whoIs || (other && directory.get(other)?.title) || ''
                        : (c.topic ?? `${c.memberIds.length} members`)}
                </span>
              )}
            </span>
            {count === 0 && c.myMarkedUnreadAt ? (
              // Marked unread by you (no new messages): a ringed dot, not a number.
              <span
                data-testid="marked-unread"
                aria-label="Marked unread by you"
                title="Marked unread by you"
                className="sc-pop-in size-3 shrink-0 rounded-full bg-accent ring-2 ring-accent/30 ring-offset-1 ring-offset-surface"
              />
            ) : (
              <UnreadCounter count={count} />
            )}
          </span>
        </span>
      </button>
      {canArchive && !selecting ? (
        <button
          ref={moreRef}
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
      {menu && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              data-testid="row-menu"
              {...zone}
              style={{
                ...zone.style,
                top: pos?.top ?? -9999,
                left: pos?.left ?? -9999,
                visibility: pos ? 'visible' : 'hidden',
              }}
              className="fixed z-[90] w-48 overflow-hidden rounded-md border border-border bg-surface py-1 shadow-xl"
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
              {onPin && c.kind !== 'personal' ? (
                <button
                  role="menuitem"
                  data-testid="row-pin"
                  onClick={() => {
                    setMenu(false);
                    onPin(!c.myPinnedAt);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-label text-text hover:bg-surface-raised"
                >
                  {c.myPinnedAt ? <PinOff className="size-4" /> : <Pin className="size-4" />}
                  {c.myPinnedAt ? 'Unpin chat' : 'Pin to top'}
                </button>
              ) : null}
              {onView && c.kind !== 'personal' ? (
                <>
                  <button
                    role="menuitem"
                    data-testid="row-mark-unread"
                    onClick={() => {
                      setMenu(false);
                      onView({ markedUnread: !(count > 0 || c.myMarkedUnreadAt) });
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-label text-text hover:bg-surface-raised"
                  >
                    {count > 0 || c.myMarkedUnreadAt ? (
                      <MailOpen className="size-4" />
                    ) : (
                      <Mail className="size-4" />
                    )}
                    {count > 0 || c.myMarkedUnreadAt ? 'Mark as read' : 'Mark as unread'}
                  </button>
                  <button
                    role="menuitem"
                    data-testid="row-hide"
                    onClick={() => {
                      setMenu(false);
                      onView({ hidden: !isHiddenChat(c) });
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-label text-text hover:bg-surface-raised"
                  >
                    {isHiddenChat(c) ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
                    {isHiddenChat(c) ? 'Show chat' : 'Hide chat'}
                  </button>
                </>
              ) : null}
              {onRename ? (
                <button
                  role="menuitem"
                  data-testid="row-rename"
                  onClick={() => {
                    setMenu(false);
                    onRename();
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-label text-text hover:bg-surface-raised"
                >
                  <PencilLine className="size-4" /> Rename for me
                </button>
              ) : null}
              {onSection && c.kind !== 'personal' ? (
                <button
                  role="menuitem"
                  data-testid="row-section"
                  onClick={() => {
                    setMenu(false);
                    onSection();
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-label text-text hover:bg-surface-raised"
                >
                  <FolderInput className="size-4" />
                  {c.mySection ? 'Change section' : 'Move to section'}
                </button>
              ) : null}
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
                data-testid="row-clear-chat"
                onClick={() => {
                  setMenu(false);
                  onRemove('clear-chat');
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-label text-text hover:bg-surface-raised"
              >
                <Eraser className="size-4" /> Clear chat
              </button>
              {c.kind === 'personal' ? null : (
                <button
                  role="menuitem"
                  data-testid="row-delete-chat"
                  onClick={() => {
                    setMenu(false);
                    onRemove('delete-chat');
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-label text-danger hover:bg-surface-raised"
                >
                  <Trash2 className="size-4" /> Delete chat
                </button>
              )}
            </div>,
            document.body,
          )
        : null}
    </li>
  );
}

/**
 * External / Group label on a chat row (docs/unified-app.md). Chats with people in
 * your own organization carry no label at all (Kunal 2026-12-18).
 */
function OriginChip({ origin, kind }: { origin: InboxOrigin; kind: string }) {
  const group = kind === 'group' || kind.startsWith('channel');
  if (origin !== 'external' && !group) return null;
  return (
    <span className="flex shrink-0 items-center gap-1">
      {origin === 'external' ? (
        <span
          data-testid={`origin-${origin}`}
          className={cn(
            'rounded-full px-1.5 text-[10px] font-semibold leading-4',
            'bg-[color-mix(in_oklab,#F59E0B_22%,transparent)] text-[color-mix(in_oklab,#B45309_80%,var(--sc-color-text))]',
          )}
        >
          External
        </span>
      ) : null}
      {group ? (
        <span className="rounded-full bg-surface-raised px-1.5 text-[10px] font-semibold leading-4 text-text-muted">
          {kind === 'group' ? 'Group' : 'Channel'}
        </span>
      ) : null}
    </span>
  );
}

interface PersonHit {
  userId: string;
  name: string;
  avatar: string | null;
  /** Why they're here: colleague, connection, follows you, you follow them. */
  why: string;
  canMessage: boolean;
}

/**
 * People in the Messages search (issue #199): your colleagues (work) or connections, followers
 * and people you follow (network) whose name matches, so a chat starts right here instead of
 * going through People. Someone you already chat with is found through that chat above.
 */
function PeopleSearch({
  q,
  me,
  directory,
  conversations,
  onMessage,
}: {
  q: string;
  me: string;
  directory: Map<string, DirectoryEntry>;
  conversations: Conversation[];
  onMessage: (userId: string) => void;
}) {
  const { space, getAccessToken } = useAuth();
  const { previewProfile } = useProfileViewer();
  const { toast } = useToast();
  const [remote, setRemote] = React.useState<PersonHit[]>([]);
  const network = space === 'network';
  const needle = q.toLowerCase();

  // Followers and people you follow come from the server (they aren't in the directory).
  React.useEffect(() => {
    if (!network) return setRemote([]);
    let live = true;
    const t = setTimeout(async () => {
      try {
        const token = await getAccessToken();
        const get = (kind: 'followers' | 'following') =>
          apiRequest<ProfilePeopleList>(
            'GET',
            `/v1/network/posts/my-people?kind=${kind}&q=${encodeURIComponent(q)}`,
            { token },
          ).catch(() => null);
        const [followers, following] = await Promise.all([get('followers'), get('following')]);
        const out = new Map<string, PersonHit>();
        for (const [list, label] of [
          [followers, 'Follows you'],
          [following, 'You follow them'],
        ] as const)
          for (const it of list?.items ?? []) {
            if (it.isSelf || it.relationship.blocked) continue;
            const prev = out.get(it.person.userId);
            out.set(it.person.userId, {
              userId: it.person.userId,
              name: it.person.displayName,
              avatar: it.person.avatarUrl ? toApiUrl(it.person.avatarUrl) : null,
              why:
                it.relationship.connection === 'connected'
                  ? 'Connection'
                  : prev
                    ? 'You follow each other'
                    : label,
              canMessage: it.relationship.canMessage,
            });
          }
        if (live) setRemote([...out.values()]);
      } catch {
        if (live) setRemote([]);
      }
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, network, getAccessToken]);

  const hits = React.useMemo(() => {
    // People you already have a direct chat with show up through that chat.
    const withChat = new Set(
      conversations
        .filter(
          (c) =>
            c.kind === 'dm' && conversationTitle(c, me, directory).toLowerCase().includes(needle),
        )
        .flatMap((c) => c.memberIds),
    );
    const out = new Map<string, PersonHit>();
    for (const d of directory.values()) {
      if (d.userId === me || d.status === 'deactivated' || withChat.has(d.userId)) continue;
      const hay = `${d.displayName} ${d.email ?? ''} ${d.title ?? ''}`.toLowerCase();
      if (!hay.includes(needle)) continue;
      out.set(d.userId, {
        userId: d.userId,
        name: d.displayName,
        avatar: avatarOf(d.userId, directory),
        why: network ? 'Connection' : d.title || 'Colleague',
        canMessage: true,
      });
    }
    for (const h of remote) {
      if (h.userId === me || withChat.has(h.userId)) continue;
      const known = out.get(h.userId);
      out.set(
        h.userId,
        known
          ? {
              ...known,
              canMessage: known.canMessage || h.canMessage,
              why: h.why === 'Connection' ? known.why : h.why,
            }
          : h,
      );
    }
    return [...out.values()].sort((a, b) => a.name.localeCompare(b.name)).slice(0, 20);
  }, [directory, remote, conversations, me, needle, network]);

  if (!hits.length) return null;
  return (
    <div className="mb-3" data-testid="messages-people-results">
      <p className="px-3 pb-1 pt-2 text-overline uppercase text-text-subtle">People</p>
      <ul className="flex flex-col gap-0.5">
        {hits.map((h) => (
          <li key={h.userId}>
            <div className="group flex w-full items-center gap-3 rounded-md px-3 py-2 hover:bg-surface-raised">
              <button
                type="button"
                aria-label={`${h.name}, open profile`}
                onClick={() => previewProfile(h.userId)}
                className="shrink-0 rounded-full transition hover:scale-105"
              >
                <Avatar name={h.name} src={h.avatar} size="sm" userId={h.userId} />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (h.canMessage) return onMessage(h.userId);
                  toast({
                    title: `You can’t message ${h.name.split(' ')[0]} yet`,
                    description: 'Connect with them, or message them once they follow you.',
                  });
                  previewProfile(h.userId);
                }}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label text-text">{h.name}</span>
                  <span className="block truncate text-meta text-text-subtle">{h.why}</span>
                </span>
                <span
                  className={cn(
                    'flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-meta font-medium',
                    h.canMessage ? 'bg-accent-soft text-accent' : 'text-text-subtle',
                  )}
                >
                  <MessageCircle className="size-3.5" aria-hidden />
                  {h.canMessage ? 'Message' : 'Profile'}
                </span>
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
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
