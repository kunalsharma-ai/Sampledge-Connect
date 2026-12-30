import {
  LOOK_PALETTES,
  MAX_AVATAR_BYTES,
  type CoverLook,
  type LookPaletteId,
  type PhotoLook,
} from '@sampledge/contracts';
import { initials } from '@sampledge/ui';
import { coverDesign, photoDesign } from './catalogue';
import { frameOf } from './frames';
import { scene } from './scenes';

/**
 * Draws the finished picture. The preview shows this very canvas, so what somebody sees before
 * they apply a design is exactly what is saved.
 */
const PHOTO = 512;
const COVER_W = 1500;
const COVER_H = 500;
/** Panels take pictures up to 1 MB. */
export const COVER_BYTES = 900 * 1024;

export const svgUrl = (svg: string) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

export async function loadImage(src: string): Promise<HTMLImageElement> {
  const i = new Image();
  i.decoding = 'async';
  await new Promise<void>((ok, no) => {
    i.onload = () => ok();
    i.onerror = () => no(new Error('This design could not be loaded. Check your connection.'));
    i.src = src;
  });
  return i;
}

/** The SVG with a size, which canvases need. */
export const sized = (svg: string, w: number, h: number) =>
  svg
    .replace(/(<svg[^>]*?)\swidth="[^"]*"/, '$1')
    .replace(/(<svg[^>]*?)\sheight="[^"]*"/, '$1')
    .replace('<svg', `<svg width="${w}" height="${h}"`);

export const paletteCss = (id: LookPaletteId) => {
  const [deep, mid, light] = LOOK_PALETTES[id];
  return `radial-gradient(80% 80% at 25% 12%, ${light}, transparent 62%), linear-gradient(150deg, ${mid}, ${deep})`;
};

export function paintPalette(g: CanvasRenderingContext2D, id: LookPaletteId, size: number) {
  const [deep, mid, light] = LOOK_PALETTES[id];
  const a = g.createLinearGradient(size * 0.25, 0, size * 0.75, size);
  a.addColorStop(0, mid);
  a.addColorStop(1, deep);
  g.fillStyle = a;
  g.fillRect(0, 0, size, size);
  const b = g.createRadialGradient(size * 0.25, size * 0.12, 0, size * 0.25, size * 0.12, size / 2);
  b.addColorStop(0, light);
  b.addColorStop(1, `${light}00`);
  g.fillStyle = b;
  g.fillRect(0, 0, size, size);
}

export interface PhotoExtras {
  name: string;
  /** Design `upload`: the cropped picture, as an address this page can read. */
  upload: string | null;
}

export async function drawPhoto(look: PhotoLook, x: PhotoExtras): Promise<HTMLCanvasElement> {
  const c = document.createElement('canvas');
  c.width = c.height = PHOTO;
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  paintPalette(g, look.palette, PHOTO);
  const frame = frameOf(look.frame);
  const r = frame ? frame.radius * PHOTO : PHOTO / 2;
  const at = PHOTO / 2 - r;
  g.save();
  if (frame) {
    // The ring stands on a deep edge, so it shows on light and dark pages alike.
    g.fillStyle = LOOK_PALETTES[look.palette][0];
    g.fillRect(0, 0, PHOTO, PHOTO);
    g.beginPath();
    g.arc(PHOTO / 2, PHOTO / 2, r, 0, Math.PI * 2);
    g.clip();
  }
  g.translate(at, at);
  await paintArt(g, look, x, r * 2);
  g.restore();
  if (frame) g.drawImage(await loadImage(svgUrl(frame.svg)), 0, 0, PHOTO, PHOTO);
  return c;
}

