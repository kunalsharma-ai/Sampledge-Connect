import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';
import { useT } from '@sampledge/i18n/react';
import { Text } from './Text';
import { chooseSide, useMenuSide, type MenuSide } from '../state/menuSide';
import { useConversations } from '../state/hooks';
import { useMissedCalls } from '../state/useCallLog';
import { useBusinessMe } from '../state/useBusiness';
import { radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { PressableScale } from '../ui/PressableScale';

/**
 * Work | Social (docs/navigation.md → "Work and Social"), where the Work ⇄ Network switch used
 * to be (top of Me and of All settings and tools). It changes the bottom bar and the sections
 * listed; the one inbox, notifications and calls keep running on both sides. Work shows a count
 * of unread chats and missed calls while Social is open, so nothing is missed.
 */
export function SideSwitch() {
  const { theme } = useTheme();
  const c = theme.colors;
  const t = useT();
  const side = useMenuSide();
  const { conversations } = useConversations();
  const missed = useMissedCalls();
  const unread = conversations.reduce((n, x) => n + x.unread, 0);
  // Business (docs/business.md) only for people the owner gave it to.
  const business = useBusinessMe();
  const items: { id: MenuSide; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { id: 'work', label: t('Work'), icon: 'briefcase' },
    { id: 'social', label: t('Connect'), icon: 'sparkles' },
    ...(business.seat && business.modules.length
      ? [{ id: 'business' as const, label: t('Business'), icon: 'storefront' as const }]
      : []),
  ];
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={items.length > 2 ? t('Work, Connect or Business') : t('Work or Connect')}
      testID="side-switch"
      style={[styles.wrap, { backgroundColor: c.surface, borderColor: c.border }]}
    >
      {items.map((it) => {
        const on = side === it.id;
        const waiting = !on && it.id === 'work' ? unread + missed : 0;
        return (
          <PressableScale
            key={it.id}
            onPress={(e) => chooseSide(it.id, { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY })}
            haptic
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={`${it.label}${waiting ? `, ${waiting} new` : ''}`}
            testID={`side-${it.id}`}
            style={styles.item}
          >
            {on ? (
              <LinearGradient
                colors={
                  it.id === 'work'
                    ? [c.accent, c.accent]
                    : it.id === 'business'
                      ? ['#0F766E', '#1E3A8A']
                      : ['#C2410C', '#BE185D']
                }
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[StyleSheet.absoluteFill, { borderRadius: radius.md }]}
              />
            ) : null}
            <Ionicons
              name={on ? it.icon : (`${it.icon}-outline` as keyof typeof Ionicons.glyphMap)}
              size={17}
              color={on ? (it.id === 'work' ? c.onAccent : '#fff') : c.textMuted}
            />
            <Text
              variant="bodyStrong"
              style={{ color: on ? (it.id === 'work' ? c.onAccent : '#fff') : c.textMuted }}
            >
              {it.label}
            </Text>
            {waiting ? (
              <View style={[styles.badge, { backgroundColor: c.danger }]}>
                <Text variant="meta" style={{ color: '#fff', fontSize: 10 }}>
                  {waiting > 99 ? '99+' : waiting}
                </Text>
              </View>
            ) : null}
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    gap: 4,
    padding: 4,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  item: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    paddingVertical: 10,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  badge: {
    position: 'absolute',
    top: 2,
    right: 8,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
