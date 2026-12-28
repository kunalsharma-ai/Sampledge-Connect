'use client';
import * as React from 'react';
import {
  BarChart3,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  History,
  KeyRound,
  LayoutGrid,
  PenSquare,
  Plus,
  Settings,
} from 'lucide-react';
import {
  SOCIAL_HISTORY,
  SOCIAL_PLATFORM_BY_ID,
  socialPostTime,
  type CompanySocialSettings,
  type SocialHistoryItem,
  type SocialListTab,
  type SocialOverview,
  type SocialPlatformId,
  type SocialPostStatus,
  type SocialPostView,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, StateView, Switch, cn } from '@sampledge/ui';
import type { HubFocus } from '@/lib/community-hub';
import { useEngine } from '@/lib/engine';
import { shortAgo } from '@/lib/posts';
import {
  SocialSpaceProvider,
  useSocialApi,
  useSocialChange,
  useSocialOverview,
} from '@/lib/social-publishing';
import { Composer, type ComposerStart } from '../publishing/composer';
import { POST_STATUS, PlatformMark } from '../publishing/platform-ui';
import {
  AccountsTab,
  AnalyticsTab,
  PostCard,
  PostsTab,
  useConnected,
} from '../publishing/publishing-screen';
import { PeoplePicker, selectClass } from '../workspace/work-ui';
import type { HubFrame } from './hub-feed';
import { CARD, useRun } from './hub-ui';

type Tab = 'create' | 'posts' | 'calendar' | 'accounts' | 'analytics' | 'settings';

/**
 * Teams & Channels → Social media (docs/company-social.md): the Publishing screens, working with
 * the company's accounts, plus approval, one calendar for everyone's posts and who may publish.
 */
export function HubSocial(props: {
  frame: HubFrame;
  title: string;
  focus: HubFocus;
  onOpenIntegrations?: () => void;
}) {
  return (
    <SocialSpaceProvider value="company">
      <Screen {...props} />
    </SocialSpaceProvider>
  );
}

