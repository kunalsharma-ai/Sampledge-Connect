'use client';
import * as React from 'react';
import {
  BarChart3,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Clipboard,
  CopyPlus,
  Download,
  ExternalLink,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  Library,
  Lock,
  Pencil,
  PenSquare,
  RefreshCw,
  ShieldCheck,
  FileText,
  Trash2,
  Unplug,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import {
  SOCIAL_CATEGORIES,
  SOCIAL_FORMAT_INFO,
  SOCIAL_LIST_TABS,
  SOCIAL_PLATFORMS,
  SOCIAL_PLATFORM_BY_ID,
  canMoveSocialPost,
  type ConnectedSocialAccount,
  type SocialListTab,
  type SocialMetrics,
  type SocialOverview,
  type SocialPlatformDef,
  type SocialPostView,
} from '@sampledge/contracts';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  Input,
  StateView,
  Textarea,
  cn,
  useToast,
} from '@sampledge/ui';
import { dropQueryKeys } from '@/lib/section-url';
import {
  useSocialApi,
  useSocialChange,
  useSocialOverview,
  useSocialPosts,
} from '@/lib/social-publishing';
import { shortAgo } from '@/lib/posts';
import { ConfirmDialog } from '../games/confirm-dialog';
import { selectClass } from '../workspace/work-ui';
import { Composer, toLocalInput, type ComposerStart } from './composer';
import { DeliveryBadge, POST_STATUS, PlatformMark, SupportBadge } from './platform-ui';
import { AnalyticsTab, metricLine } from './studio-analytics';
import { SocialCalendarTab } from './studio-calendar';
import { LibraryTab } from './studio-library';
import { OverviewTab, type StudioTab } from './studio-overview';
import './studio.css';

const LIST_LABEL: Record<SocialListTab, string> = {
  all: 'All',
  scheduled: 'Scheduled',
  published: 'Published',
  failed: 'Failed',
  drafts: 'Drafts',
  needs_action: 'Finish in app',
  review: 'To approve',
};

