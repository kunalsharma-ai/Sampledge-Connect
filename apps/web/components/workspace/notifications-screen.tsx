'use client';
import * as React from 'react';
import { apiRequest } from '@/lib/api';
import { useAccountView, useAuth } from '@/lib/auth';
import { usePanelNews } from '@/lib/panel-news';
import { PanelNewsRows } from '../connect/panel-news';
import { otherSpaceOf, useAccountEntry } from '@/lib/accounts';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  CheckCheck,
  CheckSquare,
  Square,
  Trash2,
  ListChecks,
  Archive,
  ArchiveRestore,
  ChevronDown,
  Mail,
  MailOpen,
} from 'lucide-react';
import { DeleteConfirm, useSelection } from './delete-confirm';
import {
  NOTIFICATION_RETENTION_DAYS,
  NOTIFICATION_TOPICS,
  groupNotifications,
  isActiveNotification,
  notificationLifecycle,
  notificationTopicOf,
  type NotificationTopic,
  type Conversation,
  type Notification,
  uuidv7,
} from '@sampledge/contracts';
import { Check as DoneIcon, X as DismissIcon } from 'lucide-react';
import { Avatar, Button, StateView, cn, useToast } from '@sampledge/ui';
import type { DirectoryEntry } from '@/lib/engine';
import { useT } from '@sampledge/i18n/react';
import { useNotificationView, type NotificationsApi } from '@/lib/notifications';
import { LIVE_JOIN_KINDS } from '../notifications/live-alert';
import { conversationTitle, formatDay, relativeShort } from './helpers';
import { answeredToast } from '@/lib/request-answer';
import { useProfileViewer } from '../profile/profile-viewer';
import { FeatureHelp } from '../feature-help';
import { SectionIcon } from '../section/section-identity';
import { actorOf, iconOf, verbOf, workBadge } from './notification-words';

/**
 * active: what still needs you (unread updates, and anything asking you to act that you have
 * not done yet). unread: not opened. read: opened. all: everything but the archive, done items
 * marked "Done". archived: put away by you.
 */
type Filter = 'active' | 'all' | 'unread' | 'read' | 'archived';
const FILTERS: Filter[] = ['active', 'all', 'unread', 'read', 'archived'];

