'use client';
import * as React from 'react';
import {
  Ban,
  Bell,
  CircleDot,
  CircleHelp,
  EyeOff,
  Headset,
  Keyboard,
  Palette,
  Scale,
  ScrollText,
  Shapes,
  ShieldCheck,
  Trash2,
  UserRound,
  UserRoundCog,
  UserRoundPlus,
  type LucideIcon,
} from 'lucide-react';
import {
  DELETE_CONFIRM_WORD,
  type MyNetworkProfile,
  type NetworkPrivacy,
} from '@sampledge/contracts';
import { Badge, Button, Input, StateView, Switch, cn, useToast } from '@sampledge/ui';
import { useConnect } from '@/lib/connect';
import { useNet, useNetwork } from '@/lib/network';
import { ConfirmDialog } from '../games/confirm-dialog';
import { Blocked } from '../network/my-network';
import { ProfilePrivacy } from '../network/profile-privacy';
import { errorText } from '../network/ui';
import { IconStudio } from '../iconverse/studio';
import { StudioSections } from '../iconverse/member-icons';
import { MySafetyPanel } from '../safety/my-safety';
import { ShortcutsSettings } from '../shortcuts/shortcuts-settings';
import { PresencePrivacyCard, StatusCard } from '../workspace/status';
import { StatusAlertSwitches } from '../network/status-duration';
import { useProfileViewer } from '../profile/profile-viewer';
import { LiveNowPrivacy } from '../live-now/live-now-privacy';
import { Complaints } from './complaints';
import { LookPage, NotificationPage, TeenNotificationPage } from './preferences';
import { Questions, TermsSection } from './terms';

export type ConnectSettingsPage =
  | 'profile'
  | 'status'
  | 'privacy'
  | 'safety'
  | 'icons'
  | 'shortcuts'
  | 'requests'
  | 'notifications'
  | 'look'
  | 'account'
  | 'terms'
  | 'faq'
  | 'complaints';
type Page = ConnectSettingsPage;
const PAGES: { id: Page; label: string; hint: string; icon: LucideIcon; adults?: boolean }[] = [
  { id: 'profile', label: 'Profile', hint: 'What others see first', icon: UserRound, adults: true },
  {
    id: 'status',
    label: 'Status & presence',
    hint: 'Online, last seen, read receipts',
    icon: CircleDot,
    adults: true,
  },
  { id: 'privacy', label: 'Privacy', hint: 'Who finds and sees you', icon: EyeOff, adults: true },
  {
    id: 'requests',
    label: 'Requests & messages',
    hint: 'Who can reach you',
    icon: UserRoundPlus,
    adults: true,
  },
  {
    id: 'safety',
    label: 'Safety',
    hint: 'Blocks, reports, notices',
    icon: ShieldCheck,
    adults: true,
  },
  { id: 'notifications', label: 'Notifications', hint: 'Sounds and quiet times', icon: Bell },
  { id: 'look', label: 'Look', hint: 'Colours, logo and icons', icon: Palette },
  {
    id: 'icons',
    label: 'Iconverse Studio',
    hint: 'Make every icon yours',
    icon: Shapes,
    adults: true,
  },
  { id: 'shortcuts', label: 'Shortcuts', hint: 'Keys for the app and games', icon: Keyboard },
  { id: 'faq', label: 'Help', hint: 'Questions and answers', icon: CircleHelp },
  { id: 'terms', label: 'Terms', hint: 'What you agreed to', icon: ScrollText },
  { id: 'complaints', label: 'Complaints', hint: 'Grievance Officer', icon: Scale },
  { id: 'account', label: 'Account', hint: 'Deactivate or delete', icon: UserRoundCog },
];

