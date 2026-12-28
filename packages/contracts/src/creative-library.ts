import { z } from 'zod';
import type { GreetingOccasion } from './greetings.js';
import type { CardDesign } from './card.js';
import type { HtmlCard } from './html-card.js';
import type { StickerSpec } from './creative.js';

/**
 * What the Console adds to the studio's library while everything runs (docs/creative-studio.md →
 * Adding to the library): occasions, finished designs and stickers. They stand beside the ones
 * the apps bring along. This file only holds the current list, so the parts of the library that
 * load later (cards, HTML cards, stickers) can each take what is theirs.
 */
export const LIBRARY_KINDS = ['occasion', 'design', 'sticker'] as const;
export type LibraryKind = (typeof LIBRARY_KINDS)[number];
/** Entries of all kinds together; the list travels to every app. */
export const LIBRARY_MAX = 600;
export const LibraryIdSchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use small letters, numbers and dashes')
  .min(2)
  .max(40);

/** Colours, emoji and movement an occasion's cards are drawn with. */
export interface OccasionLook {
  /** Deep, bright and light colour. */
  a: string;
  b: string;
  c: string;
  /** Five emoji, the main one first. */
  art: string[];
  ambient: CardDesign['ambient'];
  /** What falls or rises, when the movement is one of those. */
  fall: string[];
  obj: 'cake' | 'gift' | 'heart' | 'star' | 'coin' | 'cube' | 'orbit' | 'lantern' | 'tree';
  tune: CardDesign['tune'];
}
export type LibraryOccasion = GreetingOccasion & { look: OccasionLook };
export interface LibraryDesign {
  id: string;
  name: string;
  occasionId: string;
  creative: { kind: 'card'; card: CardDesign } | { kind: 'html'; card: HtmlCard };
}
export interface LibrarySticker {
  id: string;
  name: string;
  /** One of the studio's packs, or a name for a new one. */
  pack: string;
  spec: StickerSpec;
}
/** GET /v1/creative/library: everything published. */
export interface CreativeLibrary {
  /** Changes with every change; '' is the library the app was built with. */
  version: string;
  occasions: LibraryOccasion[];
  designs: LibraryDesign[];
  stickers: LibrarySticker[];
}

let current: CreativeLibrary = { version: '', occasions: [], designs: [], stickers: [] };
const takers = new Set<(l: CreativeLibrary) => void>();

export const creativeLibrary = (): CreativeLibrary => current;
/** Puts a fetched list to use. Screens that show the library draw again on a new `version`. */
export function setCreativeLibrary(l: CreativeLibrary): void {
  if (l.version === current.version) return;
  current = l;
  for (const take of takers) take(l);
}
/** For a part of the library: takes what is there now and every later list, until it stops. */
export function onCreativeLibrary(take: (l: CreativeLibrary) => void): () => void {
  takers.add(take);
  take(current);
  return () => void takers.delete(take);
}
