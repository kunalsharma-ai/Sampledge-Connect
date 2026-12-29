import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Path, Pattern, Rect } from 'react-native-svg';
import { modeColors, type ModeLook } from '@sampledge/contracts';

/** A profile's background pattern (dots, grid, waves, sparkle) drawn faintly behind its content. */
export function LookPattern({ look }: { look: ModeLook }) {
  if (look.pattern === 'none') return null;
  const [a, b, c] = modeColors(look).colors;
  const id = `lp-${look.pattern}`;
  const size =
    look.pattern === 'grid'
      ? 28
      : look.pattern === 'waves'
        ? 40
        : look.pattern === 'sparkle'
          ? 80
          : 18;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: 0.35 }]}>
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id={id} width={size} height={size} patternUnits="userSpaceOnUse">
            {look.pattern === 'dots' ? <Circle cx={9} cy={9} r={1.6} fill={b} /> : null}
            {look.pattern === 'grid' ? (
              <Path d={`M ${size} 0 L 0 0 0 ${size}`} stroke={b} strokeWidth={1} fill="none" />
            ) : null}
            {look.pattern === 'waves' ? (
              <Path d="M0 20 Q 10 10 20 20 T 40 20" stroke={c} strokeWidth={1.5} fill="none" />
            ) : null}
            {look.pattern === 'sparkle' ? (
              <>
                <Circle cx={16} cy={24} r={2} fill={c} />
                <Circle cx={56} cy={48} r={1.5} fill={a} />
                <Circle cx={36} cy={70} r={2.5} fill={b} />
              </>
            ) : null}
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}
