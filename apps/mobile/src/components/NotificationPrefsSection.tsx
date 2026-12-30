import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { router } from 'expo-router';
import {
  NETWORK_SILENT_CATEGORIES,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_PREVIEW_INFO,
  NOTIFICATION_PREVIEW_MODES,
  NOTIFICATION_PRIORITIES,
  NOTIFICATION_PRIORITY_INFO,
  NOTIFICATION_TONES,
  ONLINE_ALERT_COOLDOWNS,
  toneName,
  type NotificationCategory,
} from '@sampledge/contracts';
import { playOnce } from '../lib/ringtone';
import { studioEvents, sampleFor } from '../lib/notificationStudio';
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
  const [prefs, save] = useNotificationPrefs();
  const { engine } = useWorkspace();
  const [open, setOpen] = useState<NotificationCategory | null>(null);
  const categories = NOTIFICATION_CATEGORIES.filter((x) =>
    work ? x.id !== 'support' : !x.workOnly && !NETWORK_SILENT_CATEGORIES.includes(x.id),
  );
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
      <Pressable
        onPress={() => router.push('/settings/notification-studio')}
        accessibilityRole="button"
        testID="open-notification-studio"
        style={[styles.studio, { backgroundColor: c.accent }]}
      >
        <Ionicons name="color-wand" size={22} color={c.onAccent} />
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong" tone="onAccent">
            Notification studio
          </Text>
          <Text variant="meta" tone="onAccent">
            Position, size, style, animation, timing, previews, mute and your own tones
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={c.onAccent} />
      </Pressable>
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
                          callTone ? ' · Call sounds' : ` · ${toneName(v.sound, prefs.customTones)}`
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
                      {[
                        ...NOTIFICATION_TONES.map((t) => t.id as string),
                        ...prefs.customTones.map((t) => t.id as string),
                        'none',
                      ].map((id) => {
                        const on = v.sound === id;
                        const custom = prefs.customTones.find((t) => t.id === id);
                        return (
                          <Pressable
                            key={id}
                            onPress={() => {
                              save({
                                categories: { [cat.id]: { sound: id as never } },
                                activeSoundProfile: null,
                              });
                              if (id !== 'none')
                                playOnce(custom ? engine.serverUrl(custom.url) : id, prefs.volume);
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
                              {custom ? `★ ${custom.name}` : toneName(id)}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  )}
                  <Text variant="label">Preview</Text>
                  <View style={styles.chips}>
                    {(['default', ...NOTIFICATION_PREVIEW_MODES] as const).map((m) => (
                      <Chip
                        key={m}
                        on={v.preview === m}
                        label={m === 'default' ? 'Default' : NOTIFICATION_PREVIEW_INFO[m].name}
                        onPress={() => save({ categories: { [cat.id]: { preview: m } } })}
                      />
                    ))}
                  </View>
                  <Text variant="label">Priority</Text>
                  <View style={styles.chips}>
                    {NOTIFICATION_PRIORITIES.map((p) => (
                      <Chip
                        key={p}
                        on={v.priority === p}
                        label={NOTIFICATION_PRIORITY_INFO[p].name}
                        onPress={() => save({ categories: { [cat.id]: { priority: p } } })}
                      />
                    ))}
                  </View>
                  <Text variant="meta" tone="muted">
                    {NOTIFICATION_PRIORITY_INFO[v.priority].description}
                  </Text>
                  {toggle('Vibrate for this kind', v.vibrate, (x) =>
                    save({ categories: { [cat.id]: { vibrate: x } } }),
                  )}
                  <Pressable
                    onPress={() =>
                      studioEvents.emit('test', { category: cat.id, ...sampleFor(cat.id) })
                    }
                    accessibilityRole="button"
                    style={[styles.chip, { borderColor: c.border, alignSelf: 'flex-start' }]}
                  >
                    <Text variant="meta">Test this kind</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          );
        })}
      </Glass>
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
  studio: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
  },
  btn: { height: 50, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
});