function Screen({
  frame,
  title,
  focus,
  onOpenIntegrations,
}: {
  frame: HubFrame;
  title: string;
  focus: HubFocus;
  onOpenIntegrations?: () => void;
}) {
  const { data, error, reload } = useSocialOverview();
  const co = data?.company;
  const [tab, setTab] = React.useState<Tab>('posts');
  const [list, setList] = React.useState<SocialListTab>('all');
  const [start, setStart] = React.useState<ComposerStart | null>(null);
  const [day, setDay] = React.useState<string | null>(null);
  const [round, setRound] = React.useState(0);
  useConnected(() => {
    setTab('accounts');
    void reload();
  });
  if (!data || !co)
    return (
      <StateView
        state={error ? 'error' : 'loading'}
        title={error ? 'Couldn’t open the company’s social media' : 'Loading'}
        description={error ?? undefined}
        action={error ? <Button onClick={() => void reload()}>Try again</Button> : undefined}
      />
    );

  const write = (s: ComposerStart | null, at: string | null = null) => {
    setStart(s);
    setDay(at);
    setRound((n) => n + 1);
    setTab('create');
  };
  const acts = {
    onEdit: (post: SocialPostView) => write({ post }),
    onCopy: (post: SocialPostView) => write({ post, copy: true }),
    onOpenHubPost: (postId: string) => frame.go({ view: 'post', postId }),
  };
  const need = data.counts.failed + data.counts.needsAction + (co.manager ? co.waiting : 0);
  const tabs: [Tab, string, React.ReactNode, number?][] = [
    ['posts', 'Posts', <LayoutGrid key="i" />, need],
    ['create', start && !start.copy ? 'Edit post' : 'New post', <PenSquare key="i" />],
    ['calendar', 'Calendar', <CalendarDays key="i" />],
    ['accounts', `Accounts (${data.accounts.length})`, <KeyRound key="i" />],
    ['analytics', 'Analytics', <BarChart3 key="i" />],
    ...(co.manager
      ? ([['settings', 'Who publishes', <Settings key="i" />]] as [Tab, string, React.ReactNode][])
      : []),
  ];

  return (
    <section className="space-y-4" data-testid="hub-social">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-h2 text-text">{title}</h2>
          <p className="text-label font-normal text-text-muted">
            The company’s own accounts on Instagram, LinkedIn, X and more, run from one place.
          </p>
        </div>
        {tab !== 'create' ? (
          <Button onClick={() => write(null)}>
            <Plus /> New post
          </Button>
        ) : null}
      </div>
      <div
        role="tablist"
        aria-label={title}
        className="scroll-fade-x flex gap-1.5 overflow-x-auto pb-1"
      >
        {tabs.map(([id, label, icon, n]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => (id === 'create' ? write(tab === 'create' ? start : null) : setTab(id))}
            className={cn(
              'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-label [&_svg]:size-4',
              tab === id
                ? 'border-accent bg-accent text-accent-fg'
                : 'border-border bg-surface text-text-muted hover:text-text',
            )}
          >
            {icon}
            {label}
            {n ? (
              <span className="min-w-5 rounded-full bg-danger px-1.5 text-center text-[11px] font-semibold leading-5 text-white">
                {n}
              </span>
            ) : null}
          </button>
        ))}
      </div>
      {tab === 'create' ? (
        <Composer
          key={round}
          accounts={data.accounts}
          start={start}
          company={co}
          scheduleFor={day}
          onConnectMore={co.manager ? () => setTab('accounts') : null}
          onDone={(p) => {
            setStart(null);
            setList(p.status === 'review' ? 'review' : 'all');
            setTab('posts');
            void reload();
          }}
        />
      ) : tab === 'posts' ? (
        <PostsTab listTab={list} setListTab={setList} waiting={co.waiting} {...acts} />
      ) : tab === 'calendar' ? (
        <SocialCalendarTab onNew={(at) => write(null, at)} acts={acts} />
      ) : tab === 'accounts' ? (
        <>
          <AccountsTab data={data} reload={reload} onOpenIntegrations={onOpenIntegrations} />
          {co.manager ? <AccountHistory /> : null}
        </>
      ) : tab === 'analytics' ? (
        <AnalyticsTab />
      ) : (
        <Publishers frame={frame} data={data} onSaved={reload} />
      )}
      {focus.postId ? (
        <PostDialog
          key={focus.postId}
          id={focus.postId}
          acts={{
            ...acts,
            onEdit: (p) => {
              frame.go({ view: 'social' });
              acts.onEdit(p);
            },
            onCopy: (p) => {
              frame.go({ view: 'social' });
              acts.onCopy(p);
            },
          }}
          onClose={() => frame.go({ view: 'social' })}
        />
      ) : null}
    </section>
  );
}

type Acts = Pick<React.ComponentProps<typeof PostCard>, 'onEdit' | 'onCopy' | 'onOpenHubPost'>;

