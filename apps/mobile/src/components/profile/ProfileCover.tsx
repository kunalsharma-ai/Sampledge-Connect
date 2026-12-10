import { Ionicons } from '@expo/vector-icons';
import {
  COVER_ASPECT,
  DEFAULT_COVER_FRAMING,
  LEGACY_COVER_SIZE,
  coverRect,
  type CoverFraming,
  type CoverInfo,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState, type ReactNode } from 'react';
import { Image, Modal, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { bannerColors } from '../../lib/bannerImage';
import { alpha } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';

/** The framed picture inside its box (fills the parent; the parent clips). */
export function FramedImage({
  uri,
  framing,
  size,
  aspect = COVER_ASPECT,
}: {
  uri: string;
  framing: CoverFraming;
  size: { width: number; height: number };
  aspect?: number;
}) {
  const r = coverRect(framing, size, aspect);
  return (
    <>
      {framing.fit === 'contain' ? (
        <Image
          source={{ uri }}
          blurRadius={24}
          style={[StyleSheet.absoluteFill, { transform: [{ scale: 1.2 }] }]}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
        />
      ) : null}
      <Image
        source={{ uri }}
        resizeMode="stretch"
        style={{
          position: 'absolute',
          left: `${r.left}%`,
          top: `${r.top}%`,
          width: `${r.width}%`,
          height: `${r.height}%`,
        }}
        accessibilityIgnoresInvertColors
      />
    </>
  );
}

/** Drifting light over the gradient cover people have before they add a picture. */
function Glow() {
  const { reducedMotion } = useTheme();
  const x = useSharedValue(0);
  useEffect(() => {
    if (reducedMotion) return;
    x.value = withRepeat(
      withSequence(withTiming(40, { duration: 6000 }), withTiming(0, { duration: 6000 })),
      -1,
    );
  }, [x, reducedMotion]);
  const s = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        { position: 'absolute', left: -30, top: 10, width: 160, height: 160, borderRadius: 80 },
        { backgroundColor: 'rgba(255,255,255,0.16)' },
        s,
      ]}
    />
  );
}

/**
 * A profile cover at the shared 3:1 shape, framed as its owner chose (fill the width or the
 * whole picture on a blurred backdrop), the same as on the web. Tap opens the whole picture.
 */
export function ProfileCover({
  uri,
  framing,
  seed,
  style,
  onPress,
  children,
  testID = 'profile-banner',
}: {
  uri: string | null;
  framing: CoverInfo | null | undefined;
  seed: string;
  style?: ViewStyle;
  onPress?: () => void;
  children?: ReactNode;
  testID?: string;
}) {
  const f = framing ?? { ...DEFAULT_COVER_FRAMING, ...LEGACY_COVER_SIZE };
  return (
    <View
      style={[{ aspectRatio: COVER_ASPECT, width: '100%', overflow: 'hidden' }, style]}
      testID={testID}
    >
      <Pressable
        style={StyleSheet.absoluteFill}
        disabled={!onPress || !uri}
        onPress={onPress}
        accessibilityRole={onPress && uri ? 'imagebutton' : undefined}
        accessibilityLabel={onPress && uri ? 'View the whole cover photo' : undefined}
      >
        {uri ? (
          <Animated.View
            entering={FadeIn.duration(500)}
            style={[StyleSheet.absoluteFill, { backgroundColor: '#0b1220' }]}
          >
            <FramedImage uri={uri} framing={f} size={f} />
          </Animated.View>
        ) : (
          <LinearGradient
            colors={bannerColors(seed)}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          >
            <Glow />
          </LinearGradient>
        )}
        <LinearGradient
          pointerEvents="none"
          colors={[alpha('#000000', 0.1), 'transparent', alpha('#000000', 0.45)]}
          style={StyleSheet.absoluteFill}
        />
      </Pressable>
      {children}
    </View>
  );
}

/** A picture full screen (cover or profile photo). */
export function ImageViewer({
  uri,
  title,
  round,
  onClose,
}: {
  uri: string | null;
  title: string;
  round?: boolean;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [ratio, setRatio] = useState(1.6);
  useEffect(() => {
    if (uri && !round)
      Image.getSize(
        uri,
        (w, h) => h && setRatio(w / h),
        () => undefined,
      );
  }, [uri, round]);
  return (
    <Modal visible={!!uri} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        style={styles.viewer}
        onPress={onClose}
        accessibilityLabel="Close"
        testID="image-viewer"
      >
        {uri ? (
          <Animated.View
            entering={FadeIn.duration(250)}
            style={{ width: '100%', alignItems: 'center' }}
          >
            <Image
              source={{ uri }}
              resizeMode={round ? 'cover' : 'contain'}
              style={
                round
                  ? { width: 300, height: 300, borderRadius: 150 }
                  : { width: '100%', aspectRatio: ratio }
              }
              accessibilityLabel={title}
            />
          </Animated.View>
        ) : null}
        <Text style={{ color: '#fff', marginTop: 16 }}>{title}</Text>
        <View style={[styles.close, { top: insets.top + 12 }]}>
          <Ionicons name="close" size={24} color="#fff" />
        </View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  viewer: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  close: {
    position: 'absolute',
    right: 16,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
