import {
  initialsOf,
  jpegToPdf,
  qrFileName,
  renderQrCard,
  type MyCard,
  type QrCardSvg,
  type QrDesign,
} from '@sampledge/contracts';
import { scanFromURLAsync } from 'expo-camera';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { SYSTEM_FONT } from '../theme/systemFont';
import {} from '../theme/themes';

/** The card as SVG, from your settings or a design you are trying out. */
export function cardSvg(card: MyCard, design?: QrDesign): QrCardSvg {
  const name = card.preview.displayName;
  const d = design ?? card.settings.design;
  const out = renderQrCard({
    url: card.qrUrl,
    design: d,
    name,
    photo: card.photoDataUrl,
    initials: initialsOf(name),
  });
  // Phones draw SVG text with one installed font, not a CSS font list.
  return {
    ...out,
    svg: out.svg.replace(/font-family="[^"]*"/g, `font-family="${PHONE_FONT[d.font]}"`),
  };
}

const PHONE_FONT: Record<QrDesign['font'], string> = {
  sans: SYSTEM_FONT,
  rounded: SYSTEM_FONT,
  serif: Platform.OS === 'android' ? 'serif' : 'Georgia',
  mono: Platform.OS === 'android' ? 'monospace' : 'Menlo',
};

/** Something that can turn what it draws into a PNG (react-native-svg's Svg). */
export interface PngSource {
  toDataURL: (cb: (base64: string) => void, opts?: { width: number; height: number }) => void;
}

/** PNG of the rendered card, `width` pixels wide, as base64 (no data: prefix). */
export function pngOf(
  src: PngSource,
  svg: Pick<QrCardSvg, 'width' | 'height'>,
  width = 1600,
): Promise<string> {
  const height = Math.round((svg.height / svg.width) * width);
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Could not draw the card')), 8000);
    try {
      src.toDataURL(
        (b64) => {
          clearTimeout(t);
          resolve(b64.replace(/^data:image\/png;base64,/, ''));
        },
        { width, height },
      );
    } catch (e) {
      clearTimeout(t);
      reject(e instanceof Error ? e : new Error(String(e)));
    }
  });
}

const dir = () => {
  const d = new Directory(Paths.cache, 'scan-profile');
  if (!d.exists) d.create({ intermediates: true });
  return d;
};

/** Writes base64 to a file in the cache (phone) and returns its URI. */
export function cacheFile(name: string, base64: string): string {
  if (Platform.OS === 'web') return `data:${mimeOf(name)};base64,${base64}`;
  const f = new File(dir(), name);
  if (f.exists) f.delete();
  f.create();
  f.write(base64, { encoding: 'base64' });
  return f.uri;
}

function mimeOf(name: string): string {
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.jpg')) return 'image/jpeg';
  if (name.endsWith('.pdf')) return 'application/pdf';
  if (name.endsWith('.vcf')) return 'text/vcard';
  return 'application/octet-stream';
}

export function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToB64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/**
 * Reads the code back from the picture with the phone's own barcode reader, the same way
 * a camera would. Resolves true when the decoded text is the card's address.
 * (On the web preview there is no reader: the design rules and tests cover it there.)
 */
export async function decodesTo(pngBase64: string, expected: string): Promise<boolean | null> {
  if (Platform.OS === 'web') return null;
  try {
    const uri = cacheFile('check.png', pngBase64);
    const found = await scanFromURLAsync(uri, ['qr']);
    return found.some((r) => r.data === expected);
  } catch {
    return null;
  }
}

export type ExportKind = 'png' | 'jpg' | 'pdf';

/** Makes the file for a download or share and returns its URI and type. */
export async function exportCard(
  png: string,
  svg: QrCardSvg,
  name: string,
  kind: ExportKind,
  width = 1600,
): Promise<{ uri: string; mime: string; fileName: string }> {
  const fileName = qrFileName(name, kind);
  if (kind === 'png') return { uri: cacheFile(fileName, png), mime: 'image/png', fileName };
  const height = Math.round((svg.height / svg.width) * width);
  const src = cacheFile('card-source.png', png);
  const img = await ImageManipulator.manipulate(src).renderAsync();
  const jpg = await img.saveAsync({ base64: true, compress: 0.92, format: SaveFormat.JPEG });
  const jpgB64 = jpg.base64 ?? '';
  if (kind === 'jpg') return { uri: cacheFile(fileName, jpgB64), mime: 'image/jpeg', fileName };
  const pdf = jpegToPdf(b64ToBytes(jpgB64), width, height, `${name} · SampConnect`);
  return { uri: cacheFile(fileName, bytesToB64(pdf)), mime: 'application/pdf', fileName };
}

/** Opens the system share sheet with a file (Save to Files/Photos, WhatsApp, Instagram...). */
export async function shareFile(uri: string, mime: string, title: string): Promise<void> {
  if (Platform.OS === 'web') {
    const a = document.createElement('a');
    a.href = uri;
    a.download = title;
    a.click();
    return;
  }
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available here');
  await Sharing.shareAsync(uri, {
    mimeType: mime,
    dialogTitle: title,
    UTI: mime === 'image/png' ? 'public.png' : mime === 'image/jpeg' ? 'public.jpeg' : undefined,
  });
}
