'use client';
import * as React from 'react';
import { Gamepad2, Headset, LogOut, Settings, ShieldCheck, Users } from 'lucide-react';
import { DEFAULT_APPEARANCE, HUB_GAMES, listedHubGames, type HubGame } from '@sampledge/contracts';
import {
  Button,
  MODE_STORAGE_KEY,
  StateView,
  THEME_STORAGE_KEY,
  cn,
  useTheme,
  useToast,
} from '@sampledge/ui';
import { AnimatedLogo, BrandLoader } from '@/components/brand';
import { AccountScope, useAuth } from '@/lib/auth';
import { QuietEngineProvider } from '@/lib/engine';
import {
  accountDeleted,
  ConnectContext,
  tellDashboard,
  useConnect,
  useMyConnect,
} from '@/lib/connect';
import { usePanelNews, usePanelNewsFeed } from '@/lib/panel-news';
import { GameArt } from '../games/game-art';
import { SoloRunner } from '../games/play';
import { Account } from '../workspace/account';
import { FullScreenButton } from './full-screen';
import { ConnectBrand } from './nav';
import { PanelNewsRows, TeenPanelPopup } from './panel-news';
import { ConnectSettings } from './settings';
import { SupportScreen, useSupportChats } from './support';
import { SamePerson } from './same-person';
import { TermsGate } from './terms';

/**
 * SampConnect inside a member's dashboard (docs/panel-network.md → The screen): who may see what
 * comes from the server, so a person who has not joined, a teen (only where MADP switched teens on)
 * and a closed account never get the full app.
 */
export function ConnectApp() {
  const auth = useAuth();
  const { setAppearance } = useTheme();
  React.useEffect(() => {
    // The page's own title is written again after the first draw, so ours is kept, not set once.
    const name = () => {
      if (document.title !== 'SampConnect') document.title = 'SampConnect';
    };
    name();
    const seen = new MutationObserver(name);
    seen.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => seen.disconnect();
  }, []);
  React.useEffect(() => {
    try {
      // Light or dark as the device has it, until the person chooses (their account keeps that).
      if (!localStorage.getItem(THEME_STORAGE_KEY) && !localStorage.getItem(MODE_STORAGE_KEY))
        setAppearance({ ...DEFAULT_APPEARANCE, mode: 'system' });
    } catch {
      /* storage blocked: the standard look */
    }
  }, [setAppearance]);
  if (accountDeleted()) return <Closed reason="deleted" />;
  if (auth.status === 'loading') return <BrandLoader label="Opening SampConnect…" />;
  if (auth.status !== 'signed-in' || auth.expired) return <Closed reason="expired" />;
  return <SignedIn />;
}

function SignedIn() {
  usePanelNewsFeed();
  const { value, error, reload } = useMyConnect();
  // The full app says so itself, once it is drawn (workspace.tsx).
  const ready = !!error || (!!value && (value.state !== 'listed' || !value.terms.accepted));
  React.useEffect(() => {
    if (ready) tellDashboard({ type: 'connect:ready' });
  }, [ready]);
  if (error === 'expired' || error === 'closed' || error === 'deleted')
    return <Closed reason={error} />;
  if (!value)
    return error ? (
      <Page>
        <StateView
          state="offline"
          title="SampConnect can’t be reached"
          description="Check your internet connection, then try again."
          action={<Button onClick={reload}>Try again</Button>}
        />
      </Page>
    ) : (
      <BrandLoader label="Opening SampConnect…" />
    );
  return (
    <ConnectContext value={value}>
      {!['listed', 'waiting', 'left', 'teen'].includes(value.state) ? (
        <Closed reason="closed" />
      ) : !value.terms.accepted ? (
        <Terms />
      ) : value.state === 'listed' ? (
        <Account slot="current" />
      ) : value.state === 'waiting' || value.state === 'left' ? (
        <Join left={value.state === 'left'} />
      ) : (
        <TeenConnect />
      )}
    </ConnectContext>
  );
}

const Page = ({ children }: { children: React.ReactNode }) => (
  <main className="flex min-h-dvh items-center justify-center p-4 sm:p-6">{children}</main>
);

