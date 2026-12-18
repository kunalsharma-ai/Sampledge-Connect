import { Ionicons } from '@expo/vector-icons';
import {
  DEFAULT_VOICE_EFFECT_PREFS,
  NORMAL_VOICE,
  VOICE_CUSTOM_MAX,
  VOICE_PRESETS,
  VOICE_PRESET_NAME_MAX,
  VOICE_SLIDER_INFO,
  isNormalVoice,
  newVoicePresetId,
  pushVoiceRecent,
  voicePreset,
  type VoiceEffectPrefs,
  type VoiceEffectSettings,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { voiceEffectsAvailable } from '../../modules/voice-effects';
import { Slider } from '../components/Slider';
import { Text } from '../components/Text';
import { useWorkspace } from '../state/AppProvider';
import { radius, space } from '../theme/themes';
import { setVoiceEffect, useVoiceEffect, voiceEffectActive } from './voiceEffects';
import { NoiseLevelPicker } from './NoiseCancellation';

const WHITE = '#FFFFFF';
const MUTED = 'rgba(255,255,255,0.65)';
const MY_COLORS = ['#0f766e', '#134e4a'] as const;

type Filter = 'all' | 'favourites' | 'recent' | 'mine';

interface Card {
  id: string;
  name: string;
  emoji: string;
  colors: readonly [string, string];
  settings: VoiceEffectSettings;
  mine: boolean;
}

/** My voice presets, favourites and recents, live (saved on my account, works offline). */
function useVoicePrefs(): [
  VoiceEffectPrefs,
  (f: (p: VoiceEffectPrefs) => VoiceEffectPrefs) => void,
] {
  const { engine } = useWorkspace();
  const [prefs, setPrefs] = useState<VoiceEffectPrefs>(DEFAULT_VOICE_EFFECT_PREFS);
  useEffect(() => {
    let live = true;
    void engine.getVoiceEffects().then((p) => live && setPrefs(p));
    const off = engine.events.on('voiceEffects', setPrefs);
    return () => {
      live = false;
      off();
    };
  }, [engine]);
  return [
    prefs,
    (f) => {
      const next = f(prefs);
      setPrefs(next);
      void engine.setVoiceEffects(next);
    },
  ];
}

/**
 * Voice effects in a call on the phone (voice and video). A compact sheet above the controls:
 * effect cards, the instant ON/OFF switch, favourites, recents, sliders and own presets. The
 * voice is changed by the phone itself; nothing is recorded or sent anywhere else.
 */
export function VoiceEffectsPanel({ onClose }: { onClose: () => void }) {
  const state = useVoiceEffect();
  const [prefs, save] = useVoicePrefs();
  const [filter, setFilter] = useState<Filter>('all');
  const [adjust, setAdjust] = useState(false);
  const [naming, setNaming] = useState<string | null>(null);
  const available = voiceEffectsAvailable();
  const active = voiceEffectActive(state);

  const cards: Card[] = useMemo(
    () => [
      ...VOICE_PRESETS.map((p) => ({ ...p, mine: false })),
      ...prefs.custom.map((c) => ({
        id: c.id,
        name: c.name,
        emoji: c.emoji,
        colors: MY_COLORS,
        settings: c.settings,
        mine: true,
      })),
    ],
    [prefs.custom],
  );
  const byId = (id: string) => cards.find((c) => c.id === id);
  const shown =
    filter === 'favourites'
      ? prefs.favourites.map(byId).filter((c): c is Card => !!c)
      : filter === 'recent'
        ? prefs.recents.map(byId).filter((c): c is Card => !!c)
        : filter === 'mine'
          ? cards.filter((c) => c.mine)
          : cards;

  const pick = (c: Card) => {
    setVoiceEffect({
      presetId: c.id,
      label: c.id === 'normal' ? 'Normal voice' : c.name,
      settings: c.settings,
      on: !isNormalVoice(c.settings),
    });
    if (c.id !== 'normal') save((p) => ({ ...p, recents: pushVoiceRecent(p.recents, c.id) }));
  };
  const slide = (patch: Partial<VoiceEffectSettings>) => {
    const settings = { ...state.settings, ...patch };
    const base = voicePreset(state.presetId);
    setVoiceEffect({
      presetId: 'custom',
      label: base && base.id !== 'normal' ? `${base.name} (adjusted)` : 'Custom voice',
      settings,
      on: !isNormalVoice(settings),
    });
  };
  const saveMine = (name: string) => {
    const id = newVoicePresetId();
    save((p) => ({
      ...p,
      custom: [...p.custom, { id, name: name.trim(), emoji: '✨', settings: state.settings }],
      recents: pushVoiceRecent(p.recents, id),
    }));
    setVoiceEffect({ presetId: id, label: name.trim() });
    setNaming(null);
  };

  return (
    <View style={styles.panel} accessibilityLabel="Voice effects" testID="voice-effects-panel">
      <View style={styles.row}>
        <Ionicons name="pulse" size={20} color="#C4B5FD" />
        <View style={{ flex: 1 }}>
          <Text variant="label" style={{ color: WHITE }}>
            Voice effects
          </Text>
          <Text variant="meta" style={{ color: MUTED, fontSize: 11 }}>
            Changed on this phone only. No AI, nothing recorded.
          </Text>
        </View>
        <Switch
          value={active}
          disabled={!available || isNormalVoice(state.settings)}
          onValueChange={(on) => setVoiceEffect({ on })}
          accessibilityLabel={active ? 'Turn voice effect off' : 'Turn voice effect on'}
          testID="voice-effects-switch"
        />
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
          <Ionicons name="close" size={22} color={WHITE} />
        </Pressable>
      </View>

      {/* Noise cancellation runs first, then any voice effect. */}
      <View style={styles.noise}>
        <Text variant="meta" style={{ color: WHITE, marginBottom: space.xs }}>
          Noise cancellation
        </Text>
        <NoiseLevelPicker dark accent="#7C3AED" onAccent={WHITE} muted={MUTED} />
      </View>

      {!available || state.error ? (
        <Text variant="meta" style={styles.warn}>
          {state.error ??
            'This version of the app can’t change voices yet. Update SampConnect to use voice effects.'}
        </Text>
      ) : null}

      <View
        style={[styles.status, active && { backgroundColor: 'rgba(124,58,237,0.3)' }]}
        accessibilityLiveRegion="polite"
        testID="voice-effects-status"
      >
        <Text variant="meta" style={{ color: WHITE, flex: 1 }} numberOfLines={1}>
          {active
            ? `Others hear: ${state.label}`
            : state.on || isNormalVoice(state.settings)
              ? 'Others hear your normal voice'
              : `Paused: ${state.label}`}
        </Text>
        {active ? (
          <Pressable
            onPress={() => pick({ ...VOICE_PRESETS[0]!, mine: false })}
            accessibilityRole="button"
            style={styles.chipBtn}
          >
            <Text variant="meta" style={{ color: WHITE, fontWeight: '700' }}>
              Normal voice
            </Text>
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6 }}
      >
        {(
          [
            ['all', 'All'],
            ['favourites', 'Favourites'],
            ['recent', 'Recent'],
            ['mine', 'My presets'],
          ] as const
        ).map(([k, label]) => (
          <Pressable
            key={k}
            onPress={() => setFilter(k)}
            accessibilityRole="tab"
            accessibilityState={{ selected: filter === k }}
            style={[styles.filter, filter === k && { backgroundColor: WHITE }]}
          >
            <Text variant="meta" style={{ color: filter === k ? '#111827' : WHITE }}>
              {label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      <ScrollView style={{ maxHeight: adjust ? 150 : 230 }}>
        <View style={styles.cards}>
          {shown.map((c) => {
            const selected = state.presetId === c.id;
            const fav = prefs.favourites.includes(c.id);
            return (
              <Pressable
                key={c.id}
                onPress={() => pick(c)}
                onLongPress={() =>
                  c.id !== 'normal' &&
                  save((p) => ({
                    ...p,
                    favourites: fav
                      ? p.favourites.filter((f) => f !== c.id)
                      : [c.id, ...p.favourites],
                  }))
                }
                disabled={!available && c.id !== 'normal'}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`${c.name}${fav ? ', favourite' : ''}`}
                accessibilityHint="Long press to add or remove from favourites"
                testID={`voice-effect-${c.id}`}
                style={{ width: '23.5%', opacity: !available && c.id !== 'normal' ? 0.4 : 1 }}
              >
                <LinearGradient
                  colors={[c.colors[0], c.colors[1]]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[styles.card, selected && { borderColor: WHITE }]}
                >
                  <View style={styles.row}>
                    <Text style={{ fontSize: 18, flex: 1 }}>{c.emoji}</Text>
                    {fav ? <Ionicons name="star" size={12} color="#FDE047" /> : null}
                  </View>
                  <Text numberOfLines={1} style={styles.cardName}>
                    {c.name}
                  </Text>
                </LinearGradient>
              </Pressable>
            );
          })}
          {!shown.length ? (
            <Text variant="meta" style={{ color: MUTED, padding: space.sm }}>
              {filter === 'favourites'
                ? 'Long press an effect to keep it here.'
                : filter === 'recent'
                  ? 'Effects you use show up here.'
                  : 'Adjust the sliders and save your own preset.'}
            </Text>
          ) : null}
        </View>
      </ScrollView>

      <Pressable onPress={() => setAdjust((a) => !a)} accessibilityRole="button" style={styles.row}>
        <Text variant="label" style={{ color: WHITE, flex: 1 }}>
          Adjust: pitch, depth, echo…
        </Text>
        <Ionicons name={adjust ? 'chevron-up' : 'chevron-down'} size={18} color={MUTED} />
      </Pressable>
      {adjust ? (
        <ScrollView style={{ maxHeight: 220 }} contentContainerStyle={{ gap: 4 }}>
          {VOICE_SLIDER_INFO.map((s) => (
            <View key={s.key}>
              <Text variant="meta" style={{ color: MUTED, fontSize: 11 }}>
                {s.label}
              </Text>
              <Slider
                value={state.settings[s.key]}
                min={s.min}
                max={s.max}
                step={1}
                label={s.label}
                valueText={`${state.settings[s.key]}${s.unit === '%' ? '%' : ' semitones'}`}
                onChange={(v) => available && slide({ [s.key]: v })}
              />
            </View>
          ))}
          <View style={[styles.row, { marginTop: 4 }]}>
            <Pressable
              onPress={() => {
                const base = voicePreset(state.presetId);
                if (base) pick({ ...base, mine: false });
                else setVoiceEffect({ presetId: 'normal', settings: NORMAL_VOICE, on: false });
              }}
              accessibilityRole="button"
              style={styles.chipBtn}
            >
              <Text variant="meta" style={{ color: WHITE }}>
                Reset
              </Text>
            </Pressable>
            {naming === null ? (
              <Pressable
                onPress={() => setNaming('')}
                disabled={isNormalVoice(state.settings) || prefs.custom.length >= VOICE_CUSTOM_MAX}
                accessibilityRole="button"
                style={[styles.chipBtn, { opacity: isNormalVoice(state.settings) ? 0.5 : 1 }]}
              >
                <Text variant="meta" style={{ color: WHITE }}>
                  Save as my preset
                </Text>
              </Pressable>
            ) : (
              <>
                <TextInput
                  autoFocus
                  value={naming}
                  maxLength={VOICE_PRESET_NAME_MAX}
                  onChangeText={setNaming}
                  placeholder="Preset name"
                  placeholderTextColor="rgba(255,255,255,0.45)"
                  accessibilityLabel="Preset name"
                  style={styles.input}
                  onSubmitEditing={() => naming.trim() && saveMine(naming)}
                />
                <Pressable
                  onPress={() => naming.trim() && saveMine(naming)}
                  accessibilityRole="button"
                  style={[styles.chipBtn, { backgroundColor: '#7C3AED' }]}
                >
                  <Text variant="meta" style={{ color: WHITE, fontWeight: '700' }}>
                    Save
                  </Text>
                </Pressable>
              </>
            )}
          </View>
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    marginHorizontal: space.md,
    padding: space.md,
    gap: space.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    backgroundColor: 'rgba(10,20,30,0.96)',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  noise: {
    paddingBottom: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  warn: {
    color: '#FCD58A',
    backgroundColor: 'rgba(245,158,11,0.15)',
    borderRadius: radius.md,
    padding: space.sm,
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderRadius: radius.md,
    paddingHorizontal: space.sm,
    paddingVertical: 6,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  chipBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  filter: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  card: {
    height: 58,
    borderRadius: radius.md,
    padding: 6,
    justifyContent: 'space-between',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  cardName: { color: WHITE, fontSize: 11, fontWeight: '700' },
  input: {
    flex: 1,
    height: 34,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    color: WHITE,
    paddingHorizontal: 10,
  },
});
