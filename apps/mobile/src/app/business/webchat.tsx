import type { WebchatHome } from '@sampledge/contracts';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, Share, Switch, View } from 'react-native';
import { Card, businessStyles as bs } from '../../components/BusinessBits';
import { SmallButton } from '../../components/NetworkBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useBusinessAct, useBusinessPath } from '../../state/useBusiness';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

const W = '/v1/business/webchat';

/** Business → Website Chat on the phone (docs/website-chat.md): on, off, numbers and sharing. */
export default function WebchatScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const act = useBusinessAct();
  const l = useBusinessPath<WebchatHome>(W, ['webchat', 'chatbots']);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const share = (message: string) => void Share.share({ message }).catch(() => undefined);
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Website Chat' }} />
      <ScrollView
        contentContainerStyle={bs.body}
        refreshControl={<RefreshControl refreshing={false} onRefresh={l.reload} />}
      >
        {l.error || error ? <Text tone="danger">{error ?? l.error}</Text> : null}
        {(l.data?.widgets ?? []).map((w) => (
          <Card key={w.id} title={w.name}>
            <View style={bs.rowItem}>
              <Text style={{ flex: 1 }}>The chat is on</Text>
              <Switch
                value={w.enabled}
                disabled={busy}
                accessibilityLabel={`Chat on ${w.name}`}
                trackColor={{ true: c.accent, false: c.border }}
                onValueChange={(enabled) => {
                  setBusy(true);
                  setError(null);
                  act('PATCH', `${W}/${w.id}`, { enabled })
                    .then(l.reload)
                    .catch((e: Error) => setError(e.message))
                    .finally(() => setBusy(false));
                }}
              />
            </View>
            <Text variant="meta" tone="muted">
              {w.domains.length ? w.domains.join(', ') : 'No website allowed yet'}
            </Text>
            <Text variant="meta" tone="muted">
              {w.chats30} chats in the last 30 days · answered first by{' '}
              {l.data!.bots.find((b) => b.id === w.botId)?.name ?? 'your team'}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              <SmallButton title="Share the chat page" onPress={() => share(w.pageUrl)} />
              <SmallButton title="Send the line for the website" onPress={() => share(w.snippet)} />
            </View>
          </Card>
        ))}
        {l.data ? (
          <Text variant="meta" tone="muted" style={{ textAlign: 'center', padding: space.md }}>
            {l.data.widgets.length ? '' : 'No website yet. '}
            Websites, colours and texts are set on a computer: Business → Website Chat.
          </Text>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
