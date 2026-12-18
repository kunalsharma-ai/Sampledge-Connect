import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import {
  DEFAULT_CALL_SOUND_PREFS,
  MISSED_SOUNDS,
  RINGTONES,
  callSoundName,
  type CallSoundPrefs,
} from '@sampledge/contracts';
import { NoiseLevelPicker } from '../../calls/NoiseCancellation';
import { Glass } from '../../components/Glass';
import { Screen } from '../../components/Screen';
import { Slider } from '../../components/Slider';
import { Text } from '../../components/Text';
import { playOnce } from '../../lib/ringtone';
import { useCallSounds } from '../../state/useCallSounds';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

type Key = 'voice' | 'video' | 'groupVoice' | 'groupVideo' | 'business' | 'missed';

const ROWS: { key: Key; title: string; hint: string }[] = [
  { key: 'voice', title: 'Voice calls', hint: 'One-to-one voice calls' },
  { key: 'video', title: 'Video calls', hint: 'One-to-one video calls' },
  { key: 'groupVoice', title: 'Group voice calls', hint: 'Groups and channels' },
  { key: 'groupVideo', title: 'Group video calls', hint: 'Groups and channels' },
  { key: 'business', title: 'Business calls', hint: 'Calls in your organization’s workspace' },
  { key: 'missed', title: 'Missed calls', hint: 'Plays once when a call rings out' },
];

/**
 * Ringtones and call sounds: a ringtone per kind of call with preview, the missed-call sound,
 * volume, vibration, mute incoming calls, the calling tone and restore defaults. Saved to the
 * account (works offline), so every device rings the same way. Works in both the work and the
 * personal (SampConnect Network) account.
 */
export default function CallSoundsSettings() {
  const { theme } = useTheme();
  const c = theme.colors;
  const [prefs, save] = useCallSounds();
  const [open, setOpen] = useState<Key | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const stop = useRef<() => void>(() => undefined);
  useEffect(() => () => stop.current(), []);
  const preview = (id: string) => {
    stop.current();
    if (id === 'none' || id === 'same' || playing === id) return setPlaying(null);
    stop.current = playOnce(id, prefs.volume);
    setPlaying(id);
  };

  const options = (key: Key) =>
    key === 'missed'
      ? [
          ...MISSED_SOUNDS.map((s) => ({ id: s.id, name: s.name, description: s.description })),
          { id: 'none', name: 'None', description: '' },
        ]
      : [
          ...(key === 'business'
            ? [
                {
                  id: 'same',
                  name: 'Same as personal',
                  description: 'Use the voice, video or group choice',
                },
              ]
            : []),
          ...RINGTONES.map((s) => ({ id: s.id, name: s.name, description: s.description })),
          { id: 'none', name: 'None (silent)', description: 'Shows the call without sound' },
        ];

  return (
    <Screen edges={[]}>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 80 }}>
        <Text tone="muted">
          SampConnect’s own ringtones. Pick one for each kind of call; tap play to hear it. Saved to
          your account and used on all your devices.
        </Text>
        <Glass style={[styles.card, { padding: space.md, gap: space.sm }]}>
          <Text variant="label">Noise cancellation</Text>
          <Text variant="meta" tone="muted">
            Cleans background noise out of your microphone in voice and video calls, on this phone
            only (no AI service, nothing recorded). Runs before any voice effect. Saved to your
            account.
          </Text>
          <NoiseLevelPicker accent={c.accent} onAccent={c.onAccent} muted={c.textMuted} />
        </Glass>
        <Glass style={styles.card}>
          {ROWS.map((r, i) => (
            <View
              key={r.key}
              style={
                i ? { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border } : undefined
              }
            >
              <Pressable
                style={styles.row}
                accessibilityRole="button"
                accessibilityLabel={`${r.title}: ${callSoundName(prefs[r.key])}`}
                onPress={() => setOpen(open === r.key ? null : r.key)}
              >
                <View style={{ flex: 1 }}>
                  <Text variant="label">{r.title}</Text>
                  <Text variant="meta" tone="muted">
                    {r.hint}
                  </Text>
                </View>
                <Text variant="meta" style={{ color: c.accent }}>
                  {callSoundName(prefs[r.key])}
                </Text>
                <Ionicons
                  name={open === r.key ? 'chevron-up' : 'chevron-down'}
                  size={16}
                  color={c.textMuted}
                />
              </Pressable>
              {open === r.key
                ? options(r.key).map((o) => {
                    const selected = prefs[r.key] === o.id;
                    return (
                      <Pressable
                        key={o.id}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        aria-checked={selected}
                        style={[styles.option, selected && { backgroundColor: c.surfaceRaised }]}
                        onPress={() => {
                          save({ [r.key]: o.id } as Partial<CallSoundPrefs>);
                          preview(o.id);
                        }}
                      >
                        <Ionicons
                          name={selected ? 'radio-button-on' : 'radio-button-off'}
                          size={18}
                          color={selected ? c.accent : c.textMuted}
                        />
                        <View style={{ flex: 1 }}>
                          <Text>{o.name}</Text>
                          {o.description ? (
                            <Text variant="meta" tone="muted">
                              {o.description}
                            </Text>
                          ) : null}
                        </View>
                        {o.id !== 'none' && o.id !== 'same' ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Play ${o.name}`}
                            hitSlop={8}
                            onPress={() => preview(o.id)}
                          >
                            <Ionicons
                              name={playing === o.id ? 'stop-circle' : 'play-circle'}
                              size={28}
                              color={c.accent}
                            />
                          </Pressable>
                        ) : null}
                      </Pressable>
                    );
                  })
                : null}
            </View>
          ))}
        </Glass>

        <Glass style={[styles.card, { padding: space.md, gap: space.md }]}>
          <Slider
            label="Ringtone volume"
            value={prefs.volume}
            min={0}
            max={100}
            step={5}
            valueText={`${prefs.volume}%`}
            onChange={(v) => save({ volume: Math.round(v) })}
          />
          <Toggle
            title="Vibrate when ringing"
            value={prefs.vibrate}
            onChange={(v) => save({ vibrate: v })}
          />
          <Toggle
            title="Mute incoming calls"
            hint="Calls still show, without sound"
            value={prefs.muteIncoming}
            onChange={(v) => save({ muteIncoming: v })}
          />
          <Toggle
            title="Calling tone"
            hint="A soft tone while the other side rings"
            value={prefs.ringback}
            onChange={(v) => save({ ringback: v })}
          />
        </Glass>

        <Pressable
          accessibilityRole="button"
          style={[styles.button, { borderColor: c.border }]}
          onPress={() => save(DEFAULT_CALL_SOUND_PREFS)}
        >
          <Ionicons name="refresh" size={16} color={c.text} />
          <Text variant="label">Restore default ringtones</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          style={[styles.button, { borderColor: c.border }]}
          onPress={() => router.push('/settings/call-test')}
        >
          <Ionicons name="pulse" size={16} color={c.text} />
          <Text variant="label">Test calls on this phone</Text>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}

function Toggle({
  title,
  hint,
  value,
  onChange,
}: {
  title: string;
  hint?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <View style={{ flex: 1 }}>
        <Text variant="label">{title}</Text>
        {hint ? (
          <Text variant="meta" tone="muted">
            {hint}
          </Text>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        accessibilityLabel={title}
        aria-checked={value}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: 10,
    paddingHorizontal: space.md,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
});
