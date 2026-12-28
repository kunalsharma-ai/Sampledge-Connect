import { parseScannedText } from '@sampledge/contracts';
import { router } from 'expo-router';
import { Alert } from 'react-native';
import { useApp } from '../../state/AppProvider';
import { openAddress } from '../../lib/openAddress';

/** Opens what a scanned or pasted code points at. Returns an error to show, or null. */
export function useOpenScanned() {
  const { session } = useApp();
  return async (raw: string): Promise<string | null> => {
    const t = parseScannedText(raw);
    if (t.kind === 'card') {
      router.replace({ pathname: '/scan-profile/card/[code]', params: { code: t.code } });
      return null;
    }
    if (t.kind === 'network') {
      try {
        const res = await fetch(
          `${session?.serverUrl ?? ''}/v1/network/public/profiles/${encodeURIComponent(t.handle)}`,
        );
        if (!res.ok) return 'That SampConnect profile is private or no longer exists.';
        const body = (await res.json()) as { profile: { userId: string } };
        router.replace({ pathname: '/network/person/[id]', params: { id: body.profile.userId } });
        return null;
      } catch {
        return 'Could not open that profile. Check your connection.';
      }
    }
    if (t.kind === 'link') {
      Alert.alert('Open this link?', t.url, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Open', onPress: () => void openAddress(t.url) },
      ]);
      return null;
    }
    return "That QR code isn't a SampConnect profile or a link.";
  };
}
