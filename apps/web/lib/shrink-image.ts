/** The picture as a JPEG of at most `max` bytes: a little less sharp first, then smaller. */
export async function shrinkTo(picture: Blob, max: number): Promise<Blob> {
  if (picture.size <= max) return picture;
  const bitmap = await createImageBitmap(picture);
  try {
    for (const edge of [2560, 1920, 1440, 1080]) {
      const s = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bitmap.width * s);
      canvas.height = Math.round(bitmap.height * s);
      canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.8, 0.65]) {
        const b = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', quality));
        if (b && b.size <= max) return b;
      }
    }
  } finally {
    bitmap.close();
  }
  throw new Error('This picture is too large. Try another one.');
}
