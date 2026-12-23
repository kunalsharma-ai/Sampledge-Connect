import { View } from 'react-native';
import { useWorkspace } from '../state/AppProvider';
import { useKhRefused } from '../state/useKnowledge';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Button } from './Button';
import { Text } from './Text';

/** Text written on this phone that the server refused: nothing is dropped without asking. */
export function KhRefusedCard({ itemId }: { itemId?: string }) {
  const { theme } = useTheme();
  const { engine } = useWorkspace();
  const list = useKhRefused(itemId);
  return list.map((r) => (
    <View
      key={r.id}
      accessibilityRole="alert"
      style={{
        backgroundColor: alpha(theme.colors.warning, 0.12),
        borderRadius: radius.md,
        padding: space.md,
        gap: space.sm,
      }}
    >
      <Text variant="label">Not saved: {r.input.label}</Text>
      <Text variant="meta">{r.reason} Your text is kept on this phone.</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Button
          title="Keep as a new note"
          kind="quiet"
          onPress={() => void engine.khSettle(r.id, 'note')}
        />
        <Button
          title="Try again"
          kind="quiet"
          onPress={() => void engine.khSettle(r.id, 'retry')}
        />
        <Button
          title="Discard"
          kind="danger"
          onPress={() => void engine.khSettle(r.id, 'discard')}
        />
      </View>
    </View>
  ));
}
