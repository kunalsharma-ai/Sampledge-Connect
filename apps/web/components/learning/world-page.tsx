'use client';
import * as React from 'react';
import { LEARN_HUBS, LEARN_HUB_IDS, type LearnHubId } from '@sampledge/contracts';
import { useTheme } from '@sampledge/ui';
import { Scene } from './cover';
import { LearningScreen, type LibraryId } from './learning-screen';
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
 * What the phone app shows for My Library. The app passes its look and switches in
 * the address, and gets told when to open the Brain Arena or leave (the Back button).
 */
export function WorldPage() {
  const { appearance, setAppearance } = useTheme();
  const [at, setAt] = React.useState<{
    phone?: Phone;
    /** An app from before the two hubs doesn't say which: then the page asks. */
    hub: LibraryId | null;
    /** Where My Notes was opened from; Back leads there. */
    from?: LibraryId;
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
      hub:
        ([...LEARN_HUB_IDS, 'notes', 'languages'] as const).find((h) => h === q.get('hub')) ?? null,
      // An older app can't ask for the page; then the hub works without the personal part.
      call: phone && q.get('me') === '1' ? phoneCall(phone) : null,
      globe: q.get('globe') !== '0',
      quiz: q.get('quiz') !== '0',
      games: q.get('games') === '1',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!at) return null;
  if (!at.hub) return <Chooser onPick={(hub) => setAt({ ...at, hub })} />;
  const tell = (type: string) => at.phone?.postMessage(type);
  return (
    <main className="flex h-dvh flex-col bg-bg">
      <LearningScreen
        key={at.hub}
        hub={at.hub}
        call={at.call}
        globe={at.globe}
        quiz={at.quiz}
        onOpenBrain={at.phone && at.games ? () => tell('games') : undefined}
        onNotes={() => setAt({ ...at, hub: 'notes', from: at.hub ?? undefined })}
        onLeave={() => (at.from ? setAt({ ...at, hub: at.from, from: undefined }) : tell('leave'))}
      />
    </main>
  );
}

function Chooser({ onPick }: { onPick: (h: LearnHubId) => void }) {
  const art = {
    knowledge: { hero: 'openbook', side: ['lamp'], scene: 'shelves', tone: 'cocoa' },
    discovery: { hero: 'globe', side: ['rocket'], scene: 'space', tone: 'royal' },
  } as const;
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-4 bg-bg p-4">
      <h1 className="text-h1 text-text">My Library</h1>
      {LEARN_HUB_IDS.map((h) => (
        <button key={h} type="button" onClick={() => onPick(h)} data-testid={`pick-${h}`} className="relative isolate flex h-52 flex-col justify-end overflow-hidden rounded-3xl p-5 text-left text-white outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Scene {...art[h]} place="end" eager className="!absolute inset-0 -z-20" />
          <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-tr from-black/90 via-black/40 to-transparent" />
          <span className="text-h2 text-white">{LEARN_HUBS[h].label}</span>
          <span className="text-label font-normal text-white/90">{LEARN_HUBS[h].text}</span>
        </button>
      ))}
    </main>
  ); // prettier-ignore
}
