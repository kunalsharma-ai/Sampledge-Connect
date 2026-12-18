import { useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { DELETE_ACTION_WORDS, deleteConfirmTitle, type DeleteAction } from '@sampledge/contracts';
import { Button } from './Button';
import { Text } from './Text';
import { radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';

/**
 * The phone's one delete confirmation (docs/delete-controls.md): "Delete 3 calls?", what the
 * action means, and the lines worth knowing first. A Modal, because Alert is a no-op on web.
 */
export function DeleteConfirm({
  visible,
  action = 'delete',
  count,
  singular,
  plural,
  details = [],
  confirmLabel,
  title,
  busy,
  onCancel,
  onConfirm,
  testID = 'delete-confirm',
}: {
  visible: boolean;
  action?: DeleteAction;
  count: number;
  singular: string;
  plural?: string;
  details?: string[];
  confirmLabel?: string;
  /** Overrides the counted title ("Clear your whole call log?"). */
  title?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  testID?: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const words = DELETE_ACTION_WORDS[action];
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!busy) onCancel();
      }}
    >
      <View style={styles.scrim}>
        <View
          testID={testID}
          style={[styles.sheet, { backgroundColor: c.surface, borderColor: c.border }]}
        >
          <Text variant="heading">
            {title ?? deleteConfirmTitle(action, count, singular, plural)}
          </Text>
          <Text tone="muted">{words.help}</Text>
          {details.map((d) => (
            <Text key={d} variant="meta" tone="muted">
              • {d}
            </Text>
          ))}
          <View style={styles.buttons}>
            <Button title="Cancel" kind="quiet" disabled={busy} onPress={onCancel} />
            <Button
              title={
                confirmLabel ??
                `${words.label} ${count === 1 ? singular : (plural ?? `${singular}s`)}`
              }
              icon="trash-outline"
              kind="danger"
              busy={busy}
              onPress={onConfirm}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

/** Select mode for phone lists with multi-select delete. */
export function useSelection() {
  const [on, setOn] = useState(false);
  const [ids, setIds] = useState<Set<string>>(new Set());
  return {
    on,
    ids,
    count: ids.size,
    start: () => setOn(true),
    stop: () => {
      setOn(false);
      setIds(new Set());
    },
    has: (id: string) => ids.has(id),
    toggle: (id: string) =>
      setIds((s) => {
        const n = new Set(s);
        if (n.has(id)) n.delete(id);
        else n.add(id);
        return n;
      }),
    setAll: (all: string[]) => setIds((s) => (s.size === all.length ? new Set() : new Set(all))),
  };
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    justifyContent: 'center',
    padding: space.lg,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  sheet: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
  },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm, flexWrap: 'wrap' },
});
