import { BANNER_HEIGHT, BANNER_WIDTH, MAX_BANNER_BYTES } from '@sampledge/contracts';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { bannerCrop, base64Bytes } from './profile';

/**
 * Turns a picked picture into a cover photo the server accepts: a 1500×500 JPEG under
 * MAX_BANNER_BYTES, as a data URL. Compression steps down until it fits.
 */
export async function prepareBanner(uri: string, width: number, height: number): Promise<string> {
  const ctx = ImageManipulator.manipulate(uri);
  if (width && height) ctx.crop(bannerCrop(width, height));
  ctx.resize({ width: BANNER_WIDTH, height: BANNER_HEIGHT });
  const image = await ctx.renderAsync();
  for (const compress of [0.82, 0.68, 0.52, 0.38]) {
    const r = await image.saveAsync({ base64: true, compress, format: SaveFormat.JPEG });
    if (r.base64 && base64Bytes(r.base64) <= MAX_BANNER_BYTES)
      return `data:image/jpeg;base64,${r.base64}`;
  }
  throw new Error('That picture is too detailed to use as a cover photo. Try another one.');
}

/** Gradient colours for a profile without a cover photo, picked from the name. */
export function bannerColors(seed: string): [string, string, string] {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  const palettes: [string, string, string][] = [
    ['#0f766e', '#22c55e', '#facc15'],
    ['#4338ca', '#7c3aed', '#ec4899'],
    ['#0369a1', '#06b6d4', '#a7f3d0'],
    ['#9a3412', '#f97316', '#fde047'],
    ['#be123c', '#f43f5e', '#fb923c'],
    ['#1e3a8a', '#3b82f6', '#22d3ee'],
    ['#14532d', '#16a34a', '#bef264'],
    ['#581c87', '#a855f7', '#f0abfc'],
  ];
  return palettes[h % palettes.length]!;
}
