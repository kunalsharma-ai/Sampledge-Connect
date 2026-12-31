import type { ChatbotHome } from '@sampledge/contracts';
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

const B = '/v1/business/chatbots';

/** Business → Chatbot on the phone (docs/chatbot.md): on, off, numbers and the chat link. */
export default function ChatbotScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const act = useBusinessAct();
  const l = useBusinessPath<ChatbotHome>(B, ['chatbots', 'webchat', 'profile']);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = async (id: string, what: 'live' | 'sampconnect', on: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await act('PUT', `${B}/${id}/${what}`, { on });
      l.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const track = { true: c.accent, false: c.border };
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Chatbot' }} />
      <ScrollView
        contentContainerStyle={bs.body}
        refreshControl={<RefreshControl refreshing={false} onRefresh={l.reload} />}
      >
        {l.error || error ? <Text tone="danger">{error ?? l.error}</Text> : null}
        {l.data ? (
          <Card title="Your chat link">
            <Text variant="meta" tone="muted">
              Opens the chat with your business in SampConnect.
            </Text>
            <Text variant="meta" selectable>
              {l.data.chatLink}
            </Text>
            <SmallButton
              title="Share"
              onPress={() => void Share.share({ message: l.data!.chatLink }).catch(() => undefined)}
            />
          </Card>
        ) : null}
        {(l.data?.bots ?? []).map((b) => (
          <Card key={b.id} title={b.name}>
            <Text variant="meta" tone="muted">
              Last 30 days: {b.numbers.chats} chats · {b.numbers.solved} solved · {b.numbers.human}{' '}
              handed to the team
            </Text>
            {b.version ? (
              <View style={bs.rowItem}>
                <Text style={{ flex: 1 }}>Chatbot is on</Text>
                <Switch
                  value={b.status === 'live'}
                  disabled={busy}
                  accessibilityLabel={`${b.name} is on`}
                  trackColor={track}
                  onValueChange={(on) => void set(b.id, 'live', on)}
                />
              </View>
            ) : (
              <Text variant="meta" tone="muted">
                A draft. Publish it on a computer first.
              </Text>
            )}
            <View style={bs.rowItem}>
              <Text style={{ flex: 1 }}>Answers on SampConnect</Text>
              <Switch
                value={b.onSampConnect}
                disabled={busy}
                accessibilityLabel={`${b.name} answers on SampConnect`}
                trackColor={track}
                onValueChange={(on) => void set(b.id, 'sampconnect', on)}
              />
            </View>
            <Text variant="meta" tone="muted">
              {b.websites.length ? `Websites: ${b.websites.join(', ')}` : 'On no website yet'}
            </Text>
          </Card>
        ))}
        {l.data ? (
          <Text variant="meta" tone="muted" style={{ textAlign: 'center', padding: space.md }}>
            {l.data.bots.length ? '' : 'No chatbot yet. '}
            Questions and answers are built on a computer: Business → Chatbot.
          </Text>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
