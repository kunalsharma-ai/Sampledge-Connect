import { Ionicons } from '@expo/vector-icons';
import {
  DEFAULT_VOICE_EFFECT_PREFS,
  NORMAL_VOICE,
  VOICE_CUSTOM_MAX,
  VOICE_GROUPS,
  VOICE_PRESETS,
  VOICE_PRESET_NAME_MAX,
  VOICE_SLIDER_INFO,
  isNormalVoice,
  newVoicePresetId,
  pushVoiceRecent,
  voicePreset,
  type VoiceEffectPrefs,
  type VoiceEffectSettings,
  type VoiceGroupId,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { Slider } from '../components/Slider';
import { Text } from '../components/Text';
import { playOnce } from '../lib/ringtone';
import { useWorkspace } from '../state/AppProvider';
import { radius, space } from '../theme/themes';
import {
  holdMicrophone,
  setVoiceEffect,
  useVoiceEffect,
  voiceChangerReady,
  voiceEffectActive,
} from './voiceEffects';
import { NoiseLevelPicker } from './NoiseCancellation';

const WHITE = '#FFFFFF';
const MUTED = 'rgba(255,255,255,0.65)';
const MY_COLORS = ['#0f766e', '#134e4a'] as const;

type Filter = 'all' | 'favourites' | 'recent' | 'mine' | VoiceGroupId;
/** The longest "hear it" clip (a voice with echo), plus loading. */
const CLIP_MS = 6500;

interface Card {
  id: string;
  name: string;
  description: string;
  group: VoiceGroupId | null;
  emoji: string;
  colors: readonly [string, string];
  settings: VoiceEffectSettings;
  mine: boolean;
}

/**
 * "Hear it": a ready-made clip of each voice from our own server (made with the same engine, see
 * scripts/render-voice-previews.mjs). My microphone is silent while it plays.
 */
function useVoiceClips() {
  const { engine } = useWorkspace();
  const [playing, setPlaying] = useState<string | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const end = () => {
    stop.current?.();
    stop.current = null;
    setPlaying(null);
  };
  useEffect(() => () => stop.current?.(), []);
  return {
    playing,
    toggle: (id: string) => {
      const again = playing === id;
      end();
      if (again) return;
      holdMicrophone(true);
      const silence = playOnce(engine.siteUrl(`/voice-effects/previews/${id}.mp3`), 100);
      const t = setTimeout(end, CLIP_MS);
      stop.current = () => {
        clearTimeout(t);
        silence();
        holdMicrophone(false);
      };
      setPlaying(id);
    },
  };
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
  const clips = useVoiceClips();
  const available = voiceChangerReady();
  const active = voiceEffectActive(state);

  const cards: Card[] = useMemo(
    () => [
      ...VOICE_PRESETS.map((p) => ({ ...p, mine: false })),
      ...prefs.custom.map((c) => ({
        id: c.id,
        name: c.name,
        description: 'My preset',
        group: null,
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
          : filter === 'all'
            ? cards
            : cards.filter((c) => c.group === filter);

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
            Tap play to hear a voice, tap a card to use it.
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
        style={{ flexGrow: 0, flexShrink: 0 }}
        contentContainerStyle={{ gap: 6 }}
      >
        {(
          [
            ['all', 'All'],
            ...VOICE_GROUPS.map((g) => [g.id, g.name] as const),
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

      <ScrollView style={{ maxHeight: adjust ? 170 : 320, flexShrink: 1 }}>
        <View style={styles.cards}>
          {shown.map((c) => {
            const selected = state.presetId === c.id;
            const fav = prefs.favourites.includes(c.id);
            const off = !available && c.id !== 'normal';
            return (
              <View key={c.id} style={{ width: '48.8%', opacity: off ? 0.75 : 1 }}>
                <Pressable
                  onPress={() => pick(c)}
                  disabled={off}
                  accessibilityRole="button"
                  accessibilityState={{ selected, disabled: off }}
                  accessibilityLabel={`${c.name}. ${c.description}`}
                  testID={`voice-effect-${c.id}`}
                >
                  <LinearGradient
                    colors={[c.colors[0], c.colors[1]]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={[styles.card, selected && { borderColor: WHITE }]}
                  >
                    <Text style={{ fontSize: 22 }}>{c.emoji}</Text>
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={styles.cardName}>
                        {c.name}
                      </Text>
                      <Text numberOfLines={2} style={styles.cardText}>
                        {c.description}
                      </Text>
                    </View>
                  </LinearGradient>
                </Pressable>
                {c.id !== 'normal' ? (
                  <Pressable
                    onPress={() =>
                      save((p) => ({
                        ...p,
                        favourites: fav
                          ? p.favourites.filter((f) => f !== c.id)
                          : [c.id, ...p.favourites],
                      }))
                    }
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel={
                      fav ? `Remove ${c.name} from favourites` : `Add ${c.name} to favourites`
                    }
                    style={styles.star}
                  >
                    <Ionicons
                      name={fav ? 'star' : 'star-outline'}
                      size={14}
                      color={fav ? '#FDE047' : WHITE}
                    />
                  </Pressable>
                ) : null}
                {c.mine ? null : (
                  <Pressable
                    onPress={() => clips.toggle(c.id)}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel={
                      clips.playing === c.id ? `Stop ${c.name}` : `Hear ${c.name}`
                    }
                    testID={`voice-hear-${c.id}`}
                    style={styles.play}
                  >
                    <Ionicons
                      name={clips.playing === c.id ? 'stop' : 'play'}
                      size={14}
                      color="#111827"
                    />
                  </Pressable>
                )}
              </View>
            );
          })}
          {!shown.length ? (
            <Text variant="meta" style={{ color: MUTED, padding: space.sm }}>
              {filter === 'favourites'
                ? 'Tap the star on a voice to keep it here.'
                : filter === 'recent'
                  ? 'Voices you use show up here.'
                  : 'Adjust the sliders and save your own preset.'}
            </Text>
          ) : null}
        </View>
      </ScrollView>

      <Pressable onPress={() => setAdjust((a) => !a)} accessibilityRole="button" style={styles.row}>
        <Text variant="label" style={{ color: WHITE, flex: 1 }}>
          Adjust: pitch, size, echo…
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
    flexShrink: 1,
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
    minHeight: 74,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: radius.md,
    paddingLeft: 8,
    paddingRight: 34,
    paddingVertical: 8,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  cardName: { color: WHITE, fontSize: 13, lineHeight: 17, fontWeight: '700' },
  cardText: { color: 'rgba(255,255,255,0.85)', fontSize: 11, lineHeight: 14 },
  star: { position: 'absolute', top: 8, right: 9 },
  play: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.92)',
  },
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
