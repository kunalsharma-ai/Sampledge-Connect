'use client';
import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Archive,
  ArchiveRestore,
  Bookmark,
  ChevronRight,
  Eraser,
  FolderOpen,
  HardDrive,
  Lock,
  Palette,
  RotateCcw,
  Search,
  ShieldCheck,
  Star,
  Timer,
  Trash2,
  Users,
  CheckSquare,
  ListChecks,
  Square,
  Undo2,
} from 'lucide-react';
import { useDeleteControlsApi } from '@/lib/delete-controls';
import { DeleteConfirm, useSelection } from './delete-confirm';
import { DeletedConversationsDialog } from './deleted-conversations';
import { disappearingLabel, type Conversation } from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { Avatar, Badge, Button, Switch, cn, useToast } from '@sampledge/ui';
import type { BookmarksApi } from '@/lib/bookmarks';
import { useChatTheme } from '@/lib/chat-theme';
import { useAccountView } from '@/lib/auth';
import { chatActionsFor, useArchive, useChatPrefs } from '@/lib/chat-spaces';
import { useEngine, type DirectoryEntry } from '@/lib/engine';
import { openLifecycle, useRecentlyDeletedApi } from '@/lib/message-lifecycle';
import { openAppearanceStudio } from './appearance-studio';
import { avatarOf, conversationTitle } from './helpers';
import { NotifyLevelMenu } from './notify-level-menu';

type Filter = 'all' | 'favourites' | 'muted' | 'archived' | 'disappearing' | 'themed' | 'groups';

/**
 * Chat management (docs/messaging.md → Chat management): one place for Recently Deleted,
 * archived and favourite chats, saved messages, disappearing messages, chat themes, files,
 * backup and privacy, and a list of every chat with its settings and quick actions.
 * Both accounts; everything here uses the same synced actions as the chat itself.
 */
