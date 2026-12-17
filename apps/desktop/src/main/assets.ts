import { app, nativeImage, type NativeImage } from 'electron';
import { join } from 'node:path';

/** Folder of the bundled pictures (resources/ in dev, app.asar/resources when packaged). */
export const resourcesDir = () => join(app.getAppPath(), 'resources');

const cache = new Map<string, NativeImage>();

export function image(rel: string, opts: { template?: boolean } = {}): NativeImage {
  const key = `${rel}|${opts.template ? 't' : ''}`;
  let img = cache.get(key);
  if (!img) {
    // createFromPath picks up name@2x.png next to name.png on HiDPI screens.
    img = nativeImage.createFromPath(join(resourcesDir(), rel));
    if (opts.template) img.setTemplateImage(true);
    cache.set(key, img);
  }
  return img;
}

export const appIcon = () => image('app.png');

/** Tray icon for this platform, with or without the unread mark. */
export function trayIcon(unread: boolean): NativeImage {
  if (process.platform === 'darwin')
    return image(unread ? 'tray/trayUnreadTemplate.png' : 'tray/trayTemplate.png', {
      template: true,
    });
  if (process.platform === 'linux')
    return image(unread ? 'tray/tray-linux-unread.png' : 'tray/tray-linux.png');
  return image(unread ? 'tray/tray-unread.png' : 'tray/tray.png');
}

/** Windows taskbar overlay for a count (1..9, then 9+). */
export function badgeImage(count: number): NativeImage {
  return image(`badge/${count > 9 ? '9plus' : count}.png`);
}