/** Settings of a member (docs/panel-network.md → Settings). Teens have no profile or requests. */
export function ConnectSettings({
  initial,
  onSupport,
  menu,
}: {
  /** The page to open, when something leads straight to it. */
  initial?: ConnectSettingsPage;
  onSupport?: () => void;
  /** The sections of the person's menu, whose icons Look can change. */
  menu?: string[];
}) {
  const connect = useConnect()!;
  const teen = connect.audience === 'teen';
  const pages = PAGES.filter((p) => !teen || !p.adults);
  const [page, setPage] = React.useState<Page>(
    pages.find((p) => p.id === initial)?.id ?? pages[0]!.id,
  );
  const top = React.useRef<HTMLDivElement>(null);
  const open = (id: Page) => {
    setPage(id);
    top.current?.scrollTo({ top: 0 });
  };
  const now = pages.find((p) => p.id === page)!;
  const row = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    // Phones: the open page's name is always in view.
    row.current
      ?.querySelector('[aria-selected=true]')
      ?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [page]);
  return (
    <main className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0" data-testid="connect-settings">
      <header className="shrink-0 border-b border-border px-4 py-3 sm:px-6">
        <h1 className="font-display text-h3 text-text">Settings</h1>
      </header>
      <div
        ref={row}
        role="tablist"
        aria-label="Settings"
        className="flex shrink-0 gap-1 overflow-x-auto border-b border-border px-3 py-2 lg:hidden"
      >
        {pages.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={page === p.id}
            data-testid={`settings-tab-${p.id}`}
            onClick={() => open(p.id)}
            className={cn(
              'flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-meta',
              page === p.id ? 'bg-accent-soft font-semibold text-text' : 'text-text-muted',
            )}
          >
            <p.icon className="size-4" aria-hidden /> {p.label}
            {p.id === 'complaints' && connect.complaintNews ? (
              <Badge tone="accent">{connect.complaintNews}</Badge>
            ) : null}
          </button>
        ))}
      </div>
      <div ref={top} className="min-h-0 flex-1 overflow-y-auto bg-surface-sunken/40">
        <div className="flex items-start gap-5 px-3 py-4 sm:p-5">
          <nav
            aria-label="Settings"
            className="sticky top-5 hidden w-60 shrink-0 rounded-2xl border border-border bg-surface p-1.5 shadow-sm lg:block"
          >
            {pages.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-current={page === p.id ? 'page' : undefined}
                data-testid={`settings-nav-${p.id}`}
                onClick={() => open(p.id)}
                className={cn(
                  'flex w-full items-center gap-3 rounded-xl px-3 py-2 text-start',
                  page === p.id
                    ? 'bg-accent-soft text-text'
                    : 'text-text-muted hover:bg-surface-raised hover:text-text',
                )}
              >
                <p.icon className="size-[18px] shrink-0" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-label">{p.label}</span>
                  <span className="block truncate text-[11.5px] text-text-subtle">{p.hint}</span>
                </span>
                {p.id === 'complaints' && connect.complaintNews ? (
                  <Badge tone="accent">{connect.complaintNews}</Badge>
                ) : null}
              </button>
            ))}
          </nav>
          <section aria-label={now.label} className="min-w-0 flex-1">
            <h2 className="mb-3 px-1 text-body font-semibold text-text">{now.label}</h2>
            {page === 'profile' ? (
              <ProfileSettings />
            ) : page === 'privacy' ? (
              <div className="flex flex-col gap-4">
                <ProfilePrivacy />
                {connect.has('network') ? (
                  <StatusAlertSwitches only={['showViews']} title="Status" />
                ) : null}
              </div>
            ) : page === 'requests' ? (
              <RequestSettings />
            ) : page === 'notifications' ? (
              teen ? (
                <TeenNotificationPage />
              ) : (
                <NotificationPage />
              )
            ) : page === 'look' ? (
              <LookPage menu={menu} onIcons={teen ? undefined : () => open('icons')} />
            ) : page === 'icons' ? (
              <StudioSections value={menu ?? []}>
                <IconStudio />
              </StudioSections>
            ) : page === 'status' ? (
              <div className="[&>*:first-child]:mt-0">
                <StatusCard />
                {connect.has('live-now') ? (
                  <section className="mt-6 rounded-2xl border border-border bg-surface p-5">
                    <h2 className="font-display text-h3 font-extrabold text-text">LIVE NOW</h2>
                    <LiveNowPrivacy />
                  </section>
                ) : null}
                <PresencePrivacyCard />
              </div>
            ) : page === 'safety' ? (
              <MySafetyPanel />
            ) : page === 'shortcuts' ? (
              <ShortcutsSettings />
            ) : page === 'faq' ? (
              <div className="flex flex-col gap-3">
                <Questions />
                {onSupport ? (
                  <Button variant="secondary" className="self-start" onClick={onSupport}>
                    <Headset /> Ask the Support Team
                  </Button>
                ) : null}
              </div>
            ) : page === 'terms' ? (
              <TermsSection />
            ) : page === 'complaints' ? (
              <Complaints />
            ) : (
              <AccountSettings />
            )}
          </section>
        </div>
      </div>
    </main>
  );
}

