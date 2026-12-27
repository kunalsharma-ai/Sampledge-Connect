import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Glass } from '../../components/Glass';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { setupCallMedia, startCallAudio, stopCallAudio } from '../../calls/mediaSetup';
import { runCallTest, type DeviceCheck } from '../../lib/callTest';
import { useWorkspace } from '../../state/AppProvider';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

/**
 * Test calls: the server's checks plus a real connection from this phone and network to a
 * private test room, each with what was found and how to fix it.
 */
export default function CallTest() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [checks, setChecks] = useState<DeviceCheck[] | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    setChecks([]);
    try {
      setupCallMedia();
      await startCallAudio().catch(() => undefined);
      await runCallTest(engine, setChecks);
    } catch (e) {
      setChecks((x) => [
        ...(x ?? []),
        {
          id: 'error',
          label: 'Test',
          status: 'fail',
          detail: e instanceof Error ? e.message : 'The test stopped.',
        },
      ]);
    } finally {
      await stopCallAudio().catch(() => undefined);
      setBusy(false);
    }
  };
  const icon = (s: DeviceCheck) =>
    s.running
      ? null
      : s.status === 'ok'
        ? 'checkmark-circle'
        : s.status === 'warn'
          ? 'warning'
          : s.status === 'fail'
            ? 'close-circle'
            : 'remove-circle';
  const color = (s: DeviceCheck) =>
    s.status === 'ok'
      ? c.success
      : s.status === 'warn'
        ? c.warning
        : s.status === 'fail'
          ? c.danger
          : c.textMuted;
  return (
    <Screen edges={[]}>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 80 }}>
        <Text tone="muted">
          Checks the call server and makes a real test connection from this phone and network, then
          says exactly what to fix if voice or video calls don’t connect.
        </Text>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void run()}
          style={[styles.run, { backgroundColor: c.accent, opacity: busy ? 0.6 : 1 }]}
        >
          {busy ? (
            <ActivityIndicator color={theme.colors.onAccent} />
          ) : (
            <Ionicons name="pulse" size={18} color={theme.colors.onAccent} />
          )}
          <Text variant="label" style={{ color: theme.colors.onAccent }}>
            {checks ? 'Run again' : 'Run test'}
          </Text>
        </Pressable>
        {(checks ?? []).map((ch) => (
          <Glass
            key={ch.id}
            style={[
              styles.card,
              ch.status === 'fail' && !ch.running
                ? { borderColor: c.danger, borderWidth: 1 }
                : null,
            ]}
          >
            <View style={styles.head}>
              {ch.running ? (
                <ActivityIndicator size="small" />
              ) : (
                <Ionicons
                  name={icon(ch) as keyof typeof Ionicons.glyphMap}
                  size={18}
                  color={color(ch)}
                />
              )}
              <Text variant="label" style={{ flex: 1 }}>
                {ch.label}
              </Text>
            </View>
            <Text variant="meta" tone="muted">
              {ch.detail}
            </Text>
            {ch.fix ? (
              <Text variant="meta">
                <Text variant="meta" style={{ fontWeight: '700' }}>
                  How to fix:{' '}
                </Text>
                {ch.fix}
              </Text>
            ) : null}
          </Glass>
        ))}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  run: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.pill,
  },
  card: { borderRadius: radius.lg, padding: space.md, gap: 4 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