/** The terms come before everything, also before joining. A question first is always possible. */
function Terms() {
  const support = useSupportChats(true);
  const [asking, setAsking] = React.useState(false);
  const teen = useConnect()!.audience === 'teen';
  return asking ? (
    <div className="flex h-dvh">
      <SupportScreen
        chats={support.chats}
        reload={support.reload}
        onBack={() => setAsking(false)}
      />
    </div>
  ) : teen ? (
    <Page>
      <StateView
        state="permission-denied"
        title="Your parent or guardian needs to agree"
        description="They read the SampConnect Terms and say yes for you. Open SampConnect again from your dashboard to send them the e-mail."
        action={<Button onClick={() => setAsking(true)}>Ask the Support Team</Button>}
      />
    </Page>
  ) : (
    <TermsGate onSupport={() => setAsking(true)} support={support.unread} />
  );
}

function Closed({ reason }: { reason: 'expired' | 'closed' | 'deleted' }) {
  // The dashboard around this frame asks for a fresh way in by itself.
  const [told, setTold] = React.useState(false);
  React.useEffect(() => {
    if (reason === 'expired') setTold(tellDashboard({ type: 'connect:expired' }));
    if (reason === 'deleted') tellDashboard({ type: 'connect:unread', count: 0 });
  }, [reason]);
  return (
    <Page>
      <div role="alert" className="flex max-w-sm flex-col items-center gap-3 text-center">
        <AnimatedLogo mode="intro" className="size-20" />
        <h1 className="font-display text-h2 text-text">
          {reason === 'expired'
            ? 'Open SampConnect again'
            : reason === 'deleted'
              ? 'Your SampConnect account is deleted'
              : 'SampConnect is closed for now'}
        </h1>
        <p className="text-label font-normal text-text-muted">
          {reason === 'deleted'
            ? 'Nobody can find you or write to you any more. Your dashboard, surveys and rewards are as before.'
            : reason === 'closed'
              ? 'It is not open for your account at the moment. Your dashboard works as always.'
              : told
                ? 'One moment, your dashboard is opening it again.'
                : 'For your safety, SampConnect opens from your dashboard. Go back there and choose SampConnect.'}
        </p>
      </div>
    </Page>
  );
}

function Join({ left }: { left: boolean }) {
  const connect = useConnect()!;
  const { toast } = useToast();
  const support = useSupportChats(true);
  const [asking, setAsking] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const facts = [
    [
      Users,
      'Your name, photo and city come from your dashboard. Everyone on SampConnect can find you by name and ask to connect.',
    ],
    [
      ShieldCheck,
      'Nobody sees your e-mail, phone number, health details, surveys, points or which site you use.',
    ],
    [
      LogOut,
      'You can deactivate or delete your SampConnect account at any time in Settings. Your dashboard account does not change.',
    ],
  ] as const;
  if (asking)
    return (
      <div className="flex h-dvh">
        <SupportScreen
          chats={support.chats}
          reload={support.reload}
          onBack={() => setAsking(false)}
        />
      </div>
    );
  if (connect.samePerson)
    return (
      <Page>
        <SamePerson onSupport={support.chats.length ? () => setAsking(true) : undefined} />
      </Page>
    );
  return (
    <Page>
      <section
        data-testid="connect-join"
        className="w-full max-w-lg rounded-3xl border border-border bg-surface p-6 shadow-lg sm:p-8"
      >
        <AnimatedLogo mode="intro" className="size-20" />
        <h1 className="mt-4 font-display text-h1 text-text">
          {left ? 'Come back to SampConnect?' : 'Join SampConnect'}
        </h1>
        <p className="mt-1 text-body text-text-muted">
          Your digital engagement space: meet people, chat with your connections, play and learn. No
          new password: it opens from your dashboard.
        </p>
        <ul className="mt-5 flex flex-col gap-3">
          {facts.map(([Icon, text]) => (
            <li key={text} className="flex gap-3 text-label font-normal text-text">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <Icon className="size-[18px]" aria-hidden />
              </span>
              <span className="self-center">{text}</span>
            </li>
          ))}
        </ul>
        <Button
          className="mt-6 h-12 w-full"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await connect
              .join()
              .catch((e: Error) =>
                toast({ title: 'That didn’t work', description: e.message, tone: 'danger' }),
              );
            setBusy(false);
          }}
        >
          {busy ? 'One moment…' : left ? 'Join again' : 'Join SampConnect'}
        </Button>
        <p className="mt-3 text-center text-meta text-text-subtle">
          Not now? Just go back to your dashboard. Nothing changes there.
        </p>
        {support.chats.length ? (
          <Button variant="secondary" className="mt-4 w-full" onClick={() => setAsking(true)}>
            <Headset /> A question first? Ask the support team
            {support.unread ? (
              <span className="rounded-full bg-badge px-2 text-meta text-badge-fg">
                {support.unread} new
              </span>
            ) : null}
          </Button>
        ) : null}
      </section>
    </Page>
  );
}

