'use client';
import * as React from 'react';
import { useTheme } from '@sampledge/ui';
import { LearningScreen } from './learning-screen';

type Phone = { postMessage(text: string): void };

/**
 * What the phone app shows inside its Learning Hub screen. The app passes its look and switches in
 * the address, and gets told when to open the Brain Arena or leave (the Back button).
 */
export function WorldPage() {
  const { appearance, setAppearance } = useTheme();
  const [at, setAt] = React.useState<{ phone?: Phone; globe: boolean; games: boolean } | null>(
    null,
  );
  React.useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const phone = (window as { ReactNativeWebView?: Phone }).ReactNativeWebView;
    // Only inside the app: opened in a browser, this page never changes anybody's theme.
    const mode = q.get('mode');
    if (phone && (mode === 'dark' || mode === 'light')) setAppearance({ ...appearance, mode });
    setAt({ phone, globe: q.get('globe') !== '0', games: q.get('games') === '1' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!at) return null;
  const tell = (type: string) => at.phone?.postMessage(type);
  return (
    <main className="flex h-dvh flex-col bg-bg">
      <LearningScreen
        globe={at.globe}
        onOpenBrain={at.phone && at.games ? () => tell('games') : undefined}
        onLeave={() => tell('leave')}
      />
    </main>
  );
}
