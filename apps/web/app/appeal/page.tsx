'use client';
import * as React from 'react';
import { SuspensionScreen } from '@/components/safety/suspension-screen';
import { useAuth } from '@/lib/auth';
import { setSafetyLock, useSafetyLock } from '@/lib/safety-lock';

/** From the suspension email (docs/safety.md): `#t=` is the key, never sent to a server log. */
export default function AppealPage() {
  const auth = useAuth();
  const lock = useSafetyLock();
  const [token, setToken] = React.useState<string | null>(null);
  React.useEffect(() => {
    const t = new URLSearchParams(window.location.hash.slice(1)).get('t');
    if (t) {
      setToken(t);
      window.history.replaceState(null, '', window.location.pathname);
    } else if (lock) setToken((x) => x ?? lock.token);
    else if (!token) window.location.replace('/login');
    // Only when the page opens: later changes of the lock come from this page itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return token ? (
    <SuspensionScreen
      token={token}
      onSignIn={() => {
        setSafetyLock(null);
        void auth.logout().then(() => window.location.assign('/login'));
      }}
    />
  ) : null;
}