async function paintArt(g: CanvasRenderingContext2D, look: PhotoLook, x: PhotoExtras, s: number) {
  paintPalette(g, look.palette, s);
  if (look.design === 'upload' || look.design === 'character') {
    if (!x.upload) throw new Error('Choose your photo again.');
    g.drawImage(await loadImage(x.upload), 0, 0, s, s);
    return;
  }
  const art = photoDesign(look.design)?.art;
  if (!art) {
    g.fillStyle = 'rgba(255,255,255,.22)';
    g.beginPath();
    g.arc(s / 2, s * 0.31, s * 0.175, 0, Math.PI * 2);
    g.ellipse(s / 2, s * 1.04, s * 0.38, s * 0.49, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `800 ${s * 0.36}px ${getComputedStyle(document.body).fontFamily || 'sans-serif'}`;
    g.fillText(initials(x.name), s / 2, s * 0.6);
    return;
  }
  if (art.kind === 'svg')
    g.drawImage(await loadImage(svgUrl(sized(art.svg(), 512, 512))), 0, 0, s, s);
  else if (art.kind === 'image') {
    const i = art.inset * s;
    g.drawImage(await loadImage(art.src), i, i, s - i * 2, s - i * 2);
  } else {
    const [main, left, right] = await Promise.all(art.src.map(loadImage));
    g.drawImage(left!, s * 0.12, s * 0.12, s * 0.3, s * 0.3);
    g.drawImage(right!, s * 0.6, s * 0.14, s * 0.27, s * 0.27);
    g.drawImage(main!, s * 0.21, s * 0.27, s * 0.58, s * 0.58);
  }
}

/** The photo as it is sent: under the size limit whatever the design. */
export function photoData(c: HTMLCanvasElement): string {
  let out = '';
  for (const [type, q] of [
    ['image/webp', 0.9],
    ['image/webp', 0.78],
    ['image/jpeg', 0.84],
    ['image/jpeg', 0.6],
  ] as const) {
    out = c.toDataURL(type, q);
    if (!out.startsWith(`data:${type}`)) continue; // this browser can't write that type
    if ((out.length - out.indexOf(',') - 1) * 0.75 <= MAX_AVATAR_BYTES) break;
  }
  return out;
}

export async function drawCover(look: CoverLook): Promise<HTMLCanvasElement> {
  const c = document.createElement('canvas');
  c.width = COVER_W;
  c.height = COVER_H;
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  const design = coverDesign(look.design);
  if (!design) throw new Error('This design is not in the collection any more.');
  const img = await loadImage(
    design.photo ?? svgUrl(sized(scene(design.id, look.palette), COVER_W, COVER_H)),
  );
  // Fills the width, keeps the middle.
  const h = (COVER_W * img.naturalHeight) / img.naturalWidth;
  g.drawImage(img, 0, (COVER_H - h) / 2, COVER_W, h);
  if (look.text) paintText(g, look);
  return c;
}

function paintText(g: CanvasRenderingContext2D, look: CoverLook) {
  const family = getComputedStyle(document.body).fontFamily || 'sans-serif';
  const pad = 70;
  let size = 84;
  const font = () => (g.font = `800 ${size}px ${family}`);
  font();
  while (size > 30 && g.measureText(look.text!).width > COVER_W - pad * 2) {
    size -= 4;
    font();
  }
  g.textAlign = look.align;
  g.textBaseline = 'middle';
  const x = look.align === 'left' ? pad : look.align === 'right' ? COVER_W - pad : COVER_W / 2;
  g.shadowColor = 'rgba(8,8,30,.6)';
  g.shadowBlur = 26;
  g.shadowOffsetY = 3;
  g.fillStyle = '#fff';
  // A little above the middle: the profile photo stands on the lower edge.
  g.fillText(look.text!, x, COVER_H * 0.44);
  g.shadowColor = 'transparent';
}

export async function coverBlob(c: HTMLCanvasElement): Promise<Blob> {
  for (const q of [0.92, 0.84, 0.72, 0.6]) {
    const b = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', q));
    if (b && b.size <= COVER_BYTES) return b;
  }
  throw new Error('That cover is too detailed. Try another one.');
}