/** Alert: everything that needs you or happened to you, newest first, similar ones folded. */
export function NotificationsScreen({
  api,
  conversations,
  me,
  directory,
  onOpen,
  onOpenOther,
}: {
  api: NotificationsApi;
  conversations: Conversation[];
  me: string;
  directory: Map<string, DirectoryEntry>;
  onOpen: (n: Notification) => void;
  /** A notification of your other account (one list for both, docs/unified-app.md). */
  onOpenOther?: (n: Notification) => void;
}) {
  const t = useT();
  const account = useAccountView();
  const other = useAccountEntry(account.dual ? otherSpaceOf(account.space) : null);
  const networkEntry = useAccountEntry(account.dual ? 'network' : null);
  const otherIds = React.useMemo(
    () => new Set((other?.notifications ?? []).map((n) => n.notificationId)),
    [other?.notifications],
  );
  const isOther = (n: Notification) => otherIds.has(n.notificationId);
  const isExternal = (n: Notification) =>
    account.dual &&
    (isOther(n) ? other?.space : account.space) === 'network' &&
    !networkEntry?.colleagues.has(n.actorId);
  const [filter, setFilter] = React.useState<Filter>('all');
  const [topic, setTopic] = React.useState<NotificationTopic | null>(null);
  const [opened, setOpened] = React.useState<ReadonlySet<string>>(new Set());
  const label: Record<Filter, string> = {
    active: t('Needs you'),
    all: t('All'),
    unread: t('Unread'),
    read: t('Read'),
    archived: t('Archived'),
  };
  // The full list is already here and live; every other view is asked from the server, which
  // knows older ones too. Offline, the saved list is filtered instead.
  const view = useNotificationView(
    filter === 'active' || (filter === 'all' && !topic) ? null : { view: filter, topic },
    api.items,
  );
  // Delete controls (docs/delete-controls.md): one, selected, or all of this account's.
  const sel = useSelection<string>();
  const [confirm, setConfirm] = React.useState<string[] | 'all' | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const ownCount = api.items?.length ?? 0;
  const doDelete = async () => {
    if (!confirm) return;
    setDeleting(true);
    try {
      await api.remove(confirm);
      sel.stop();
      void view.reload();
    } finally {
      setDeleting(false);
      setConfirm(null);
    }
  };
  const byId = React.useMemo(
    () =>
      new Map(
        [...conversations, ...(other?.conversations ?? [])].map((c) => [c.conversationId, c]),
      ),
    [conversations, other?.conversations],
  );
  // New surveys and profiles of the dashboard around this frame: on top, and only there (nothing is kept).
  const panelNews = usePanelNews(me);
  const panelRows =
    !topic &&
    (filter === 'all' || filter === 'unread') &&
    panelNews.items.some((i) => filter === 'all' || i.isNew);
  const unread = api.unreadCount + panelNews.unread;
  const now = Date.now();
  const live = new Map((api.items ?? []).map((n) => [n.notificationId, n]));
  const fits = (n: Notification) =>
    (!topic || notificationTopicOf(n.kind) === topic) &&
    (filter === 'archived'
      ? !!n.archivedAt
      : !n.archivedAt &&
        (filter === 'all'
          ? true
          : filter === 'unread'
            ? !n.readAt
            : filter === 'read'
              ? !!n.readAt
              : isActiveNotification(n, now)));
  const items = [
    // What just changed here (read, unread) wins over the page the server sent.
    ...(view.items ? view.items.map((n) => live.get(n.notificationId) ?? n) : (api.items ?? [])),
    ...(other?.notifications ?? []),
  ]
    .filter(fits)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const days: { day: string; rows: { top: Notification; rest: Notification[] }[] }[] = [];
  for (const g of groupNotifications(items, (n) => n, formatDay)) {
    const day = formatDay(g.top.createdAt);
    const last = days.at(-1);
    if (last?.day === day) last.rows.push(g);
    else days.push({ day, rows: [g] });
  }
  const act = async (run: Promise<unknown>) => {
    await run;
    sel.stop();
    void view.reload();
  };

  const where = (id: string | null) => {
    if (!id) return '';
    const c = byId.get(id);
    if (!c) return 'a conversation';
    const title = conversationTitle(c, me, directory);
    return c.kind === 'dm' ? 'a direct message' : c.kind === 'group' ? title : `#${title}`;
  };

  // Answer a connection request right here (docs/network.md → Asking to connect).
  const { getAccessToken } = useAuth();
  const { openProfile } = useProfileViewer();
  const { toast } = useToast();
  const [answering, setAnswering] = React.useState<string | null>(null);
  const answer = async (n: Notification, accept: boolean) => {
    if (answering) return;
    setAnswering(n.notificationId);
    try {
      const path = `/v1/network/requests/${n.messageId}/respond`;
      const body = { clientActionId: uuidv7(), accept, circle: 'friends' };
      const r = (
        isOther(n) && other
          ? await other.call('POST', path, body)
          : await apiRequest('POST', path, { token: await getAccessToken(), body })
      ) as { status?: string } | null;
      toast(answeredToast(r, accept, n.actorName ?? 'They'));
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
    } finally {
      setAnswering(null);
      void view.reload();
    }
  };

  const toggleOpen = (id: string) =>
    setOpened((o) => {
      const next = new Set(o);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  /** One row. With `rest`, the newest of several similar ones, which unfold under it. */
  const row = (n: Notification, rest: Notification[] = [], unfolded = false) => {
    const others = isOther(n);
    const who = actorOf(n, others ? other!.directory : directory);
    const self = n.actorId === (others ? other!.me : me);
    const actor = self ? t('You') : who.name;
    const people = new Set([n, ...rest].map((x) => x.actorId)).size - 1;
    const Icon = iconOf(n);
    const all = [n, ...rest].map((x) => x.notificationId);
    const picked = sel.on && sel.has(n.notificationId);
    const tool =
      'grid size-7 place-items-center rounded-full border border-border bg-surface text-text-muted shadow-sm hover:text-text';
    return (
      <motion.li
        key={n.notificationId}
        layout
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, x: 40, height: 0, transition: { duration: 0.22 } }}
        className="group/notif relative"
        data-testid="notif-row"
        data-kind={n.kind}
      >
        <button
          onClick={() => {
            if (sel.on) {
              if (others) return;
              // A folded row stands for all of its notifications.
              return all.forEach((id) => sel.has(id) === picked && sel.toggle(id));
            }
            if (others) return onOpenOther?.(n);
            const unread = rest.filter((x) => !x.readAt).map((x) => x.notificationId);
            if (unread.length) void api.markRead({ notificationIds: unread });
            onOpen(n);
          }}
          aria-pressed={sel.on ? picked : undefined}
          className={cn(
            'group relative flex w-full items-start gap-3 rounded-lg px-3 py-3 text-left transition-colors',
            n.readAt ? 'hover:bg-surface-raised' : 'bg-accent-soft hover:bg-surface-raised',
            picked && 'ring-2 ring-accent',
          )}
        >
          {sel.on ? (
            <span className="mt-2 shrink-0 text-accent" aria-hidden>
              {others ? (
                <Square className="size-4 opacity-30" />
              ) : picked ? (
                <CheckSquare className="size-4" />
              ) : (
                <Square className="size-4 text-text-muted" />
              )}
            </span>
          ) : null}
          <span className="relative shrink-0">
            <Avatar name={actor} src={who.avatar} size="md" userId={n.actorId} />
            <span
              className="absolute -bottom-1 -right-1 flex size-5 items-center justify-center rounded-full border-2 border-bg bg-accent text-accent-fg"
              style={workBadge(n)}
            >
              <Icon className="size-3" />
            </span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-label font-normal text-text-muted">
              {account.dual && isExternal(n) ? (
                <span className="me-1.5 rounded-full bg-[color-mix(in_oklab,#F59E0B_22%,transparent)] px-1.5 align-middle text-[10px] font-semibold text-text">
                  External
                </span>
              ) : null}
              <span className="font-semibold text-text">{actor}</span>
              {people > 0 ? (
                <> {people === 1 ? t('and 1 other') : t('and {count} others', { count: people })}</>
              ) : null}{' '}
              {verbOf(n, self)}
              {n.conversationId && !n.headline ? (
                <>
                  {' '}
                  <span className="font-semibold text-text">{where(n.conversationId)}</span>
                </>
              ) : null}
            </span>
            {n.preview ? (
              <span className="mt-0.5 line-clamp-2 block text-label font-normal text-text">
                {n.preview}
              </span>
            ) : null}
          </span>
          <span className="flex shrink-0 flex-col items-end gap-2">
            <span className="text-meta text-text-subtle">{relativeShort(n.createdAt)}</span>
            {n.doneAt ? (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-success/12 px-1.5 text-meta text-success">
                <DoneIcon className="size-3" /> {n.doneLabel ?? 'Done'}
              </span>
            ) : LIVE_JOIN_KINDS.has(n.kind) ? (
              <span
                className="inline-flex items-center gap-1.5 rounded-full bg-[#D81B4A] px-3 py-1 text-meta font-semibold text-white"
                data-testid="notif-live-join"
              >
                <span className="sc-live-pulse size-1.5 rounded-full bg-white" aria-hidden /> Join
              </span>
            ) : !n.readAt ? (
              <span aria-label="Unread" className="size-2 rounded-full bg-accent" />
            ) : null}
          </span>
        </button>
        {n.kind === 'request' && !n.doneAt && !sel.on ? (
          <div className="mb-2 ms-[58px] flex flex-wrap gap-2" data-testid="notif-request-actions">
            <Button
              size="sm"
              disabled={answering === n.notificationId}
              onClick={() => void answer(n, true)}
            >
              {t('Accept')}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={answering === n.notificationId}
              onClick={() => void answer(n, false)}
            >
              {t('Decline')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => (others ? onOpenOther?.(n) : openProfile(n.actorId))}
            >
              {t('View profile')}
            </Button>
          </div>
        ) : null}
        {rest.length ? (
          <button
            type="button"
            aria-expanded={unfolded}
            onClick={() => toggleOpen(n.notificationId)}
            data-testid="notif-group-toggle"
            className="mb-1 ms-[58px] inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-meta text-accent hover:bg-surface-raised"
          >
            <ChevronDown
              className={cn('size-3.5 transition-transform', unfolded && 'rotate-180')}
            />
            {unfolded ? t('Show less') : t('{count} more like this', { count: rest.length })}
          </button>
        ) : null}
        {!sel.on && !others ? (
          <span className="absolute right-2 top-2 hidden gap-1 group-hover/notif:flex group-focus-within/notif:flex">
            {n.archivedAt ? null : (
              <button
                type="button"
                onClick={() =>
                  void act(n.readAt ? api.markUnread(all) : api.markRead({ notificationIds: all }))
                }
                aria-label={n.readAt ? t('Mark unread') : t('Mark read')}
                title={n.readAt ? t('Mark unread') : t('Mark read')}
                data-testid="notif-toggle-read"
                className={tool}
              >
                {n.readAt ? <Mail className="size-3.5" /> : <MailOpen className="size-3.5" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => void act(api.archive(all, !n.archivedAt))}
              aria-label={n.archivedAt ? t('Move back') : t('Archive')}
              title={n.archivedAt ? t('Move back') : t('Archive')}
              data-testid="notif-archive-one"
              className={tool}
            >
              {n.archivedAt ? (
                <ArchiveRestore className="size-3.5" />
              ) : (
                <Archive className="size-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setConfirm(all)}
              aria-label="Delete notification"
              title="Delete notification"
              data-testid="notif-delete-one"
              className={cn(tool, 'hover:text-danger')}
            >
              <Trash2 className="size-3.5" />
            </button>
            {!n.doneAt && notificationLifecycle(n.kind) === 'action' ? (
              <button
                type="button"
                onClick={() => void act(api.markDone([n.notificationId]))}
                aria-label="Clear: I’ve dealt with this"
                title="Clear: I’ve dealt with this"
                className={tool}
              >
                <DismissIcon className="size-3.5" />
              </button>
            ) : null}
          </span>
        ) : null}
      </motion.li>
    );
  };

  return (
    <main className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0">
      <header className="sc-screen-header flex min-h-[60px] shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b py-2 border-border px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <span className="relative flex">
            <span aria-hidden className="sc-pulse-ring" />
            <SectionIcon section="notifications" icon={Bell} size={34} />
          </span>
          <h1 className="font-display text-h3 text-text">{t('Alert')}</h1>
          <FeatureHelp id="notifications" />
        </div>
        {unread > 0 ? (
          <span className="rounded-full bg-accent px-2 text-meta font-semibold text-accent-fg">
            {unread} new
          </span>
        ) : null}
        <div className="ml-auto flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={unread === 0 || !api.online}
            onClick={() => {
              void api.markRead({ all: true });
              if (panelNews.unread) panelNews.readAll();
            }}
            aria-label="Mark all read"
            data-shortcut="app.markAllRead"
          >
            <CheckCheck />
            <span className="hidden sm:inline">Mark all read</span>
          </Button>
          <Button
            variant={sel.on ? 'secondary' : 'ghost'}
            size="sm"
            disabled={ownCount === 0}
            onClick={() => (sel.on ? sel.stop() : sel.start())}
            aria-label={sel.on ? 'Done selecting' : 'Select notifications'}
            data-testid="notif-select"
          >
            <ListChecks />
            <span className="hidden sm:inline">{sel.on ? 'Done' : 'Select'}</span>
          </Button>
        </div>
        <div className="scroll-fade-x -mx-1 flex w-full gap-1.5 overflow-x-auto px-1 pb-0.5">
          <div
            role="tablist"
            aria-label={t('Filter')}
            className="flex shrink-0 rounded-md border border-border bg-surface p-0.5"
          >
            {FILTERS.map((f) => (
              <button
                key={f}
                role="tab"
                aria-selected={filter === f}
                onClick={() => setFilter(f)}
                data-testid={`notif-filter-${f}`}
                className={cn(
                  'whitespace-nowrap rounded-sm px-3 py-1 text-meta transition-colors',
                  filter === f ? 'bg-accent-soft text-text' : 'text-text-muted hover:text-text',
                )}
              >
                {label[f]}
              </button>
            ))}
          </div>
          {NOTIFICATION_TOPICS.map((x) => (
            <button
              key={x.id}
              type="button"
              aria-pressed={topic === x.id}
              onClick={() => setTopic(topic === x.id ? null : x.id)}
              data-testid={`notif-topic-${x.id}`}
              className={cn(
                'shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-meta transition-colors',
                topic === x.id
                  ? 'border-accent bg-accent-soft text-text'
                  : 'border-border text-text-muted hover:text-text',
              )}
            >
              {t(x.label)}
            </button>
          ))}
        </div>
      </header>
      {sel.on ? (
        <div
          data-testid="notif-bulk-bar"
          className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-surface px-4 py-2 sm:px-6"
        >
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              sel.setAll(items.filter((n) => !isOther(n)).map((n) => n.notificationId))
            }
          >
            <CheckSquare /> Select all
          </Button>
          <span className="text-meta text-text-muted">{sel.count} selected</span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {filter === 'archived' ? null : (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={sel.count === 0}
                  onClick={() => void act(api.markRead({ notificationIds: [...sel.ids] }))}
                >
                  <MailOpen /> {t('Mark read')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={sel.count === 0}
                  onClick={() => void act(api.markUnread([...sel.ids]))}
                  data-testid="notif-unread-selected"
                >
                  <Mail /> {t('Mark unread')}
                </Button>
              </>
            )}
            <Button
              variant="outline"
              size="sm"
              disabled={sel.count === 0}
              onClick={() => void act(api.archive([...sel.ids], filter !== 'archived'))}
              data-testid="notif-archive-selected"
            >
              {filter === 'archived' ? <ArchiveRestore /> : <Archive />}{' '}
              {filter === 'archived' ? t('Move back') : t('Archive')}
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={sel.count === 0}
              onClick={() => setConfirm([...sel.ids])}
              data-testid="notif-delete-selected"
            >
              <Trash2 /> Delete {sel.count || ''}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setConfirm('all')}
              data-testid="notif-delete-all"
            >
              Delete all
            </Button>
          </div>
        </div>
      ) : null}
      <DeleteConfirm
        open={!!confirm}
        count={confirm === 'all' ? ownCount : (confirm?.length ?? 0)}
        action="permanent"
        singular="notification"
        confirmLabel={confirm === 'all' ? 'Delete all notifications' : undefined}
        title={confirm === 'all' ? 'Permanently delete all your notifications?' : undefined}
        details={[
          confirm === 'all'
            ? 'Every notification of this account is deleted on all of your devices, including older ones not loaded here.'
            : 'They are deleted on all of your devices.',
          'The messages, tasks and posts they point to are not touched.',
        ]}
        busy={deleting}
        onCancel={() => setConfirm(null)}
        onConfirm={() => void doDelete()}
        testId="notif-delete-confirm"
      />

      {!api.online ? (
        <p className="border-b border-border bg-warning/10 px-4 py-2 text-meta text-warning sm:px-6">
          You’re offline. Showing notifications from your last connection.
        </p>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {panelRows ? (
          <ul className="mx-auto flex max-w-3xl flex-col gap-0.5 px-2 pt-3 sm:px-4">
            <PanelNewsRows userId={me} onlyNew={filter === 'unread'} className="px-3 py-3" />
          </ul>
        ) : null}
        {api.items === null || (view.waiting && items.length === 0) ? (
          <StateView state={api.online ? 'loading' : 'offline'} />
        ) : items.length === 0 && panelRows ? null : items.length === 0 ? (
          <StateView
            state="empty"
            title={
              filter === 'archived'
                ? t('Nothing archived')
                : filter === 'read' || topic
                  ? t('Nothing here')
                  : filter === 'all'
                    ? t('No notifications yet')
                    : t('You’re all caught up')
            }
            description={
              filter === 'archived'
                ? t('Archive a notification to keep it here, out of the way.')
                : t(
                    'Mentions, replies, missed calls, meetings, tasks, approvals and people who want to connect show up here.',
                  )
            }
          />
        ) : (
          <div className="mx-auto max-w-3xl px-2 py-3 sm:px-4">
            {filter === 'read' || filter === 'archived' ? (
              <p className="px-3 pt-1 text-meta text-text-subtle">
                {filter === 'read'
                  ? t('Read notifications are removed after {days} days. Archive one to keep it.', {
                      days: NOTIFICATION_RETENTION_DAYS,
                    })
                  : t('Archived notifications stay here until you delete them.')}
              </p>
            ) : null}
            {days.map((g) => (
              <section key={g.day} className="mb-3">
                <h2 className="px-3 pb-1 pt-2 text-overline uppercase text-text-subtle">{g.day}</h2>
                <ul className="flex flex-col gap-0.5">
                  <AnimatePresence initial={false}>
                    {g.rows.flatMap(({ top, rest }) => {
                      const open = opened.has(top.notificationId);
                      return [row(top, rest, open), ...(open ? rest.map((n) => row(n)) : [])];
                    })}
                  </AnimatePresence>
                </ul>
              </section>
            ))}
            {(view.items ? view.hasMore : api.hasMore && filter === 'all') ? (
              <div className="flex justify-center py-3">
                <Button
                  variant="secondary"
                  size="sm"
                  loading={api.loadingMore || view.loadingMore}
                  disabled={!api.online}
                  onClick={() => void (view.items ? view.loadMore() : api.loadMore())}
                >
                  Load older
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </main>
  );
}
