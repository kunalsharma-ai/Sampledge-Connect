'use client';
import * as React from 'react';
import type { CreativeMessage } from '@sampledge/contracts';
import { CardMessage } from './card';
import { HtmlCardMessage } from './html-card';
import { EmojiArtView } from './emoji-art';
import { StickerArtView } from './sticker';

/** Anything sent from the Creative Studio, as it shows in a chat. */
export function CreativeView({
  creative,
  text,
  own,
  pending,
  className,
}: {
  creative: CreativeMessage;
  text: string;
  own: boolean;
  pending?: boolean;
  className?: string;
}) {
  if (creative.kind === 'card')
    return <CardMessage card={creative.card} pending={pending} className={className} />;
  if (creative.kind === 'html')
    return <HtmlCardMessage card={creative.card} pending={pending} className={className} />;
  return creative.kind === 'sticker' ? (
    <StickerArtView spec={creative.spec} pending={pending} className={className} />
  ) : (
    <EmojiArtView art={creative} text={text} own={own} pending={pending} className={className} />
  );
}