/** Back from a platform's sign-in page: says how it went, once. */
export function useConnected(then: () => void) {
  const { toast } = useToast();
  React.useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const ok = q.get('social_connected');
    const err = q.get('social_error');
    if (!ok && !err) return;
    if (ok) {
      const n = Number(q.get('social_count') ?? 1);
      toast({
        title: `${SOCIAL_PLATFORM_BY_ID[ok as keyof typeof SOCIAL_PLATFORM_BY_ID]?.name ?? ok} connected`,
        description: n > 1 ? `${n} accounts added` : undefined,
        tone: 'success',
      });
    }
    if (err)
      toast({ title: 'Not connected', description: err, tone: 'danger', durationMs: 10_000 });
    dropQueryKeys('social_connected', 'social_error', 'social_count');
    then();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * Social Studio (docs/social-publishing.md): your own social accounts in one place. Write once,
 * see how it fits everywhere, plan it on a calendar and follow how it did. The company's accounts
 * are in Community Hub → Social media, with the same parts.
 */
export function PublishingScreen({
  onOpenIntegrations,
  openPostId,
  onPostOpened,
}: {
  onOpenIntegrations?: () => void;
  openPostId?: string | null;
  onPostOpened?: () => void;
}) {
  const { data, error, reload } = useSocialOverview();
  const [tab, setTab] = React.useState<StudioTab>('overview');
  const [listTab, setListTab] = React.useState<SocialListTab>('all');
  const [start, setStart] = React.useState<ComposerStart | null>(null);
  const [round, setRound] = React.useState(0);
  const [open, setOpen] = React.useState<string | null>(null);
  const scroll = React.useRef<HTMLElement>(null);
  const tabs = React.useRef<HTMLElement>(null);

  useConnected(() => {
    setTab('accounts');
    void reload();
  });

  React.useEffect(() => {
    if (!openPostId) return;
    setOpen(openPostId);
    onPostOpened?.();
  }, [openPostId, onPostOpened]);
  React.useEffect(() => {
    scroll.current?.scrollTo({ top: 0 });
    const on = tabs.current?.querySelector<HTMLElement>('[aria-current]');
    if (on) tabs.current!.scrollTo({ left: on.offsetLeft - 48, behavior: 'smooth' });
  }, [tab]);

  const write = (s: ComposerStart | null) => {
    setStart(s);
    setRound((n) => n + 1);
    setTab('create');
    setOpen(null);
  };
  const go = (t: StudioTab, list?: SocialListTab) => {
    if (t === 'create') return write(null);
    if (list) setListTab(list);
    setTab(t);
  };
  const acts = {
    onEdit: (post: SocialPostView) => write({ post }),
    onCopy: (post: SocialPostView) => write({ post, copy: true }),
  };
  const c = data?.counts;
  const menu: [StudioTab, string, LucideIcon, number?][] = [
    ['overview', 'Overview', LayoutDashboard],
    ['create', tab === 'create' && start?.post && !start.copy ? 'Edit post' : 'Create', PenSquare],
    ['calendar', 'Calendar', CalendarDays],
    ['posts', 'Posts', LayoutGrid, c ? c.failed + c.needsAction + c.toReview : 0],
    ['library', 'Library', Library],
    ['accounts', 'Accounts', KeyRound],
    ['analytics', 'Analytics', BarChart3],
  ];

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col" data-testid="publishing">
      <header className="shrink-0 border-b border-border bg-surface">
        <nav
          ref={tabs}
          aria-label="Social Studio"
          className="scroll-fade-x mx-auto flex w-full max-w-[1180px] overflow-x-auto px-2 sm:px-4"
        >
          {menu.map(([id, label, Icon, n]) => (
            <button
              key={id}
              type="button"
              aria-current={tab === id ? 'page' : undefined}
              onClick={() => tab !== id && go(id)}
              className={cn(
                'relative inline-flex h-12 shrink-0 items-center gap-2 px-3 text-label transition-colors',
                tab === id ? 'text-text' : 'text-text-muted hover:text-text',
              )}
            >
              <Icon
                className={cn('size-[18px] shrink-0', tab === id && 'text-accent')}
                aria-hidden
              />
              {label}
              {n ? (
                <span className="min-w-5 rounded-full bg-danger px-1.5 text-center text-[11px] font-semibold leading-5 text-white">
                  {n}
                </span>
              ) : null}
              {tab === id ? (
                <span
                  aria-hidden
                  className="absolute inset-x-3 bottom-0 h-[3px] rounded-t-full bg-accent"
                />
              ) : null}
            </button>
          ))}
        </nav>
      </header>
      <main ref={scroll} className="min-h-0 flex-1 overflow-y-auto bg-surface-sunken pb-24 md:pb-8">
        <div className="mx-auto w-full max-w-[1180px] px-3 py-4 sm:px-5 sm:py-5">
          {!data ? (
            <StateView
              state={error ? 'error' : 'loading'}
              title={error ? 'Couldn’t open Social Studio' : 'Loading'}
              description={error ?? undefined}
              action={error ? <Button onClick={() => void reload()}>Try again</Button> : undefined}
            />
          ) : tab === 'overview' ? (
            <OverviewTab data={data} go={go} onOpen={setOpen} />
          ) : tab === 'create' ? (
            <Composer
              key={round}
              accounts={data.accounts}
              start={start}
              onConnectMore={() => setTab('accounts')}
              onDone={(p) => {
                setStart(null);
                setListTab(p.status === 'draft' ? 'drafts' : 'all');
                setTab('posts');
                void reload();
              }}
            />
          ) : tab === 'calendar' ? (
            <SocialCalendarTab onNew={(at) => write({ at })} onOpen={setOpen} />
          ) : tab === 'posts' ? (
            <PostsTab
              listTab={listTab}
              setListTab={setListTab}
              waiting={data.counts.review + data.counts.toReview}
              {...acts}
            />
          ) : tab === 'library' ? (
            <LibraryTab onUse={(item) => write({ item })} />
          ) : tab === 'accounts' ? (
            <AccountsTab data={data} reload={reload} onOpenIntegrations={onOpenIntegrations} />
          ) : (
            <AnalyticsTab />
          )}
        </div>
      </main>
      {open ? <PostDialog key={open} id={open} acts={acts} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

type Acts = Pick<React.ComponentProps<typeof PostCard>, 'onEdit' | 'onCopy' | 'onOpenHubPost'>;

/** One post, opened from the calendar, the overview or a notification. */
export function PostDialog({ id, acts, onClose }: { id: string; acts: Acts; onClose: () => void }) {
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
    if (!e.accounts && !e.library && (!e.postId || e.postId === id)) void read();
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Post" className="max-w-2xl">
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

// ─── Accounts ───────────────────────────────────────────────────────────────

export function AccountsTab({
  data,
  reload,
  onOpenIntegrations,
}: {
  data: SocialOverview;
  reload: () => Promise<void>;
  onOpenIntegrations?: () => void;
}) {
  const api = useSocialApi();
  const { toast } = useToast();
  const [dialog, setDialog] = React.useState<SocialPlatformDef | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [leaving, setLeaving] = React.useState<ConnectedSocialAccount | null>(null);
  // Only the people who run the hub connect the company's accounts.
  const manage = data.company?.manager ?? true;
  // What is connected comes first.
  const on = (p: SocialPlatformDef) => data.accounts.some((a) => a.platform === p.id);
  const platforms = [...SOCIAL_PLATFORMS].sort((a, b) => Number(on(b)) - Number(on(a)));

  const connect = async (p: SocialPlatformDef) => {
    if (p.auth !== 'oauth') return setDialog(p);
    setBusy(p.id);
    try {
      const { authorizeUrl } = await api.connect(p.id);
      window.location.href = authorizeUrl;
    } catch (e) {
      toast({ title: `${p.name} didn’t open`, description: (e as Error).message, tone: 'danger' });
      setBusy(null);
    }
  };

  const disconnect = async (a: ConnectedSocialAccount) => {
    try {
      await api.disconnect(a.id);
      toast({
        title: `${a.name} disconnected`,
        description: 'SampConnect asked the platform to revoke its access and deleted the tokens.',
      });
      void reload();
    } catch (e) {
      toast({ title: 'Couldn’t disconnect', description: (e as Error).message, tone: 'danger' });
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start gap-3 rounded-2xl border border-success/30 bg-success/10 p-4 text-label text-text">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-success" />
        <div>
          <b>SampConnect never asks for your social media passwords.</b> You sign in on each
          platform’s own page (official OAuth) and approve what SampConnect may do; the platform
          gives back a token that is stored encrypted and can be revoked any time, from here or from
          the platform’s settings. Telegram uses a bot token, Bluesky an app password: both are made
          for apps and are not your password.
        </div>
      </div>
      {!data.publicMediaOk ? (
        <div className="rounded-2xl border border-warning/40 bg-warning/10 p-4 text-label text-text">
          Instagram, Threads and TikTok photo posts download media from your SampConnect server,
          which needs a public https address. Ask your admin to set PUBLIC_WEB_URL; other platforms
          work without it.
        </div>
      ) : null}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {platforms.map((p) => {
          const st = data.platforms.find((x) => x.platform === p.id)!;
          const mine = data.accounts.filter((a) => a.platform === p.id);
          return (
            <div
              key={p.id}
              className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 shadow-sm"
              data-testid={`platform-${p.id}`}
            >
              <div className="flex items-start gap-3">
                <PlatformMark platform={p.id} size="lg" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-body font-bold text-text">{p.name}</span>
                    <SupportBadge platform={p.id} />
                  </div>
                  <div className="mt-0.5 text-meta text-text-subtle">{p.accountKinds}</div>
                </div>
              </div>
              <div className="flex flex-wrap gap-1">
                {[...new Set(Object.values(p.formats))].slice(0, 5).map((f) => (
                  <span
                    key={f}
                    className="rounded-full bg-surface-raised px-2 py-0.5 text-[11px] text-text-muted"
                  >
                    {f}
                  </span>
                ))}
              </div>
              <details className="text-meta text-text-muted">
                <summary className="cursor-pointer font-semibold text-text">
                  What {p.name} allows
                </summary>
                <ul className="mt-2 list-disc space-y-1 pl-4">
                  {p.notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              </details>
              {mine.length ? (
                <ul className="flex flex-col gap-2">
                  {mine.map((a) => (
                    <li key={a.id} className="rounded-xl bg-surface-raised px-2 py-1.5">
                      <div className="flex items-center gap-2">
                        {a.avatarUrl ? (
                          <img
                            src={a.avatarUrl}
                            alt=""
                            className="size-7 rounded-full object-cover"
                          />
                        ) : (
                          <PlatformMark platform={p.id} size="sm" className="size-7 rounded-full" />
                        )}
                        <div className="min-w-0 flex-1 leading-tight">
                          <div className="truncate text-label font-semibold text-text">
                            {a.name}
                          </div>
                          <div className="truncate text-[11px] text-text-subtle">
                            {a.handle ?? a.kind}
                            {a.brand ? ` · ${a.brand}` : ''}
                          </div>
                        </div>
                        {a.status === 'connected' ? (
                          <CheckCircle2 className="size-4 text-success" aria-label="Connected" />
                        ) : manage ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => void connect(p)}
                            title={a.statusReason ?? ''}
                          >
                            Reconnect
                          </Button>
                        ) : (
                          <Badge tone="warning" className="text-text">
                            Needs reconnecting
                          </Badge>
                        )}
                        {manage ? (
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            aria-label={`Disconnect ${a.name}`}
                            onClick={() => (a.company ? setLeaving(a) : void disconnect(a))}
                          >
                            <Unplug />
                          </Button>
                        ) : null}
                      </div>
                      {a.company ? <CompanyAccount account={a} onSynced={reload} /> : null}
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="mt-auto flex flex-wrap items-center gap-2">
                {!manage ? (
                  mine.length ? null : (
                    <span className="text-meta text-text-subtle">Not connected</span>
                  )
                ) : st.ready && st.allowed ? (
                  <Button size="sm" loading={busy === p.id} onClick={() => void connect(p)}>
                    {mine.length
                      ? `Add another ${p.name} account`
                      : p.auth === 'manual'
                        ? 'Add channel'
                        : `Connect ${p.name}`}
                  </Button>
                ) : (
                  <>
                    <span className="flex items-center gap-1 text-meta text-text-subtle">
                      <Lock className="size-3.5" /> {st.reason}
                    </span>
                    {data.canManageApps && onOpenIntegrations && st.allowed ? (
                      <Button size="sm" variant="secondary" onClick={onOpenIntegrations}>
                        Set up
                      </Button>
                    ) : null}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {data.canManageApps ? (
        <p className="text-meta text-text-subtle">
          Owners: each platform’s app keys go in Settings → Integrations → Social publishing.
          Register this redirect URL in every platform’s app:{' '}
          <code className="rounded bg-surface-raised px-1">{data.redirectUri}</code>
        </p>
      ) : null}
      <ConfirmDialog
        open={!!leaving}
        title={`Disconnect ${leaving?.name ?? ''}?`}
        description="SampConnect deletes its access. Posts that are scheduled for this account will not go out there. What is already published stays on the platform."
        confirm="Disconnect"
        tone="danger"
        onClose={() => setLeaving(null)}
        onConfirm={async () => {
          await disconnect(leaving!);
          setLeaving(null);
        }}
      />
      <Dialog open={!!dialog} onOpenChange={(o) => !o && setDialog(null)}>
        {dialog ? (
          <ConnectDialog
            platform={dialog}
            onDone={() => {
              setDialog(null);
              void reload();
            }}
          />
        ) : null}
      </Dialog>
    </div>
  );
}

/** What the company sees about an account: its owner, followers, engagement and latest post. */
function CompanyAccount({
  account: a,
  onSynced,
}: {
  account: ConnectedSocialAccount;
  onSynced: () => Promise<void>;
}) {
  const api = useSocialApi();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const { owner, followers, syncedAt, activity } = a.company!;
  const line = metricLine(activity.totals);
  return (
    <div className="mt-2 space-y-1.5 border-t border-border pt-2 text-meta text-text-muted">
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
        <Fact label="Followers">
          {followers === null ? 'Unavailable' : followers.toLocaleString()}
        </Fact>
        <Fact label="Posts, 30 days">{activity.posts}</Fact>
        <Fact label="Engagement, 30 days" wide>
          {line || 'Unavailable'}
        </Fact>
        <Fact label="Connected by">{owner ?? 'Unknown'}</Fact>
        <Fact label="Last sync">{syncedAt ? shortAgo(syncedAt) : 'Not yet'}</Fact>
      </dl>
      {activity.latest ? (
        <p className="truncate">
          Latest:{' '}
          {activity.latest.url ? (
            <a
              href={activity.latest.url}
              target="_blank"
              rel="noreferrer"
              className="text-text underline underline-offset-2"
            >
              {activity.latest.text || 'Open the post'}
            </a>
          ) : (
            <span className="text-text">{activity.latest.text}</span>
          )}{' '}
          · {shortAgo(activity.latest.at)}
        </p>
      ) : null}
      {a.status === 'connected' ? (
        <Button
          size="sm"
          variant="ghost"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await api.sync(a.id);
              await onSynced();
            } catch (e) {
              toast({ title: 'Couldn’t sync', description: (e as Error).message, tone: 'danger' });
            }
            setBusy(false);
          }}
        >
          <RefreshCw /> Sync now
        </Button>
      ) : a.statusReason ? (
        <p className="text-warning">{a.statusReason}</p>
      ) : null}
    </div>
  );
}

const Fact = ({
  label,
  wide,
  children,
}: {
  label: string;
  wide?: boolean;
  children: React.ReactNode;
}) => (
  <div className={cn('min-w-0', wide && 'col-span-2')}>
    <dt className="text-[11px] text-text-subtle">{label}</dt>
    <dd className="truncate font-semibold text-text">{children}</dd>
  </div>
);

function ConnectDialog({
  platform: p,
  onDone,
}: {
  platform: SocialPlatformDef;
  onDone: () => void;
}) {
  const api = useSocialApi();
  const { toast } = useToast();
  const [target, setTarget] = React.useState('');
  const [secret, setSecret] = React.useState('');
  const [server, setServer] = React.useState('');
  const [brand, setBrand] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [signing, setSigning] = React.useState<string | null>(null);

  const go = async () => {
    setBusy(true);
    try {
      if (p.auth === 'instance_oauth') {
        const { authorizeUrl } = await api.connect(p.id, { server, brand: brand || undefined });
        window.location.href = authorizeUrl;
        return;
      }
      const r = await api.connectDirect({
        platform: p.id,
        target,
        secret: secret || undefined,
        server: server || undefined,
        brand: brand || undefined,
      });
      toast({ title: `${r.accounts[0]?.name ?? p.name} connected`, tone: 'success' });
      if (r.signingSecret) setSigning(r.signingSecret);
      else onDone();
    } catch (e) {
      toast({ title: 'Not connected', description: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  const copy: Record<
    string,
    {
      target?: string;
      targetHint?: string;
      secret?: string;
      secretHint?: string;
      server?: string;
      intro: string;
    }
  > = {
    telegram: {
      intro:
        'Create a bot with @BotFather in Telegram, add it as an admin of your channel with “Post messages”, then paste its token here.',
      target: 'Channel (@name or link)',
      targetHint: '@mychannel',
      secret: 'Bot token from @BotFather',
      secretHint: '123456789:AA…',
    },
    bluesky: {
      intro:
        'Make an app password in Bluesky → Settings → Privacy and security → App passwords. Never type your account password here.',
      target: 'Your handle',
      targetHint: 'name.bsky.social',
      secret: 'App password',
      secretHint: 'abcd-efgh-ijkl-mnop',
      server: 'Server (leave empty for bsky.social)',
    },
    webhook: {
      intro:
        'SampConnect sends each post as signed JSON (with media links) to this address. Use it with Zapier, Make, n8n or your own code to reach any other platform.',
      target: 'Webhook address',
      targetHint: 'https://hooks.zapier.com/…',
    },
    whatsapp_channel: {
      intro:
        'WhatsApp has no API for posting to Channels. Add your channel by name: SampConnect prepares each update and reminds you to post it in WhatsApp.',
      target: 'Channel name',
      targetHint: 'My updates',
    },
    snapchat: {
      intro:
        'Snapchat’s publishing API is for approved partners only. Add your profile by name: SampConnect prepares each post and reminds you to post it in Snapchat.',
      target: 'Profile name',
      targetHint: 'My public profile',
    },
    mastodon: {
      intro:
        'Enter your Mastodon server. You’ll sign in there; no password is shared with SampConnect.',
      server: 'Your server',
      targetHint: '',
    },
  };
  const c = copy[p.id] ?? { intro: '' };

  if (signing)
    return (
      <DialogContent
        title="Webhook connected"
        description="Copy the signing secret now. It isn’t shown again."
      >
        <div className="mt-4 flex flex-col gap-3">
          <code className="break-all rounded-lg bg-surface-raised p-3 text-label">{signing}</code>
          <p className="text-meta text-text-muted">
            Each request carries <code>X-SampConnect-Signature: sha256=…</code>, an HMAC-SHA256 of
            the body with this secret.
          </p>
          <Button
            onClick={() => {
              void navigator.clipboard?.writeText(signing);
              onDone();
            }}
          >
            Copy and close
          </Button>
        </div>
      </DialogContent>
    );

  return (
    <DialogContent title={`Connect ${p.name}`} description={c.intro}>
      <div className="mt-4 flex flex-col gap-3">
        {c.server ? (
          <Input
            placeholder={c.server}
            value={server}
            onChange={(e) => setServer(e.target.value)}
          />
        ) : null}
        {c.target ? (
          <Input
            placeholder={c.targetHint ? `${c.target} (${c.targetHint})` : c.target}
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          />
        ) : null}
        {c.secret ? (
          <Input
            type="password"
            autoComplete="off"
            placeholder={`${c.secret} (${c.secretHint})`}
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
          />
        ) : null}
        <Input
          placeholder="Brand or client (optional, to group accounts)"
          value={brand}
          onChange={(e) => setBrand(e.target.value)}
        />
        <Button loading={busy} onClick={() => void go()}>
          {p.auth === 'instance_oauth' ? 'Continue to sign in' : 'Connect'}
        </Button>
      </div>
    </DialogContent>
  );
}

// ─── Posts ──────────────────────────────────────────────────────────────────

type Start = (p: SocialPostView) => void;

export function PostsTab({
  listTab,
  setListTab,
  onEdit,
  onCopy,
  waiting,
  onOpenHubPost,
}: {
  listTab: SocialListTab;
  setListTab: (t: SocialListTab) => void;
  onEdit: Start;
  onCopy: Start;
  /** Company posts: how many wait for approval. Without it there is no such list. */
  waiting?: number;
  onOpenHubPost?: (postId: string) => void;
}) {
  const api = useSocialApi();
  const [q, setQ] = React.useState('');
  const [words, setWords] = React.useState('');
  const [category, setCategory] = React.useState('');
  React.useEffect(() => {
    const t = setTimeout(() => setWords(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const { page, more } = useSocialPosts(listTab, { q: words, category });
  // Posts other people asked me to look at (personal posts only).
  const [asked, setAsked] = React.useState<SocialPostView[]>([]);
  const personal = !onOpenHubPost;
  const readAsked = React.useCallback(() => {
    if (personal)
      void api.reviews().then(
        (r) => setAsked(r.items),
        () => undefined,
      );
  }, [api, personal]);
  React.useEffect(readAsked, [readAsked]);
  useSocialChange((e) => {
    if (!e.accounts && !e.library) readAsked();
  });
  const show = listTab === 'all' || listTab === 'review' ? asked : [];
  const finding = !!words || !!category;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        <Input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search your posts"
          placeholder="Search posts"
          className="min-w-44 max-w-xs flex-1"
        />
        <select
          aria-label="Category"
          className={cn(selectClass, 'w-auto')}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">Every category</option>
          {[
            ...new Set([
              ...SOCIAL_CATEGORIES,
              ...(page?.items.flatMap((p) => (p.category ? [p.category] : [])) ?? []),
              ...(category ? [category] : []),
            ]),
          ].map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap gap-2">
        {SOCIAL_LIST_TABS.filter((t) => t !== 'review' || waiting !== undefined).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setListTab(t)}
            className={cn(
              'rounded-full border px-3 py-1.5 text-label',
              t === listTab
                ? 'border-accent bg-accent-soft font-semibold text-text'
                : 'border-border text-text-muted hover:text-text',
            )}
          >
            {LIST_LABEL[t]}
            {t === 'review' && waiting ? ` (${waiting})` : ''}
          </button>
        ))}
      </div>
      {!page ? <div className="p-8 text-center text-text-muted">Loading…</div> : null}
      {show.length ? (
        <section className="space-y-3" data-testid="social-asked">
          <h3 className="text-label font-semibold text-text">People ask you to read</h3>
          {show.map((p) => (
            <PostCard key={p.id} post={p} onEdit={onEdit} onCopy={onCopy} />
          ))}
        </section>
      ) : null}
      {page && !page.items.length && !show.length ? (
        <StateView
          state="empty"
          title={
            finding
              ? 'Nothing found'
              : listTab === 'review'
                ? 'Nothing waits for approval'
                : listTab === 'all'
                  ? 'No posts yet'
                  : `Nothing in ${LIST_LABEL[listTab]}`
          }
          description={
            finding
              ? 'Try other words or another category.'
              : 'Posts you publish, schedule or save appear here with their status on every platform.'
          }
        />
      ) : null}
      {page?.items.map((p) => (
        <PostCard
          key={p.id}
          post={p}
          onEdit={onEdit}
          onCopy={onCopy}
          onOpenHubPost={onOpenHubPost}
        />
      ))}
      {page?.nextCursor ? (
        <Button variant="secondary" onClick={() => void more()} className="self-center">
          Show more
        </Button>
      ) : null}
    </div>
  );
}

export function PostCard({
  post,
  onEdit,
  onCopy,
  onOpenHubPost,
}: {
  post: SocialPostView;
  onEdit: Start;
  onCopy: Start;
  onOpenHubPost?: (postId: string) => void;
}) {
  const api = useSocialApi();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState<string | null>(null);
  const st = POST_STATUS[post.status];
  const act = async (key: string, fn: () => Promise<unknown>, done?: string) => {
    setBusy(key);
    try {
      await fn();
      if (done) toast({ title: done, tone: 'success' });
    } catch (e) {
      toast({ title: 'Didn’t work', description: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };
  const m0 = post.media[0];
  const co = post.company;
  // A company post is changed by its author and the managers; my own always by me, and one that
  // somebody asked me to read only by them.
  const mine = co?.can.edit ?? !post.approval?.mine;
  const [moving, setMoving] = React.useState<string | null>(null);
  const failed = mine ? post.deliveries.filter((d) => d.status === 'failed') : [];
  return (
    <article
      className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm"
      data-testid="social-post"
    >
      <div className="flex gap-4 p-4">
        {m0?.url ? (
          m0.mimeType.startsWith('video/') ? (
            <video
              src={m0.url}
              className="size-20 shrink-0 rounded-xl object-cover sm:size-24"
              muted
            />
          ) : (
            <img
              src={m0.url}
              alt=""
              className="size-20 shrink-0 rounded-xl object-cover sm:size-24"
            />
          )
        ) : (
          <div className="flex size-20 shrink-0 items-center sm:size-24 justify-center rounded-xl bg-gradient-to-br from-[#F43F5E]/15 to-[#6366F1]/15 text-[#E11D74]">
            <FileText className="size-8" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={st.tone} className="text-text">
              {st.label}
            </Badge>
            <span className="text-meta text-text-subtle">
              {SOCIAL_FORMAT_INFO[post.format].label}
            </span>
            <span className="text-meta text-text-subtle">
              ·{' '}
              {post.status === 'scheduled' && post.scheduledAt
                ? `for ${new Date(post.scheduledAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`
                : shortAgo(post.publishedAt ?? post.updatedAt)}
            </span>
          </div>
          {post.category ? (
            <span className="mt-1 inline-block rounded-full bg-surface-raised px-2 py-0.5 text-meta text-text-muted">
              {post.category}
            </span>
          ) : null}
          {post.title ? (
            <div className="mt-1 truncate text-label font-bold text-text">{post.title}</div>
          ) : null}
          <p className="mt-1 line-clamp-3 whitespace-pre-wrap break-words text-label font-normal text-text">
            {post.caption || <span className="text-text-subtle">No caption</span>}
          </p>
          <Totals m={post.totals} />
          {post.approval?.mine ? (
            <p className="mt-1 text-meta text-text-subtle">By {post.approval.author.name}</p>
          ) : null}
          {co ? (
            <p className="mt-1 text-meta text-text-subtle">
              By {co.author.name}
              {co.hubPostId && onOpenHubPost ? (
                <>
                  {' · '}
                  <button
                    type="button"
                    className="text-text underline underline-offset-2"
                    onClick={() => onOpenHubPost(co.hubPostId!)}
                  >
                    See it in the channel
                  </button>
                </>
              ) : null}
            </p>
          ) : null}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 px-4 pb-3 empty:hidden">
        {mine && ['draft', 'review', 'scheduled'].includes(post.status) ? (
          <Button size="sm" variant="secondary" onClick={() => onEdit(post)}>
            <Pencil /> Edit
          </Button>
        ) : null}
        {mine && canMoveSocialPost(post.status) ? (
          <Button
            size="sm"
            variant="ghost"
            aria-expanded={moving !== null}
            onClick={() => setMoving(moving === null ? toLocalInput(post.scheduledAt) : null)}
          >
            <CalendarClock /> {post.scheduledAt ? 'Move' : 'Plan a day'}
          </Button>
        ) : null}
        {failed.length ? (
          <Button
            size="sm"
            loading={busy === 'retry'}
            onClick={() => void act('retry', () => api.retry(post.id), 'Trying again')}
          >
            <RefreshCw /> Retry {failed.length}
          </Button>
        ) : null}
        {post.status !== 'draft' ? (
          <Button size="sm" variant="ghost" onClick={() => onCopy(post)}>
            <CopyPlus /> Duplicate
          </Button>
        ) : null}
        {mine && (post.status === 'scheduled' || post.status === 'review') ? (
          <Button
            size="sm"
            variant="ghost"
            loading={busy === 'cancel'}
            onClick={() => void act('cancel', () => api.cancel(post.id), 'Cancelled')}
          >
            <XCircle /> Cancel
          </Button>
        ) : null}
        {post.deliveries.some((d) => d.status === 'published') ? (
          <Button
            size="sm"
            variant="ghost"
            loading={busy === 'stats'}
            onClick={() => void act('stats', () => api.metrics(post.id), 'Numbers updated')}
          >
            <BarChart3 /> Stats
          </Button>
        ) : null}
        {mine && post.status !== 'publishing' ? (
          <Button
            size="sm"
            variant="ghost"
            loading={busy === 'del'}
            onClick={() => void act('del', () => api.remove(post.id), 'Removed from SampConnect')}
            aria-label="Remove from SampConnect"
            title="Removes it here; posts already live stay on the platforms"
          >
            <Trash2 />
          </Button>
        ) : null}
      </div>
      {moving !== null ? (
        <div className="flex flex-wrap items-center gap-2 px-4 pb-3">
          <Input
            type="datetime-local"
            className="w-auto"
            aria-label="New day and time"
            min={toLocalInput(new Date().toISOString())}
            value={moving}
            onChange={(e) => setMoving(e.target.value)}
          />
          <Button
            size="sm"
            disabled={!moving}
            loading={busy === 'move'}
            onClick={() =>
              void act('move', () => api.move(post.id, new Date(moving)), 'Moved').then(() =>
                setMoving(null),
              )
            }
          >
            Save
          </Button>
          {post.status === 'draft' ? (
            <span className="text-meta text-text-subtle">
              It stays a draft until you schedule it.
            </span>
          ) : null}
        </div>
      ) : null}
      {co?.review || post.approval?.state ? (
        <Review post={post} act={act} busy={busy} onEdit={mine ? onEdit : null} />
      ) : null}
      {post.deliveries.length ? (
        <ul className="divide-y divide-border border-t border-border">
          {post.deliveries.map((d) => (
            <li key={d.id} className="flex flex-col gap-2 px-4 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <PlatformMark platform={d.platform} size="sm" />
                <span className="min-w-0 truncate text-label font-semibold text-text">
                  {d.accountName}
                </span>
                {/* Nothing is on its way while a manager still has to read it. */}
                {post.status === 'review' ? null : <DeliveryBadge status={d.status} />}
                {d.metrics ? (
                  <span className="text-meta text-text-subtle">{metricLine(d.metrics)}</span>
                ) : null}
                <span className="flex-1" />
                {d.remoteUrl ? (
                  <a
                    href={d.remoteUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1 text-meta font-semibold text-accent hover:underline"
                  >
                    View <ExternalLink className="size-3" />
                  </a>
                ) : null}
                {mine && d.status === 'failed' ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      void act(`r${d.id}`, () => api.retry(post.id, d.id), 'Trying again')
                    }
                  >
                    <RefreshCw /> Retry
                  </Button>
                ) : null}
              </div>
              {d.error && d.status !== 'published' ? (
                <p
                  className={cn(
                    'text-meta',
                    d.status === 'failed' ? 'text-danger' : 'text-text-subtle',
                  )}
                >
                  {d.error.message}
                  {d.status === 'queued' && d.error.retryable
                    ? ` · trying again ${d.dueAt ? `at ${new Date(d.dueAt).toLocaleTimeString()}` : 'soon'}`
                    : ''}
                </p>
              ) : null}
              {mine && d.status === 'needs_action' ? (
                <div className="rounded-xl bg-warning/10 p-3 text-meta text-text">
                  <ol className="list-decimal space-y-0.5 pl-4">
                    {d.manualSteps?.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ol>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        void navigator.clipboard?.writeText(d.caption);
                        toast({ title: 'Caption copied', tone: 'success' });
                      }}
                    >
                      <Clipboard /> Copy caption
                    </Button>
                    {post.media.map((m, i) =>
                      m.url ? (
                        <Button key={m.attachmentId} size="sm" variant="secondary" asChild>
                          <a href={m.url} download={m.fileName ?? `media-${i + 1}`}>
                            <Download /> Media {post.media.length > 1 ? i + 1 : ''}
                          </a>
                        </Button>
                      ) : null,
                    )}
                    <Button
                      size="sm"
                      onClick={() =>
                        void act(`p${d.id}`, () => api.posted(post.id, d.id), 'Marked as posted')
                      }
                    >
                      <CheckCircle2 /> Mark as posted
                    </Button>
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}

/** Where a post stands with the people who read it first, and their answer. */
function Review({
  post,
  act,
  busy,
  onEdit,
}: {
  post: SocialPostView;
  act: (key: string, fn: () => Promise<unknown>, done?: string) => Promise<void>;
  busy: string | null;
  /** Null for people who can't change the post. */
  onEdit: Start | null;
}) {
  const api = useSocialApi();
  const [answer, setAnswer] = React.useState<{ note: string; suggestion: string } | null>(null);
  const r = post.company?.review ?? post.approval;
  if (!r?.state) return null;
  const canReview = post.company?.can.review ?? !!post.approval?.mine;
  const who = post.approval?.reviewers.map((p) => p.name).join(', ');
  const decide = (decision: 'approve' | 'changes') =>
    act(
      decision,
      () =>
        api.review(post.id, {
          decision,
          note: answer?.note ?? '',
          suggestion:
            answer && answer.suggestion.trim() !== post.caption.trim() ? answer.suggestion : '',
          seen: post.updatedAt,
        }),
      decision === 'approve' ? 'Approved' : 'Sent back',
    );
  if (r.state !== 'waiting')
    return r.state === 'changes' || post.status !== 'published' ? (
      <div className="space-y-2 border-t border-border px-4 py-2.5 text-meta text-text-muted">
        <p>
          {r.state === 'approved' ? 'Approved' : 'Changes asked'} by {r.byName ?? 'a manager'}
          {r.at ? `, ${shortAgo(r.at)}` : ''}
          {r.note ? <span className="text-text">: “{r.note}”</span> : null}
        </p>
        {r.suggestion && r.state === 'changes' ? (
          <div className="rounded-xl bg-surface-raised p-3">
            <p className="font-semibold text-text">Suggested words</p>
            <p className="mt-1 whitespace-pre-wrap break-words text-label font-normal text-text">
              {r.suggestion}
            </p>
            {onEdit ? (
              <Button
                size="sm"
                variant="secondary"
                className="mt-2"
                onClick={() => onEdit({ ...post, caption: r.suggestion })}
              >
                <Pencil /> Use these words
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    ) : null;
  return (
    <div className="space-y-2 border-t border-border bg-warning/10 px-4 py-3">
      <p className="text-label text-text">
        {canReview
          ? 'Read it, then approve it or ask for changes.'
          : who
            ? `Waits for ${who}. It goes out once one of them approves it.`
            : 'A manager reads this before it goes out.'}
        {post.scheduledAt ? (
          <span className="font-normal text-text-muted">
            {' '}
            Planned for{' '}
            {new Date(post.scheduledAt).toLocaleString(undefined, {
              dateStyle: 'medium',
              timeStyle: 'short',
            })}
            .
          </span>
        ) : null}
      </p>
      {canReview ? (
        <>
          <details className="text-label font-normal text-text">
            <summary className="cursor-pointer text-meta text-text-muted">
              Read it as each account gets it
            </summary>
            {post.deliveries.map((d) => (
              <div key={d.id} className="mt-2 flex gap-2">
                <PlatformMark platform={d.platform} size="sm" />
                <p className="min-w-0 whitespace-pre-wrap break-words">{d.caption || 'No words'}</p>
              </div>
            ))}
          </details>
          {answer ? (
            <div className="space-y-2">
              <Textarea
                rows={2}
                autoFocus
                maxLength={500}
                value={answer.note}
                onChange={(e) => setAnswer({ ...answer, note: e.target.value })}
                placeholder="What should change?"
                aria-label="What should change?"
              />
              <label className="block text-meta text-text-muted">
                Or change the words yourself, as a suggestion
                <Textarea
                  rows={4}
                  className="mt-1"
                  maxLength={10_000}
                  value={answer.suggestion}
                  onChange={(e) => setAnswer({ ...answer, suggestion: e.target.value })}
                />
              </label>
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {!answer ? (
              <>
                <Button
                  size="sm"
                  loading={busy === 'approve'}
                  onClick={() => void decide('approve')}
                >
                  <CheckCircle2 /> Approve
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setAnswer({ note: '', suggestion: post.caption })}
                >
                  Ask for changes
                </Button>
              </>
            ) : (
              <>
                <Button
                  size="sm"
                  disabled={!answer.note.trim() && answer.suggestion.trim() === post.caption.trim()}
                  loading={busy === 'changes'}
                  onClick={() => void decide('changes')}
                >
                  Send back
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setAnswer(null)}>
                  Cancel
                </Button>
              </>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}

function Totals({ m }: { m: SocialMetrics }) {
  const line = metricLine(m);
  return line ? <div className="mt-1 text-meta font-semibold text-text-muted">{line}</div> : null;
}
