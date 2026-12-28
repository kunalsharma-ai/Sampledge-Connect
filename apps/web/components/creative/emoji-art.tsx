'use client';
import * as React from 'react';
import {
  emojiArtPath,
  emojiArtWords,
  type EmojiArtMessage,
  type EmojiArtStyle,
  type EmojiEffect,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';

/** Whether this person wants less movement (their Appearance choice wins over the system). */
export function prefersStill(): boolean {
  if (typeof window === 'undefined') return false;
  const chosen = document.documentElement.dataset.motion;
  if (chosen === 'full') return false;
  if (chosen === 'reduced') return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * One emoji as its 3D or animated picture. If the picture can't load (offline, or a very new
 * emoji) the plain emoji shows instead, so nothing is ever blank. With reduced motion an
 * animated emoji shows its still 3D picture.
 */
export function EmojiArt({
  emoji,
  style,
  size,
  className,
}: {
  emoji: string;
  style: EmojiArtStyle;
  size: number;
  className?: string;
}) {
  const [failed, setFailed] = React.useState(false);
  const [still, setStill] = React.useState(false);
  React.useEffect(() => setStill(prefersStill()), []);
  React.useEffect(() => setFailed(false), [emoji, style]);
  if (failed)
    return (
      <span
        aria-hidden
        className={cn('inline-flex items-center justify-center leading-none', className)}
        style={{ width: size, height: size, fontSize: size * 0.8 }}
      >
        {emoji}
      </span>
    );
  return (
    <img
      src={emojiArtPath(emoji, still ? '3d' : style)}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => setFailed(true)}
      className={cn('select-none object-contain', className)}
      style={{ width: size, height: size }}
    />
  );
}

/** Flags have no pictures in Windows' own emoji font, so there they use the 3D picture. */
const FLAG = /^(?:\p{Regional_Indicator}{2}|\u{1F3F4}\u{E0067})/u;
const drawsFlags = () => typeof navigator === 'undefined' || !/Windows/i.test(navigator.userAgent);
export function PlainEmoji({ emoji, size }: { emoji: string; size: number }) {
  if (FLAG.test(emoji) && !drawsFlags()) return <EmojiArt emoji={emoji} style="3d" size={size} />;
  return (
    <span aria-hidden className="leading-none" style={{ fontSize: size }}>
      {emoji}
    </span>
  );
}

const sizeFor = (count: number) => (count === 1 ? 128 : count <= 3 ? 84 : count <= 6 ? 60 : 46);

/** Tapping an emoji in the chat makes a few copies fly up and fade. */
export function burst(from: HTMLElement) {
  const img = from.querySelector('img');
  if (!img || prefersStill()) return;
  const box = img.getBoundingClientRect();
  for (let i = 0; i < 9; i++) {
    const copy = img.cloneNode() as HTMLImageElement;
    const s = box.width * (0.28 + Math.random() * 0.25);
    copy.className = '';
    copy.setAttribute('aria-hidden', 'true');
    Object.assign(copy.style, {
      position: 'fixed',
      zIndex: '80',
      pointerEvents: 'none',
      width: `${s}px`,
      height: `${s}px`,
      left: `${box.left + box.width / 2 - s / 2}px`,
      top: `${box.top + box.height / 2 - s / 2}px`,
    });
    document.body.append(copy);
    const x = (Math.random() - 0.5) * box.width * 3;
    const y = -box.height * (0.9 + Math.random() * 1.6);
    const turn = (Math.random() - 0.5) * 240;
    copy
      .animate(
        [
          { transform: 'translate(0,0) scale(.4)', opacity: 1 },
          { transform: `translate(${x * 0.8}px,${y}px) rotate(${turn}deg) scale(1)`, opacity: 1 },
          {
            transform: `translate(${x}px,${y * 0.55}px) rotate(${turn * 1.4}deg) scale(.7)`,
            opacity: 0,
          },
        ],
        { duration: 1100 + Math.random() * 500, easing: 'cubic-bezier(.2,.7,.3,1)' },
      )
      .finished.then(
        () => copy.remove(),
        () => copy.remove(),
      );
  }
}

/** A studio emoji message in the chat (and its preview while you make it). */
export function EmojiArtView({
  art,
  text,
  own,
  pending,
  className,
}: {
  art: EmojiArtMessage;
  text: string;
  own?: boolean;
  pending?: boolean;
  className?: string;
}) {
  const size = sizeFor(art.items.length);
  const words = emojiArtWords(text);
  return (
    <div
      data-testid="emoji-art"
      className={cn(
        'flex max-w-full flex-col gap-1.5',
        own ? 'items-end' : 'items-start',
        pending && 'opacity-80',
        className,
      )}
    >
      <div
        className={cn(
          'flex max-w-full flex-wrap gap-1.5',
          own && 'justify-end',
          art.effect !== 'none' && 'pt-3',
        )}
      >
        {art.items.map((x, i) => (
          <button
            key={i}
            type="button"
            aria-label={x.e}
            onClick={(e) => burst(e.currentTarget)}
            className="rounded-lg focus-visible:outline-2 focus-visible:outline-accent"
          >
            <span
              className={cn('sc-emo block', effectClass(art.effect))}
              style={{ animationDelay: `${i * -0.35}s` }}
            >
              <EmojiArt emoji={x.e} style={x.s} size={size} />
            </span>
          </button>
        ))}
      </div>
      {words ? (
        <div
          className={cn(
            'max-w-full whitespace-pre-wrap break-words rounded-xl px-3.5 py-2 text-message shadow-sm [overflow-wrap:anywhere]',
            own
              ? 'sc-bubble sc-bubble-own bg-bubble-own text-bubble-own-fg'
              : 'sc-bubble sc-bubble-other border border-border bg-bubble-other text-bubble-other-fg',
          )}
        >
          {words}
        </div>
      ) : null}
    </div>
  );
}
export const effectClass = (e: EmojiEffect) => (e === 'none' ? '' : `sc-emo-${e}`);
