'use client';
import * as React from 'react';
import { Maximize2, Pencil, RotateCcw, Share2 } from 'lucide-react';
import {
  HTML_CARD_WIDTH,
  htmlCardDocument,
  htmlCardHeight,
  type HtmlCard,
} from '@sampledge/contracts';
import { Dialog, DialogContent, cn } from '@sampledge/ui';
import { cardPicture } from '@/lib/cards';
import { useCardActions } from './card-actions';

/** Where the frame may load the studio's art, fonts and uploaded pictures from. */
export const htmlSite = () => ({
  site: window.location.origin,
  media: (p: string) => new URL(cardPicture(p), window.location.origin).href,
});

/**
 * An HTML card (docs/creative-studio.md → HTML cards) in a frame with an empty `sandbox`: no
 * scripts, no forms, no pop-ups, and an origin of its own, so it can't reach SampConnect. It is
 * laid out at one width and scaled, and drawn only while it is near the screen.
 */
export function HtmlFrame({
  card,
  still,
  wide,
  className,
}: {
  card: HtmlCard;
  still?: boolean;
  /** Lay it out for a computer's width instead of a phone's. */
  wide?: boolean;
  className?: string;
}) {
  const host = React.useRef<HTMLDivElement>(null);
  const [width, setWidth] = React.useState(0);
  const [seen, setSeen] = React.useState(false);
  React.useEffect(() => {
    const el = host.current!;
    const size = new ResizeObserver(() => setWidth(el.clientWidth));
    const io = new IntersectionObserver(([e]) => setSeen(e!.isIntersecting), {
      rootMargin: '300px',
    });
    size.observe(el);
    io.observe(el);
    return () => {
      size.disconnect();
      io.disconnect();
    };
  }, []);
  const page = React.useMemo(
    () => (seen ? htmlCardDocument(card, { ...htmlSite(), still }) : ''),
    [seen, card, still],
  );
  const w = wide ? 600 : HTML_CARD_WIDTH;
  const h = htmlCardHeight(card.shape);
  return (
    <div
      ref={host}
      style={{ aspectRatio: `${HTML_CARD_WIDTH} / ${h}` }}
      className={cn('w-full overflow-hidden rounded-xl bg-white', className)}
    >
      {seen && width ? (
        <iframe
          title={card.title}
          sandbox=""
          srcDoc={page}
          referrerPolicy="no-referrer"
          tabIndex={still ? -1 : undefined}
          style={{
            width: w,
            height: (h * w) / HTML_CARD_WIDTH,
            transform: `scale(${width / w})`,
            transformOrigin: '0 0',
            border: 0,
            pointerEvents: still ? 'none' : undefined,
          }}
        />
      ) : null}
    </div>
  );
}

/** An HTML card in a chat, with replay and full size. */
export function HtmlCardMessage({
  card,
  pending,
  className,
}: {
  card: HtmlCard;
  pending?: boolean;
  className?: string;
}) {
  const [big, setBig] = React.useState(false);
  const [turn, setTurn] = React.useState(0);
  const actions = useCardActions();
  const button =
    'flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2 text-meta font-semibold text-text-muted hover:bg-surface-raised hover:text-text';
  return (
    <div
      data-testid="html-card"
      className={cn('flex w-[min(300px,100%)] flex-col gap-1', pending && 'opacity-80', className)}
    >
      <HtmlFrame key={turn} card={card} className="shadow-md" />
      <div className="flex items-center gap-0.5">
        <button type="button" className={button} onClick={() => setTurn((t) => t + 1)}>
          <RotateCcw className="size-3.5" /> Play again
        </button>
        <span className="ml-auto" />
        {actions ? (
          <>
            <button
              type="button"
              className={button}
              aria-label="Use this card"
              title="Use this card"
              onClick={() => actions.edit({ kind: 'html', card })}
            >
              <Pencil className="size-3.5" />
            </button>
            <button
              type="button"
              className={button}
              aria-label="Send to others"
              title="Send to others, share or save"
              onClick={() => actions.share({ kind: 'html', card })}
            >
              <Share2 className="size-3.5" />
            </button>
          </>
        ) : null}
        <button
          type="button"
          className={button}
          aria-label="Open full size"
          title="Open full size"
          onClick={() => setBig(true)}
        >
          <Maximize2 className="size-3.5" />
        </button>
      </div>
      <Dialog open={big} onOpenChange={setBig}>
        <DialogContent title={card.title} className="w-[min(560px,calc(100vw-1.5rem))]">
          <div className="max-h-[calc(100dvh-9rem)] overflow-y-auto">
            {big ? <HtmlFrame card={card} /> : null}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
