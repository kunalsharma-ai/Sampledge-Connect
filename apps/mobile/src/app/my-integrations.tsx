import { Ionicons } from '@expo/vector-icons';
import { SampAppLogo } from '../components/SampAppLogo';
import { sampAppKey, type MyIntegrationKeyIssued, type MyIntegrations } from '@sampledge/contracts';
import { router, Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { Glass } from '../components/Glass';
import { Screen } from '../components/Screen';
import { Text } from '../components/Text';
import { useWorkspace } from '../state/AppProvider';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { withSection } from '../ui/section';
import { CopyLine } from './admin/integration-access';

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * My integrations: the apps your admin gave you and your own connection to each. A personal
 * SampForce key reaches only your own calendar; nobody else ever uses it.
 */
function MyIntegrationsScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [data, setData] = useState<MyIntegrations | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [issued, setIssued] = useState<MyIntegrationKeyIssued | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    engine
      .adminLoad<MyIntegrations>('/v1/me/integrations')
      .then((d) => {
        if (d) setData(d);
        setError(null);
      })
      .catch((e: unknown) => setError(msg(e)));
  }, [engine]);
  useEffect(load, [load]);
  useEffect(
    () =>
      engine.events.on('tenant', (e) =>
        e.area === 'access' || e.area === 'integrations' ? load() : undefined,
      ),
    [engine, load],
  );

  const createKey = async () => {
    setBusy(true);
    try {
      setIssued(
        await engine.adminAct<MyIntegrationKeyIssued>('POST', '/v1/me/integrations/sampforce/keys'),
      );
      load();
    } catch (e) {
      Alert.alert('Couldn’t create your key', msg(e));
    } finally {
      setBusy(false);
    }
  };
  const revoke = async (id: string) => {
    try {
      await engine.adminAct(
        'DELETE',
        `/v1/me/integrations/sampforce/keys/${encodeURIComponent(id)}`,
      );
      if (issued?.keyInfo.keyId === id) setIssued(null);
      load();
    } catch (e) {
      Alert.alert('Couldn’t turn the key off', msg(e));
    }
  };

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'My integrations' }} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 120 }}>
        <Text tone="muted">
          Apps your admin has given you. Your connection is yours alone: nobody else uses it.
        </Text>
        {error ? <Text tone="danger">{error}</Text> : null}
        {!data && !error ? <ActivityIndicator color={c.accent} /> : null}
        {data && !data.items.length ? (
          <Glass style={styles.card}>
            <Text tone="muted">Your admin hasn’t given you any integrations yet.</Text>
          </Glass>
        ) : null}
        {data?.items.map((it) => {
          const keys = it.connection.keys.filter((k) => !k.revokedAt);
          const tone = it.connection.connected
            ? c.success
            : it.workspaceReady
              ? c.warning
              : c.textSubtle;
          return (
            <Glass key={it.entry.id} style={styles.card}>
              <View style={styles.row}>
                {sampAppKey(it.entry.name) ? (
                  <SampAppLogo app={it.entry.name} size={40} tile decorative />
                ) : (
                  <View style={[styles.tile, { backgroundColor: it.entry.brand.color }]}>
                    <Text variant="label" style={{ color: '#fff' }}>
                      {it.entry.brand.mark}
                    </Text>
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text variant="heading">{it.entry.name}</Text>
                  <Text variant="meta" tone="muted">
                    {it.connection.detail}
                  </Text>
                </View>
                <View style={[styles.pill, { backgroundColor: alpha(tone, 0.14) }]}>
                  <Text variant="meta" style={{ color: tone }}>
                    {it.connection.connected
                      ? 'Connected'
                      : it.workspaceReady
                        ? 'Not connected'
                        : 'Waiting for admin'}
                  </Text>
                </View>
              </View>
              {it.entry.personal === 'sampforce_key' ? (
                <View style={{ gap: space.sm }}>
                  {issued ? (
                    <View style={{ gap: space.sm }}>
                      <Text variant="meta">
                        Copy both into your own SampForce account. The key is shown only now.
                      </Text>
                      <CopyLine label="SampConnect address" value={issued.apiBaseUrl} />
                      <CopyLine label="Your key" value={issued.key} />
                      {issued.check ? (
                        <Text
                          variant="meta"
                          style={{ color: issued.check.ok ? c.success : c.warning }}
                        >
                          {issued.check.message}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}
                  {keys.map((k) => (
                    <View key={k.keyId} style={styles.row}>
                      <Ionicons name="key-outline" size={16} color={c.textMuted} />
                      <Text variant="meta" style={{ flex: 1 }}>
                        {k.prefix}… ·{' '}
                        {k.lastUsedAt
                          ? `last used ${new Date(k.lastUsedAt).toLocaleString()}`
                          : 'not used yet'}
                      </Text>
                      <Button title="Turn off" kind="danger" onPress={() => void revoke(k.keyId)} />
                    </View>
                  ))}
                  <Button
                    title="Create my SampForce key"
                    icon="key-outline"
                    busy={busy}
                    disabled={!it.workspaceReady}
                    onPress={() => void createKey()}
                  />
                </View>
              ) : it.entry.personal === 'calendar_link' ? (
                <Button
                  title="Add my calendar link"
                  kind="quiet"
                  icon="calendar-outline"
                  onPress={() => router.push('/calendar')}
                />
              ) : null}
            </Glass>
          );
        })}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: space.lg, gap: space.md, borderRadius: radius.xl },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  tile: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
});

export default withSection('settings', MyIntegrationsScreen);
