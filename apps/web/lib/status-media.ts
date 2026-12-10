/**
 * Photos for a status are sized for a phone screen before they upload: a 12-megapixel camera
 * photo (4-10 MB) took long to send and long to open for everyone who watched it. The long
 * side is kept at up to 2560 px (sharp on any phone or laptop screen) at high quality.
 * GIFs (animated) and photos that are already small are sent as they are.
 */
export const STATUS_IMAGE_MAX_SIDE = 2560;
const SMALL_ENOUGH_BYTES = 1_500_000;

export function fitWithin(w: number, h: number, max = STATUS_IMAGE_MAX_SIDE) {
  const k = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

export async function prepareStatusImage(file: File): Promise<File> {
  if (file.type === 'image/gif' || typeof createImageBitmap !== 'function') return file;
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return file;
  }
  try {
    const { width, height } = fitWithin(bmp.width, bmp.height);
    if (width === bmp.width && file.size <= SMALL_ENOUGH_BYTES) return file;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, width, height);
    // PNG may be see-through: WebP keeps that; everything else becomes a JPEG.
    const type = file.type === 'image/png' ? 'image/webp' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, type, 0.9));
    if (!blob || blob.size >= file.size) return file;
    const name = file.name.replace(/\.[^.]+$/, '') + (type === 'image/webp' ? '.webp' : '.jpg');
    return new File([blob], name, { type });
  } finally {
    bmp.close();
  }
}
