import { CREATIVE_IMAGE_MAX_BYTES } from '@sampledge/contracts';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { ConnectEngine } from '../state/engine';
import { localFileSize } from './localFiles';

/**
 * Stores a picture for a card and returns its lasting link. It is drawn again first, at most
 * `side` pixels, which also drops place and camera details.
 */
export async function uploadCardPhoto(
  engine: ConnectEngine,
  file: string,
  side: number,
): Promise<{ url: string; ratio: number }> {
  let img = await ImageManipulator.manipulate(file).renderAsync();
  const { width, height } = img;
  const k = side / Math.max(width, height);
  if (k < 1)
    img = await ImageManipulator.manipulate(img)
      .resize({ width: Math.round(width * k), height: Math.round(height * k) })
      .renderAsync();
  const { uri } = await img.saveAsync({ compress: 0.88, format: SaveFormat.WEBP });
  const size = await localFileSize(uri);
  if (!size || size > CREATIVE_IMAGE_MAX_BYTES) throw new Error('Pictures can be up to 5 MB.');
  const url = await engine.uploadCreative(
    { fileName: 'photo.webp', mimeType: 'image/webp', sizeBytes: size },
    uri,
  );
  return { url, ratio: height / width };
}
