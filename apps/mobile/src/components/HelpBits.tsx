import { Ionicons } from '@expo/vector-icons';
import { featureHelp, type HelpFaq } from '@sampledge/contracts';
import { useState } from 'react';
import { LayoutAnimation, Pressable, StyleSheet, View } from 'react-native';
import { alpha, weights, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { BRAND } from './FeatureHelp';
import { Text } from './Text';

/** One question that opens to its answer, with a link to the feature's guide. */
export function FaqRow({
  f,
  initiallyOpen = false,
  onGuide,
  divider,
}: {
  f: HelpFaq;
  initiallyOpen?: boolean;
  onGuide: (id: string) => void;
  divider?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [open, setOpen] = useState(initiallyOpen);
  const guide = f.featureId ? featureHelp(f.featureId) : undefined;
  return (
    <View
      style={[
        divider && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
        open && { backgroundColor: alpha(BRAND.green, theme.dark ? 0.12 : 0.06) },
      ]}
    >
      <Pressable
        onPress={() => {
          LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
          setOpen(!open);
        }}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        style={styles.faqHead}
      >
        <View style={[styles.q, { backgroundColor: open ? BRAND.green : c.surfaceSunken }]}>
          <Text
            style={{
              color: open ? BRAND.goldLight : c.textSubtle,
              fontWeight: weights.bold,
              fontSize: 11,
            }}
          >
            Q
          </Text>
        </View>
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          {f.question}
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={c.textSubtle} />
      </Pressable>
      {open ? (
        <View
          style={{
            paddingLeft: 52,
            paddingRight: space.lg,
            paddingBottom: space.md,
            gap: space.sm,
          }}
        >
          <Text>{f.answer}</Text>
          {guide ? (
            <Pressable
              onPress={() => onGuide(guide.id)}
              accessibilityRole="link"
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
            >
              <Ionicons
                name="book-outline"
                size={14}
                color={theme.dark ? '#4FD1A1' : BRAND.green}
              />
              <Text variant="label" style={{ color: theme.dark ? '#4FD1A1' : BRAND.green }}>
                Read the {guide.title} guide
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  faqHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: 14,
  },
  q: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