export function ChatManagementScreen({
  conversations,
  me,
  directory,
  bookmarks,
  onOpenChat,
  onOpenModule,
}: {
  conversations: Conversation[];
  me: string;
  directory: Map<string, DirectoryEntry>;
  bookmarks: BookmarksApi;
  onOpenChat: (conversationId: string) => void;
  onOpenModule: (m: 'saved' | 'files' | 'settings' | 'storage') => void;
}) {
  const t = useT();
  const reduce = useReducedMotion();
  const themes = useChatTheme();
  const archive = useArchive();
  const { db, engine } = useEngine();
  const { space } = useAccountView();
  const remove = (kind: 'clear-chat' | 'delete-chat', c: Conversation, name: string) => {
    const act = chatActionsFor({ db, engine });
    openLifecycle({
      kind,
      conversation: c,
      name,
      sides: [
        {
          mode: space === 'work' ? 'work' : 'social',
          clear: () => act.clearChat(c.conversationId),
          remove: () => act.deleteChat(c.conversationId),
          ownId: c.conversationId,
        },
      ],
    });
  };
  const { prefs: chatPrefs, set: setChatPrefs } = useChatPrefs();
  const api = useRecentlyDeletedApi();
  const [deletedCount, setDeletedCount] = React.useState<number | null>(null);
  const [filter, setFilter] = React.useState<Filter>('all');
  const [q, setQ] = React.useState('');
  // Delete controls (docs/delete-controls.md): several chats at once, and deleted groups/channels.
  const deletes = useDeleteControlsApi();
  const { toast } = useToast();
  const sel = useSelection<string>();
  const [confirmChats, setConfirmChats] = React.useState(false);
  const [deletingChats, setDeletingChats] = React.useState(false);
  const [deletedOpen, setDeletedOpen] = React.useState(false);
  const [deletedGroups, setDeletedGroups] = React.useState<number | null>(null);
  React.useEffect(() => {
    let live = true;
    deletes
      .listDeleted()
      .then((r) => live && setDeletedGroups(r.items.length))
      .catch(() => live && setDeletedGroups(null));
    return () => {
      live = false;
    };
  }, [deletes]);

  React.useEffect(() => {
    let live = true;
    api
      .list()
      .then((r) => live && setDeletedCount(r.items.length))
      .catch(() => live && setDeletedCount(null));
    return () => {
      live = false;
    };
  }, [api]);

  const chats = conversations.filter(
    (c) => c.kind !== 'personal' && !c.myDeletedAt && !c.gameRoomId,
  );
  const title = (c: Conversation) => conversationTitle(c, me, directory);
  const themed = (c: Conversation) => !!c.sharedTheme || !!themes.perChat[c.conversationId];
  const counts = {
    archived: chats.filter((c) => c.myArchivedAt).length,
    favourites: chats.filter((c) => c.myFavouriteAt).length,
    disappearing: chats.filter((c) => c.disappearingSeconds).length,
    themed: chats.filter(themed).length,
    muted: chats.filter((c) => (c.myNotifyLevel ?? 'all') !== 'all').length,
    groups: chats.filter((c) => c.kind !== 'dm').length,
    saved: bookmarks.items?.length ?? null,
  };

  const tiles: {
    key: string;
    label: string;
    hint: string;
    value: number | string | null;
    icon: typeof Archive;
    tone: string;
    onClick: () => void;
  }[] = [
    {
      key: 'recently-deleted',
      label: t('Recently Deleted'),
      hint: t('Restore or remove for good'),
      value: deletedCount,
      icon: RotateCcw,
      tone: 'from-rose-500 to-orange-400',
      onClick: () => openLifecycle({ kind: 'recently-deleted' }),
    },
    {
      key: 'deleted-groups',
      label: t('Deleted groups and channels'),
      hint: t('Restore for everyone, or erase'),
      value: deletedGroups,
      icon: Undo2,
      tone: 'from-red-600 to-rose-400',
      onClick: () => setDeletedOpen(true),
    },
    {
      key: 'archived',
      label: t('Archived chats'),
      hint: t('Private to you'),
      value: counts.archived,
      icon: Archive,
      tone: 'from-slate-500 to-slate-400',
      onClick: () => setFilter('archived'),
    },
    {
      key: 'favourites',
      label: t('Favourite chats'),
      hint: t('Pinned to the Favourites chip'),
      value: counts.favourites,
      icon: Star,
      tone: 'from-amber-500 to-yellow-400',
      onClick: () => setFilter('favourites'),
    },
    {
      key: 'saved',
      label: t('Starred messages'),
      hint: t('Messages you saved'),
      value: counts.saved,
      icon: Bookmark,
      tone: 'from-sky-500 to-cyan-400',
      onClick: () => onOpenModule('saved'),
    },
    {
      key: 'disappearing',
      label: t('Disappearing messages'),
      hint: t('Chats with a timer'),
      value: counts.disappearing,
      icon: Timer,
      tone: 'from-violet-500 to-fuchsia-400',
      onClick: () => setFilter('disappearing'),
    },
    {
      key: 'themes',
      label: t('Chat themes'),
      hint: t('Yours and shared ones'),
      value: counts.themed,
      icon: Palette,
      tone: 'from-emerald-500 to-teal-400',
      onClick: () => openAppearanceStudio({ section: 'chat' }),
    },
    {
      key: 'files',
      label: t('Media and documents'),
      hint: t('Storage, filter by type, large files'),
      value: null,
      icon: FolderOpen,
      tone: 'from-blue-500 to-indigo-400',
      onClick: () => onOpenModule('files'),
    },
    {
      key: 'storage',
      label: t('Manage storage'),
      hint: t('Free up space, download, clear chats'),
      value: null,
      icon: HardDrive,
      tone: 'from-emerald-500 to-teal-400',
      onClick: () => onOpenModule('storage'),
    },
    {
      key: 'privacy',
      label: t('Privacy and security'),
      hint: t('Last seen, blocked people, app lock'),
      value: null,
      icon: ShieldCheck,
      tone: 'from-teal-600 to-emerald-500',
      onClick: () => onOpenModule('settings'),
    },
  ];

  const FILTERS: { id: Filter; label: string; n: number }[] = [
    { id: 'all', label: t('All'), n: chats.length },
    { id: 'favourites', label: t('Favourites'), n: counts.favourites },
    { id: 'muted', label: t('Muted'), n: counts.muted },
    { id: 'archived', label: t('Archived'), n: counts.archived },
    { id: 'disappearing', label: t('Disappearing'), n: counts.disappearing },
    { id: 'themed', label: t('Own theme'), n: counts.themed },
    { id: 'groups', label: t('Groups'), n: counts.groups },
  ];
  const s = q.trim().toLowerCase();
  const rows = chats
    .filter((c) =>
      filter === 'favourites'
        ? !!c.myFavouriteAt
        : filter === 'muted'
          ? (c.myNotifyLevel ?? 'all') !== 'all'
          : filter === 'archived'
            ? !!c.myArchivedAt
            : filter === 'disappearing'
              ? !!c.disappearingSeconds
              : filter === 'themed'
                ? themed(c)
                : filter === 'groups'
                  ? c.kind !== 'dm'
                  : true,
    )
    .filter((c) => !s || title(c).toLowerCase().includes(s))
    .sort((a, b) => (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? ''));

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-6" data-testid="chat-management">
      <header>
        <h1 className="text-title font-semibold text-text">{t('Chat management')}</h1>
        <p className="mt-1 text-label text-text-muted">
          {t('Everything about your chats in one place. Changes reach all your devices.')}
        </p>
      </header>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {tiles.map((tile, i) => (
          <motion.button
            key={tile.key}
            type="button"
            data-testid={`cm-${tile.key}`}
            onClick={tile.onClick}
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.03, duration: 0.2 }}
            className="group flex flex-col items-start gap-2 rounded-xl border border-border bg-surface p-3.5 text-left transition hover:-translate-y-0.5 hover:border-border-strong hover:shadow-md"
          >
            <span
              className={cn(
                'flex size-9 items-center justify-center rounded-lg bg-gradient-to-br text-white shadow-sm',
                tile.tone,
              )}
            >
              <tile.icon className="size-4.5" aria-hidden />
            </span>
            <span className="flex w-full items-baseline justify-between gap-2">
              <span className="text-label font-semibold text-text">{tile.label}</span>
              {tile.value !== null ? (
                <span className="text-heading font-semibold tabular-nums text-text">
                  {tile.value}
                </span>
              ) : (
                <ChevronRight className="size-4 text-text-subtle transition group-hover:translate-x-0.5" />
              )}
            </span>
            <span className="text-meta text-text-subtle">{tile.hint}</span>
          </motion.button>
        ))}
      </div>

      <section
        className="flex items-center gap-3 rounded-xl border border-border bg-surface p-3.5"
        data-testid="cm-show-filters"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-label font-semibold text-text">
            {t('Show filters above your chats')}
          </span>
          <span className="block text-meta text-text-subtle">
            {t('All, Unread, Internal, External, Groups, Pinned, Favourites, Muted, Archived.')}{' '}
            {t('Off by default. You can also use the filter button in the chat search box.')}
          </span>
        </span>
        <Switch
          checked={chatPrefs.showFilters === true}
          onChange={(v) => void setChatPrefs({ ...chatPrefs, showFilters: v })}
          label={t('Show filters above your chats')}
        />
      </section>

      <section className="rounded-xl border border-border bg-surface">
        <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
          <h2 className="me-2 text-label font-semibold text-text">{t('Your chats')}</h2>
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              data-testid={`cm-filter-${f.id}`}
              onClick={() => setFilter(f.id)}
              className={cn(
                'rounded-full border px-3 py-1 text-meta font-medium transition',
                filter === f.id
                  ? 'border-accent bg-accent text-accent-fg'
                  : 'border-border text-text-muted hover:text-text',
              )}
            >
              {f.label} <span className="tabular-nums opacity-80">{f.n}</span>
            </button>
          ))}
          <label className="ms-auto flex h-8 items-center gap-2 rounded-lg border border-border bg-surface-sunken px-2.5">
            <Search className="size-3.5 text-text-subtle" aria-hidden />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('Find a chat')}
              aria-label={t('Find a chat')}
              className="w-36 bg-transparent text-meta text-text outline-none"
            />
          </label>
          <Button
            size="sm"
            variant={sel.on ? 'secondary' : 'ghost'}
            onClick={() => (sel.on ? sel.stop() : sel.start())}
            data-testid="cm-select"
          >
            <ListChecks /> {sel.on ? t('Done') : t('Select')}
          </Button>
        </div>
        {sel.on ? (
          <div
            className="flex flex-wrap items-center gap-2 border-b border-border bg-surface-sunken px-3 py-2"
            data-testid="cm-bulk-bar"
          >
            <Button
              size="sm"
              variant="ghost"
              onClick={() => sel.setAll(rows.map((c) => c.conversationId))}
            >
              <CheckSquare /> {t('Select all')}
            </Button>
            <span className="text-meta text-text-muted">
              {t('{n} selected', { n: String(sel.count) })}
            </span>
            <div className="ms-auto flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={!sel.count}
                onClick={async () => {
                  await archive([...sel.ids], true);
                  sel.stop();
                }}
              >
                <Archive /> {t('Archive')}
              </Button>
              <Button
                size="sm"
                variant="danger"
                disabled={!sel.count}
                onClick={() => setConfirmChats(true)}
                data-testid="cm-delete-selected"
              >
                <Trash2 /> {t('Delete for me')}
              </Button>
            </div>
          </div>
        ) : null}
        {rows.length === 0 ? (
          <p className="p-6 text-center text-label text-text-muted">{t('No chats here.')}</p>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((c) => {
              const other = c.kind === 'dm' ? c.memberIds.find((m) => m !== me) : undefined;
              const name = title(c);
              const own = themes.perChat[c.conversationId];
              return (
                <li
                  key={c.conversationId}
                  className="flex items-center gap-3 px-3 py-2.5"
                  data-testid="cm-row"
                >
                  {sel.on ? (
                    <button
                      type="button"
                      aria-label={sel.has(c.conversationId) ? t('Unselect') : t('Select')}
                      aria-pressed={sel.has(c.conversationId)}
                      onClick={() => sel.toggle(c.conversationId)}
                      className="grid size-8 shrink-0 place-items-center text-accent"
                    >
                      {sel.has(c.conversationId) ? (
                        <CheckSquare className="size-4" />
                      ) : (
                        <Square className="size-4 text-text-muted" />
                      )}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() =>
                      sel.on ? sel.toggle(c.conversationId) : onOpenChat(c.conversationId)
                    }
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    {other ? (
                      <Avatar
                        name={name}
                        src={avatarOf(other, directory)}
                        size="sm"
                        userId={other}
                      />
                    ) : (
                      <span className="flex size-8 items-center justify-center rounded-md border border-border bg-surface-sunken text-text-muted">
                        {c.kind === 'channel_private' ? (
                          <Lock className="size-3.5" />
                        ) : (
                          <Users className="size-3.5" />
                        )}
                      </span>
                    )}
                    <span className="min-w-0">
                      <span className="block truncate text-label font-medium text-text">
                        {name}
                      </span>
                      <span className="mt-0.5 flex flex-wrap gap-1">
                        {c.myFavouriteAt ? <Badge tone="warning">{t('Favourite')}</Badge> : null}
                        {c.myArchivedAt ? <Badge tone="neutral">{t('Archived')}</Badge> : null}
                        {c.disappearingSeconds ? (
                          <Badge tone="accent">
                            <Timer className="me-1 inline size-3" aria-hidden />
                            {t(disappearingLabel(c.disappearingSeconds))}
                          </Badge>
                        ) : null}
                        {c.sharedTheme ? (
                          <Badge tone="success">
                            <Palette className="me-1 inline size-3" aria-hidden />
                            {t('Shared: {name}', { name: c.sharedTheme.name })}
                          </Badge>
                        ) : null}
                        {own ? <Badge tone="neutral">{t('My theme')}</Badge> : null}
                      </span>
                    </span>
                  </button>
                  <div className={cn('flex shrink-0 items-center gap-1', sel.on && 'hidden')}>
                    <NotifyLevelMenu conversation={c} />
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={t('Disappearing messages')}
                      title={t('Disappearing messages')}
                      onClick={() => openLifecycle({ kind: 'disappearing', conversation: c })}
                    >
                      <Timer className="size-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={t('Chat theme')}
                      title={t('Chat theme')}
                      onClick={() =>
                        openAppearanceStudio({ section: 'chat', conversationId: c.conversationId })
                      }
                    >
                      <Palette className="size-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={c.myArchivedAt ? t('Unarchive') : t('Archive')}
                      title={c.myArchivedAt ? t('Unarchive') : t('Archive')}
                      onClick={() => void archive([c.conversationId], !c.myArchivedAt)}
                    >
                      {c.myArchivedAt ? (
                        <ArchiveRestore className="size-4" />
                      ) : (
                        <Archive className="size-4" />
                      )}
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={t('Clear chat')}
                      title={t('Clear chat')}
                      onClick={() => remove('clear-chat', c, name)}
                    >
                      <Eraser className="size-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={t('Delete chat')}
                      title={t('Delete chat')}
                      onClick={() => remove('delete-chat', c, name)}
                      className="text-danger"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <DeleteConfirm
        open={confirmChats}
        count={sel.count}
        singular="chat"
        details={[
          t('Their history is cleared and they are hidden on all of your devices.'),
          t('Other people keep theirs. Restore them from Recently Deleted.'),
        ]}
        busy={deletingChats}
        onCancel={() => setConfirmChats(false)}
        onConfirm={async () => {
          setDeletingChats(true);
          try {
            const r = await deletes.deleteChats([...sel.ids]);
            toast({
              title:
                r.deleted.length === 1 ? t('1 chat deleted') : `${r.deleted.length} chats deleted`,
              ...(r.failed.length ? { description: r.failed[0]!.reason } : {}),
              tone: r.failed.length ? 'danger' : 'success',
            });
            sel.stop();
          } catch {
            toast({ title: t('Couldn’t delete the chats'), tone: 'danger' });
          } finally {
            setDeletingChats(false);
            setConfirmChats(false);
          }
        }}
        testId="cm-delete-confirm"
      />
      <DeletedConversationsDialog
        open={deletedOpen}
        onOpenChange={setDeletedOpen}
        onChanged={setDeletedGroups}
      />
    </div>
  );
}
