'use client';
import * as React from 'react';
import { Download } from 'lucide-react';
import type { OpenCard } from '@sampledge/contracts';
import { Button } from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { cardFile, type CardFormat } from '@/lib/card-export';
import { saveBlob } from '@/lib/knowledge-export';
import { PlayableCard } from './card';
import { HtmlFrame } from './html-card';
import { StickerArtView } from './sticker';

/** The card behind a link, for anyone: it opens, plays, and can be kept. */
export function OpenedCard({ code, first }: { code: string; first: OpenCard | null }) {
  const [card, setCard] = React.useState(first);
  const [state, setState] = React.useState<'loading' | 'gone' | 'offline' | 'ready'>(
    first ? 'ready' : 'loading',
  );
  const [busy, setBusy] = React.useState<CardFormat | null>(null);
  const [progress, setProgress] = React.useState(0);
  const [problem, setProblem] = React.useState('');
  React.useEffect(() => {
    // Counts the visit; also loads it when the web server couldn't.
    apiRequest<OpenCard>('GET', `/v1/creative/open/${encodeURIComponent(code)}`).then(
      (r) => {
        setCard((now) => now ?? r);
        setState('ready');
      },
      (e: { status?: number }) =>
        setState((s) => (e.status === 404 ? 'gone' : s === 'ready' ? s : 'offline')),
    );
  }, [code]);
  const save = async (f: CardFormat) => {
    setBusy(f);
    setProgress(0);
    setProblem('');
    try {
      const file = await cardFile(card!.creative, f, { onProgress: setProgress });
      saveBlob(file.blob, file.name);
    } catch (e) {
      setProblem((e as Error).message);
    }
    setBusy(null);
  };
  if (state !== 'ready' || !card)
    return (
      <div
        role="status"
        className="w-full max-w-md rounded-3xl border border-border bg-surface p-8 text-center"
      >
        <div className="text-6xl">💌</div>
        <h1 className="mt-2 text-heading font-bold">
          {state === 'gone'
            ? 'This card is closed'
            : state === 'offline'
              ? 'The card didn’t load'
              : 'Opening your card…'}
        </h1>
        {state === 'gone' ? (
          <p className="text-text-muted">The person who sent it may have turned the link off.</p>
        ) : state === 'offline' ? (
          <p className="text-text-muted">Check your connection and open the link again.</p>
        ) : null}
      </div>
    );
  const c = card.creative;
  return (
    <>
      <div
        className="w-[min(420px,100%,calc((100dvh-13rem)*0.75))] min-w-64"
        data-testid="opened-card"
      >
        {c.kind === 'card' ? (
          <PlayableCard card={c.card} />
        ) : c.kind === 'html' ? (
          <HtmlFrame card={c.card} className="shadow-lg" />
        ) : c.kind === 'sticker' ? (
          <StickerArtView spec={c.spec} />
        ) : null}
      </div>
      {c.kind === 'card' || c.kind === 'html' ? (
        <div className="flex flex-wrap items-center justify-center gap-2">
          {(
            [
              ['png', 'Picture'],
              ['gif', 'GIF'],
              ['video', 'Video'],
            ] as const
          ).map(([f, name]) => (
            <Button
              key={f}
              size="sm"
              variant="secondary"
              disabled={!!busy}
              aria-label={`Save as ${name}`}
              onClick={() => void save(f)}
            >
              <Download /> {busy === f && f !== 'png' ? `${Math.round(progress * 100)}%` : name}
            </Button>
          ))}
        </div>
      ) : null}
      <p role="status" className="text-meta text-danger empty:hidden">
        {problem}
      </p>
    </>
  );
}
