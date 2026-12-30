import { coinSvg, type CoinFinish } from '@sampledge/contracts';
import { memo, useCallback, useEffect, useId, useState } from 'react';
import { Animated, Easing, Pressable, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeProvider';

/** The SampCoin, the same drawing as on the web (docs/sampcoin.md → The coin). */
export const SampCoin = memo(function SampCoin({
  size,
  finish = 'gold',
}: {
  size: number;
  finish?: CoinFinish;
}) {
  const id = `coin${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <View
      style={{ width: size, height: size }}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <SvgXml xml={coinSvg(id, finish)} width={size} height={size} />
    </View>
  );
});

/** Slices that give the coin its thickness while it turns. */
const EDGE = 7;

/**
 * The big coin of the wallet and of a win: it turns by itself, and once more when it is touched.
 * Drawn from flat layers, so it needs no 3D engine; still for people who asked for calm movement.
 */
export function TurningCoin({ size, loop = true }: { size: number; loop?: boolean }) {
  const { reducedMotion } = useTheme();
  const [turn] = useState(() => new Animated.Value(0));
  const start = useCallback(() => {
    turn.setValue(0);
    if (reducedMotion) return;
    const quick = Animated.timing(turn, {
      toValue: 2,
      duration: 1500,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    const slow = Animated.loop(
      Animated.timing(turn, {
        toValue: 3,
        duration: 7000,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    quick.start(({ finished }) => {
      if (!finished || !loop) return;
      turn.setValue(2);
      slow.start();
    });
  }, [turn, reducedMotion, loop]);
  useEffect(() => {
    start();
    return () => turn.stopAnimation();
  }, [start, turn]);
  const deg = (n: number) => `${n}deg`;
  const rotateY = turn.interpolate({ inputRange: [0, 3], outputRange: [deg(0), deg(1080)] });
  const steps = Array.from({ length: 25 }, (_, i) => i / 8);
  const thick = size * 0.075;
  return (
    <Pressable
      onPress={start}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size }}
      testID="sampcoin-turning"
    >
      {Array.from({ length: EDGE }, (_, i) => {
        // The layers lie behind each other; seen from the side they come apart.
        const back = i / (EDGE - 1) - 0.5;
        return (
          <Animated.View
            key={i}
            style={{
              position: 'absolute',
              transform: [
                { perspective: size * 6 },
                {
                  translateX: turn.interpolate({
                    inputRange: steps,
                    outputRange: steps.map((t) => Math.sin(t * Math.PI * 2) * thick * back),
                  }),
                },
                { rotateY },
              ],
              ...(i > 0 &&
                i < EDGE - 1 && {
                  width: size * 0.9,
                  height: size * 0.9,
                  left: size * 0.05,
                  top: size * 0.05,
                  borderRadius: size,
                  backgroundColor: '#a8620a',
                }),
            }}
          >
            {i === 0 || i === EDGE - 1 ? <SampCoin size={size} /> : null}
          </Animated.View>
        );
      })}
    </Pressable>
  );
}
