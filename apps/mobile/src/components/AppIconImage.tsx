import { appIconFrameCount, appIconSvg } from '@sampledge/design-tokens';
import { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useTheme } from '../theme/ThemeProvider';

const STEP_MS = 2400;

/**
 * A SampConnect icon variation, drawn from the same design as the shipped PNGs. Living colours
 * icons cross-fade through their colour frames (still when reduced motion is on or `still`).
 */
export function AppIconImage({
  id,
  size = 56,
  still,
}: {
  id: string;
  size?: number;
  still?: boolean;
}) {
  const { reducedMotion } = useTheme();
  const frames = still || reducedMotion ? 1 : appIconFrameCount(id);
  const xmls = useMemo(
    () => Array.from({ length: frames }, (_, f) => appIconSvg(id, { size, frame: f })),
    [id, size, frames],
  );
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (frames < 2) return;
    t.setValue(0);
    const loop = Animated.loop(
      Animated.timing(t, {
        toValue: frames,
        duration: STEP_MS * frames,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [frames, t]);
  return (
    <View
      style={{ width: size, height: size }}
      accessibilityIgnoresInvertColors
      testID={frames > 1 ? `app-icon-animated-${id}` : undefined}
    >
      <SvgXml xml={xmls[0]!} width={size} height={size} />
      {xmls.slice(1).map((xml, i) => {
        // Frame i+1 fades in around t = i+1 and out by i+2; frame 0 shows again at the loop end.
        const f = i + 1;
        const opacity = t.interpolate({
          inputRange: [f - 1, f - 0.5, f, f + 0.5, f + 1, frames],
          outputRange: [0, 1, 1, 1, 0, 0],
          extrapolate: 'clamp',
        });
        return (
          <Animated.View key={f} style={[StyleSheet.absoluteFill, { opacity }]}>
            <SvgXml xml={xml} width={size} height={size} />
          </Animated.View>
        );
      })}
    </View>
  );
}
