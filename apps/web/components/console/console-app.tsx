'use client';
import * as React from 'react';
import { motion } from 'motion/react';
import { LogOut } from 'lucide-react';
import { CONSOLE_TENANT_SLUG, type PlatformMe } from '@sampledge/contracts';
import { Button, StateView } from '@sampledge/ui';
import { BrandLoader, AnimatedLogo } from '@/components/brand';
import { PlatformConsole } from '@/components/platform/console';
import { errorText, usePlatformApi, usePlatformChange } from '@/components/platform/api';
import { ApiFailure } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { EngineProvider, useEngine } from '@/lib/engine';
import { ConsoleSignIn } from './sign-in';
import { consoleSessionEnded } from './remember';

/** /console: SampConnect Console accounts only, with their own sign-in and session. */
export function ConsoleApp() {
  const auth = useAuth();
  const checked = React.useRef(false);
  const notConsole = !!auth.session && auth.session.tenant.slug !== CONSOLE_TENANT_SLUG;
  React.useEffect(() => {
    if (auth.status !== 'signed-in' || checked.current) return;
    checked.current = true;
    // "Remember me" was off and the browser has been closed since, or a non-console session.
    if (consoleSessionEnded() || notConsole) void auth.logout();
  }, [auth, notConsole]);

  if (auth.status === 'loading') return <BrandLoader label="Opening the console…" />;
  if (auth.status === 'signed-out' || notConsole || auth.expired)
    return (
      <ConsoleSignIn
        notice={auth.expired ? 'Your console session ended. Please sign in again.' : null}
      />
    );
  return (
    <EngineProvider fallback={<BrandLoader label="Opening the console…" />}>
      <ConsoleGate />
    </EngineProvider>
  );
}

function ConsoleGate() {
  const auth = useAuth();
  const { state, signOut } = useEngine();
  const api = usePlatformApi();
  const [me, setMe] = React.useState<PlatformMe | null | 'denied'>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(() => {
    api
      .me()
      .then((m) => (setMe(m), setError(null)))
      .catch((e: unknown) => {
        if (e instanceof ApiFailure && e.status === 403) setMe('denied');
        else setError(errorText(e));
      });
  }, [api]);
  React.useEffect(load, [load]);
  usePlatformChange(['me', 'admins'], load);

  const user = auth.session!.user;
  const account = {
    name: user.displayName,
    email: user.email,
    avatarUrl: user.avatarUrl ?? null,
    onSignOut: () => void signOut(),
  };

  if (me === null)
    return error ? (
      <main className="grid min-h-dvh place-items-center p-6">
        <StateView
          state="error"
          description={error}
          action={
            <Button variant="secondary" onClick={load}>
              Try again
            </Button>
          }
        />
      </main>
    ) : (
      <BrandLoader label="Opening the console…" />
    );
  if (me === 'denied')
    return (
      <CenterCard>
        <h1 className="font-display text-h2 text-text">No console access</h1>
        <p className="mt-2 text-label font-normal text-text-muted">
          This account doesn’t have a console role any more. Ask a Console Admin to add you again.
        </p>
        <Button className="mt-6" variant="secondary" onClick={account.onSignOut}>
          <LogOut /> Sign out
        </Button>
      </CenterCard>
    );
  return <PlatformConsole me={me} online={state.online} account={account} />;
}

function CenterCard({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative isolate grid min-h-dvh place-items-center overflow-hidden p-5">
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden" aria-hidden>
        <div className="absolute inset-0 bg-[#060b18]" />
        <div className="sc-console-aurora opacity-70" />
      </div>
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="sc-console-glass w-full max-w-xl rounded-[28px] p-7 sm:p-9"
      >
        <AnimatedLogo mode="intro" className="mb-5 size-16" />
        {children}
      </motion.div>
    </main>
  );
}