/** One post, opened from a notification or the calendar. */
function PostDialog({ id, acts, onClose }: { id: string; acts: Acts; onClose: () => void }) {
  const api = useSocialApi();
  const [post, setPost] = React.useState<SocialPostView | null>(null);
  const [gone, setGone] = React.useState(false);
  const read = React.useCallback(
    () =>
      api.get(id).then(
        (p) => {
          setPost(p);
          setGone(false);
        },
        () => setGone(true),
      ),
    [api, id],
  );
  React.useEffect(() => void read(), [read]);
  useSocialChange((e) => {
    if (!e.accounts && (!e.postId || e.postId === id)) void read();
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Company post" className="max-w-2xl">
        <div className="mt-4">
          {gone ? (
            <StateView
              state="empty"
              title="This post isn’t here"
              description="It was removed, or it went back to its author as a draft."
            />
          ) : post ? (
            <PostCard post={post} {...acts} />
          ) : (
            <StateView state="loading" title="Loading" />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Calendar ───────────────────────────────────────────────────────────────

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const SHOW: { id: string; label: string; has: SocialPostStatus[] | null }[] = [
  { id: 'all', label: 'Every status', has: null },
  { id: 'pending', label: 'Pending', has: ['review', 'scheduled', 'publishing', 'needs_action'] },
  { id: 'published', label: 'Published', has: ['published', 'partial'] },
  { id: 'failed', label: 'Failed', has: ['failed', 'partial'] },
];
const DOT: Partial<Record<SocialPostStatus, string>> = {
  published: 'border-l-success',
  partial: 'border-l-warning',
  needs_action: 'border-l-warning',
  review: 'border-l-warning',
  failed: 'border-l-danger',
};

/** Every company post that goes out or went out in a month: where, by whom and how it went. */
function SocialCalendarTab({ onNew, acts }: { onNew: (at: string) => void; acts: Acts }) {
  const api = useSocialApi();
  const [month, setMonth] = React.useState(() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), 1);
  });
  const [posts, setPosts] = React.useState<SocialPostView[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [platform, setPlatform] = React.useState<SocialPlatformId | ''>('');
  const [show, setShow] = React.useState('all');
  const [open, setOpen] = React.useState<string | null>(null);

  // Whole weeks, Monday first.
  const first = new Date(month);
  first.setDate(1 - ((month.getDay() + 6) % 7));
  const next = new Date(month.getFullYear(), month.getMonth() + 1, 1);
  const days: Date[] = [];
  for (let d = new Date(first); d < next || days.length % 7; d.setDate(d.getDate() + 1))
    days.push(new Date(d));
  const from = first.getTime();
  const to = days.at(-1)!;
  const until = new Date(to.getFullYear(), to.getMonth(), to.getDate() + 1).getTime();

  const read = React.useCallback(async () => {
    try {
      const r = await api.calendar(new Date(from), new Date(until));
      setPosts(r.items);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api, from, until]);
  React.useEffect(() => {
    setPosts(null);
    void read();
  }, [read]);
  useSocialChange((e) => {
    if (!e.accounts) void read();
  });

  const has = SHOW.find((s) => s.id === show)!.has;
  const shown = (posts ?? []).filter(
    (p) =>
      (!platform || p.deliveries.some((d) => d.platform === platform)) &&
      (!has || has.includes(p.status)),
  );
  const byDay = new Map<string, SocialPostView[]>();
  for (const p of shown) {
    const at = socialPostTime(p);
    if (at) byDay.set(dayKey(new Date(at)), [...(byDay.get(dayKey(new Date(at))) ?? []), p]);
  }
  const used = [...new Set((posts ?? []).flatMap((p) => p.deliveries.map((d) => d.platform)))];
  const today = dayKey(new Date());
  const go = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  const start = (d: Date) => {
    // The day at 10:00, or an hour from now when that has passed.
    const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 10);
    return new Date(Math.max(at.getTime(), Date.now() + 3_600_000)).toISOString();
  };
  const item = (p: SocialPostView) => (
    <button
      key={p.id}
      type="button"
      onClick={() => setOpen(p.id)}
      title={`${POST_STATUS[p.status].label}, by ${p.company?.author.name ?? ''}`}
      className={cn(
        'block w-full rounded-md border border-l-4 border-border bg-surface-raised px-1.5 py-1 text-left hover:border-border-strong',
        DOT[p.status] ?? 'border-l-accent',
      )}
    >
      <span className="flex items-center gap-1">
        <span className="text-[11px] font-semibold text-text">
          {new Date(socialPostTime(p)!).toLocaleTimeString(undefined, {
            hour: 'numeric',
            minute: '2-digit',
          })}
        </span>
        <span className="ml-auto flex -space-x-1">
          {[...new Set(p.deliveries.map((d) => d.platform))].slice(0, 3).map((x) => (
            <PlatformMark key={x} platform={x} size="sm" className="!size-4 !rounded" />
          ))}
        </span>
      </span>
      <span className="block truncate text-meta text-text">{p.title || p.caption || 'Post'}</span>
      <span className="block truncate text-[11px] text-text-muted">
        {p.company?.author.name} · {POST_STATUS[p.status].label}
      </span>
    </button>
  );

  return (
    <div className="space-y-3" data-testid="hub-social-calendar">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="icon-sm" variant="ghost" aria-label="Previous month" onClick={() => go(-1)}>
          <ChevronLeft />
        </Button>
        <h3 className="min-w-36 text-center text-h3 text-text">
          {month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
        </h3>
        <Button size="icon-sm" variant="ghost" aria-label="Next month" onClick={() => go(1)}>
          <ChevronRight />
        </Button>
        <span className="flex-1" />
        <select
          aria-label="Platform"
          className={cn(selectClass, 'w-auto')}
          value={platform}
          onChange={(e) => setPlatform(e.target.value as SocialPlatformId | '')}
        >
          <option value="">Every platform</option>
          {used.map((p) => (
            <option key={p} value={p}>
              {SOCIAL_PLATFORM_BY_ID[p].name}
            </option>
          ))}
        </select>
        <select
          aria-label="Status"
          className={cn(selectClass, 'w-auto')}
          value={show}
          onChange={(e) => setShow(e.target.value)}
        >
          {SHOW.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      {error ? (
        <StateView
          state="error"
          title="Couldn’t load the calendar"
          description={error}
          action={<Button onClick={() => void read()}>Try again</Button>}
        />
      ) : null}
      <div className={cn(CARD, 'hidden overflow-hidden md:block')}>
        <div className="grid grid-cols-7 border-b border-border">
          {days.slice(0, 7).map((d) => (
            <span key={d.getDay()} className="px-2 py-1.5 text-meta text-text-muted">
              {d.toLocaleDateString(undefined, { weekday: 'short' })}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((d) => {
            const list = byDay.get(dayKey(d)) ?? [];
            const past = dayKey(d) !== today && d < new Date();
            return (
              <div
                key={dayKey(d)}
                className={cn(
                  'group min-h-28 min-w-0 space-y-1 border-b border-r border-border p-1.5',
                  d.getMonth() !== month.getMonth() && 'bg-surface-sunken',
                )}
              >
                <div className="flex h-6 items-center justify-between">
                  <span
                    className={cn(
                      'text-meta text-text-muted',
                      dayKey(d) === today &&
                        'flex size-6 items-center justify-center rounded-full bg-accent font-semibold text-accent-fg',
                    )}
                  >
                    {d.getDate()}
                  </span>
                  {!past ? (
                    <button
                      type="button"
                      aria-label={`New post on ${d.toLocaleDateString()}`}
                      onClick={() => onNew(start(d))}
                      className="rounded p-1 text-text-muted opacity-0 hover:bg-surface-raised focus-visible:opacity-100 group-hover:opacity-100"
                    >
                      <Plus className="size-3.5" />
                    </button>
                  ) : null}
                </div>
                {list.slice(0, 3).map(item)}
                {list.length > 3 ? (
                  <details className="space-y-1">
                    <summary className="cursor-pointer text-meta text-text-muted">
                      {list.length - 3} more
                    </summary>
                    {list.slice(3).map(item)}
                  </details>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
      <div className="space-y-3 md:hidden">
        {days
          .filter((d) => byDay.has(dayKey(d)))
          .map((d) => (
            <div key={dayKey(d)} className="space-y-1.5">
              <p className="text-label text-text">
                {d.toLocaleDateString(undefined, {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'short',
                })}
              </p>
              {byDay.get(dayKey(d))!.map(item)}
            </div>
          ))}
      </div>
      {posts && !shown.length ? (
        <p className="py-4 text-center text-label font-normal text-text-muted">
          {posts.length ? 'No posts match.' : 'No company posts planned or published this month.'}
        </p>
      ) : null}
      {open ? <PostDialog id={open} acts={acts} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

// ─── For the people who run it ──────────────────────────────────────────────

function AccountHistory() {
  const api = useSocialApi();
  const [items, setItems] = React.useState<SocialHistoryItem[] | null>(null);
  const read = React.useCallback(
    () =>
      api.history().then(
        (r) => setItems(r.items),
        () => setItems([]),
      ),
    [api],
  );
  React.useEffect(() => void read(), [read]);
  useSocialChange((e) => {
    if (e.accounts) void read();
  });
  if (!items?.length) return null;
  return (
    <details className={cn(CARD, 'p-4')}>
      <summary className="flex cursor-pointer items-center gap-2 text-label text-text">
        <History className="size-4" aria-hidden /> Connection history
      </summary>
      <ul className="mt-3 space-y-2">
        {items.map((h) => (
          <li key={h.id} className="flex items-center gap-2 text-label font-normal text-text">
            <PlatformMark platform={h.platform} size="sm" />
            <span className="min-w-0">
              {h.byName
                ? `${h.byName} ${SOCIAL_HISTORY[h.action]} ${h.account}`
                : `${h.account} ${SOCIAL_HISTORY[h.action]}`}
              <span className="text-meta text-text-subtle"> · {shortAgo(h.at)}</span>
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Publishers({
  frame,
  data,
  onSaved,
}: {
  frame: HubFrame;
  data: SocialOverview;
  onSaved: () => Promise<void>;
}) {
  const api = useSocialApi();
  const run = useRun();
  const { directory } = useEngine();
  const [s, setS] = React.useState<CompanySocialSettings>(data.company!.settings!);
  const [busy, setBusy] = React.useState(false);
  const teams = frame.home.departments;
  return (
    <div className={cn(CARD, 'max-w-2xl space-y-5 p-4 sm:p-6')}>
      <p className="text-label font-normal text-text-muted">
        The people who run this hub always may publish, connect accounts and approve posts. Choose
        who else writes for the company.
      </p>
      <div>
        <p className="mb-1 text-label text-text">People</p>
        <PeoplePicker
          candidates={[...directory.keys()]}
          picked={s.publisherIds}
          onChange={(publisherIds) => setS({ ...s, publisherIds })}
          directory={directory}
          label="People who write company posts"
        />
      </div>
      {teams.length ? (
        <fieldset>
          <legend className="mb-1 text-label text-text">Teams</legend>
          <div className="flex flex-wrap gap-2">
            {teams.map((t) => {
              const on = s.groupIds.includes(t.departmentId);
              return (
                <button
                  key={t.departmentId}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    setS({
                      ...s,
                      groupIds: on
                        ? s.groupIds.filter((g) => g !== t.departmentId)
                        : [...s.groupIds, t.departmentId],
                    })
                  }
                  className={cn(
                    'h-8 rounded-full border px-3 text-meta font-medium',
                    on
                      ? 'border-accent bg-accent text-accent-fg'
                      : 'border-border text-text-muted hover:text-text',
                  )}
                >
                  {t.name}
                </button>
              );
            })}
          </div>
        </fieldset>
      ) : null}
      <div className="flex items-start justify-between gap-4">
        <span>
          <span className="block text-label text-text">Approve posts first</span>
          <span className="block text-meta text-text-muted">
            What they write waits until someone who runs this hub has read it.
          </span>
        </span>
        <Switch
          checked={s.approval}
          onChange={(approval) => setS({ ...s, approval })}
          label="Approve posts first"
        />
      </div>
      <Button
        loading={busy}
        onClick={async () => {
          setBusy(true);
          if (await run(api.saveSettings(s), 'Couldn’t save that', 'Saved')) await onSaved();
          setBusy(false);
        }}
      >
        Save
      </Button>
    </div>
  );
}
