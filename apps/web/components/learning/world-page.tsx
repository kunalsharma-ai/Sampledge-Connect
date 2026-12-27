'use client';
import * as React from 'react';
import { useTheme } from '@sampledge/ui';
import { LearningScreen } from './learning-screen';
import type { LearnCall } from './me';

type Phone = { postMessage(text: string): void };

/**
 * Asks the app to make a request as the signed-in person. The page never sees a token: the app only
 * takes `/v1/learning/` addresses, and answers with the event `learn:answer`.
 */
function phoneCall(phone: Phone): LearnCall {
  let last = 0;
  return <T,>(method: string, path: string, body?: unknown) =>
    new Promise<T>((ok, no) => {
      const id = ++last;
      const done = (e: Event) => {
        const a = (e as CustomEvent<{ id: number; ok: boolean; data: unknown }>).detail;
        if (a.id !== id) return;
        stop();
        if (a.ok) ok(a.data as T);
        else no(new Error(String(a.data)));
      };
      const late = setTimeout(() => {
        stop();
        no(new Error('No answer. Check your connection and try again.'));
      }, 30_000);
      const stop = () => {
        clearTimeout(late);
        window.removeEventListener('learn:answer', done);
      };
      window.addEventListener('learn:answer', done);
      phone.postMessage(JSON.stringify({ id, method, path, body }));
    });
}

/**
 * What the phone app shows inside its Learning Hub screen. The app passes its look and switches in
 * the address, and gets told when to open the Brain Arena or leave (the Back button).
 */
export function WorldPage() {
  const { appearance, setAppearance } = useTheme();
  const [at, setAt] = React.useState<{
    phone?: Phone;
    call: LearnCall | null;
    globe: boolean;
    quiz: boolean;
    games: boolean;
  } | null>(null);
  React.useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const phone = (window as { ReactNativeWebView?: Phone }).ReactNativeWebView;
    // Only inside the app: opened in a browser, this page never changes anybody's theme.
    const mode = q.get('mode');
    if (phone && (mode === 'dark' || mode === 'light')) setAppearance({ ...appearance, mode });
    setAt({
      phone,
      // An older app can't ask for the page; then the hub works without the personal part.
      call: phone && q.get('me') === '1' ? phoneCall(phone) : null,
      globe: q.get('globe') !== '0',
      quiz: q.get('quiz') !== '0',
      games: q.get('games') === '1',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!at) return null;
  const tell = (type: string) => at.phone?.postMessage(type);
  return (
    <main className="flex h-dvh flex-col bg-bg">
      <LearningScreen
        call={at.call}
        globe={at.globe}
        quiz={at.quiz}
        onOpenBrain={at.phone && at.games ? () => tell('games') : undefined}
        onLeave={() => tell('leave')}
      />
    </main>
  );
}
