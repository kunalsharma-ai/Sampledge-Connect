import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../components/Text';
import { createSheet } from '../lib/createActions';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { CreateGrid } from './CreateGrid';

/**
 * Bottom sheet opened by the Create (+) button: springs up, drags down to close, and closes
 * when you pick something or tap outside.
 */
export function CreateSheet() {
  const { theme, reducedMotion } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const y = useSharedValue(600);
  const fade = useSharedValue(0);

  useEffect(() => createSheet.on('open', () => setOpen(true)), []);
  useEffect(() => {
    if (!open) return;
    if (reducedMotion) {
      y.value = 0;
      fade.value = 1;
    } else {
      y.value = 600;
      y.value = withSpring(0, { damping: 22, stiffness: 240 });
      fade.value = withTiming(1, { duration: 180 });
    }
  }, [open, reducedMotion, y, fade]);

  const close = () => {
    if (reducedMotion) return setOpen(false);
    fade.value = withTiming(0, { duration: 160 });
    y.value = withTiming(600, { duration: 200 }, (done) => {
      if (done) runOnJS(setOpen)(false);
    });
  };

  const drag = Gesture.Pan()
    .onChange((e) => {
      y.value = Math.max(0, y.value + e.changeY);
    })
    .onEnd((e) => {
      if (y.value > 120 || e.velocityY > 900) {
        fade.value = withTiming(0, { duration: 160 });
        y.value = withTiming(600, { duration: 180 }, (done) => {
          if (done) runOnJS(setOpen)(false);
        });
      } else y.value = withSpring(0, { damping: 22, stiffness: 240 });
    });

  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const backdrop = useAnimatedStyle(() => ({ opacity: fade.value }));

  return (
    <Modal
      visible={open}
      transparent
      animationType="none"
      onRequestClose={close}
      statusBarTranslucent
    >
      <Animated.View
        style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(5,10,30,0.55)' }, backdrop]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close" />
      </Animated.View>
      <Animated.View
        style={[
          styles.sheet,
          { backgroundColor: c.surface, paddingBottom: insets.bottom + space.lg },
          sheet,
        ]}
        accessibilityViewIsModal
      >
        <GestureDetector gesture={drag}>
          <View style={styles.handleArea}>
            <View style={[styles.handle, { backgroundColor: alpha(c.text, 0.2) }]} />
            <View style={styles.head}>
              <Text variant="title" style={{ flex: 1 }}>
                Create
              </Text>
              <Pressable
                onPress={close}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Close create"
                style={[styles.x, { backgroundColor: c.surfaceSunken }]}
              >
                <Ionicons name="close" size={20} color={c.text} />
              </Pressable>
            </View>
          </View>
        </GestureDetector>
        <ScrollView contentContainerStyle={{ paddingHorizontal: space.lg }} bounces={false}>
          <CreateGrid onPicked={() => setOpen(false)} />
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '86%',
    borderTopLeftRadius: radius.xl + 4,
    borderTopRightRadius: radius.xl + 4,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -6 },
    elevation: 16,
  },
  handleArea: { paddingTop: space.sm, paddingHorizontal: space.lg, paddingBottom: space.md },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, marginBottom: space.sm },
  head: { flexDirection: 'row', alignItems: 'center' },
  x: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
});
