import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { Glass } from '../../components/Glass';
import { Text } from '../../components/Text';
import { APP_LOCK_DELAYS } from '../../lib/appLock';
import { useInNetwork } from '../../state/useNetwork';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { useAppLock } from '../../ui/AppLock';
import { GradientIcon } from '../../ui/GradientIcon';

/** Privacy and security: App lock with Face ID / fingerprint, plus links to the related settings. */
export default function SecuritySettings() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { prefs, setPrefs, biometrics } = useAppLock();
  const network = useInNetwork();
  const [note, setNote] = useState<string | null>(null);

  const toggle = async (on: boolean) => {
    setNote(null);
    const ok = await setPrefs({ ...prefs, enabled: on });
    if (!ok) setNote(`${biometrics.label} did not confirm, so App lock stays off.`);
  };

  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 60 }}>
      <Glass style={styles.card}>
        <View style={styles.row}>
          <GradientIcon section="settings" icon="finger-print" size={40} />
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">App lock</Text>
            <Text variant="meta" tone="muted">
              {biometrics.available
                ? `Ask for ${biometrics.label} when SampConnect opens.`
                : 'This device has no face or fingerprint unlock set up, so App lock is not available here.'}
            </Text>
          </View>
          <Switch
            value={prefs.enabled && biometrics.available}
            onValueChange={(v) => void toggle(v)}
            disabled={!biometrics.available}
            trackColor={{ true: c.accent }}
            accessibilityLabel="App lock"
          />
        </View>
        {prefs.enabled && biometrics.available ? (
          <View style={{ gap: 2, marginTop: space.sm }}>
            <Text variant="overline" tone="subtle" style={{ marginBottom: space.xs }}>
              Lock
            </Text>
            {APP_LOCK_DELAYS.map((d) => {
              const on = prefs.afterSeconds === d.value;
              return (
                <Pressable
                  key={d.value}
                  onPress={() => void setPrefs({ ...prefs, afterSeconds: d.value })}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  aria-checked={on}
                  style={styles.option}
                >
                  <Text style={{ flex: 1 }}>{d.label}</Text>
                  <Ionicons
                    name={on ? 'radio-button-on' : 'radio-button-off'}
                    size={20}
                    color={on ? c.accent : c.textSubtle}
                  />
                </Pressable>
              );
            })}
          </View>
        ) : null}
        {note ? (
          <Text variant="meta" tone="danger" style={{ marginTop: space.sm }}>
            {note}
          </Text>
        ) : null}
      </Glass>

      <Glass>
        {[
          ...(network
            ? [
                {
                  icon: 'id-card-outline' as const,
                  title: 'Profile privacy',
                  href: '/network/profile' as const,
                },
                {
                  icon: 'ban-outline' as const,
                  title: 'Blocked people',
                  href: '/network/blocked' as const,
                },
              ]
            : [
                {
                  icon: 'key-outline' as const,
                  title: 'Password',
                  href: '/settings/password' as const,
                },
              ]),
          {
            icon: 'keypad-outline' as const,
            title: 'Two-step verification',
            href: '/settings/two-step' as const,
          },
          {
            icon: 'logo-google' as const,
            title: 'Sign-in methods',
            href: '/settings/sign-in-methods' as const,
          },
          {
            icon: 'phone-portrait-outline' as const,
            title: 'Devices and sign-in history',
            href: '/settings/devices' as const,
          },
          {
            icon: 'shield-checkmark-outline' as const,
            title: 'Account standing',
            href: '/settings/standing' as const,
          },
          {
            icon: 'bug-outline' as const,
            title: 'Threat protection',
            href: '/settings/threats' as const,
          },
        ].map((r, i) => (
          <Pressable
            key={r.href}
            onPress={() => router.push(r.href)}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.link,
              i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
              pressed && { backgroundColor: c.surfaceSunken },
            ]}
          >
            <Ionicons name={r.icon} size={20} color={c.accent} />
            <Text variant="bodyStrong" style={{ flex: 1 }}>
              {r.title}
            </Text>
            <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
          </Pressable>
        ))}
      </Glass>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { padding: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  option: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: 14,
  },
});
