'use client';
import * as React from 'react';
import {
  BarChart3,
  CalendarDays,
  History,
  KeyRound,
  LayoutGrid,
  Library,
  PenSquare,
  Plus,
  Settings,
} from 'lucide-react';
import {
  SOCIAL_HISTORY,
  type CompanySocialSettings,
  type SocialHistoryItem,
  type SocialListTab,
  type SocialOverview,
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
import { PlatformMark } from '../publishing/platform-ui';
import { AccountsTab, PostDialog, PostsTab, useConnected } from '../publishing/publishing-screen';
import { AnalyticsTab } from '../publishing/studio-analytics';
import { SocialCalendarTab } from '../publishing/studio-calendar';
import { LibraryTab } from '../publishing/studio-library';
import { PeoplePicker, selectClass } from '../workspace/work-ui';
import type { HubFrame } from './hub-feed';
import { CARD, useRun } from './hub-ui';

type Tab = 'create' | 'posts' | 'calendar' | 'library' | 'accounts' | 'analytics' | 'settings';

/**
 * Community Hub → Social media (docs/company-social.md): the parts of Social Studio, working with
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
  const [open, setOpen] = React.useState<string | null>(null);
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

  const write = (s: ComposerStart | null) => {
    setStart(s);
    setOpen(null);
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
    ['create', start?.post && !start.copy ? 'Edit post' : 'New post', <PenSquare key="i" />],
    ['calendar', 'Calendar', <CalendarDays key="i" />],
    ['library', 'Library', <Library key="i" />],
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
        <SocialCalendarTab onNew={(at) => write({ at })} onOpen={setOpen} />
      ) : tab === 'library' ? (
        <LibraryTab onUse={(item) => write({ item })} />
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
      {open ? <PostDialog key={open} id={open} acts={acts} onClose={() => setOpen(null)} /> : null}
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
