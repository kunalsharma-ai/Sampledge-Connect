import { Ionicons } from '@expo/vector-icons';
import { featureUsable } from '@sampledge/contracts';
import { useMyEntitlements } from '../../components/PlanBits';
import {
  compareInbox,
  INBOX_FILTER_LABEL,
  INBOX_FILTERS,
  inInboxFilter,
  MAX_PINNED_CHATS,
  searchTerms,
  type Conversation,
  type InboxFilter,
  type InboxOrigin,
  clashingNames,
  colleagueKey,
  foldSamePerson,
  laterOf,
  type PersonChatRef,
  pickSideChat,
  type PartnerProduct,
  chatSections,
  isHiddenChat,
  MAX_CHAT_NICKNAME,
  MAX_SECTION_NAME,
} from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { ArchiveSettingsSheet, OptionsSheet } from '../../components/ChatSpaces';
import { ConnectivityBanner } from '../../components/Connectivity';
import { ConversationRow, relativeTime } from '../../components/ConversationRow';
import { Screen } from '../../components/Screen';
import { useTypingRows } from '../../state/useTypingRows';
import { ConversationSkeleton } from '../../components/Skeleton';
import { Text } from '../../components/Text';
import type { LocalConversation } from '../../db/store';
import { useApp, useWorkspace } from '../../state/AppProvider';
import { isUnjoinedChannel } from '../../lib/access';
import {
  conversationTitle,
  useAvatarUri,
  useConversations,
  useDirectory,
  usePeople,
} from '../../state/hooks';
import { Avatar } from '../../components/Avatar';
import { useChatPrefs } from '../../state/useChatSpaces';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { FeatureHelp } from '../../components/FeatureHelp';
import { confirmThen } from '../../lib/confirm';
import { BackToConnect, AppHeader, HeaderButton } from '../../ui/AppHeader';
import { HeaderMenu } from '../../ui/HeaderMenu';
import { useHeaderMute } from '../../ui/HeaderMute';
import {
  clearOtherChat,
  deleteOtherChat,
  originOf,
  useOtherAccount,
} from '../../state/useOtherAccount';
import { usePartnerApps } from '../../state/usePartnerApps';
import { chatWith, lastSideOf, sideColors, sideName } from '../../lib/appChats';
import { SideTile } from '../../components/ChatDock';
import { LinearGradient } from 'expo-linear-gradient';
import { openInAccount } from '../../lib/accountSwitch';
import { useFriendFlames } from '../../lib/streaks';

/** The shared filter rules read server-style dates; the phone keeps flags. */
const asShared = (c: LocalConversation) => ({
  ...c,
  myArchivedAt: c.myArchived ? 'yes' : null,
  myFavouriteAt: c.myFavourite ? 'yes' : null,
  myPinnedAt: c.myPinned ? (c.myPinnedAt ?? 'yes') : null,
  myNotifyLevel: c.notifyLevel,
  myMarkedUnreadAt: c.myView?.myMarkedUnreadAt ?? null,
  myHiddenAt: c.myView?.myHiddenAt ?? null,
  createdAt: c.lastMessageAt ?? '',
  createdBy: c.createdBy ?? '',
});

/** A chat of your other account (read from the server), drawn with the same row. */
function fromOther(x: Conversation, label: string): LocalConversation {
  return {
    conversationId: x.conversationId,
    kind: x.kind,
    name: x.name,
    topic: x.topic,
    memberIds: x.memberIds,
    archivedAt: x.archivedAt,
    myRole: x.myRole,
    lastChangeSeq: x.lastChangeSequence,
    cursor: 0,
    lastMessageAt: x.lastMessageAt ?? x.createdAt,
    lastPreview: label,
    unread: 0,
    pending: 0,
    notifyLevel: x.myNotifyLevel ?? 'all',
    notifyLevelPending: false,
    postingPolicy: x.postingPolicy ?? 'everyone',
    allowForwarding: x.allowForwarding !== false,
    background: null,
    myReadOnly: !!x.myReadOnly,
    myArchived: !!x.myArchivedAt,
    myFavourite: !!x.myFavouriteAt,
    myPinned: !!x.myPinnedAt,
    myPinnedAt: x.myPinnedAt ?? null,
    createdBy: x.createdBy,
    group:
      x.kind === 'group'
        ? { icon: x.icon, socialOf: x.socialOf }
        : x.kind === 'dm'
          ? { app: x.app, sharedApps: x.sharedApps }
          : null,
  };
}

/** One row of the one inbox: a chat from this account or from your other one. */
interface Row {
  c: LocalConversation;
  own: boolean;
  origin: InboxOrigin;
  /** The same person's other chats (their Network chat), folded into this one. */
  twins?: Row[];
  /** A colleague's Network chat with no work chat yet: their work user id. */
  workPeer?: string | null;
  /** This chat's own unread count and latest activity (`c` holds the whole row's). */
  alone?: { unread: number; lastMessageAt: string | null; lastPreview: string | null };
}

const chatsOf = (r: Row): Row[] => [r, ...(r.twins ?? [])];
const sideChat = (r: Row) => ({
  r,
  app: r.c.group?.app,
  unread: r.alone?.unread ?? r.c.unread,
  lastMessageAt: r.alone ? r.alone.lastMessageAt : r.c.lastMessageAt,
});
/** The app shown on a row: the chat with something new, else the newest (docs/app-chats.md). */
const latestApp = (r: Row): PartnerProduct | null =>
  pickSideChat(chatsOf(r).map(sideChat), null)?.app ?? null;

type MenuKey =
  | 'archive'
  | 'unarchive'
  | 'favourite'
  | 'unfavourite'
  | 'pin'
  | 'unpin'
  | 'select'
  | 'open'
  | 'markUnread'
  | 'markRead'
  | 'hide'
  | 'unhide'
  | 'rename'
  | 'section'
  | 'clearChat'
  | 'deleteChat';

function PersonAvatar({
  userId,
  name,
  fallback,
}: {
  userId: string;
  name: string;
  fallback: string | null;
}) {
  const uri = useAvatarUri(userId);
  return <Avatar name={name} uri={uri ?? fallback} size={40} />;
}

/** Someone to message from the search (issue #199). */
interface PersonHit {
  userId: string;
  name: string;
  avatar: string | null;
  why: string;
  canMessage: boolean;
}

interface ArchivedHit {
  messageId: string;
  conversationId: string;
  snippet: string;
  createdAt: string;
}

