'use client';
import * as React from 'react';
import {
  CalendarDays,
  Check,
  FileText,
  Inbox,
  KeyRound,
  PenSquare,
  Plus,
  TriangleAlert,
  UserCheck,
} from 'lucide-react';
import {
  SOCIAL_PLATFORM_BY_ID,
  socialPostTime,
  type ConnectedSocialAccount,
  type SocialListTab,
  type SocialOverview,
  type SocialPostView,
} from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { compact, useSocialPosts } from '@/lib/social-publishing';
import { POST_STATUS, PlatformMark } from './platform-ui';

export type StudioTab =
  'overview' | 'create' | 'calendar' | 'posts' | 'library' | 'accounts' | 'analytics';

/** One connected account as a card in its platform's colour. */
export function AccountCard({
  account: a,
  onClick,
}: {
  account: ConnectedSocialAccount;
  onClick: () => void;
}) {
  const p = SOCIAL_PLATFORM_BY_ID[a.platform];
  const ok = a.status === 'connected';
  return (
    <button
      type="button"
      onClick={onClick}
      className="relative block h-full w-full overflow-hidden rounded-2xl border border-border bg-surface p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent motion-reduce:transform-none"
    >
      <span aria-hidden className="absolute inset-x-0 top-0 h-1" style={{ background: p.color }} />
      <span className="flex items-center gap-3">
        <span className="relative shrink-0">
          {a.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={a.avatarUrl} alt="" className="size-11 rounded-full object-cover" />
          ) : (
            <PlatformMark platform={a.platform} className="!size-11 !rounded-full" />
          )}
          {a.avatarUrl ? (
            <PlatformMark
              platform={a.platform}
              size="sm"
              className="absolute -bottom-1 -right-1 !size-5 !rounded-md"
            />
          ) : null}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-label font-semibold text-text">{a.name}</span>
          <span className="block truncate text-meta text-text-muted">{a.handle ?? p.name}</span>
        </span>
      </span>
      <span className="mt-3 flex items-end justify-between gap-2">
        <span>
          <span className="block text-h2 text-text">
            {a.followers === null ? '–' : compact(a.followers)}
          </span>
          <span className="block text-meta text-text-subtle">
            {a.followers === null ? 'Followers unavailable' : 'Followers'}
          </span>
        </span>
        <span
          className={cn(
            'inline-flex items-center gap-1 text-meta',
            ok ? 'text-text-muted' : 'font-semibold text-warning',
          )}
        >
          {ok ? (
            <Check className="size-3.5 text-success" aria-hidden />
          ) : (
            <TriangleAlert className="size-3.5" aria-hidden />
          )}
          {ok ? 'Connected' : 'Reconnect'}
        </span>
      </span>
    </button>
  );
}

function PostRow({ post: p, onOpen }: { post: SocialPostView; onOpen: (id: string) => void }) {
  const at = socialPostTime(p);
  const m = p.media[0];
  const likes = p.totals.likes ?? null;
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(p.id)}
        className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        {m?.url && m.mimeType.startsWith('image/') ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={m.url} alt="" className="size-11 shrink-0 rounded-lg object-cover" />
        ) : (
          <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
            <FileText className="size-5" aria-hidden />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-label text-text">
            {p.title || p.caption || 'Post without words'}
          </span>
          <span className="block truncate text-meta text-text-subtle">
            {at
              ? new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
              : POST_STATUS[p.status].label}
            {p.status === 'published' && likes !== null ? ` · ${compact(likes)} likes` : ''}
          </span>
        </span>
        <span className="flex shrink-0 -space-x-1">
          {[...new Set(p.deliveries.map((d) => d.platform))].slice(0, 4).map((x) => (
            <PlatformMark key={x} platform={x} size="sm" />
          ))}
        </span>
      </button>
    </li>
  );
}

