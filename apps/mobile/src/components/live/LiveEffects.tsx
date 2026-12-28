import { Ionicons } from '@expo/vector-icons';
import { wearsFilters } from '@sampledge/contracts';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FilterSheet } from '../../filters/FilterSheet';
import { useFeatureShown } from '../../lib/features';
import { useWorn } from '../../filters/worn';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';
import { StageButton } from './LiveBits';

/**
 * Face filters, beauty and backgrounds for my camera in Vibe Live: on the setup screen before
 * going live, and on the stage during it (docs/camera-filters.md). The sheet opens low, so my own
 * picture stays in view above it.
 */
export function LiveEffectsButton(p: { where: 'stage' | 'setup' }) {
  // The Console's switch "Face filters, backgrounds and effects".
  return useFeatureShown('calls.backgrounds') ? <EffectsButton {...p} /> : null;
}
function EffectsButton({ where }: { where: 'stage' | 'setup' }) {
  const { worn } = useWorn();
  const { theme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const on = open || wearsFilters(worn);
  const close = () => setOpen(false);
  return (
    <>
      {where === 'stage' ? (
        <StageButton
          icon="glasses"
          label="Filters"
          caption="Filters"
          off={on}
          onPress={() => setOpen(true)}
        />
      ) : (
        <Pressable
          onPress={() => setOpen(true)}
          accessibilityRole="button"
          testID="live-filters"
          style={[
            styles.setup,
            { borderColor: on ? c.accent : c.border, backgroundColor: c.surface },
          ]}
        >
          <Ionicons name="glasses" size={18} color={c.text} />
          <Text variant="label">Filters</Text>
        </Pressable>
      )}
      <Modal visible={open} transparent animationType="slide" onRequestClose={close}>
        <Pressable
          style={{ flex: 1 }}
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel="Close filters"
        />
        <View style={{ paddingBottom: insets.bottom + space.sm }}>
          <FilterSheet where="live" camOn onClose={close} />
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  setup: {
    minHeight: 44,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
});
