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
  { name: 'Meadow', deep: '#0e6b3a', mid: '#2f9441', light: '#e3f99b' },
  { name: 'Tangerine', deep: '#a8380a', mid: '#dd6412', light: '#ffd9a0' },
  { name: 'Teal', deep: '#04666b', mid: '#0b8f92', light: '#8ff5e0' },
  { name: 'Coral', deep: '#b8273f', mid: '#e8554f', light: '#ffc6a8' },
  { name: 'Emerald', deep: '#0a6b43', mid: '#12935a', light: '#b6f7b4' },
  { name: 'Amber', deep: '#a34108', mid: '#d96c10', light: '#ffe08a' },
  { name: 'Lagoon', deep: '#075e5c', mid: '#0f8f84', light: '#b8f7e1' },
  { name: 'Burgundy', deep: '#8a1848', mid: '#cf3b78', light: '#ffc2dc' },
  { name: 'Ocean', deep: '#0a5a94', mid: '#1487c0', light: '#9cf0ff' },
  { name: 'Champagne', deep: '#80520a', mid: '#b37a10', light: '#fff0b8' },
  { name: 'Orchid', deep: '#961a82', mid: '#d43eb4', light: '#ffd0f0' },
  { name: 'Pine', deep: '#124a35', mid: '#2f8058', light: '#d3f5a6' },
  { name: 'Turquoise', deep: '#0b5f7d', mid: '#0e94a8', light: '#a6fbe6' },
  { name: 'Rose', deep: '#a81552', mid: '#ec4b7f', light: '#ffd3c4' },
  { name: 'Honey', deep: '#84460a', mid: '#b8740c', light: '#ffe59a' },
  { name: 'Mint', deep: '#0b6355', mid: '#1b9774', light: '#d2ffb8' },
  { name: 'Sunset', deep: '#96245f', mid: '#e0593c', light: '#ffd98f' },
  { name: 'Papaya', deep: '#a3264a', mid: '#dd5347', light: '#ffd3a8' },
  { name: 'Forest', deep: '#33590f', mid: '#5f8a14', light: '#eaff9e' },
  { name: 'Clay', deep: '#6b3a1f', mid: '#b0623a', light: '#ffd9b0' },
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
