import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_TONES,
  ONLINE_ALERT_COOLDOWNS,
  toneName,
  type NotificationCategory,
} from '@sampledge/contracts';
import { playOnce } from '../lib/ringtone';
import { useWorkspace } from '../state/AppProvider';
import { useNotificationPrefs } from '../state/useNotificationPrefs';
import { radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Glass } from './Glass';
import { Slider } from './Slider';
import { Text } from './Text';

/**
 * Notification settings on the phone (docs/notifications.md): sounds, volume, banners,
 * previews, and per kind of activity a push switch, an in-app switch and a tone. Saved to the
 * account (works offline) and the same on every device.
 */
export function NotificationPrefsSection({ work }: { work: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [prefs, save] = useNotificationPrefs();
  const [open, setOpen] = useState<NotificationCategory | null>(null);
  const [test, setTest] = useState<string | null>(null);
  const categories = NOTIFICATION_CATEGORIES.filter((x) => !x.workOnly || work);

  const sendTest = async () => {
    setTest('Sending…');
    try {
      const r = await engine.testNotification('messages');
      setTest(
        r.sent
          ? 'Sent. Lock the phone or leave the app to see how it arrives.'
          : r.error === 'no-device'
            ? 'This phone isn’t registered for push yet.'
            : 'Push isn’t set up on the server yet.',
      );
    } catch (e) {
      setTest((e as Error).message);
    }
  };

  const toggle = (label: string, value: boolean, onChange: (v: boolean) => void, hint?: string) => (
    <View style={styles.row} key={label}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong">{label}</Text>
        {hint ? (
          <Text variant="meta" tone="muted">
            {hint}
          </Text>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        accessibilityLabel={label}
        trackColor={{ true: c.accent, false: c.border }}
      />
    </View>
  );

  return (
    <View style={{ gap: space.sm }}>
      <Text variant="overline" tone="subtle" style={{ marginLeft: space.xs }}>
        Sounds and alerts
      </Text>
      <Glass>
        {toggle('Notification sounds', prefs.sounds, (v) => save({ sounds: v }))}
        <View style={[styles.row, styles.sep, { borderTopColor: c.border }]}>
          <Ionicons name="volume-medium-outline" size={18} color={c.textSubtle} />
          <View style={{ flex: 1 }}>
            <Slider
              value={prefs.volume}
              min={0}
              max={100}
              step={5}
              onChange={(v) => save({ volume: v })}
              label="Notification volume"
              valueText={`${prefs.volume}%`}
            />
          </View>
          <Text variant="meta" tone="muted">
            {prefs.volume}%
          </Text>
        </View>
        <View style={[styles.sep, { borderTopColor: c.border }]}>
          {toggle('Banners in the app', prefs.popups, (v) => save({ popups: v }))}
        </View>
        <View style={[styles.sep, { borderTopColor: c.border }]}>
          {toggle('Show message text', prefs.showPreviews, (v) => save({ showPreviews: v }))}
        </View>
        <View style={[styles.sep, { borderTopColor: c.border }]}>
          {toggle('Vibrate', prefs.vibrate, (v) => save({ vibrate: v }))}
        </View>
        <View style={[styles.sep, { borderTopColor: c.border }]}>
          {toggle('Calls ring through do not disturb', prefs.callsBypassDnd, (v) =>
            save({ callsBypassDnd: v }),
          )}
        </View>
      </Glass>

      <Text variant="overline" tone="subtle" style={{ marginLeft: space.xs, marginTop: space.md }}>
        What notifies you
      </Text>
      <Glass>
        {categories.map((cat, i) => {
          const v = prefs.categories[cat.id];
          const expanded = open === cat.id;
          const callTone = cat.id === 'calls' || cat.id === 'missed_calls';
          return (
            <View
              key={cat.id}
              style={i > 0 && [styles.sep, { borderTopColor: c.border }]}
              testID={`category-${cat.id}`}
            >
              <Pressable
                onPress={() => setOpen(expanded ? null : cat.id)}
                accessibilityRole="button"
                accessibilityState={{ expanded }}
                style={styles.row}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="bodyStrong">{cat.name}</Text>
                  <Text variant="meta" tone="muted">
                    {!v.push && !v.inApp
                      ? 'Off'
                      : `${v.push ? 'Push' : ''}${v.push && v.inApp ? ' · ' : ''}${v.inApp ? 'In app' : ''}${
                          callTone ? ' · Call sounds' : ` · ${toneName(v.sound)}`
                        }`}
                  </Text>
                </View>
                <Ionicons
                  name={expanded ? 'chevron-up' : 'chevron-down'}
                  size={18}
                  color={c.textSubtle}
                />
              </Pressable>
              {expanded ? (
                <View
                  style={{ paddingHorizontal: space.lg, paddingBottom: space.md, gap: space.sm }}
                >
                  <Text variant="meta" tone="muted">
                    {cat.description}
                  </Text>
                  {toggle('Push when the app is closed', v.push, (x) =>
                    save({ categories: { [cat.id]: { push: x } } }),
                  )}
                  {toggle('In the app', v.inApp, (x) =>
                    save({ categories: { [cat.id]: { inApp: x } } }),
                  )}
                  {cat.id === 'online' ? (
                    <View style={{ gap: space.xs }} testID="online-alert-settings">
                      <Text variant="label">Who</Text>
                      <View style={styles.chips}>
                        {(
                          [
                            ['everyone', 'Everyone I can see'],
                            ['favourites', 'Only my favourites (starred)'],
                          ] as const
                        ).map(([id, label]) => (
                          <Chip
                            key={id}
                            on={prefs.onlineAlerts.who === id}
                            label={label}
                            onPress={() => save({ onlineAlerts: { who: id } })}
                          />
                        ))}
                      </View>
                      <Text variant="label">Same person at most once every</Text>
                      <View style={styles.chips}>
                        {ONLINE_ALERT_COOLDOWNS.map((m) => (
                          <Chip
                            key={m}
                            on={prefs.onlineAlerts.cooldownMinutes === m}
                            label={m < 60 ? `${m} min` : `${m / 60} hr`}
                            onPress={() => save({ onlineAlerts: { cooldownMinutes: m } })}
                          />
                        ))}
                      </View>
                      <Text variant="meta" tone="muted">
                        Quiet during calls and do not disturb, at most 6 in 10 minutes. Star people
                        in Team status to make them favourites.
                      </Text>
                    </View>
                  ) : null}
                  {callTone ? (
                    <Text variant="meta" tone="muted">
                      Ringtones are in Settings → Ringtones and calls.
                    </Text>
                  ) : (
                    <View style={styles.chips}>
                      {[...NOTIFICATION_TONES.map((t) => t.id), 'none' as const].map((id) => {
                        const on = v.sound === id;
                        return (
                          <Pressable
                            key={id}
                            onPress={() => {
                              save({ categories: { [cat.id]: { sound: id } } });
                              if (id !== 'none') playOnce(id, prefs.volume);
                            }}
                            accessibilityRole="radio"
                            accessibilityState={{ checked: on }}
                            style={[
                              styles.chip,
                              {
                                borderColor: on ? c.accent : c.border,
                                backgroundColor: on ? c.accent : 'transparent',
                              },
                            ]}
                          >
                            <Text variant="meta" tone={on ? 'onAccent' : 'default'}>
                              {toneName(id)}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  )}
                </View>
              ) : null}
            </View>
          );
        })}
      </Glass>

      <Pressable
        onPress={() => void sendTest()}
        accessibilityRole="button"
        style={[styles.btn, { borderColor: c.border, borderWidth: StyleSheet.hairlineWidth }]}
      >
        <Text variant="bodyStrong" tone="accent">
          Send a test notification
        </Text>
      </Pressable>
      {test ? (
        <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
          {test}
        </Text>
      ) : null}
    </View>
  );
}

function Chip({ on, label, onPress }: { on: boolean; label: string; onPress(): void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      style={[
        styles.chip,
        { borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accent : 'transparent' },
      ]}
    >
      <Text variant="meta" tone={on ? 'onAccent' : 'default'}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
  sep: { borderTopWidth: StyleSheet.hairlineWidth },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  chip: {
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  btn: { height: 50, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
});
