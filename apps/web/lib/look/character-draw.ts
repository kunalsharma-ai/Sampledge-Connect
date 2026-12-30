import type { Character } from '@sampledge/contracts';
import { coverDesign } from './catalogue';
import { characterSvg, type CharacterCrop } from './character';
import { coverBlob, loadImage, paletteCss, paintPalette, sized, svgUrl } from './render';
import { scene } from './scenes';

/** The picture behind a character, as an address; null when it is only a colour or nothing. */
export function backdropUrl(c: Pick<Character, 'scene' | 'palette'>, thumb = false): string | null {
  const d = coverDesign(c.scene);
  if (!d) return null;
  return (thumb && d.thumb) || d.photo || svgUrl(scene(d.id, c.palette));
}
export const backdropCss = (c: Pick<Character, 'scene' | 'palette'>) =>
  c.scene === 'none' ? undefined : paletteCss(c.palette);

/** Paints the scene over a whole canvas; nothing for a see-through character. */
export async function backdrop(g: CanvasRenderingContext2D, c: Character, w: number, h: number) {
  if (c.scene === 'none') return;
  paintPalette(g, c.palette, Math.max(w, h));
  const d = coverDesign(c.scene);
  if (!d) return;
  const img = await loadImage(d.photo ?? svgUrl(sized(scene(d.id, c.palette), 1500, 500)));
  const iw = img.naturalWidth || 1500;
  const ih = img.naturalHeight || 500;
  const k = Math.max(w / iw, h / ih);
  g.drawImage(img, (w - iw * k) / 2, (h - ih * k) / 2, iw * k, ih * k);
}

const canvas = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  return [c, g] as const;
};

/** The character for a profile photo: 512 px square, see-through when it has no scene. */
export async function characterPhoto(c: Character, crop: CharacterCrop): Promise<string> {
  const [el, g] = canvas(512, 512);
  // Only a colour behind it: left open, so the studio's colours still work.
  if (c.scene !== 'plain') await backdrop(g, c, 512, 512);
  const pad = crop === 'full' ? 34 : 0;
  g.drawImage(
    await loadImage(svgUrl(sized(characterSvg(c, { crop }), 512, 512))),
    pad,
    pad,
    512 - pad * 2,
    512 - pad * 2,
  );
  return el.toDataURL('image/png');
}

/** The character standing on a cover, on the side the profile photo leaves free. */
export async function characterCover(c: Character): Promise<Blob> {
  const [el, g] = canvas(1500, 500);
  await backdrop(g, c.scene === 'none' ? { ...c, scene: 'plain' } : c, 1500, 500);
  g.drawImage(await loadImage(svgUrl(sized(characterSvg(c), 366, 488))), 942, 8, 366, 488);
  return coverBlob(el);
}

/** The whole picture to keep: 3:4, PNG; see-through when asked or when it has no scene. */
export async function characterPicture(c: Character, clear: boolean): Promise<Blob> {
  const [el, g] = canvas(1080, 1440);
  if (!clear) await backdrop(g, c, 1080, 1440);
  g.drawImage(
    await loadImage(svgUrl(sized(characterSvg(c, { bare: clear }), 1080, 1440))),
    40,
    54,
    1000,
    1333,
  );
  return new Promise((ok, no) =>
    el.toBlob((b) => (b ? ok(b) : no(new Error('The picture could not be made.'))), 'image/png'),
  );
}
