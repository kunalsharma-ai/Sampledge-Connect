import {
  DEFAULT_VOICE_EFFECT_PREFS,
  NOISE_LEVELS,
  NOISE_LEVEL_INFO,
  type NoiseLevel,
  type VoiceEffectPrefs,
} from '@sampledge/contracts';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { useWorkspace } from '../state/AppProvider';
import { radius, space } from '../theme/themes';
import { setCallNoiseLevel } from './voiceEffects';

/**
 * My noise cancellation level (Off / Standard / Strong), saved with my voice settings on my
 * account (works offline, synced to every device). Whenever it loads or changes, the call in
 * progress follows.
 */
export function useNoiseLevel(): [NoiseLevel, (level: NoiseLevel) => void] {
  const { engine } = useWorkspace();
  const [prefs, setPrefs] = useState<VoiceEffectPrefs>(DEFAULT_VOICE_EFFECT_PREFS);
  useEffect(() => {
    let live = true;
    const got = (p: VoiceEffectPrefs) => {
      if (!live) return;
      setPrefs(p);
      setCallNoiseLevel(p.noise);
    };
    void engine.getVoiceEffects().then(got);
    const off = engine.events.on('voiceEffects', got);
    return () => {
      live = false;
      off();
    };
  }, [engine]);
  return [
    prefs.noise,
    (noise) => {
      void engine.getVoiceEffects().then((p) => engine.setVoiceEffects({ ...p, noise }));
      setPrefs((p) => ({ ...p, noise }));
      setCallNoiseLevel(noise);
    },
  ];
}

/** Keeps the call's noise cancellation in step with my saved level. Mount on the call screen. */
export function NoiseLevelSync() {
  useNoiseLevel();
  return null;
}

/** Three-way picker; `dark` for the call screen's sheet. */
export function NoiseLevelPicker({
  dark,
  accent,
  onAccent,
  muted,
}: {
  dark?: boolean;
  accent: string;
  onAccent: string;
  muted: string;
}) {
  const [level, setLevel] = useNoiseLevel();
  return (
    <View testID="noise-cancellation">
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel="Noise cancellation"
        style={[
          styles.group,
          { backgroundColor: dark ? 'rgba(255,255,255,0.08)' : 'rgba(127,127,127,0.12)' },
        ]}
      >
        {NOISE_LEVELS.map((l) => {
          const on = level === l;
          return (
            <Pressable
              key={l}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              aria-checked={on}
              testID={`noise-${l}`}
              onPress={() => setLevel(l)}
              style={[styles.option, on && { backgroundColor: accent }]}
            >
              <Text
                variant="label"
                style={{ color: on ? onAccent : dark ? '#FFFFFF' : undefined, textAlign: 'center' }}
              >
                {NOISE_LEVEL_INFO[l].label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text variant="meta" style={{ color: muted, marginTop: space.xs }}>
        {NOISE_LEVEL_INFO[level].hint}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { flexDirection: 'row', borderRadius: radius.md, padding: 3, gap: 3 },
  option: { flex: 1, paddingVertical: 8, borderRadius: radius.md - 2 },
});
