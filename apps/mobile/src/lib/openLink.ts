import type { Href } from 'expo-router';
import { Linking } from 'react-native';
import { useApp } from '../state/AppProvider';
import { openInAccount } from './accountSwitch';
import { liveIdOf } from './liveLink';

/** Opens a link from a message: VibeLive ones in the app, all others in the browser. */
export function useOpenLink(): (url: string) => void {
  const { sessions } = useApp();
  return (url) => {
    const id = sessions.serverUrl ? liveIdOf(url, sessions.serverUrl) : null;
    if (id) void openInAccount(sessions, 'network', `/live/${encodeURIComponent(id)}` as Href);
    else void Linking.openURL(url).catch(() => undefined);
  };
}
