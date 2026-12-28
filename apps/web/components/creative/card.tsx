'use client';
import * as React from 'react';
import { Maximize2, Music, Pencil, RotateCcw, Share2, VolumeX } from 'lucide-react';
import type { CardDesign } from '@sampledge/contracts';
import { Dialog, DialogContent, cn } from '@sampledge/ui';
import {
  cardPicture,
  loadCardFonts,
  useCardStudio,
  useTune,
  type CardStudioModule,
} from '@/lib/cards';
import { useCardActions, type CardActions } from './card-actions';

let sheet: CSSStyleSheet | null = null;
function sheetFor(lib: CardStudioModule): CSSStyleSheet {
  if (!sheet) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(
      `:host{display:block}:host([data-off]) *{animation-play-state:paused!important}${lib.CARD_CSS}`,
    );
  }
  return sheet;
}

/**
 * A studio card (docs/creative-studio.md → Cards), drawn in a shadow root so its styles and the
 * app's never meet. The markup comes from contracts, which escapes every word; it holds no
 * scripts and opens with a checkbox. Cards that are off screen are not drawn, or stand still.
 */
export const CardArt = React.forwardRef<
  HTMLDivElement,
  {
    card: CardDesign;
    mode?: 'live' | 'still' | 'edit';
    page?: number;
    className?: string;
    onOpened?: () => void;
    label?: string;
  }
>(function CardArt({ card, mode = 'live', page = 0, className, onOpened, label }, forwarded) {
  const host = React.useRef<HTMLDivElement>(null);
  const lib = useCardStudio();
  const [seen, setSeen] = React.useState(mode === 'edit');
  React.useImperativeHandle(forwarded, () => host.current!, []);
  const opened = React.useRef(onOpened);
  opened.current = onOpened;

  React.useEffect(() => {
    const el = host.current!;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e!.isIntersecting) setSeen(true);
        el.toggleAttribute('data-off', !e!.isIntersecting);
      },
      { rootMargin: '200px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  React.useLayoutEffect(() => {
    if (!lib || !seen) return;
    const root = host.current!.shadowRoot ?? host.current!.attachShadow({ mode: 'open' });
    root.adoptedStyleSheets = [sheetFor(lib)];
    root.innerHTML = lib.cardMarkup(card, { mode, page, media: cardPicture });
    void loadCardFonts(lib, card);
    root.getElementById('open')?.addEventListener('change', () => opened.current?.());
  }, [lib, seen, card, mode, page]);

  return (
    <div
      ref={host}
      role={mode === 'live' ? 'group' : 'img'}
      aria-label={label ?? `Greeting card: ${card.title}`}
      className={cn('aspect-[3/4] w-full overflow-hidden rounded-xl bg-surface-raised', className)}
    />
  );
});

/** The card with its music, replay and full-size buttons. */
export function PlayableCard({
  card,
  className,
  onExpand,
  actions,
}: {
  card: CardDesign;
  className?: string;
  onExpand?: () => void;
  /** Use and share buttons, in chats. */
  actions?: CardActions | null;
}) {
  const [turn, setTurn] = React.useState(0);
  const key = React.useId();
  const music = useTune(key, card.tune);
  const button =
    'flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2 text-meta font-semibold text-text-muted hover:bg-surface-raised hover:text-text';
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <CardArt key={turn} card={card} onOpened={music.opened} className="shadow-md" />
      <div className="flex items-center gap-0.5">
        <button type="button" className={button} onClick={() => setTurn((t) => t + 1)}>
          <RotateCcw className="size-3.5" /> Play again
        </button>
        {card.tune !== 'none' ? (
          <button
            type="button"
            className={button}
            aria-pressed={music.on}
            aria-label={music.on ? 'Stop the music' : 'Play the music'}
            onClick={music.toggle}
          >
            {music.on ? <VolumeX className="size-3.5" /> : <Music className="size-3.5" />}
            {music.on ? 'Stop' : 'Music'}
          </button>
        ) : null}
        <span className="ml-auto" />
        {actions ? (
          <>
            <button
              type="button"
              className={button}
              aria-label="Use this card"
              title="Use this card"
              onClick={() => actions.edit({ kind: 'card', card })}
            >
              <Pencil className="size-3.5" />
            </button>
            <button
              type="button"
              className={button}
              aria-label="Send to others"
              title="Send to others, share or save"
              onClick={() => actions.share({ kind: 'card', card })}
            >
              <Share2 className="size-3.5" />
            </button>
          </>
        ) : null}
        {onExpand ? (
          <button
            type="button"
            className={button}
            aria-label="Open full size"
            title="Open full size"
            onClick={onExpand}
          >
            <Maximize2 className="size-3.5" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** A card in a chat: it opens right there, or full size. */
export function CardMessage({
  card,
  pending,
  className,
}: {
  card: CardDesign;
  pending?: boolean;
  className?: string;
}) {
  const [big, setBig] = React.useState(false);
  const actions = useCardActions();
  return (
    <div
      data-testid="studio-card"
      className={cn('w-[min(300px,100%)]', pending && 'opacity-80', className)}
    >
      <PlayableCard card={card} actions={actions} onExpand={() => setBig(true)} />
      <Dialog open={big} onOpenChange={setBig}>
        <DialogContent
          title={card.title}
          className="w-[min(calc((100dvh-9rem)*0.75),560px,calc(100vw-1.5rem))]"
        >
          {big ? <PlayableCard card={card} /> : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
