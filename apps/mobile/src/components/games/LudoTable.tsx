import { LUDO_GOAL } from '@sampledge/contracts';
import { StyleSheet, View } from 'react-native';
import { useDeep } from '../../lib/gameLook';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Text } from '../Text';
import { LudoBoard } from './CanvasBoard';
import type { LudoBoardProps } from './canvasBoardTypes';
import { LookSwitch } from './LookSwitch';

const HUES = ['#C6362F', '#238252', '#D49A1A', '#2261A8'];

/** Ludo on the phone: Ludo Royal in 3D with the players and the die button round it, or flat. */
export function LudoTable(p: LudoBoardProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { deep } = useDeep();
  const { view: v, names, myTurn, onMove } = p;
  return (
    <View style={{ width: '100%', gap: 8 }}>
      <LookSwitch />
      {deep ? (
        <View style={styles.names}>
          {names.map((n, k) => (
            <View
              key={k}
              style={[
                styles.name,
                {
                  backgroundColor: c.surfaceRaised,
                  borderColor: v.turn === k ? HUES[v.quads[k]!] : c.border,
                },
              ]}
            >
              <View style={[styles.dot, { backgroundColor: HUES[v.quads[k]!] }]} />
              <Text variant="label" numberOfLines={1}>
                {n} {v.tokens[k]!.filter((x) => x === LUDO_GOAL).length}/4
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      <LudoBoard {...p} />
      {deep ? (
        myTurn && v.dice === null ? (
          <Button title="Roll the die" icon="dice" onPress={() => onMove({ roll: true })} />
        ) : (
          <Text tone="muted" style={{ textAlign: 'center' }}>
            {myTurn
              ? `You rolled ${v.dice}. Tap a raised token to move it.`
              : v.last
                ? `${names[v.last.seat]} ${v.last.text}`
                : `${names[v.turn]}’s turn`}
          </Text>
        )
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  names: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' },
  name: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 2,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    maxWidth: '48%',
  },
  dot: { width: 12, height: 12, borderRadius: 6 },
});