function Block({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h3 className="text-label font-semibold text-text">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Where Social Studio opens: my accounts, what is coming and what needs me. */
export function OverviewTab({
  data,
  go,
  onOpen,
}: {
  data: SocialOverview;
  go: (tab: StudioTab, list?: SocialListTab) => void;
  onOpen: (postId: string) => void;
}) {
  const next = useSocialPosts('scheduled').page?.items ?? [];
  const last = useSocialPosts('published').page?.items ?? [];
  const c = data.counts;
  const first = !data.accounts.length;
  const tiles: [string, number, React.ReactNode, () => void, boolean?][] = [
    ['Scheduled', c.scheduled, <CalendarDays key="i" />, () => go('calendar')],
    ['Drafts', c.drafts, <FileText key="i" />, () => go('posts', 'drafts')],
    [
      'Need you',
      c.failed + c.needsAction,
      <TriangleAlert key="i" />,
      () => go('posts', c.failed ? 'failed' : 'needs_action'),
      true,
    ],
    ['To approve', c.toReview, <UserCheck key="i" />, () => go('posts', 'review'), true],
  ];
  const seeAll = (list: SocialListTab) => (
    <button
      type="button"
      onClick={() => go('posts', list)}
      className="text-meta text-accent hover:underline"
    >
      See all
    </button>
  );
  return (
    <div className="space-y-5" data-testid="studio-overview">
      <div>
        <h1 className="text-h1 text-text">Social Studio</h1>
        <p className="text-body text-text-muted">
          Your own social accounts in one place: write, plan and see how it did.
        </p>
      </div>
      <button
        type="button"
        onClick={() => go('create')}
        className="sc-studio-grad group flex w-full items-center gap-4 rounded-2xl p-5 text-left text-white shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 sm:p-6"
      >
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-white/15">
          <PenSquare className="size-6" aria-hidden />
        </span>
        <span className="min-w-0">
          <span className="block text-h2">Create a post</span>
          <span className="block text-label font-normal text-white/90">
            Write it once. Each platform gets the version that fits it.
          </span>
        </span>
      </button>

      {first ? (
        <Block title="Three steps to start">
          <ol className="grid gap-3 sm:grid-cols-3">
            {(
              [
                [
                  'Connect an account',
                  'You sign in on the platform’s own page. SampConnect never sees your password.',
                  KeyRound,
                  'accounts',
                ],
                [
                  'Write your first post',
                  'See how it looks on every platform while you type.',
                  PenSquare,
                  'create',
                ],
                [
                  'Plan the week',
                  'Put posts on the calendar and drag them around.',
                  CalendarDays,
                  'calendar',
                ],
              ] as const
            ).map(([title, text, Icon, tab], i) => (
              <li key={tab}>
                <button
                  type="button"
                  onClick={() => go(tab)}
                  className="h-full w-full rounded-xl border border-border p-4 text-left hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span className="flex items-center gap-2 text-label font-semibold text-text">
                    <Icon className="size-4 text-accent" aria-hidden /> {i + 1}. {title}
                  </span>
                  <span className="mt-1 block text-label font-normal text-text-muted">{text}</span>
                </button>
              </li>
            ))}
          </ol>
        </Block>
      ) : (
        <>
          <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {tiles.map(([label, n, icon, onClick, alarm]) => (
              <li key={label}>
                <button
                  type="button"
                  onClick={onClick}
                  className="flex w-full items-center gap-3 rounded-2xl border border-border bg-surface p-4 text-left shadow-sm hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span
                    className={cn(
                      'flex size-10 shrink-0 items-center justify-center rounded-xl [&_svg]:size-5',
                      alarm && n ? 'bg-warning/15 text-warning' : 'bg-accent-soft text-accent',
                    )}
                    aria-hidden
                  >
                    {icon}
                  </span>
                  <span>
                    <span className="block text-h2 text-text">{n}</span>
                    <span className="block text-meta text-text-muted">{label}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <section>
            <div className="mb-2 flex items-center justify-between gap-3">
              <h3 className="text-label font-semibold text-text">Your accounts</h3>
              <Button size="sm" variant="ghost" onClick={() => go('accounts')}>
                <Plus /> Connect more
              </Button>
            </div>
            <ul className="grid gap-3 min-[480px]:grid-cols-2 lg:grid-cols-4">
              {data.accounts.map((a) => (
                <li key={a.id} className="sc-studio-in">
                  <AccountCard account={a} onClick={() => go('accounts')} />
                </li>
              ))}
            </ul>
          </section>
          <div className="grid gap-4 lg:grid-cols-2">
            <Block title="Going out next" action={next.length ? seeAll('scheduled') : null}>
              {next.length ? (
                <ul>
                  {next.slice(0, 5).map((p) => (
                    <PostRow key={p.id} post={p} onOpen={onOpen} />
                  ))}
                </ul>
              ) : (
                <Quiet text="Nothing is scheduled." />
              )}
            </Block>
            <Block title="Published last" action={last.length ? seeAll('published') : null}>
              {last.length ? (
                <ul>
                  {last.slice(0, 5).map((p) => (
                    <PostRow key={p.id} post={p} onOpen={onOpen} />
                  ))}
                </ul>
              ) : (
                <Quiet text="Your published posts show here with their numbers." />
              )}
            </Block>
          </div>
        </>
      )}
    </div>
  );
}

const Quiet = ({ text }: { text: string }) => (
  <p className="flex items-center gap-2 px-2 py-4 text-label font-normal text-text-subtle">
    <Inbox className="size-4" aria-hidden /> {text}
  </p>
);
