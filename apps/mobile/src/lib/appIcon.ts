import { APP_ICONS, DEFAULT_APP_ICON, isAppIconId, type AppIconId } from '@sampledge/contracts';
import {
  getAppIconName,
  setAlternateAppIcon,
  supportsAlternateIcons,
} from 'expo-alternate-app-icons';
import { useCallback, useState } from 'react';
import { Platform } from 'react-native';

/**
 * The home-screen icon on this phone. iOS and Android switch between icons built into the app
 * (expo-alternate-app-icons): iOS shows a short system message, some Android launchers take a
 * moment to refresh. Your choice is also saved to your account (appearance.appIcon), but each
 * phone changes its own icon only when you pick it there.
 */
const byNative = new Map<string, AppIconId>(
  APP_ICONS.filter((i) => i.native).map((i) => [i.native!, i.id]),
);

export function currentAppIcon(): AppIconId {
  if (!supportsAlternateIcons) return DEFAULT_APP_ICON;
  try {
    const name = getAppIconName();
    return (name && byNative.get(name)) || DEFAULT_APP_ICON;
  } catch {
    return DEFAULT_APP_ICON;
  }
}

export async function applyAppIcon(id: AppIconId): Promise<void> {
  const icon = APP_ICONS.find((i) => i.id === id);
  if (!icon) throw new Error('Unknown icon');
  await setAlternateAppIcon((icon.native as never) ?? null);
}

export function useAppIcon() {
  const supported = supportsAlternateIcons && Platform.OS !== 'web';
  const [current, setCurrent] = useState<AppIconId>(() => currentAppIcon());
  const apply = useCallback(async (id: AppIconId) => {
    await applyAppIcon(id);
    setCurrent(isAppIconId(id) ? id : DEFAULT_APP_ICON);
  }, []);
  return { supported, current, apply };
}