const box = 'rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5';

function ProfileSettings() {
  const { data, loading } = useNet<MyNetworkProfile>('/v1/network/me', ['profile']);
  const { editProfile } = useProfileViewer();
  if (!data)
    return (
      <StateView
        state={loading ? 'loading' : 'error'}
        title={loading ? 'Loading your profile' : 'This could not load'}
      />
    );
  return (
    <div className={box}>
      <p className="break-words text-body font-semibold text-text">{data.displayName}</p>
      <p className="break-words text-label font-normal text-text-muted">
        {data.headline || `@${data.handle}`}
      </p>
      <p className="mt-3 text-label font-normal text-text-muted">
        Your name, photo and city start as they are in your dashboard. Change them, or add a cover,
        interests and skills, in your profile. Your e-mail and phone number are never shown.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={() => editProfile('basics')}>Edit profile</Button>
        <Button variant="secondary" onClick={() => editProfile('photos')}>
          Change photos
        </Button>
        <Button variant="secondary" onClick={() => editProfile('more')}>
          Interests
        </Button>
      </div>
    </div>
  );
}

function RequestSettings() {
  const net = useNetwork();
  const { toast } = useToast();
  const { data } = useNet<MyNetworkProfile>('/v1/network/me', ['profile']);
  const set = (privacy: Partial<NetworkPrivacy>) =>
    void net
      .act({
        method: 'PATCH',
        path: '/v1/network/me',
        body: { privacy },
        label: 'Update privacy',
        scopes: ['profile'],
      })
      .catch((e: unknown) =>
        toast({ title: 'Not saved', description: errorText(e), tone: 'danger' }),
      );
  if (!data) return <StateView state="loading" title="One moment" />;
  const rows = [
    {
      label: 'Accept connection requests',
      hint: 'Off: nobody can ask you. Your connections stay.',
      on: data.privacy.allowRequestsFrom === 'everyone',
      set: (v: boolean) => set({ allowRequestsFrom: v ? 'everyone' : 'nobody' }),
    },
    {
      label: 'Ask for a message',
      hint: 'People write why they want to connect before a request reaches you.',
      on: !!data.privacy.requireMessage,
      set: (v: boolean) => set({ requireMessage: v }),
    },
  ];
  return (
    <div className="flex flex-col gap-4">
      <ul className={cn(box, 'divide-y divide-border py-1 sm:py-1')}>
        {rows.map((r) => (
          <li key={r.label} className="flex items-center gap-4 py-3.5">
            <span className="min-w-0 flex-1">
              <span className="block text-label text-text">{r.label}</span>
              <span className="block text-meta text-text-muted">{r.hint}</span>
            </span>
            <Switch label={r.label} checked={r.on} onChange={r.set} />
          </li>
        ))}
      </ul>
      <p className="flex items-start gap-2.5 rounded-2xl bg-accent-soft p-4 text-label font-normal text-text">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
        Only your connections can write to you: words, stickers, greeting cards, polls and games.
        Files go to the Support Team alone.
      </p>
      <section aria-label="Blocked people">
        <h3 className="mb-2 flex items-center gap-2 px-1 text-label font-semibold text-text">
          <Ban className="size-4 text-text-muted" aria-hidden /> Blocked people
        </h3>
        <Blocked />
      </section>
    </div>
  );
}

