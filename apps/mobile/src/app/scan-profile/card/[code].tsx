import { Ionicons } from '@expo/vector-icons';
import { qrFileName, type CardUnavailable, type PublicCard } from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Share, View } from 'react-native';
import { Button } from '../../../components/Button';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { CardAction, CardProfile } from '../../../components/scan/CardProfile';
import { bytesToB64, cacheFile, shareFile } from '../../../lib/scanCard';
import { useWorkspace } from '../../../state/AppProvider';
import { TransportError } from '../../../sync/transport';
import { space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';
import { openAddress } from '../../../lib/openAddress';

const UNAVAILABLE: Record<
  CardUnavailable,
  { icon: keyof typeof Ionicons.glyphMap; title: string; text: string }
> = {
  inactive: {
    icon: 'power',
    title: 'This QR code is turned off',
    text: 'Its owner switched it off for now.',
  },
  sign_in: {
    icon: 'lock-closed-outline',
    title: 'Sign-in needed',
    text: 'This card is only for people signed in to SampConnect.',
  },
  hidden: {
    icon: 'eye-off-outline',
    title: 'Not available to you',
    text: 'This person chose who can see their card.',
  },
  not_found: {
    icon: 'help-circle-outline',
    title: 'Card not found',
    text: 'The link may have changed. Ask them for their new code.',
  },
};

/** Someone's card, opened from the scanner, a link or your scanned list. */
export default function ScannedCardScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [card, setCard] = useState<PublicCard | null>(null);
  const [reason, setReason] = useState<CardUnavailable | 'offline' | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setCard(await engine.viewScanCard(code));
      setReason(null);
    } catch (e) {
      if (e instanceof TransportError && e.kind === 'api') {
        const r = (e.details as { reason?: CardUnavailable } | undefined)?.reason;
        setReason(r ?? 'not_found');
      } else setReason('offline');
    }
  }, [engine, code]);
  useEffect(() => void load(), [load]);

  const act = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      Alert.alert('Something went wrong', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const saveContact = () =>
    act('vcard', async () => {
      const v = await engine.scanVcard(code);
      const name = qrFileName(card!.displayName, 'vcf');
      const b64 = bytesToB64(new TextEncoder().encode(v));
      await shareFile(cacheFile(name, b64), 'text/vcard', name);
    });

  const toggleSaved = () =>
    act('save', async () => {
      const saved = !card!.viewer?.saved;
      await engine.setScannedSaved(code, saved);
      setCard((x) => (x && x.viewer ? { ...x, viewer: { ...x.viewer, saved } } : x));
    });

  if (!card)
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: 'Profile' }} />
        <View
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            padding: space.xl,
            gap: space.md,
          }}
        >
          {reason ? (
            <>
              <Ionicons
                name={reason === 'offline' ? 'cloud-offline-outline' : UNAVAILABLE[reason].icon}
                size={40}
                color={c.textSubtle}
              />
              <Text variant="heading" style={{ textAlign: 'center' }}>
                {reason === 'offline' ? 'You are offline' : UNAVAILABLE[reason].title}
              </Text>
              <Text tone="muted" style={{ textAlign: 'center' }}>
                {reason === 'offline'
                  ? 'Opening a card needs a connection.'
                  : UNAVAILABLE[reason].text}
              </Text>
              <Button title="Try again" kind="quiet" icon="refresh" onPress={() => void load()} />
            </>
          ) : (
            <ActivityIndicator color={c.accent} />
          )}
        </View>
      </Screen>
    );

  const v = card.viewer;
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: card.displayName }} />
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: 80, gap: space.lg }}>
        <CardProfile
          card={card}
          actions={
            <>
              {v?.isSelf ? null : v?.sameWorkspaceUserId ? (
                <CardAction
                  icon="chatbubble-outline"
                  label="Message"
                  primary
                  onPress={() =>
                    router.push({
                      pathname: '/person/[id]',
                      params: { id: v.sameWorkspaceUserId! },
                    })
                  }
                />
              ) : card.networkUserId ? (
                <CardAction
                  icon={v?.connected ? 'chatbubble-outline' : 'person-add-outline'}
                  label={v?.connected ? 'Message' : 'Connect'}
                  primary
                  onPress={() =>
                    router.push({
                      pathname: '/network/person/[id]',
                      params: { id: card.networkUserId! },
                    })
                  }
                />
              ) : null}
              <CardAction
                icon="person-add-outline"
                label="Save contact"
                busy={busy === 'vcard'}
                onPress={() => void saveContact()}
              />
              {v && !v.isSelf ? (
                <CardAction
                  icon={v.saved ? 'bookmark' : 'bookmark-outline'}
                  label={v.saved ? 'Bookmarked' : 'Bookmark'}
                  busy={busy === 'save'}
                  onPress={() => void toggleSaved()}
                />
              ) : null}
              <CardAction
                icon="share-outline"
                label="Share"
                onPress={() => void Share.share({ message: card.url, url: card.url })}
              />
              <CardAction
                icon="globe-outline"
                label="Open page"
                onPress={() => void openAddress(card.url)}
              />
            </>
          }
        />
      </ScrollView>
    </Screen>
  );
}
