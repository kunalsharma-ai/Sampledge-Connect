import { DEFAULT_APP_FONT, DEVICE_APP_FONT, appFont } from '@sampledge/contracts';
import * as Font from 'expo-font';
import { Platform } from 'react-native';

/**
 * The font of the app on this phone (docs/appearance.md → The font). Poppins comes with the app;
 * another one is downloaded from the workspace's own site the first time and kept by the phone.
 * ui/reactNative.js draws every text with it.
 */
export interface Letters {
  /** Family names; null is the phone's own font. */
  regular: string | null;
  medium: string | null;
  scale: number;
}
export const POPPINS: Letters = { regular: 'Poppins-Regular', medium: 'Poppins-Medium', scale: 1 };
const DEVICE: Letters = { regular: null, medium: null, scale: 1 };

let now = POPPINS;
let wanted = DEFAULT_APP_FONT;
const listeners = new Set<() => void>();
const show = (l: Letters) => {
  if (l === now) return;
  now = l;
  listeners.forEach((f) => f());
};
export const currentLetters = () => now;
export function onLetters(f: () => void) {
  listeners.add(f);
  return () => void listeners.delete(f);
}

// A phone has Poppins in the app itself; the web preview fetches it.
if (Platform.OS === 'web' && typeof document !== 'undefined')
  void Font.loadAsync({
    'Poppins-Regular': require('../../assets/fonts/Poppins-Regular.ttf') as number,
    'Poppins-Medium': require('../../assets/fonts/Poppins-Medium.ttf') as number,
  }).catch(() => undefined);

const loaded = new Map<string, Promise<Letters>>();
/** A font ready to draw with, downloaded when it is not here yet. */
export function loadLetters(id: string, site: string | null): Promise<Letters> {
  const f = appFont(id);
  if (f.id === DEFAULT_APP_FONT) return Promise.resolve(POPPINS);
  if (f.id === DEVICE_APP_FONT) return Promise.resolve(DEVICE);
  const known = loaded.get(f.id);
  if (known) return known;
  if (!site) return Promise.reject(new Error('no site'));
  const at = (w: number) => `${site}/fonts/app/${f.id}/${w}.ttf`;
  const regular = `sc-${f.id}-400`;
  const medium = f.medium ? `sc-${f.id}-500` : regular;
  const p = Font.loadAsync(
    f.medium ? { [regular]: at(400), [medium]: at(500) } : { [regular]: at(400) },
  ).then(() => ({ regular, medium, scale: f.scale }));
  loaded.set(f.id, p);
  // Without a connection it is tried again the next time.
  p.catch(() => loaded.delete(f.id));
  return p;
}

/** Draws the app in a font; until it is here, what is on the screen stays. */
export async function showLettersOf(id: string | null | undefined, site: string | null) {
  wanted = appFont(id).id;
  const mine = wanted;
  try {
    const l = await loadLetters(mine, site);
    if (wanted === mine) show(l);
    return true;
  } catch {
    return false;
  }
}
