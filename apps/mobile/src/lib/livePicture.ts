import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

export interface LivePicked {
  uri: string;
  width: number;
  height: number;
}

/**
 * A picture from this phone for VibeLive, drawn again as a JPEG: small enough for the server, and
 * without its hidden data (place, camera). Null when nothing was chosen; throws in words.
 */
export async function pickLivePicture(maxBytes: number): Promise<LivePicked | null> {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
  const a = r.canceled ? null : r.assets[0];
  if (!a) return null;
  try {
    const side = Math.min(1, 1280 / Math.max(a.width, a.height));
    const width = Math.round(a.width * side);
    const height = Math.round(a.height * side);
    const small = await ImageManipulator.manipulate(a.uri).resize({ width, height }).renderAsync();
    for (const compress of [0.8, 0.6, 0.4]) {
      const f = await small.saveAsync({ compress, format: SaveFormat.JPEG, base64: true });
      if (((f.base64?.length ?? 0) * 3) / 4 <= maxBytes) return { uri: f.uri, width, height };
    }
  } catch {
    throw new Error('This picture can’t be used. Try another one.');
  }
  throw new Error('This picture is too large');
}