const GONE = [
  'Your SampConnect profile, photo and cover',
  'Your connections and requests',
  'Your posts, reactions, game scores and badges here',
  'Your place in search and suggestions, at once',
];
const STAYS = [
  'Your dashboard account, surveys, points and rewards',
  'Messages you sent, for the people who got them, from “Deleted user”',
  'Conversations with the Support Team, complaints and your agreement to the terms, as records',
];

/** Deactivate and delete, side by side but never one for the other. */
function AccountSettings() {
  const connect = useConnect()!;
  const { toast } = useToast();
  const [ask, setAsk] = React.useState<'leave' | 'delete' | null>(null);
  const [word, setWord] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const fail = (e: unknown) =>
    toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
  if (ask === 'delete')
    return (
      <div className={cn(box, 'border-danger/40')} data-testid="delete-account">
        <h3 className="text-body font-semibold text-text">Delete your SampConnect account?</h3>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {(
            [
              ['Deleted for good', GONE],
              ['Stays as it is', STAYS],
            ] as const
          ).map(([title, list]) => (
            <section key={title} aria-label={title} className="rounded-xl bg-surface-raised p-4">
              <h4 className="text-label font-semibold text-text">{title}</h4>
              <ul className="mt-2 list-disc space-y-1.5 ps-4 text-label font-normal text-text-muted">
                {list.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <form
          className="mt-5"
          onSubmit={(e) => {
            e.preventDefault();
            setBusy(true);
            void connect.deleteAccount(word).catch((err: unknown) => {
              setBusy(false);
              fail(err);
            });
          }}
        >
          <label className="flex flex-col gap-1.5 text-label font-normal text-text">
            This cannot be undone. Type {DELETE_CONFIRM_WORD} to confirm.
            <Input
              value={word}
              onChange={(e) => setWord(e.target.value)}
              autoComplete="off"
              autoCapitalize="characters"
              data-testid="delete-word"
              className="max-w-xs"
            />
          </label>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              type="submit"
              variant="danger"
              data-testid="delete-confirm"
              disabled={busy || word.trim().toUpperCase() !== DELETE_CONFIRM_WORD}
            >
              <Trash2 /> {busy ? 'Deleting…' : 'Delete for good'}
            </Button>
            <Button
              variant="ghost"
              type="button"
              disabled={busy}
              onClick={() => {
                setAsk(null);
                setWord('');
              }}
            >
              Keep my account
            </Button>
          </div>
        </form>
      </div>
    );
  return (
    <div className="flex flex-col gap-4">
      <p className="px-1 text-label font-normal text-text-muted">
        Both are only about SampConnect. Your dashboard account, surveys and rewards do not change.
      </p>
      <section className={box} aria-label="Deactivate">
        <h3 className="text-label font-semibold text-text">Deactivate for now</h3>
        <p className="mt-1 text-label font-normal text-text-muted">
          Nobody can find you or write to you. Your profile, connections and chats are kept and are
          back when you return.
        </p>
        <Button variant="secondary" className="mt-3" onClick={() => setAsk('leave')}>
          <EyeOff /> Deactivate
        </Button>
      </section>
      <section className={cn(box, 'border-danger/30')} aria-label="Delete">
        <h3 className="text-label font-semibold text-text">Delete for good</h3>
        <p className="mt-1 text-label font-normal text-text-muted">
          Removes your SampConnect profile, connections and activity. You see exactly what happens
          before anything is deleted.
        </p>
        <Button variant="danger" className="mt-3" onClick={() => setAsk('delete')}>
          <Trash2 /> Delete my SampConnect account
        </Button>
      </section>
      <ConfirmDialog
        open={ask === 'leave'}
        title="Deactivate SampConnect?"
        description="You disappear from the Network at once. Open SampConnect from your dashboard to come back."
        confirm="Deactivate"
        cancel="Stay"
        onConfirm={() => connect.leave().catch((e: unknown) => void fail(e))}
        onClose={() => setAsk(null)}
      />
    </div>
  );
}
