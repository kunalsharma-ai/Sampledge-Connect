import { Ionicons } from '@expo/vector-icons';
import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { Loop } from '../components/home/HomeView';
import { Text } from '../components/Text';
import { space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';

type IconName = keyof typeof Ionicons.glyphMap;

/**
 * Friendly empty state: a message with the section's icon, an answer being typed and a heart, the
 * same little scene as on the web (docs/section-looks.md). Stands still with reduced motion.
 */
export function EmptyState({
  icon,
  title,
  body,
  children,
}: {
  icon: IconName;
  title: string;
  body?: string;
  children?: ReactNode;
}) {
  return (
    <View style={styles.wrap}>
      <EmptyScene icon={icon} />
      <Text variant="heading" style={{ textAlign: 'center' }}>
        {title}
      </Text>
      {body ? (
        <Text tone="muted" style={{ textAlign: 'center', maxWidth: 300 }}>
          {body}
        </Text>
      ) : null}
      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  );
}

export function EmptyScene({ icon }: { icon: IconName }) {
  const { reducedMotion } = useTheme();
  const pop = (delay: number) =>
    reducedMotion ? undefined : ZoomIn.springify().damping(12).delay(delay);
  return (
    <View
      style={styles.scene}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View entering={pop(0)} style={styles.oneAt}>
        <Loop ms={2500} from={{ y: 0 }} to={{ y: -5 }} style={styles.one}>
          <Ionicons name={icon} size={32} color="#fff" />
        </Loop>
      </Animated.View>
      <Animated.View entering={pop(300)} style={styles.twoAt}>
        <Loop ms={3000} from={{ y: -3 }} to={{ y: 2 }} style={styles.two}>
          {[560, 680, 800].map((ms) => (
            <Loop key={ms} ms={ms} from={{ y: 0, o: 0.45 }} to={{ y: -4, o: 1 }} style={styles.dot}>
              {null}
            </Loop>
          ))}
        </Loop>
      </Animated.View>
      <Animated.View entering={pop(700)} style={styles.heart}>
        <Ionicons name="heart" size={17} color="#E0532F" />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.xl,
    paddingHorizontal: space.lg,
  },
  scene: { width: 148, height: 108, marginBottom: space.xs },
  oneAt: { position: 'absolute', left: 0, top: 6 },
  one: {
    width: 92,
    height: 68,
    borderRadius: 24,
    borderBottomLeftRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0B7A54',
  },
  twoAt: { position: 'absolute', right: 0, bottom: 0 },
  two: {
    width: 74,
    height: 44,
    flexDirection: 'row',
    gap: 6,
    borderRadius: 20,
    borderBottomRightRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFCB45',
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#06281D' },
  heart: {
    position: 'absolute',
    left: 74,
    top: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  actions: {
    flexDirection: 'row',
    gap: space.sm,
    marginTop: space.sm,
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
});
