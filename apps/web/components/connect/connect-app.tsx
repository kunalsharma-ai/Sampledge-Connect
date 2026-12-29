'use client';
import * as React from 'react';
import { ArrowLeft, Gamepad2, LogOut, Megaphone, ShieldCheck, Users } from 'lucide-react';
import { DEFAULT_APPEARANCE, HUB_GAMES, listedHubGames, type HubGame } from '@sampledge/contracts';
import { setProductName } from '@sampledge/i18n';
import {
  Button,
  MODE_STORAGE_KEY,
  StateView,
  THEME_STORAGE_KEY,
  cn,
  useTheme,
  useToast,
} from '@sampledge/ui';
import { BrandLoader } from '@/components/brand';
import { AccountScope, useAuth } from '@/lib/auth';
import { QuietEngineProvider } from '@/lib/engine';
import { ConnectContext, tellDashboard, useConnect, useMyConnect } from '@/lib/connect';
import { GameArt } from '../games/game-art';
import { SoloRunner } from '../games/play';
import { Account } from '../workspace/account';
import { ConnectMark } from './nav';
import { PublishScreen } from './screens';

/**
 * SAM Connect inside a member's dashboard (docs/panel-network.md → The screen): who may see what
 * comes from the server, so a person who has not joined, a teen and a closed account never get the
 * full app.
 */
export function ConnectApp() {
  const auth = useAuth();
  // Before anything below is drawn.
  React.useState(() => setProductName('SAM Connect'));
  const { setAppearance } = useTheme();
  React.useEffect(() => {
    // The page's own title is written again after the first draw, so ours is kept, not set once.
    const name = () => {
      if (document.title !== 'SAM Connect') document.title = 'SAM Connect';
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
  if (auth.status === 'loading') return <BrandLoader label="Opening Connect…" />;
  if (auth.status !== 'signed-in' || auth.expired) return <Closed reason="expired" />;
  return <SignedIn />;
}

function SignedIn() {
  const { value, error, reload } = useMyConnect();
  if (error === 'expired' || error === 'closed') return <Closed reason={error} />;
  if (!value)
    return error ? (
      <Page>
        <StateView
          state="offline"
          title="Connect can’t be reached"
          description="Check your internet connection, then try again."
          action={<Button onClick={reload}>Try again</Button>}
        />
      </Page>
    ) : (
      <BrandLoader label="Opening Connect…" />
    );
  return (
    <ConnectContext value={value}>
      {value.state === 'listed' ? (
        <Account slot="current" />
      ) : value.state === 'waiting' || value.state === 'left' ? (
        <Join left={value.state === 'left'} />
      ) : value.state === 'teen' ? (
        <TeenConnect />
      ) : (
        <Closed reason="closed" />
      )}
    </ConnectContext>
  );
}

const Page = ({ children }: { children: React.ReactNode }) => (
  <main className="flex min-h-dvh items-center justify-center p-4 sm:p-6">{children}</main>
);

function Closed({ reason }: { reason: 'expired' | 'closed' }) {
  // The dashboard around this frame asks for a fresh way in by itself.
  const [told, setTold] = React.useState(false);
  React.useEffect(() => {
    if (reason === 'expired') setTold(tellDashboard({ type: 'connect:expired' }));
  }, [reason]);
  return (
    <Page>
      <div role="alert" className="flex max-w-sm flex-col items-center gap-3 text-center">
        <ConnectMark className="size-16" />
        <h1 className="font-display text-h2 text-text">
          {reason === 'expired' ? 'Open Connect again' : 'Connect is closed for now'}
        </h1>
        <p className="text-label font-normal text-text-muted">
          {reason === 'closed'
            ? 'It is not open for your account at the moment. Your dashboard works as always.'
            : told
              ? 'One moment, your dashboard is opening it again.'
              : 'For your safety, Connect opens from your dashboard. Go back there and choose Connect.'}
        </p>
      </div>
    </Page>
  );
}

function Join({ left }: { left: boolean }) {
  const connect = useConnect()!;
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const facts = [
    [Users, 'Everyone on SampConnect can find your name and your Connect ID, and ask to connect.'],
    [
      ShieldCheck,
      'Nobody sees your e-mail, phone number, health details, surveys, points or which site you use.',
    ],
    [LogOut, 'You can leave at any time in Settings. You then disappear from the Network at once.'],
  ] as const;
  return (
    <Page>
      <section
        data-testid="connect-join"
        className="w-full max-w-lg rounded-3xl border border-border bg-surface p-6 shadow-lg sm:p-8"
      >
        <ConnectMark className="size-14" />
        <h1 className="mt-4 font-display text-h1 text-text">
          {left ? 'Come back to SAM Connect?' : 'Join SAM Connect'}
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
          {busy ? 'One moment…' : left ? 'Join again' : 'Join Connect'}
        </Button>
        <p className="mt-3 text-center text-meta text-text-subtle">
          Not now? Just go back to your dashboard. Nothing changes there.
        </p>
      </section>
    </Page>
  );
}

const TEEN_GAMES = listedHubGames(HUB_GAMES).filter(
  (g) => g.modes.includes('solo') || g.modes.includes('computer'),
);

/** Teens: games against the computer and official updates. No people, no chat, no search. */
function TeenConnect() {
  const connect = useConnect()!;
  const [tab, setTab] = React.useState<'games' | 'publish' | null>(null);
  const [game, setGame] = React.useState<HubGame | null>(null);
  const tabs = [
    { id: 'games' as const, label: 'Games', icon: Gamepad2 },
    { id: 'publish' as const, label: 'Publish', icon: Megaphone },
  ].filter((t) => connect.has(t.id));
  const open = tabs.find((t) => t.id === tab)?.id ?? tabs[0]?.id ?? null;
  return (
    <AccountScope slot="current">
      <QuietEngineProvider>
        <div className="flex h-dvh flex-col" data-testid="connect-teen">
          <header className="flex min-h-16 flex-wrap items-center gap-3 border-b border-border bg-surface px-3 py-2 sm:px-6">
            <ConnectMark className="size-10" />
            <div className="min-w-0 flex-1">
              <p className="font-display text-[15px] font-extrabold tracking-wide text-text">
                SAM CONNECT
              </p>
              <p className="text-[11.5px] text-text-muted">Your digital engagement space</p>
            </div>
            <nav aria-label="Sections" className="flex gap-1">
              {tabs.map((t) => (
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
                </button>
              ))}
            </nav>
          </header>
          <div className="flex min-h-0 flex-1">
            {!open ? (
              <StateView
                className="flex-1"
                state="empty"
                title="Nothing is open right now"
                description="Look again later."
              />
            ) : open === 'publish' ? (
              <PublishScreen />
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