export default function Messages() {
  const flames = useFriendFlames();
  // Admin switch (docs/messaging.md): own sections and names for chats.
  const sectionsOn = featureUsable(useMyEntitlements().e, 'messaging.chat_sections');
  const { theme } = useTheme();
  const t = useT();
  const c = theme.colors;
  const params = useLocalSearchParams<{ filter?: InboxFilter }>();
  const [filter, setFilter] = useState<InboxFilter>(
    params.filter && INBOX_FILTERS.includes(params.filter) ? params.filter : 'all',
  );
  const { conversations, loading } = useConversations();
  const { workspace, engineState } = useApp();
  const { selfId, engine, store } = useWorkspace();
  const nameOf = usePeople();
  const prefs = useChatPrefs();
  // Filter chips are hidden unless you turn them on (Kunal 2026-12-18), synced per person.
  const chipsShown = prefs.showFilters === true;
  const [menuFor, setMenuFor] = useState<Row | null>(null);
  const mute = useHeaderMute();
  const [naming, setNaming] = useState<{ id: string; field: 'nickname' | 'section' } | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<ArchivedHit[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { space: appSpace, sessions } = useApp();
  const { other, colleagues } = useOtherAccount(sessions, appSpace);
  const directory = useDirectory();
  const [followPeople, setFollowPeople] = useState<PersonHit[]>([]);

  useEffect(() => {
    if (!params.filter) return;
    if (INBOX_FILTERS.includes(params.filter)) setFilter(params.filter);
    // Used once, so opening Groups again after clearing the filter filters again.
    router.setParams({ filter: undefined });
  }, [params.filter]);

  // Public channels you have not joined live in Browse channels, not your list.
  // Delete chat (for me) hides a chat until a new message arrives (docs/messaging.md).
  const mine = useMemo(
    () =>
      conversations.filter((x) => !isUnjoinedChannel(x) && !x.myDeleted && !x.group?.gameRoomId),
    [conversations],
  );
  // One inbox (docs/unified-app.md): your organization's chats and your outside (SampConnect
  // Network) chats together, newest first, pinned on top. Internal = your organization
  // (colleagues in Network count too), External = everyone else.
  const rows = useMemo<Row[]>(() => {
    const own: Row[] = mine.map((x) => ({
      c: x,
      own: true,
      origin: originOf(appSpace, x.memberIds, selfId, colleagues),
    }));
    const label = other?.space === 'network' ? 'Outside chat' : 'Work chat';
    const theirs: Row[] = (other?.conversations ?? [])
      .filter((x) => x.kind !== 'personal' && x.myRole && !x.myDeletedAt)
      .map((x) => ({
        c: fromOther(x, other!.previews.get(x.conversationId) ?? label),
        alone: {
          unread: 0,
          lastMessageAt: x.lastMessageAt ?? null,
          lastPreview: other!.previews.get(x.conversationId) ?? label,
        },
        own: false,
        origin: originOf(other!.space, x.memberIds, other!.me, colleagues),
      }));
    // One person = one chat (docs/unified-app.md → One chat per person): a colleague's
    // Network chat folds into their work chat, with its unread count and latest activity.
    const ref = (r: Row): PersonChatRef => ({
      space: r.own ? appSpace : (other?.space ?? appSpace),
      conversationId: r.c.conversationId,
      kind: r.c.kind,
      memberIds: r.c.memberIds,
      me: r.own ? selfId : (other?.me ?? selfId),
      socialOf: r.c.group?.socialOf,
    });
    // The first chat of a person is the row's own: still in the list, pinned, then the newest.
    const all = [...own, ...theirs].sort(
      (a, b) =>
        Number(!!a.c.myArchived) - Number(!!b.c.myArchived) ||
        Number(!!b.c.myPinned) - Number(!!a.c.myPinned) ||
        (b.c.lastMessageAt ?? '').localeCompare(a.c.lastMessageAt ?? ''),
    );
    return foldSamePerson(all, ref, colleagues).map(({ primary, twins }) => {
      const peer = ref(primary).space === 'network' ? colleagueKey(ref(primary), colleagues) : null;
      if (!twins.length) return peer ? { ...primary, workPeer: peer } : primary;
      return {
        ...primary,
        origin: twins.some((x) => x.own !== primary.own) ? ('internal' as const) : primary.origin,
        twins,
        alone: {
          unread: primary.c.unread,
          lastMessageAt: primary.alone ? primary.alone.lastMessageAt : primary.c.lastMessageAt,
          lastPreview: primary.c.lastPreview,
        },
        c: {
          ...primary.c,
          lastMessageAt: twins.reduce(
            (t, x) => laterOf(t, x.c.lastMessageAt),
            primary.c.lastMessageAt,
          ),
          // The line under the name is the newest message of the two chats.
          lastPreview: [primary, ...twins].reduce((a, b) =>
            (b.c.lastMessageAt ?? '') > (a.c.lastMessageAt ?? '') ? b : a,
          ).c.lastPreview,
          unread: twins.reduce((n, x) => n + x.c.unread, primary.c.unread),
        },
      };
    });
  }, [mine, other, appSpace, selfId, colleagues]);
  const otherName = useCallback(
    (id: string) => other?.people.get(id)?.name ?? nameOf(id),
    [other, nameOf],
  );
  const nameFor = (r: Row) => (r.own ? nameOf : otherName);
  const meFor = (r: Row) => (r.own ? selfId : (other?.me ?? selfId));
  const counts = useMemo(() => {
    const n = (f: InboxFilter) =>
      rows.filter((r) => inInboxFilter(asShared(r.c), r.origin, f, r.c.unread)).length;
    return {
      unread: n('unread'),
      // Read is most chats: the chip shows no number (docs/read-unread.md).
      read: 0,
      personal: n('personal'),
      internal: n('internal'),
      external: n('external'),
      groups: n('groups'),
      pinned: n('pinned'),
      favourites: n('favourites'),
      muted: n('muted'),
      hidden: n('hidden'),
      archived: n('archived'),
      groupsCreated: rows.filter(
        (r) =>
          (r.c.kind === 'group' || r.c.kind.startsWith('channel')) &&
          r.c.createdBy === meFor(r) &&
          !r.c.myArchived,
      ).length,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);
  // The chats of one Samp app (docs/app-chats.md).
  const [appOn, setAppOn] = useState<PartnerProduct | null>(null);
  const samps = usePartnerApps();
  const appCounts = useMemo(
    () =>
      filter !== 'all'
        ? []
        : samps
            .map(({ key: app }) => ({
              app,
              n: rows.filter(
                (r) =>
                  !r.c.myArchived &&
                  chatsOf(r).some((x) => x.c.group?.app === app && !!sideChat(x).lastMessageAt),
              ).length,
            }))
            .filter((x) => x.n > 0),
    [rows, filter, samps],
  );
  const appFilter = appCounts.some((x) => x.app === appOn) ? appOn : null;
  const browsable = conversations.filter(isUnjoinedChannel).length;
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = rows
      // Searching also finds hidden chats (they come back with their next message anyway).
      .filter((r) =>
        inInboxFilter(
          q && filter !== 'hidden' ? { ...asShared(r.c), myHiddenAt: null } : asShared(r.c),
          r.origin,
          filter,
          r.c.unread,
        ),
      )
      .filter((r) => !appFilter || chatsOf(r).some((x) => x.c.group?.app === appFilter))
      .filter((r) => !q || conversationTitle(r.c, nameFor(r), meFor(r)).toLowerCase().includes(q))
      .sort((a, b) => compareInbox(asShared(a.c), asShared(b.c)));
    // My Personal Space stays at the top, like a pinned chat, then pinned chats, then every
    // chat (groups included) by its latest message, like WhatsApp (Kunal, 16 Dec 2026).
    // Your own sections sit under the pinned chats, A to Z, while you browse All.
    const sectioned = filter === 'all' && !q;
    const sectionOf = (r: Row) => (sectioned && !r.c.myPinned && r.c.myView?.mySection) || null;
    const names = chatSections(list.map((r) => ({ mySection: sectionOf(r) })));
    return [
      ...list.filter((r) => r.c.kind === 'personal'),
      ...list.filter((r) => r.c.kind !== 'personal' && r.c.myPinned),
      ...names.flatMap((name) => list.filter((r) => sectionOf(r) === name)),
      ...list.filter((r) => r.c.kind !== 'personal' && !r.c.myPinned && !sectionOf(r)),
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, filter, appFilter, query, nameOf, selfId, other]);
  const showOrigin = !!other || counts.external > 0;
  const chips = INBOX_FILTERS.filter(
    (f) =>
      ((f !== 'internal' && f !== 'external') || showOrigin) &&
      (f !== 'hidden' || counts.hidden > 0 || filter === 'hidden'),
  );
  // The heading above the first chat of each of your sections (and "All chats" after them).
  const headingAt = (index: number): string | null => {
    if (filter !== 'all' || query.trim()) return null;
    const sec = (r: Row | undefined) =>
      r && r.c.kind !== 'personal' && !r.c.myPinned ? (r.c.myView?.mySection ?? '') : null;
    const here = sec(shown[index]);
    if (here === null) return null;
    const before = sec(shown[index - 1]);
    if (before === here) return null;
    if (here) return here;
    return shown.some((r) => sec(r)) ? 'All chats' : null;
  };
  // Two different people with the same name: each row says who it is.
  const whoIsOf = useMemo(() => {
    const peerOf = (r: Row) => r.c.memberIds.find((id) => id !== meFor(r));
    const spaceOf = (r: Row) => (r.own ? appSpace : (other?.space ?? appSpace));
    const keyOf = (r: Row) =>
      r.c.kind !== 'dm'
        ? null
        : spaceOf(r) === 'work'
          ? (peerOf(r) ?? null)
          : (r.workPeer ?? (r.twins?.length ? null : `net:${peerOf(r) ?? ''}`));
    const titleOf = (r: Row) => conversationTitle(r.c, nameFor(r), meFor(r));
    const clash = clashingNames(shown.map((r) => ({ title: titleOf(r), personKey: keyOf(r) })));
    return (r: Row): string | null => {
      if (!clash.has(titleOf(r).trim().toLowerCase())) return null;
      const id = peerOf(r) ?? '';
      if (spaceOf(r) === 'network' && !r.workPeer) {
        const handle =
          other && !r.own
            ? other.people.get(id)?.handle
            : directory.find((d) => d.userId === id)?.handle;
        return handle ? `@${handle}` : 'Outside your organization';
      }
      const d = r.own ? directory.find((x) => x.userId === id) : undefined;
      return [d?.title || 'Colleague', 'Your organization'].join(' · ');
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, directory, other, appSpace]);
  const openRow = (row: Row) => {
    // One of the person's work chats: the app you filter by, else something unread, else the side you left it on; the
    // switch in the chat opens the others (docs/app-chats.md, docs/messaging.md).
    const work = chatsOf(row).filter((x) => (x.own ? appSpace : other?.space) === 'work');
    const peer = work[0]?.c.memberIds.find((id) => id !== meFor(work[0]!));
    const r =
      (work.length > 1 &&
        (work.find((x) => !!appFilter && x.c.group?.app === appFilter) ??
          pickSideChat(work.map(sideChat), peer ? lastSideOf(peer) : null)?.r)) ||
      row;
    if (r.own)
      return router.push({ pathname: '/conversation/[id]', params: { id: r.c.conversationId } });
    if (other)
      void openInAccount(sessions, other.space, {
        pathname: '/conversation/[id]',
        params: { id: r.c.conversationId },
      });
  };
  /** Own chats behind a row: archive, unpin, unfavourite and read act on all of them. */
  const ownIds = (id: string) => {
    const row = rows.find((r) => chatsOf(r).some((x) => x.own && x.c.conversationId === id));
    return row
      ? chatsOf(row)
          .filter((x) => x.own)
          .map((x) => x.c.conversationId)
      : [id];
  };

  // Network: your followers and the people you follow (they aren't all in the directory), for
  // People in the search (issue #199). Loaded once when you start searching.
  const searching = filter !== 'archived' && query.trim().length > 0;
  useEffect(() => {
    if (!searching || appSpace !== 'network' || followPeople.length) return;
    let live = true;
    void Promise.all([
      engine.profilePeople('me', 'followers').catch(() => undefined),
      engine.profilePeople('me', 'following').catch(() => undefined),
    ]).then(([followers, following]) => {
      if (!live) return;
      const out = new Map<string, PersonHit>();
      for (const [list, why] of [
        [followers, 'Follows you'],
        [following, 'You follow them'],
      ] as const)
        for (const it of list?.items ?? []) {
          if (it.isSelf || it.relationship.blocked) continue;
          const prev = out.get(it.person.userId);
          out.set(it.person.userId, {
            userId: it.person.userId,
            name: it.person.displayName,
            avatar: it.person.avatarUrl ?? null,
            why:
              it.relationship.connection === 'connected'
                ? 'Connection'
                : prev
                  ? 'You follow each other'
                  : why,
            canMessage: it.relationship.canMessage,
          });
        }
      setFollowPeople([...out.values()]);
    });
    return () => {
      live = false;
    };
  }, [searching, appSpace, engine, followPeople.length]);

  const peopleHits = useMemo(() => {
    if (!searching) return [];
    const q = query.trim().toLowerCase();
    const withChat = new Set(
      mine
        .filter(
          (x) => x.kind === 'dm' && conversationTitle(x, nameOf, selfId).toLowerCase().includes(q),
        )
        .flatMap((x) => x.memberIds),
    );
    const out = new Map<string, PersonHit>();
    for (const d of directory) {
      if (withChat.has(d.userId)) continue;
      if (!`${d.displayName} ${d.email ?? ''} ${d.title ?? ''}`.toLowerCase().includes(q)) continue;
      out.set(d.userId, {
        userId: d.userId,
        name: d.displayName,
        avatar: d.avatarUrl ?? null,
        why: appSpace === 'network' ? 'Connection' : d.title || 'Colleague',
        canMessage: true,
      });
    }
    for (const h of followPeople) {
      if (withChat.has(h.userId) || !h.name.toLowerCase().includes(q)) continue;
      const known = out.get(h.userId);
      out.set(h.userId, known ? { ...known, canMessage: true } : h);
    }
    return [...out.values()].sort((a, b) => a.name.localeCompare(b.name)).slice(0, 20);
  }, [searching, query, mine, nameOf, selfId, directory, followPeople, appSpace]);

  const messagePerson = async (h: PersonHit) => {
    if (!h.canMessage) {
      setNotice(`Connect with ${h.name.split(' ')[0]}, or message them once they follow you.`);
      router.push({ pathname: '/person/[id]', params: { id: h.userId } });
      return;
    }
    // A colleague reached through Network: your one chat with them is the work chat.
    const workId = appSpace === 'network' ? colleagues.get(h.userId) : undefined;
    if (workId) {
      setQuery('');
      return void openInAccount(sessions, 'work', {
        pathname: '/person/[id]',
        params: { id: workId },
      });
    }
    try {
      const dm = chatWith(mine, h.userId);
      const id = dm ?? (await engine.createConversation({ kind: 'dm', memberIds: [h.userId] }));
      setQuery('');
      router.push({ pathname: '/conversation/[id]', params: { id } });
    } catch (e) {
      setNotice((e as Error).message || 'Couldn’t start the chat. Try again when online.');
    }
  };

  // Archived: message text too (server when online, this phone's copy otherwise).
  useEffect(() => {
    if (filter !== 'archived' || query.trim().length < 2) return setHits(null);
    let alive = true;
    const t = setTimeout(() => {
      const archivedIds = new Set(mine.filter((x) => x.myArchived).map((x) => x.conversationId));
      engine
        .archivedSearch(query)
        .then((r) => alive && setHits(r))
        .catch(() =>
          store.searchMessagesBy({ terms: searchTerms(query), limit: 100 }).then(
            (r) =>
              alive &&
              setHits(
                r
                  .filter((m) => m.messageId && archivedIds.has(m.conversationId))
                  .map((m) => ({
                    messageId: m.messageId!,
                    conversationId: m.conversationId,
                    snippet: m.text,
                    createdAt: m.createdAt,
                  })),
              ),
          ),
        );
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [filter, query, engine, store, mine]);

  const flash = (text: string) => {
    setNotice(text);
    setTimeout(() => setNotice((n) => (n === text ? null : n)), 3000);
  };
  const archive = (ids: string[], on: boolean) => {
    const real = ids.filter((id) => mine.find((x) => x.conversationId === id)?.kind !== 'personal');
    if (!real.length) return;
    void engine.setMyArchived(real.flatMap(ownIds), on);
    flash(
      on
        ? `${real.length === 1 ? 'Chat' : `${real.length} chats`} archived`
        : `${real.length === 1 ? 'Chat' : `${real.length} chats`} restored`,
    );
  };
  const favourite = (ids: string[], on: boolean) => {
    void engine.setMyFavourite(on ? ids : ids.flatMap(ownIds), on);
    flash(on ? 'Added to Favourites' : 'Removed from Favourites');
  };
  const pin = (ids: string[], on: boolean) => {
    if (on && counts.pinned + ids.length > MAX_PINNED_CHATS)
      return flash(`You can pin up to ${MAX_PINNED_CHATS} chats. Unpin one first.`);
    void engine.setMyPinned(on ? ids : ids.flatMap(ownIds), on);
    flash(on ? 'Pinned to the top' : 'Unpinned');
  };
  const toggleSelect = (id: string) =>
    setSelected((s) => {
      const next = new Set(s ?? []);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // Read / unread for you only (docs/read-unread.md). Mark as read also reads what's new.
  const setRead = (chosen: LocalConversation[], read: boolean) => {
    const xs = read
      ? chosen.flatMap((x) =>
          ownIds(x.conversationId).flatMap((id) => mine.find((y) => y.conversationId === id) ?? []),
        )
      : chosen;
    for (const x of xs) {
      if (x.kind === 'personal') continue;
      if (read && x.unread) void engine.markRead(x.conversationId, x.lastChangeSeq);
      void engine.setChatView(x.conversationId, { markedUnread: !read });
    }
  };
  const typingIn = useTypingRows(selfId, nameOf);
  // Rows keep the handlers they were drawn with (see ConversationRow): these are always current.
  const act = useRef({ openRow, toggleSelect, setMenuFor, archive, setRead, favourite });
  act.current = { openRow, toggleSelect, setMenuFor, archive, setRead, favourite };
  const selecting = selected !== null;
  const picked = mine.filter((x) => selected?.has(x.conversationId));
  const allArchived = picked.length > 0 && picked.every((x) => x.myArchived);
  const allFav = picked.length > 0 && picked.every((x) => x.myFavourite);
  const anyUnread = picked.some((x) => x.unread > 0 || !!x.myView?.myMarkedUnreadAt);

  const chipLabel = (f: InboxFilter) => {
    const n = f === 'all' ? 0 : counts[f];
    return n > 0 ? `${INBOX_FILTER_LABEL[f]} ${n}` : INBOX_FILTER_LABEL[f];
  };

  const header = (
    <View>
      {filter !== 'archived' ? (
        <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>
          <View
            style={[styles.search, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
          >
            <Ionicons name="search" size={16} color={c.textSubtle} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search chats and people"
              placeholderTextColor={c.textSubtle}
              accessibilityLabel="Search chats and people"
              autoCapitalize="none"
              style={{ flex: 1, color: c.text, paddingVertical: 8 }}
            />
            {query ? (
              <Pressable onPress={() => setQuery('')} accessibilityLabel="Clear search">
                <Ionicons name="close-circle" size={16} color={c.textSubtle} />
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => void engine.setChatPrefs({ ...prefs, showFilters: !chipsShown })}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={chipsShown ? 'Hide filters' : 'Show filters'}
              accessibilityState={{ selected: chipsShown }}
              testID="toggle-chat-filters"
              style={[
                styles.filterToggle,
                chipsShown && { backgroundColor: alpha(c.accent, 0.16) },
              ]}
            >
              <Ionicons name="filter" size={16} color={chipsShown ? c.accent : c.textSubtle} />
              {!chipsShown && filter !== 'all' ? (
                <View style={[styles.filterDot, { backgroundColor: c.accent }]} />
              ) : null}
            </Pressable>
          </View>
        </View>
      ) : null}
      {!chipsShown && filter !== 'all' && filter !== 'archived' ? (
        <View style={styles.activeFilter} testID="active-chat-filter">
          <Text variant="meta" tone="muted">
            Showing
          </Text>
          <Pressable
            onPress={() => setFilter('all')}
            accessibilityRole="button"
            accessibilityLabel={`Clear filter: ${INBOX_FILTER_LABEL[filter]}`}
            style={[
              styles.chip,
              styles.activeFilterChip,
              { backgroundColor: alpha(c.accent, 0.16), borderColor: alpha(c.accent, 0.5) },
            ]}
          >
            <Text variant="label" tone="accent">
              {INBOX_FILTER_LABEL[filter]}
            </Text>
            <Ionicons name="close" size={14} color={c.accent} />
          </Pressable>
        </View>
      ) : null}
      {filter === 'all' && counts.archived > 0 && !query ? (
        <Pressable
          onPress={() => setFilter('archived')}
          accessibilityRole="button"
          accessibilityLabel={`Archived, ${counts.archived} chats`}
          style={({ pressed }) => [styles.entry, pressed && { backgroundColor: c.surfaceSunken }]}
        >
          <View style={[styles.entryIcon, { backgroundColor: alpha(c.accent, 0.12) }]}>
            <Ionicons name="archive-outline" size={20} color={c.accent} />
          </View>
          <Text variant="bodyStrong" style={{ flex: 1 }}>
            Archived
          </Text>
          <Text variant="label" tone="accent">
            {counts.archived}
          </Text>
        </Pressable>
      ) : null}
      {filter === 'groups' ? (
        <View style={styles.summary}>
          <Text variant="meta" tone="muted">
            {counts.groups} group{counts.groups === 1 ? '' : 's'} and channels ·{' '}
            {counts.groupsCreated} created by you
          </Text>
        </View>
      ) : null}
      {filter === 'groups' && browsable > 0 ? (
        <Pressable
          onPress={() => router.push('/channels')}
          accessibilityRole="button"
          style={[styles.browse, { borderColor: c.border, backgroundColor: c.surfaceRaised }]}
        >
          <Ionicons name="compass-outline" size={18} color={c.accent} />
          <Text variant="label" tone="accent" style={{ flex: 1 }}>
            {browsable} more public channel{browsable === 1 ? '' : 's'} to browse
          </Text>
          <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
        </Pressable>
      ) : null}
      {filter === 'archived' ? (
        <View style={{ gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Text variant="meta" tone="muted" style={{ flex: 1 }}>
              {prefs.keepArchived
                ? 'These chats stay archived when new messages arrive. Only you see that they are archived.'
                : 'These chats come back to your list when a new message arrives.'}
            </Text>
            <Pressable
              onPress={() => setSettingsOpen(true)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Archive settings"
            >
              <Ionicons name="settings-outline" size={20} color={c.accent} />
            </Pressable>
          </View>
          <View
            style={[styles.search, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
          >
            <Ionicons name="search" size={16} color={c.textSubtle} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search archived chats and messages"
              placeholderTextColor={c.textSubtle}
              accessibilityLabel="Search archived chats"
              autoCapitalize="none"
              style={{ flex: 1, color: c.text, paddingVertical: 8 }}
            />
            {query ? (
              <Pressable onPress={() => setQuery('')} accessibilityLabel="Clear search">
                <Ionicons name="close-circle" size={16} color={c.textSubtle} />
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );

  const peopleFooter = peopleHits.length ? (
    <View style={{ paddingTop: space.md }} testID="messages-people-results">
      <Text variant="label" tone="muted" style={{ paddingHorizontal: space.lg }}>
        People
      </Text>
      {peopleHits.map((h) => (
        <Pressable
          key={h.userId}
          onPress={() => void messagePerson(h)}
          accessibilityRole="button"
          accessibilityLabel={`${h.canMessage ? 'Message' : 'Open profile of'} ${h.name}`}
          style={({ pressed }) => [styles.person, pressed && { backgroundColor: c.surfaceSunken }]}
        >
          <PersonAvatar userId={h.userId} name={h.name} fallback={h.avatar} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="bodyStrong" numberOfLines={1}>
              {h.name}
            </Text>
            <Text variant="meta" tone="muted" numberOfLines={1}>
              {h.why}
            </Text>
          </View>
          <View
            style={[
              styles.personAction,
              { backgroundColor: h.canMessage ? alpha(c.accent, 0.12) : c.surfaceRaised },
            ]}
          >
            <Ionicons
              name={h.canMessage ? 'chatbubble-outline' : 'person-outline'}
              size={14}
              color={h.canMessage ? c.accent : c.textSubtle}
            />
            <Text variant="meta" tone={h.canMessage ? 'accent' : 'subtle'}>
              {h.canMessage ? 'Message' : 'Profile'}
            </Text>
          </View>
        </Pressable>
      ))}
    </View>
  ) : undefined;

  const footer =
    filter !== 'archived' ? (
      peopleFooter
    ) : filter === 'archived' && hits?.length ? (
      <View style={{ paddingTop: space.md }}>
        <Text variant="label" tone="muted" style={{ paddingHorizontal: space.lg }}>
          Messages in archived chats
        </Text>
        {hits.map((h) => {
          const conv = mine.find((x) => x.conversationId === h.conversationId);
          return (
            <Pressable
              key={h.messageId}
              onPress={() =>
                router.push({
                  pathname: '/conversation/[id]',
                  params: { id: h.conversationId, focus: h.messageId },
                })
              }
              accessibilityRole="button"
              style={({ pressed }) => [styles.hit, pressed && { backgroundColor: c.surfaceSunken }]}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
                  {conv ? conversationTitle(conv, nameOf, selfId) : 'Archived chat'}
                </Text>
                <Text variant="meta" tone="subtle">
                  {relativeTime(h.createdAt)}
                </Text>
              </View>
              <Text variant="label" tone="muted" numberOfLines={2}>
                {h.snippet}
              </Text>
            </Pressable>
          );
        })}
      </View>
    ) : undefined;

  return (
    <Screen>
      {selecting ? (
        <View style={[styles.header, { gap: space.sm }]}>
          <Pressable
            onPress={() => setSelected(null)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Cancel selection"
          >
            <Ionicons name="close" size={24} color={c.text} />
          </Pressable>
          <Text variant="title" style={{ flex: 1 }}>
            {selected.size} selected
          </Text>
          <Pressable
            onPress={() => {
              setRead(picked, anyUnread);
              flash(
                `${picked.length} chat${picked.length === 1 ? '' : 's'} marked as ${anyUnread ? 'read' : 'unread'}`,
              );
              setSelected(null);
            }}
            disabled={!selected.size}
            accessibilityRole="button"
            accessibilityLabel={anyUnread ? 'Mark selected as read' : 'Mark selected as unread'}
            testID="bulk-read-toggle"
            style={[styles.iconBtn, { backgroundColor: c.surfaceRaised }]}
          >
            <Ionicons
              name={anyUnread ? 'mail-open-outline' : 'mail-unread-outline'}
              size={20}
              color={c.accent}
            />
          </Pressable>
          <Pressable
            onPress={() => {
              favourite([...selected], !allFav);
              setSelected(null);
            }}
            disabled={!selected.size}
            accessibilityRole="button"
            accessibilityLabel={allFav ? 'Remove from Favourites' : 'Add to Favourites'}
            style={[styles.iconBtn, { backgroundColor: c.surfaceRaised }]}
          >
            <Ionicons name={allFav ? 'star' : 'star-outline'} size={20} color={c.warning} />
          </Pressable>
          <Pressable
            onPress={() => {
              archive([...selected], !allArchived);
              setSelected(null);
            }}
            disabled={!selected.size}
            accessibilityRole="button"
            accessibilityLabel={allArchived ? 'Restore selected chats' : 'Archive selected chats'}
            style={[styles.iconBtn, { backgroundColor: c.accent }]}
          >
            <Ionicons
              name={allArchived ? 'arrow-undo-outline' : 'archive-outline'}
              size={20}
              color={c.onAccent}
            />
          </Pressable>
        </View>
      ) : (
        <>
          <AppHeader
            title={filter === 'archived' ? 'Archived' : 'Messages'}
            left={
              filter === 'archived' ? (
                <Pressable
                  onPress={() => {
                    setFilter('all');
                    setQuery('');
                  }}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Back to all chats"
                >
                  <Ionicons name="arrow-back" size={22} color={c.text} />
                </Pressable>
              ) : (
                <BackToConnect />
              )
            }
            right={
              <>
                {filter !== 'archived' ? <FeatureHelp id="messages" /> : null}
                {mute.muted ? mute.button : null}
                <HeaderMenu
                  title={t('Messages')}
                  items={[
                    {
                      key: 'select',
                      label: t('Select chats'),
                      icon: 'checkmark-circle-outline',
                      onPress: () => setSelected(new Set()),
                    },
                    {
                      key: 'manage',
                      label: t('Chat management'),
                      icon: 'options-outline',
                      onPress: () => router.push('/chat-management'),
                    },
                    {
                      key: 'channels',
                      label: t('Browse channels'),
                      icon: 'compass-outline',
                      onPress: () => router.push('/channels'),
                    },
                    {
                      key: 'mute',
                      label: t('Mute notifications'),
                      icon: 'notifications-off-outline',
                      onPress: mute.open,
                    },
                  ]}
                />
                {mute.sheet}
                <HeaderButton
                  icon="create-outline"
                  label="New conversation"
                  filled
                  onPress={() => router.push('/new-conversation')}
                />
              </>
            }
          />
        </>
      )}
      <ConnectivityBanner />
      {chipsShown ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0, flexShrink: 0 }}
          contentContainerStyle={styles.filters}
          accessibilityRole="tablist"
          accessibilityLabel="Filter chats"
        >
          {chips.map((f) => {
            const active = f === filter;
            return (
              <Pressable
                key={f}
                onPress={() => {
                  setFilter(f);
                  setQuery('');
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                aria-selected={active}
                accessibilityLabel={chipLabel(f)}
                testID={`inbox-chip-${f}`}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? alpha(c.accent, 0.16) : c.surfaceRaised,
                    borderColor: active ? alpha(c.accent, 0.5) : c.border,
                  },
                ]}
              >
                <Text variant="label" tone={active ? 'accent' : 'muted'}>
                  {chipLabel(f)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
      {appCounts.length ? (
        <View style={styles.apps} testID="app-chips" accessibilityLabel="Chats by app">
          <Pressable
            onPress={() => setAppOn(null)}
            accessibilityRole="button"
            accessibilityState={{ selected: !appFilter }}
            style={[
              styles.appChip,
              {
                paddingHorizontal: 13,
                borderColor: c.border,
                backgroundColor: appFilter ? 'transparent' : c.surfaceRaised,
              },
            ]}
          >
            <Text variant="label" tone={appFilter ? 'muted' : 'default'}>
              All
            </Text>
          </Pressable>
          {appCounts.map(({ app, n }) => {
            const on = appFilter === app;
            return (
              <Pressable
                key={app}
                onPress={() => setAppOn(on ? null : app)}
                testID={`app-chip-${app}`}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${sideName(app)}, ${n} ${n === 1 ? 'chat' : 'chats'}`}
                style={[styles.appChip, { borderColor: on ? 'transparent' : c.border }]}
              >
                {on ? (
                  <LinearGradient
                    colors={[...sideColors(app)]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                ) : null}
                <SideTile side={app} size={22} />
                <Text variant="label" tone="muted" style={on ? { color: '#fff' } : undefined}>
                  {on ? `${sideName(app)} ${n}` : n}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {notice ? (
        <View style={[styles.notice, { backgroundColor: alpha(c.accent, 0.12) }]}>
          <Text variant="meta" tone="accent" accessibilityLiveRegion="polite">
            {notice}
          </Text>
        </View>
      ) : null}
      {loading ? (
        <ConversationSkeleton />
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(x) => `${x.own ? 'own' : 'other'}:${x.c.conversationId}`}
          renderItem={({ item: r, index }) => (
            <>
              {headingAt(index) ? (
                <Text
                  variant="meta"
                  tone="subtle"
                  style={{
                    paddingHorizontal: space.lg,
                    paddingTop: space.md,
                    paddingBottom: space.xs,
                    textTransform: 'uppercase',
                  }}
                >
                  {headingAt(index)}
                </Text>
              ) : null}
              <ConversationRow
                c={r.c}
                flame={r.c.kind === 'dm' ? flames.get(r.c.conversationId) : undefined}
                typing={r.own ? typingIn(r.c.conversationId, r.c.kind === 'dm') : undefined}
                nameOf={nameFor(r)}
                selfId={meFor(r)}
                origin={
                  r.c.kind === 'personal'
                    ? null
                    : r.c.kind === 'group' || r.c.kind.startsWith('channel')
                      ? r.origin === 'external' && showOrigin
                        ? 'external'
                        : 'group'
                      : showOrigin
                        ? r.origin
                        : null
                }
                onOpen={() => act.current.openRow(r)}
                app={r.c.kind === 'dm' ? (appFilter ?? latestApp(r)) : null}
                whoIs={whoIsOf(r)}
                selecting={selecting && r.own}
                selected={!!selected?.has(r.c.conversationId)}
                onToggleSelect={() => act.current.toggleSelect(r.c.conversationId)}
                onLongPress={() => act.current.setMenuFor(r)}
                onSwipe={
                  r.own
                    ? (a) =>
                        a === 'archive'
                          ? act.current.archive([r.c.conversationId], !r.c.myArchived)
                          : a === 'read'
                            ? act.current.setRead(
                                [r.c],
                                r.c.unread > 0 || !!r.c.myView?.myMarkedUnreadAt,
                              )
                            : act.current.favourite([r.c.conversationId], !r.c.myFavourite)
                    : undefined
                }
              />
            </>
          )}
          contentContainerStyle={{ paddingBottom: 120 }}
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          windowSize={9}
          ListHeaderComponent={header}
          ListFooterComponent={footer}
          refreshControl={
            <RefreshControl
              refreshing={!!engineState?.syncing}
              onRefresh={() => void workspace?.engine.resume()}
              tintColor={c.accent}
            />
          }
          ListEmptyComponent={
            hits?.length ? undefined : (
              <Text tone="muted" style={{ padding: space.xl, textAlign: 'center' }}>
                {query && filter !== 'archived'
                  ? peopleHits.length
                    ? 'No chats match. People you can message are below.'
                    : 'No chats or people match.'
                  : query
                    ? 'No archived chats match.'
                    : filter === 'all'
                      ? 'No conversations on this device yet. Tap the pencil to start one.'
                      : filter === 'archived'
                        ? 'No archived chats. Hold a chat and choose Archive to tidy your list.'
                        : filter === 'favourites'
                          ? 'No favourites yet. Hold a chat and choose Add to Favourites.'
                          : filter === 'unread'
                            ? 'You are all caught up.'
                            : filter === 'pinned'
                              ? `No pinned chats. Hold a chat and choose Pin to top (up to ${MAX_PINNED_CHATS}).`
                              : filter === 'muted'
                                ? 'No muted chats.'
                                : filter === 'hidden'
                                  ? 'No hidden chats. Hold a chat and choose Hide chat.'
                                  : filter === 'internal'
                                    ? 'No chats with your organization here yet.'
                                    : filter === 'external'
                                      ? 'No chats with people outside your organization yet.'
                                      : 'No groups yet.'}
              </Text>
            )
          }
        />
      )}
      <OptionsSheet<MenuKey>
        visible={!!menuFor}
        title={menuFor ? conversationTitle(menuFor.c, nameFor(menuFor), meFor(menuFor)) : ''}
        subtitle={
          menuFor && !menuFor.own
            ? 'Open the chat to pin, archive or favourite it. Clear and Delete are for you only.'
            : 'Only you see where your chats are filed.'
        }
        options={
          menuFor && !menuFor.own
            ? [
                { key: 'open', label: 'Open chat', icon: 'chatbubble-outline' },
                { key: 'clearChat', label: 'Clear chat', icon: 'brush-outline' },
                { key: 'deleteChat', label: 'Delete chat', icon: 'trash-outline' },
              ]
            : menuFor
              ? [
                  { key: 'open', label: 'Open chat', icon: 'chatbubble-outline' },
                  ...(menuFor.c.kind === 'personal'
                    ? []
                    : [
                        menuFor.c.unread || menuFor.c.myView?.myMarkedUnreadAt
                          ? {
                              key: 'markRead' as const,
                              label: 'Mark as read',
                              icon: 'mail-open-outline' as const,
                            }
                          : {
                              key: 'markUnread' as const,
                              label: 'Mark as unread',
                              icon: 'mail-unread-outline' as const,
                            },
                        isHiddenChat({
                          myHiddenAt: menuFor.c.myView?.myHiddenAt,
                          lastMessageAt: menuFor.c.lastMessageAt,
                        })
                          ? {
                              key: 'unhide' as const,
                              label: 'Show chat',
                              icon: 'eye-outline' as const,
                            }
                          : {
                              key: 'hide' as const,
                              label: 'Hide chat',
                              icon: 'eye-off-outline' as const,
                            },
                        ...(sectionsOn
                          ? [
                              {
                                key: 'section' as const,
                                label: menuFor.c.myView?.mySection
                                  ? 'Change section'
                                  : 'Move to section',
                                icon: 'folder-open-outline' as const,
                              },
                            ]
                          : []),
                      ]),
                  ...(sectionsOn
                    ? [
                        {
                          key: 'rename' as const,
                          label: 'Rename for me',
                          icon: 'create-outline' as const,
                        },
                      ]
                    : []),
                  menuFor.c.myPinned
                    ? { key: 'unpin', label: 'Unpin chat', icon: 'pin' }
                    : { key: 'pin', label: 'Pin to top', icon: 'pin-outline' },
                  menuFor.c.myFavourite
                    ? { key: 'unfavourite', label: 'Remove from Favourites', icon: 'star' }
                    : { key: 'favourite', label: 'Add to Favourites', icon: 'star-outline' },
                  ...(menuFor.c.kind === 'personal'
                    ? []
                    : [
                        menuFor.c.myArchived
                          ? {
                              key: 'unarchive' as const,
                              label: 'Unarchive chat',
                              icon: 'arrow-undo-outline' as const,
                            }
                          : {
                              key: 'archive' as const,
                              label: 'Archive chat',
                              icon: 'archive-outline' as const,
                            },
                      ]),
                  { key: 'select', label: 'Select chats', icon: 'checkmark-circle-outline' },
                  { key: 'clearChat', label: 'Clear chat', icon: 'brush-outline' },
                  ...(menuFor.c.kind === 'personal'
                    ? []
                    : [
                        {
                          key: 'deleteChat' as const,
                          label: 'Delete chat',
                          icon: 'trash-outline' as const,
                        },
                      ]),
                ]
              : []
        }
        onPick={(k) => {
          const r = menuFor!;
          const x = r.c;
          if (k === 'open') return openRow(r);
          if (k === 'markUnread' || k === 'markRead') setRead([x], k === 'markRead');
          if (k === 'hide' || k === 'unhide') {
            void engine.setChatView(x.conversationId, { hidden: k === 'hide' });
            flash(
              k === 'hide' ? 'Chat hidden. It comes back with its next message.' : 'Chat shown',
            );
          }
          if (k === 'rename' || k === 'section')
            setNaming({ id: x.conversationId, field: k === 'rename' ? 'nickname' : 'section' });
          if (k === 'pin' || k === 'unpin') pin([x.conversationId], k === 'pin');
          if (k === 'archive' || k === 'unarchive') archive([x.conversationId], k === 'archive');
          if (k === 'favourite' || k === 'unfavourite')
            favourite([x.conversationId], k === 'favourite');
          if (k === 'select') setSelected(new Set([x.conversationId]));
          if (k === 'clearChat' || k === 'deleteChat') {
            const clear = k === 'clearChat';
            // A Social side goes with it: the row is both (docs/messaging.md).
            const both = r.twins?.length
              ? r.twins.some((y) => y.c.group?.app) || x.group?.app
                ? ' This covers your chats with them in every app.'
                : ' This covers the Work and the Social side.'
              : '';
            confirmThen(
              clear ? 'Clear this chat for you?' : 'Delete this chat for you?',
              (clear
                ? 'Its messages so far are removed from your devices and the chat stays in your list.'
                : 'The chat and its messages are removed from your devices. A new message brings it back.') +
                both +
                (x.kind === 'personal' ? '' : ' Others keep theirs and aren’t told.') +
                ' Restore it from Recently Deleted.',
              clear ? 'Clear for me' : 'Delete for me',
              () =>
                void Promise.all(
                  [r, ...(r.twins ?? [])].map((y) =>
                    clear
                      ? y.own
                        ? engine.clearChat(y.c.conversationId)
                        : clearOtherChat(sessions, y.c.conversationId)
                      : y.own
                        ? engine.deleteChat(y.c.conversationId)
                        : deleteOtherChat(sessions, y.c.conversationId),
                  ),
                )
                  .then(() =>
                    flash(
                      `Chat ${clear ? 'cleared' : 'deleted'}. Restore it from Recently Deleted.`,
                    ),
                  )
                  .catch((e: unknown) => flash(e instanceof Error ? e.message : String(e))),
            );
          }
        }}
        onClose={() => setMenuFor(null)}
      />
      <ArchiveSettingsSheet visible={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <ChatNameSheet
        field={naming?.field ?? null}
        initial={
          (naming &&
            mine.find((x) => x.conversationId === naming.id)?.myView?.[
              naming.field === 'nickname' ? 'myNickname' : 'mySection'
            ]) ||
          ''
        }
        sections={chatSections(mine.map((x) => ({ mySection: x.myView?.mySection })))}
        onClose={() => setNaming(null)}
        onSave={(value) => {
          if (!naming) return;
          void engine.setChatView(naming.id, { [naming.field]: value || null });
          flash(
            naming.field === 'nickname'
              ? value
                ? 'Renamed for you'
                : 'Original name back'
              : value
                ? `Moved to ${value}`
                : 'Taken out of its section',
          );
          setNaming(null);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  apps: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
  },
  appChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 32,
    paddingLeft: 5,
    paddingRight: 11,
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    paddingBottom: space.md,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  browse: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginHorizontal: space.lg,
    marginBottom: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  filterToggle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterDot: { position: 'absolute', top: 3, right: 3, width: 6, height: 6, borderRadius: 3 },
  activeFilter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
  },
  activeFilterChip: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  filters: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  entryIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summary: { paddingHorizontal: space.lg, paddingBottom: space.sm },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  personAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: space.sm,
    paddingVertical: 4,
    borderRadius: 999,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  notice: {
    marginHorizontal: space.lg,
    marginBottom: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    borderRadius: radius.md,
  },
  hit: { paddingHorizontal: space.lg, paddingVertical: space.sm, gap: 2 },
});

/** Rename for me / Move to section on the phone: one box, with your sections to tap. */
function ChatNameSheet({
  field,
  initial,
  sections,
  onClose,
  onSave,
}: {
  field: 'nickname' | 'section' | null;
  initial: string;
  sections: string[];
  onClose: () => void;
  onSave: (value: string) => void;
}) {
  const c = useTheme().theme.colors;
  const [value, setValue] = useState(initial);
  useEffect(() => setValue(initial), [initial, field]);
  const nick = field === 'nickname';
  return (
    <Modal visible={field !== null} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={nameStyles.backdrop} onPress={onClose} accessibilityLabel="Close">
        <Pressable style={[nameStyles.card, { backgroundColor: c.surface }]} onPress={() => {}}>
          <Text variant="heading">{nick ? 'Rename for me' : 'Move to section'}</Text>
          <Text tone="muted">
            {nick
              ? 'Only you see this name. Leave it empty to use the original.'
              : 'Group chats in your own sections. Only you see them.'}
          </Text>
          <TextInput
            autoFocus
            value={value}
            onChangeText={setValue}
            maxLength={nick ? MAX_CHAT_NICKNAME : MAX_SECTION_NAME}
            placeholder={nick ? 'Your name for this chat' : 'Section name, e.g. Clients'}
            placeholderTextColor={c.textSubtle}
            accessibilityLabel={nick ? 'Your name for this chat' : 'Section name'}
            onSubmitEditing={() => onSave(value.trim())}
            style={[nameStyles.input, { borderColor: c.border, color: c.text }]}
          />
          {!nick && sections.length ? (
            <View style={nameStyles.chips}>
              {sections.map((name) => (
                <Pressable
                  key={name}
                  onPress={() => onSave(name)}
                  accessibilityRole="button"
                  style={[nameStyles.chip, { borderColor: name === initial ? c.accent : c.border }]}
                >
                  <Text variant="meta">{name}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <View style={nameStyles.actions}>
            {initial ? (
              <Pressable
                onPress={() => onSave('')}
                accessibilityRole="button"
                style={nameStyles.btn}
              >
                <Text tone="muted">{nick ? 'Use original name' : 'Remove from section'}</Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => onSave(value.trim())}
              accessibilityRole="button"
              style={[nameStyles.btn, { backgroundColor: c.accent }]}
            >
              <Text variant="bodyStrong" style={{ color: c.onAccent }}>
                Save
              </Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const nameStyles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: space.lg,
  },
  card: { borderRadius: radius.lg, padding: space.lg, gap: space.md },
  input: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm },
  btn: { borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 10 },
});
