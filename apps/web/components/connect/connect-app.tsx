'use client';
import { DEFAULT_APPEARANCE } from '@sampledge/contracts';
import * as React from 'react';
import { Headset, LogOut, Settings, ShieldCheck, Users } from 'lucide-react';
import {
  Button,
  MODE_STORAGE_KEY,
  StateView,
  THEME_STORAGE_KEY,
  useTheme,
  useToast,
} from '@sampledge/ui';
import { AnimatedLogo, BrandLoader } from '@/components/brand';
import { useAuth } from '@/lib/auth';
import {
  accountDeleted,
  ConnectContext,
  tellDashboard,
  useConnect,
  useMyConnect,
} from '@/lib/connect';
import { usePanelNewsFeed } from '@/lib/panel-news';
import { Account } from '../workspace/account';
import { useSupportChats } from './support';
import { SamePerson } from './same-person';
import { TermsGate } from './terms';
import dynamic from 'next/dynamic';

const loading = () => <BrandLoader label="Opening…" />;
const ConnectSettings = dynamic(() => import('./settings').then((m) => m.ConnectSettings), {
  loading,
});
const SoloRunner = dynamic(() => import('../games/play').then((m) => m.SoloRunner), { loading });
const SupportScreen = dynamic(() => import('./support').then((m) => m.SupportScreen), { loading });
const TeenConnect = dynamic(() => import('./teen').then((m) => m.TeenConnect), { loading });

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
