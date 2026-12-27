import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useReducer, useState } from 'react';
import { Modal, Pressable, StyleSheet, Switch, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MUTE_OPTIONS, activeMute, muteUntilFor } from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { Text } from '../components/Text';
import { useNotificationPrefs } from '../state/useNotificationPrefs';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { HeaderButton } from './AppHeader';

/**
 * Mute button for a tab header: one tap opens the mute sheet; while muted the bell-off icon
 * turns amber. A header with a ⋮ menu (useHeaderMute) shows it only while muted. Same `mutedUntil` / "Mute calls too" as
 * the Notification studio, saved to the account and synced live to every device.
 */
export function HeaderMuteButton() {
  const { button, sheet } = useHeaderMute();
  return (
    <>
      {button}
      {sheet}
    </>
  );
}

/** The mute button, its sheet, and a way to open the sheet from a menu. */
export function useHeaderMute() {
  const t = useT();
  const { theme } = useTheme();
  const [prefs] = useNotificationPrefs();
  const [open, setOpen] = useState(false);
  // Re-check every 30 s so the icon flips back by itself when a mute runs out.
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);
  const mute = activeMute(prefs);
  return {
    muted: !!mute,
    open: () => setOpen(true),
    button: (
      <HeaderButton
        icon={mute ? 'notifications-off' : 'notifications-off-outline'}
        label={mute ? mutedLabel(t, mute.until, mute.forever) : t('Mute notifications')}
        tint={mute ? theme.colors.warning : undefined}
        testID="header-mute"
        onPress={() => setOpen(true)}
      />
    ),
    sheet: <MuteSheet visible={open} onClose={() => setOpen(false)} />,
  };
}

/** "Muted until 18:30", "Muted until Thu 08:00" or "Muted until you turn it back on". */
function mutedLabel(t: ReturnType<typeof useT>, until: Date, forever: boolean): string {
  if (forever) return t('Muted until you turn it back on');
  const time = until.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const sameDay = until.toDateString() === new Date().toDateString();
  return t('Muted until {time}', {
    time: sameDay ? time : `${until.toLocaleDateString([], { weekday: 'short' })} ${time}`,
  });
}

/**
 * The mute sheet from the header (docs/notifications.md → Mute from the header): same
 * `mutedUntil` and "Mute calls too" as the Notification studio, synced to every device.
 */
function MuteSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { theme } = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const [prefs, save] = useNotificationPrefs();
  const c = theme.colors;
  const mute = activeMute(prefs);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        style={styles.scrim}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={t('Close')}
      />
      <Animated.View
        entering={FadeIn.duration(160)}
        style={[
          styles.sheet,
          { backgroundColor: c.surfaceRaised, paddingBottom: insets.bottom + space.lg },
        ]}
        accessibilityViewIsModal
        testID="mute-sheet"
      >
        <View style={[styles.grabber, { backgroundColor: c.border }]} />
        <Text variant="heading">{mute ? t('Notifications muted') : t('Mute notifications')}</Text>
        <Text variant="meta" tone="muted">
          {mute
            ? mutedLabel(t, mute.until, mute.forever)
            : t(
                'No pop-ups, sounds or pushes on any of your devices. Priority people still get through.',
              )}
        </Text>
        {mute ? (
          <Pressable
            onPress={() => {
              save({ mutedUntil: null });
              onClose();
            }}
            accessibilityRole="button"
            testID="header-unmute"
            style={[styles.unmute, { backgroundColor: c.accent }]}
          >
            <Ionicons name="notifications-outline" size={18} color={c.onAccent} />
            <Text variant="label" style={{ color: c.onAccent }}>
              {t('Unmute now')}
            </Text>
          </Pressable>
        ) : null}
        <Text variant="overline" tone="subtle">
          {mute ? t('Change to') : t('Mute for')}
        </Text>
        <View style={styles.muteList}>
          {MUTE_OPTIONS.map((o) => (
            <Pressable
              key={o.id}
              onPress={() => {
                save({ mutedUntil: muteUntilFor(o.id) });
                onClose();
              }}
              accessibilityRole="button"
              testID={`header-mute-${o.id}`}
              style={({ pressed }) => [
                styles.muteChip,
                {
                  borderColor: c.border,
                  backgroundColor: pressed ? alpha(c.text, 0.06) : 'transparent',
                },
              ]}
            >
              <Text variant="label">{t(o.label)}</Text>
            </Pressable>
          ))}
        </View>
        <View style={[styles.muteRow, { borderTopColor: c.border }]}>
          <Text variant="body" style={{ flex: 1 }}>
            {t('Mute calls too')}
          </Text>
          <Switch
            value={prefs.muteCalls}
            onValueChange={(v) => save({ muteCalls: v })}
            accessibilityLabel={t('Mute calls too')}
            trackColor={{ true: c.accent, false: c.border }}
          />
        </View>
        <Pressable
          onPress={() => {
            onClose();
            router.push('/settings/notification-studio');
          }}
          accessibilityRole="link"
          style={styles.more}
        >
          <Ionicons name="options-outline" size={18} color={c.accent} />
          <Text variant="label" tone="accent" style={{ flex: 1 }}>
            {t('Quiet periods and more')}
          </Text>
          <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
        </Pressable>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: space.lg,
    gap: space.md,
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2 },
  more: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 },
  unmute: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: radius.md,
  },
  muteList: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  muteChip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  muteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
