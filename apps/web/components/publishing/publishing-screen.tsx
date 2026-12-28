'use client';
import * as React from 'react';
import {
  BarChart3,
  CheckCircle2,
  Clipboard,
  CopyPlus,
  Download,
  ExternalLink,
  KeyRound,
  LayoutGrid,
  Lock,
  Pencil,
  PenSquare,
  RefreshCw,
  Send,
  ShieldCheck,
  FileText,
  Trash2,
  Unplug,
  XCircle,
} from 'lucide-react';
import {
  SOCIAL_FORMAT_INFO,
  SOCIAL_LIST_TABS,
  SOCIAL_PLATFORMS,
  SOCIAL_PLATFORM_BY_ID,
  type ConnectedSocialAccount,
  type SocialAnalytics,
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
import { compact, useSocialApi, useSocialOverview, useSocialPosts } from '@/lib/social-publishing';
import { shortAgo } from '@/lib/posts';
import { ConfirmDialog } from '../games/confirm-dialog';
import { Composer, type ComposerStart } from './composer';
import { DeliveryBadge, POST_STATUS, PlatformMark, SupportBadge } from './platform-ui';

type Tab = 'create' | 'posts' | 'accounts' | 'analytics';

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
 * Social → Publishing (docs/social-publishing.md): connect your own social accounts, create
 * once and publish everywhere, follow every post's status per platform, and see the numbers.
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
  const [tab, setTab] = React.useState<Tab>('create');
  const [listTab, setListTab] = React.useState<SocialListTab>('all');
  const [start, setStart] = React.useState<ComposerStart | null>(null);
  const [composerKey, setComposerKey] = React.useState(0);

  useConnected(() => {
    setTab('accounts');
    void reload();
  });

  React.useEffect(() => {
    if (!openPostId) return;
    setTab('posts');
    setListTab('all');
    onPostOpened?.();
  }, [openPostId, onPostOpened]);

  const counts = data?.counts;
  const tabs: { id: Tab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'create', label: start && !start.copy ? 'Edit post' : 'Create', icon: <PenSquare /> },
    {
      id: 'posts',
      label: 'Posts',
      icon: <LayoutGrid />,
      badge: (counts?.failed ?? 0) + (counts?.needsAction ?? 0),
    },
    {
      id: 'accounts',
      label: `Accounts${data ? ` (${data.accounts.length})` : ''}`,
      icon: <KeyRound />,
    },
    { id: 'analytics', label: 'Analytics', icon: <BarChart3 /> },
  ];

  return (
    <main className="min-w-0 flex-1 overflow-y-auto bg-bg" data-testid="publishing">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-4 sm:p-6">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#F43F5E] via-[#D946EF] to-[#6366F1] p-5 text-white shadow-lg sm:p-7">
          <div className="pointer-events-none absolute -right-4 -top-8 select-none text-[130px] leading-none opacity-20">
            📣
          </div>
          <div className="relative flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-meta font-semibold uppercase tracking-widest opacity-90">
                <Send className="size-4" /> Publishing
              </div>
              <h1 className="mt-1 text-display font-black leading-tight">
                Create once, publish everywhere
              </h1>
              <p className="mt-1 max-w-xl text-body opacity-90">
                Connect Instagram, Facebook, X, LinkedIn, YouTube, TikTok and more, then send one
                post to all of them with a click.
              </p>
            </div>
            {counts ? (
              <div className="flex flex-wrap gap-2">
                <Stat label="Accounts" value={String(data!.accounts.length)} />
                <Stat label="Scheduled" value={String(counts.scheduled)} />
                <Stat label="Need you" value={String(counts.failed + counts.needsAction)} />
              </div>
            ) : null}
          </div>
          <div className="relative mt-5 flex flex-wrap gap-2">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  'flex items-center gap-2 rounded-full px-4 py-2 text-label font-semibold transition [&_svg]:size-4',
                  tab === t.id
                    ? 'bg-white text-[#9D174D] shadow'
                    : 'bg-white/15 text-white hover:bg-white/25',
                )}
              >
                {t.icon}
                {t.label}
                {t.badge ? (
                  <span className="rounded-full bg-[#F43F5E] px-1.5 text-[11px] text-white">
                    {t.badge}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        </div>

        {error && !data ? (
          <StateView state="error" title="Publishing didn’t load" description={error} />
        ) : null}
        {!data && !error ? <div className="p-10 text-center text-text-muted">Loading…</div> : null}

        {data && tab === 'create' ? (
          <Composer
            key={`${start?.post.id ?? 'new'}-${composerKey}`}
            accounts={data.accounts}
            start={start}
            onConnectMore={() => setTab('accounts')}
            onDone={() => {
              setStart(null);
              setComposerKey((k) => k + 1);
              setTab('posts');
              void reload();
            }}
          />
        ) : null}
        {data && tab === 'posts' ? (
          <PostsTab
            listTab={listTab}
            setListTab={setListTab}
            onEdit={(post) => {
              setStart({ post });
              setTab('create');
            }}
            onCopy={(post) => {
              setStart({ post, copy: true });
              setTab('create');
            }}
          />
        ) : null}
        {data && tab === 'accounts' ? (
          <AccountsTab data={data} reload={reload} onOpenIntegrations={onOpenIntegrations} />
        ) : null}
        {data && tab === 'analytics' ? <AnalyticsTab /> : null}
      </div>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-white/15 px-4 py-2 backdrop-blur">
      <div className="text-meta opacity-80">{label}</div>
      <div className="text-h2 font-black">{value}</div>
    </div>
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
  // The company's list starts with what is connected.
  const on = (p: SocialPlatformDef) => data.accounts.some((a) => a.platform === p.id);
  const platforms = data.company
    ? [...SOCIAL_PLATFORMS].sort((a, b) => Number(on(b)) - Number(on(a)))
    : SOCIAL_PLATFORMS;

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
  const { page, more } = useSocialPosts(listTab);
  return (
    <div className="flex flex-col gap-4">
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
      {page && !page.items.length ? (
        <StateView
          state="empty"
          title={
            listTab === 'review'
              ? 'Nothing waits for approval'
              : listTab === 'all'
                ? 'No posts yet'
                : `Nothing in ${LIST_LABEL[listTab]}`
          }
          description="Posts you publish, schedule or save appear here with their status on every platform."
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
  // A company post is changed by its author and the managers; my own always by me.
  const mine = co?.can.edit ?? true;
  const failed = mine ? post.deliveries.filter((d) => d.status === 'failed') : [];
  return (
    <article
      className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm"
      data-testid="social-post"
    >
      <div className="flex gap-4 p-4">
        {m0?.url ? (
          m0.mimeType.startsWith('video/') ? (
            <video src={m0.url} className="size-24 shrink-0 rounded-xl object-cover" muted />
          ) : (
            <img src={m0.url} alt="" className="size-24 shrink-0 rounded-xl object-cover" />
          )
        ) : (
          <div className="flex size-24 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#F43F5E]/15 to-[#6366F1]/15 text-[#E11D74]">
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
          {post.title ? (
            <div className="mt-1 truncate text-label font-bold text-text">{post.title}</div>
          ) : null}
          <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-label text-text">
            {post.caption || <span className="text-text-subtle">No caption</span>}
          </p>
          <Totals m={post.totals} />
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
        <div className="flex shrink-0 flex-col gap-1">
          {mine && ['draft', 'review', 'scheduled'].includes(post.status) ? (
            <Button size="sm" variant="secondary" onClick={() => onEdit(post)}>
              <Pencil /> Edit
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
      </div>
      {co?.review ? <Review post={post} act={act} busy={busy} /> : null}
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

/** Where a company post stands with the managers, and their answer. */
function Review({
  post,
  act,
  busy,
}: {
  post: SocialPostView;
  act: (key: string, fn: () => Promise<unknown>, done?: string) => Promise<void>;
  busy: string | null;
}) {
  const api = useSocialApi();
  const [note, setNote] = React.useState<string | null>(null);
  const { review: r, can } = post.company!;
  if (!r) return null;
  const decide = (decision: 'approve' | 'changes') =>
    act(
      decision,
      () => api.review(post.id, { decision, note: note ?? '', seen: post.updatedAt }),
      decision === 'approve' ? 'Approved' : 'Sent back',
    );
  if (r.state !== 'waiting')
    return r.state === 'changes' || post.status !== 'published' ? (
      <p className="border-t border-border px-4 py-2.5 text-meta text-text-muted">
        {r.state === 'approved' ? 'Approved' : 'Changes asked'} by {r.byName ?? 'a manager'},{' '}
        {shortAgo(r.at)}
        {r.note ? <span className="text-text">: “{r.note}”</span> : null}
      </p>
    ) : null;
  return (
    <div className="space-y-2 border-t border-border bg-warning/10 px-4 py-3">
      <p className="text-label text-text">
        {can.review
          ? 'Read it, then approve it or ask for changes.'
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
      {can.review ? (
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
          {note !== null ? (
            <Textarea
              rows={2}
              autoFocus
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="What should change?"
              aria-label="What should change?"
            />
          ) : null}
          <div className="flex flex-wrap gap-2">
            {note === null ? (
              <>
                <Button
                  size="sm"
                  loading={busy === 'approve'}
                  onClick={() => void decide('approve')}
                >
                  <CheckCircle2 /> Approve
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setNote('')}>
                  Ask for changes
                </Button>
              </>
            ) : (
              <>
                <Button
                  size="sm"
                  disabled={!note.trim()}
                  loading={busy === 'changes'}
                  onClick={() => void decide('changes')}
                >
                  Send back
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setNote(null)}>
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

function metricLine(m: SocialMetrics) {
  const parts: string[] = [];
  if (m.views != null) parts.push(`${compact(m.views)} views`);
  if (m.likes != null) parts.push(`${compact(m.likes)} likes`);
  if (m.comments != null) parts.push(`${compact(m.comments)} comments`);
  if (m.shares != null) parts.push(`${compact(m.shares)} shares`);
  if (m.saves != null) parts.push(`${compact(m.saves)} saves`);
  return parts.join(' · ');
}

function Totals({ m }: { m: SocialMetrics }) {
  const line = metricLine(m);
  return line ? <div className="mt-1 text-meta font-semibold text-text-muted">{line}</div> : null;
}

// ─── Analytics ──────────────────────────────────────────────────────────────

export function AnalyticsTab() {
  const api = useSocialApi();
  const [days, setDays] = React.useState(30);
  const [a, setA] = React.useState<SocialAnalytics | null>(null);
  React.useEffect(() => {
    setA(null);
    api
      .analytics(days)
      .then(setA)
      .catch(() => setA(null));
  }, [api, days]);
  const maxPosts = Math.max(1, ...(a?.byPlatform.map((p) => p.posts) ?? [1]));
  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2">
        {[7, 30, 90].map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => setDays(d)}
            className={cn(
              'rounded-full border px-3 py-1.5 text-label',
              d === days
                ? 'border-accent bg-accent-soft font-semibold text-text'
                : 'border-border text-text-muted',
            )}
          >
            Last {d} days
          </button>
        ))}
      </div>
      {!a ? (
        <div className="p-8 text-center text-text-muted">Loading…</div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
            {[
              ['Posts', a.totals.posts],
              ['Published', a.totals.published],
              ['Views', a.totals.views],
              ['Likes', a.totals.likes],
              ['Comments', a.totals.comments],
              ['Shares', a.totals.shares],
            ].map(([k, v]) => (
              <div
                key={k as string}
                className="rounded-2xl border border-border bg-surface p-4 shadow-sm"
              >
                <div className="text-meta text-text-subtle">{k}</div>
                <div className="text-h1 font-black text-text">{compact(v as number | null)}</div>
              </div>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
              <h3 className="mb-3 text-label font-bold text-text">By platform</h3>
              {!a.byPlatform.length ? (
                <p className="text-meta text-text-subtle">Nothing published in this period.</p>
              ) : null}
              <ul className="flex flex-col gap-2">
                {a.byPlatform.map((p) => (
                  <li key={p.platform} className="flex items-center gap-3">
                    <PlatformMark platform={p.platform} size="sm" />
                    <span className="w-28 truncate text-label text-text">
                      {SOCIAL_PLATFORM_BY_ID[p.platform].name}
                    </span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-raised">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#F43F5E] to-[#8B5CF6]"
                        style={{ width: `${(p.posts / maxPosts) * 100}%` }}
                      />
                    </div>
                    <span className="w-40 text-right text-meta text-text-muted">
                      {p.posts} {p.posts === 1 ? 'post' : 'posts'}
                      {p.likes != null ? ` · ${compact(p.likes)} likes` : ''}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-meta text-text-subtle">
                Numbers come from each platform’s API and refresh every few hours. LinkedIn,
                Telegram and Discord don’t share them with apps.
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
              <h3 className="mb-3 text-label font-bold text-text">Top posts</h3>
              {!a.top.length ? <p className="text-meta text-text-subtle">No numbers yet.</p> : null}
              <ul className="flex flex-col gap-2">
                {a.top.map((t, i) => (
                  <li key={`${t.postId}-${t.platform}-${i}`} className="flex items-center gap-3">
                    <PlatformMark platform={t.platform} size="sm" />
                    <span className="min-w-0 flex-1 truncate text-label text-text">
                      {t.caption || 'Untitled'}
                    </span>
                    <span className="text-meta text-text-muted">
                      {metricLine(t.metrics).split(' · ').slice(0, 2).join(' · ')}
                    </span>
                    {t.remoteUrl ? (
                      <a href={t.remoteUrl} target="_blank" rel="noreferrer" aria-label="Open">
                        <ExternalLink className="size-3.5 text-accent" />
                      </a>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          {a.byAccount.length ? (
            <div className="overflow-x-auto rounded-2xl border border-border bg-surface shadow-sm">
              <table className="w-full text-label">
                <thead className="text-meta text-text-subtle">
                  <tr className="border-b border-border">
                    <th className="p-3 text-left">Account</th>
                    <th className="p-3 text-right">Posts</th>
                    <th className="p-3 text-right">Views</th>
                    <th className="p-3 text-right">Likes</th>
                    <th className="p-3 text-right">Comments</th>
                    <th className="p-3 text-right">Shares</th>
                  </tr>
                </thead>
                <tbody>
                  {a.byAccount.map((r) => (
                    <tr key={r.accountId} className="border-b border-border last:border-0">
                      <td className="flex items-center gap-2 p-3 text-text">
                        <PlatformMark platform={r.platform} size="sm" />
                        {r.name}
                      </td>
                      <td className="p-3 text-right">{r.posts}</td>
                      <td className="p-3 text-right">{compact(r.views)}</td>
                      <td className="p-3 text-right">{compact(r.likes)}</td>
                      <td className="p-3 text-right">{compact(r.comments)}</td>
                      <td className="p-3 text-right">{compact(r.shares)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
