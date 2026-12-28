'use client';
import * as React from 'react';
import { cardTunePath, type CardDesign, type CardTune } from '@sampledge/contracts';
import type * as Studio from '@sampledge/contracts/card-studio';
import { toApiUrl } from './config';

export type CardStudioModule = typeof Studio;
let loaded: CardStudioModule | null = null;

/** Draws cards and holds the greeting library; fetched when the first card is on screen. */
export function useCardStudio(on = true): CardStudioModule | null {
  const [lib, setLib] = React.useState(loaded);
  React.useEffect(() => {
    if (!on || lib) return;
    let here = true;
    import('@sampledge/contracts/card-studio').then(
      (m) => {
        loaded = m;
        if (here) setLib(m);
      },
      () => undefined,
    );
    return () => {
      here = false;
    };
  }, [on, lib]);
  return lib;
}

/** A picture that is still on this device, or one the studio stored. */
export const cardPicture = (path: string): string =>
  path.startsWith('blob:') ? path : toApiUrl(path);

/** Loads the fonts a card uses, one small file each, from this SampConnect. */
export async function loadCardFonts(lib: CardStudioModule, card: CardDesign): Promise<void> {
  const { loadFontFile } = await import('@sampledge/text-studio');
  await Promise.all(lib.cardFonts(card).map((f) => loadFontFile(f.id, f.weight, f.italic)));
}

// ─── music ──────────────────────────────────────────────────────────────────────────────────

/** One player for the page: a new card stops the one before. */
let player: HTMLAudioElement | null = null;
let playing: string | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());
const MUTED = 'sampconnect.cards.muted';
export const cardsMuted = (): boolean => {
  try {
    return localStorage.getItem(MUTED) === '1';
  } catch {
    return false;
  }
};

export function stopTune(key?: string): void {
  if (key && playing !== key) return;
  player?.pause();
  playing = null;
  tell();
}
export function playTune(key: string, tune: CardTune): void {
  if (tune === 'none') return;
  player?.pause();
  player = new Audio(cardTunePath(tune));
  player.volume = 0.7;
  player.onended = () => stopTune(key);
  playing = key;
  tell();
  player.play().catch(() => stopTune(key));
}
/** Whether this card's tune is playing, and the switch for it (remembered on this device). */
export function useTune(key: string, tune: CardTune) {
  const on = React.useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => playing === key,
    () => false,
  );
  React.useEffect(() => () => stopTune(key), [key]);
  return {
    on,
    toggle: () => {
      try {
        localStorage.setItem(MUTED, on ? '1' : '0');
      } catch {
        /* private browsing: just this once */
      }
      if (on) stopTune(key);
      else playTune(key, tune);
    },
    /** When the card opens; stays quiet for people who switched the music off. */
    opened: () => {
      if (!cardsMuted()) playTune(key, tune);
    },
  };
}
