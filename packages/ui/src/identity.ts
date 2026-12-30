/**
 * The colours of a member (docs/profiles.md → Without a photo). Everybody has a set of their own,
 * worked out from their id, so somebody without a photo looks the same wherever they are shown and
 * whenever they come back. Nothing is stored.
 */
export interface Identity {
  name: string;
  /** Carries white words. */
  deep: string;
  mid: string;
  /** Carries dark words; the accent on a dark page. */
  light: string;
}

/** Adding one moves people to other colours: append rather than reorder, and only for a reason. */
export const IDENTITIES: readonly Identity[] = [
  { name: 'Royal', deep: '#1c35c4', mid: '#2f74f5', light: '#8fd0ff' },
  { name: 'Lavender', deep: '#6a1fc9', mid: '#a04cf0', light: '#eeb8ff' },
  { name: 'Teal', deep: '#04666b', mid: '#0b8f92', light: '#8ff5e0' },
  { name: 'Coral', deep: '#b8273f', mid: '#e8554f', light: '#ffc6a8' },
  { name: 'Emerald', deep: '#0a6b43', mid: '#12935a', light: '#b6f7b4' },
  { name: 'Amber', deep: '#a34108', mid: '#d96c10', light: '#ffe08a' },
  { name: 'Indigo', deep: '#3a2bb0', mid: '#6d5cf6', light: '#c3c8ff' },
  { name: 'Burgundy', deep: '#8a1848', mid: '#cf3b78', light: '#ffc2dc' },
  { name: 'Ocean', deep: '#0a5a94', mid: '#1487c0', light: '#9cf0ff' },
  { name: 'Champagne', deep: '#80520a', mid: '#b37a10', light: '#fff0b8' },
  { name: 'Orchid', deep: '#961a82', mid: '#d43eb4', light: '#ffd0f0' },
  { name: 'Navy', deep: '#1f2a63', mid: '#4560b8', light: '#a8c4ff' },
  { name: 'Turquoise', deep: '#0b5f7d', mid: '#0e94a8', light: '#a6fbe6' },
  { name: 'Rose', deep: '#a81552', mid: '#ec4b7f', light: '#ffd3c4' },
  { name: 'Electric', deep: '#3322c0', mid: '#2f7bf0', light: '#9af0ff' },
  { name: 'Mint', deep: '#0b6355', mid: '#1b9774', light: '#d2ffb8' },
  { name: 'Sunset', deep: '#96245f', mid: '#e0593c', light: '#ffd98f' },
  { name: 'Violet', deep: '#4b1d9c', mid: '#c046c9', light: '#ffc9e0' },
  { name: 'Forest', deep: '#33590f', mid: '#5f8a14', light: '#eaff9e' },
  { name: 'Dusk', deep: '#352a78', mid: '#b9518c', light: '#ffc9a3' },
];

/** A number that looks like chance but is always the same for the same words. */
export function seedNumber(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 0x01000193);
  // Ids that differ in one letter would land close together without this.
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export const identityOf = (seed: string): Identity =>
  IDENTITIES[seedNumber(seed) % IDENTITIES.length]!;

/** The colours as CSS variables, for the drawings in styles.css. */
export const identityVars = (seed: string) => {
  const { deep, mid, light } = identityOf(seed);
  return { '--id-deep': deep, '--id-mid': mid, '--id-light': light } as Record<string, string>;
};