const TEEN_GAMES = listedHubGames(HUB_GAMES).filter(
  (g) => g.modes.includes('solo') || g.modes.includes('computer'),
);

/** Teens: games against the computer and the support team. No other people. */
function TeenConnect() {
  const connect = useConnect()!;
  const me = useAuth().session!.user.userId;
  const panel = usePanelNews(me);
  const [tab, setTab] = React.useState<'games' | 'support' | 'settings' | null>(null);
  const [game, setGame] = React.useState<HubGame | null>(null);
  const tabs = [{ id: 'games' as const, label: 'Games', icon: Gamepad2 }].filter((t) =>
    connect.has(t.id),
  );
  const support = useSupportChats(true);
  const all = [
    ...tabs,
    { id: 'support' as const, label: 'Support', icon: Headset },
    { id: 'settings' as const, label: 'Settings', icon: Settings },
  ];
  const open = all.find((t) => t.id === tab)?.id ?? all[0]!.id;
  return (
    <AccountScope slot="current">
      <QuietEngineProvider>
        <div className="flex h-dvh flex-col" data-testid="connect-teen">
          <TeenPanelPopup
            support={open === 'support' ? null : support.unread}
            onSupport={() => setTab('support')}
          />
          <header className="flex min-h-16 flex-wrap items-center gap-3 border-b border-border bg-surface px-3 py-2 sm:px-6">
            <ConnectBrand className="flex-1" />
            <nav aria-label="Sections" className="flex max-w-full gap-1 overflow-x-auto">
              {all.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-current={open === t.id ? 'page' : undefined}
                  onClick={() => {
                    setGame(null);
                    setTab(t.id);
                  }}
                  className={cn(
                    'flex min-h-11 items-center gap-2 rounded-full px-4 text-label',
                    open === t.id
                      ? 'bg-accent text-accent-fg'
                      : 'text-text-muted hover:bg-surface-raised hover:text-text',
                  )}
                >
                  <t.icon className="size-4" aria-hidden /> {t.label}
                  {t.id === 'support' && support.unread ? (
                    <span className="rounded-full bg-badge px-1.5 text-[11px] text-badge-fg">
                      {support.unread}
                      <span className="sr-only"> new</span>
                    </span>
                  ) : null}
                </button>
              ))}
            </nav>
            <FullScreenButton />
          </header>
          <div className="flex min-h-0 flex-1">
            {open === 'support' ? (
              <SupportScreen chats={support.chats} reload={support.reload} />
            ) : open === 'settings' ? (
              <ConnectSettings onSupport={() => setTab('support')} />
            ) : game ? (
              <main className="min-w-0 flex-1 overflow-y-auto p-3 sm:p-6">
                <div className="mx-auto max-w-3xl">
                  <SoloRunner
                    game={game}
                    mode={game.modes.includes('solo') ? 'solo' : 'computer'}
                    difficulty="easy"
                    onExit={() => setGame(null)}
                  />
                </div>
              </main>
            ) : (
              <main className="min-w-0 flex-1 overflow-y-auto p-3 sm:p-6">
                {/* No bell on this side: what is new in the dashboard stands above the games. */}
                {panel.items.length ? (
                  <ul
                    aria-label="News of your panel"
                    className="mb-4 flex max-w-xl flex-col gap-1 rounded-2xl border border-border bg-surface p-1.5"
                  >
                    <PanelNewsRows userId={me} />
                  </ul>
                ) : null}
                <h1 className="mb-3 font-display text-h2 text-text">Games</h1>
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                  {TEEN_GAMES.map((g) => (
                    <li key={g.id}>
                      <button
                        type="button"
                        onClick={() => setGame(g)}
                        className="flex h-full w-full flex-col overflow-hidden rounded-3xl border border-border bg-surface text-start transition-shadow hover:shadow-md"
                      >
                        <span className="block aspect-[4/3]">
                          <GameArt game={g} />
                        </span>
                        <span className="block p-3">
                          <span className="block text-label font-semibold text-text">
                            {g.title}
                          </span>
                          <span className="line-clamp-2 text-meta text-text-muted">{g.blurb}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </main>
            )}
          </div>
        </div>
      </QuietEngineProvider>
    </AccountScope>
  );
}
