'use client';
import * as React from 'react';
import {
  stickerArtText,
  stickerBackSvg,
  stickerCaptionSvg,
  stickerLayout,
  type StickerSpec,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { EmojiArt, burst, effectClass } from './emoji-art';

const place = (x: number, y: number, size: number): React.CSSProperties => ({
  position: 'absolute',
  left: `${x / 2}%`,
  top: `${y / 2}%`,
  width: `${size / 2}%`,
  height: `${size / 2}%`,
});

/**
 * A studio sticker (docs/creative-studio.md): the shape behind, the moving 3D art, small emoji
 * around it, and the words on top. The two drawings come from contracts, which escapes the
 * words, so nothing a person types can become markup.
 */
export function StickerArt({
  spec,
  size,
  moving = true,
  className,
}: {
  spec: StickerSpec;
  size: number;
  moving?: boolean;
  className?: string;
}) {
  const layout = stickerLayout(spec);
  const back = React.useMemo(() => stickerBackSvg(spec), [spec]);
  const words = React.useMemo(() => stickerCaptionSvg(spec), [spec]);
  const { art } = spec;
  return (
    <span
      role="img"
      aria-label={`Sticker: ${stickerArtText(spec)}`}
      className={cn('relative block shrink-0 select-none', className)}
      style={{ width: size, height: size }}
    >
      {back ? (
        <span className="absolute inset-0" dangerouslySetInnerHTML={{ __html: back }} />
      ) : null}
      <span
        className={cn('sc-emo block', moving && effectClass(spec.motion))}
        style={place(layout.art.x, layout.art.y, layout.art.size)}
      >
        {'e' in art ? (
          <EmojiArt emoji={art.e} style={art.s} size={(size * layout.art.size) / 200} />
        ) : (
          <img
            src={art.img.startsWith('blob:') ? art.img : toApiUrl(art.img)}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
            className={cn(
              'h-full w-full',
              art.shape === 'free'
                ? 'object-contain drop-shadow-md'
                : 'border-[3px] border-white object-cover shadow-md',
              art.shape === 'rounded' && 'rounded-[18%]',
              art.shape === 'circle' && 'rounded-full',
            )}
          />
        )}
      </span>
      {spec.around.map((a, i) => {
        const at = layout.around[i]!;
        const s = layout.aroundSize;
        return (
          <span
            key={i}
            className={cn('sc-emo block', moving && 'sc-emo-float')}
            style={{ ...place(at.x - s / 2, at.y - s / 2, s), animationDelay: `${i * -0.9}s` }}
          >
            <EmojiArt emoji={a.e} style={a.s} size={(size * s) / 200} />
          </span>
        );
      })}
      {words ? (
        <span className="absolute inset-0" dangerouslySetInnerHTML={{ __html: words }} />
      ) : null}
    </span>
  );
}

/** A sticker message in the chat; tapping it throws a few copies up. */
export function StickerArtView({
  spec,
  pending,
  className,
}: {
  spec: StickerSpec;
  pending?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      data-testid="studio-sticker"
      onClick={(e) => burst(e.currentTarget)}
      className={cn(
        'mt-1.5 block rounded-lg focus-visible:outline-2 focus-visible:outline-accent',
        pending && 'opacity-80',
        className,
      )}
    >
      <StickerArt spec={spec} size={168} />
    </button>
  );
}
