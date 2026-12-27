import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

const KEYS = [
  ['add', 1 / 1.6, 'Zoom in'],
  ['remove', 1.6, 'Zoom out'],
  ['refresh', 0, 'Reset the view'],
] as const;
/** Zoom over the globe; 0 = back to where it started. */
export function ZoomKeys({ zoom }: { zoom: (k: number) => void }) {
  return (
    <View style={styles.box}>
      {KEYS.map(([icon, k, name]) => (
        <Pressable
          key={icon}
          onPress={() => zoom(k)}
          style={styles.key}
          accessibilityRole="button"
          accessibilityLabel={name}
        >
          <Ionicons name={icon} size={18} color="#0F172A" />
        </Pressable>
      ))}
    </View>
  );
}
const styles = StyleSheet.create({
  box: { position: 'absolute', right: 8, bottom: 14, gap: 6 },
  key: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#ffffffdd',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
