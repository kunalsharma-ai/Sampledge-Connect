import { Ionicons } from '@expo/vector-icons';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useWorkspace } from '../state/AppProvider';
import { useChatPrefs } from '../state/useChatSpaces';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';
import { AnimatedLogo, useOwnBrand } from './AnimatedLogo';

/** Small rounded label, e.g. "Personal Chat". */
export function Pill({ text, icon }: { text: string; icon?: keyof typeof Ionicons.glyphMap }) {
  const { theme } = useTheme();
  return (
    <View style={[styles.pill, { backgroundColor: alpha(theme.colors.accent, 0.14) }]}>
      {icon ? <Ionicons name={icon} size={11} color={theme.colors.accent} /> : null}
      <Text variant="meta" tone="accent">
        {text}
      </Text>
    </View>
  );
}

/** A bottom sheet with a list of choices. */
export function OptionsSheet<K extends string>({
  visible,
  title,
  subtitle,
  options,
  onPick,
  onClose,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  options: { key: K; label: string; icon: keyof typeof Ionicons.glyphMap; danger?: boolean }[];
  onPick: (key: K) => void;
  onClose: () => void;
}) {
  return (
    <Sheet visible={visible} title={title} subtitle={subtitle} onClose={onClose}>
      <OptionList
        options={options}
        onPick={(k) => {
          onClose();
          onPick(k);
        }}
      />
    </Sheet>
  );
}

function OptionList<K extends string>({
  options,
  onPick,
}: {
  options: { key: K; label: string; icon: keyof typeof Ionicons.glyphMap; danger?: boolean }[];
  onPick: (key: K) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { height } = useWindowDimensions();
  return (
    <ScrollView
      style={[styles.list, { flexGrow: 0, maxHeight: height * 0.6, borderColor: c.border }]}
    >
      {options.map((o, i) => (
        <Pressable
          key={o.key}
          onPress={() => onPick(o.key)}
          accessibilityRole="button"
          accessibilityLabel={o.label}
          style={({ pressed }) => [
            styles.row,
            i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
            pressed && { backgroundColor: alpha(c.accent, 0.08) },
          ]}
        >
          <Ionicons name={o.icon} size={20} color={o.danger ? c.danger : c.accent} />
          <Text variant="bodyStrong" style={o.danger ? { color: c.danger } : undefined}>
            {o.label}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function Sheet({
  visible,
  title,
  subtitle,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const { theme, motion } = useTheme();
  const ownBrand = useOwnBrand();
  const insets = useSafeAreaInsets();
  const c = theme.colors;
  if (!visible) return null;
  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose}>
      <Animated.View
        entering={motion.fast ? FadeIn.duration(motion.fast) : undefined}
        style={[styles.backdrop, { backgroundColor: alpha('#000000', theme.dark ? 0.55 : 0.3) }]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <Animated.View
          entering={motion.base ? SlideInDown.duration(motion.base) : undefined}
          style={{ paddingBottom: insets.bottom + space.sm, paddingHorizontal: space.md }}
        >
          <View
            style={[styles.sheet, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
            accessibilityViewIsModal
          >
            <View style={{ paddingHorizontal: space.xs, gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                {ownBrand ? null : <AnimatedLogo size={28} mode="intro" tile={false} />}
                <Text variant="heading" accessibilityRole="header" style={{ flex: 1 }}>
                  {title}
                </Text>
              </View>
              {subtitle ? (
                <Text variant="meta" tone="muted">
                  {subtitle}
                </Text>
              ) : null}
            </View>
            {children}
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              style={[styles.cancel, { backgroundColor: c.surfaceSunken }]}
            >
              <Text variant="bodyStrong" tone="muted">
                Done
              </Text>
            </Pressable>
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

/** "Keep chats archived" or restore them when a new message arrives (synced). */
export function ArchiveSettingsSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { engine } = useWorkspace();
  const prefs = useChatPrefs();
  const { theme } = useTheme();
  return (
    <Sheet
      visible={visible}
      title="Archive settings"
      subtitle="Applies on all your devices. Archiving is private: nobody is told."
      onClose={onClose}
    >
      <View style={[styles.list, { borderColor: theme.colors.border }]}>
        <View style={styles.row}>
          <Ionicons name="archive-outline" size={20} color={theme.colors.accent} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="bodyStrong">Keep chats archived</Text>
            <Text variant="meta" tone="muted">
              {prefs.keepArchived
                ? 'Archived chats stay archived when new messages arrive.'
                : 'Chats come back to your list when a new message arrives.'}
            </Text>
          </View>
          <Switch
            value={prefs.keepArchived}
            onValueChange={(v) => void engine.setChatPrefs({ ...prefs, keepArchived: v })}
            accessibilityLabel="Keep chats archived"
            aria-checked={prefs.keepArchived}
          />
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: radius.pill,
  },
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    padding: space.md,
    gap: space.md,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  list: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
  cancel: { height: 48, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  input: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  labels: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: 4,
    paddingHorizontal: space.md,
  },
  label: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  cardRow: { paddingHorizontal: space.lg, paddingVertical: space.sm, alignItems: 'center' },
  card: {
    width: '100%',
    maxWidth: 360,
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  cardIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.pill },
});
