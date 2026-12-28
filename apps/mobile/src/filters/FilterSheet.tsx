import { Ionicons } from '@expo/vector-icons';
import {
  CALL_LOOK_FILTERS,
  DEFAULT_CALL_APPEARANCE,
  FACE_FILTERS,
  FILTER_FAVOURITES_MAX,
  FILTER_SLOTS,
  isNeutralAppearance,
  wearsFilters,
  type CallAppearance,
  type CallBackgroundChoice,
  type CallBackgroundState,
  type FaceFilter,
  type FilterSlot,
} from '@sampledge/contracts';
import { createLocalVideoTrack, type LocalVideoTrack } from 'livekit-client';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { cameraEffectsAvailable } from '../../modules/camera-effects';
import { CallVideo } from '../calls/CallVideo';
import { localPicture } from '../calls/useLiveMedia';
import { setCameraProcessor } from '../calls/useCameraEffects';
import { CallBackgroundPreview } from '../components/CallBackgroundPreview';
import { Slider } from '../components/Slider';
import { Text } from '../components/Text';
import { PRESET_GROUPS, callBackgroundLabel, sameChoice } from '../lib/callBackground';
import { useWorkspace } from '../state/AppProvider';
import { useCallBackground } from '../state/useCallBackground';
import { radius, space } from '../theme/themes';
import { FILTER_BUTTONS } from './filterImages';
import { setFilterSaver, setLiveBackground, tapFilter, useWorn, wearFilters } from './worn';

type Tab = 'favourites' | FilterSlot | 'looks' | 'sliders' | 'background';
const TABS: { id: Tab; name: string }[] = [
  { id: 'favourites', name: 'Favourites' },
  ...FILTER_SLOTS,
  { id: 'looks', name: 'Colours' },
  { id: 'sliders', name: 'Beauty' },
  { id: 'background', name: 'Background' },
];
type SliderKey = Exclude<keyof CallAppearance, 'filter'>;
const SLIDERS: { key: SliderKey; label: string; min: number }[] = [
  { key: 'smoothing', label: 'Skin smoothing', min: 0 },
  { key: 'lowLight', label: 'Low light', min: 0 },
  { key: 'sharpness', label: 'Sharpness', min: 0 },
  { key: 'faceSlim', label: 'Slim face', min: 0 },
  { key: 'eyes', label: 'Bigger eyes', min: 0 },
  { key: 'nose', label: 'Slim nose', min: 0 },
  { key: 'brightness', label: 'Brightness', min: -100 },
  { key: 'contrast', label: 'Contrast', min: -100 },
  { key: 'saturation', label: 'Saturation', min: -100 },
  { key: 'warmth', label: 'Warmth', min: -100 },
];
const WHITE = '#FFFFFF';
const MUTED = 'rgba(255,255,255,0.72)';
/** Waits this long after the last move of a slider, so dragging saves one change. */
const SAVE_AFTER_MS = 250;

/** My look, changed at once here and saved a moment later. */
function useLook(
  state: CallBackgroundState | null,
): [CallAppearance, (next: CallAppearance) => void] {
  const { engine } = useWorkspace();
  const [draft, setDraft] = useState<CallAppearance | null>(null);
  const waiting = useRef<{ timer: ReturnType<typeof setTimeout>; save: () => void } | null>(null);
  useEffect(() => {
    if (!waiting.current) setDraft(null);
  }, [state]);
  // Closed in the middle of a change: it is saved, not lost.
  useEffect(
    () => () => {
      if (!waiting.current) return;
      clearTimeout(waiting.current.timer);
      waiting.current.save();
    },
    [],
  );
  return [
    draft ?? state?.appearance ?? DEFAULT_CALL_APPEARANCE,
    (next) => {
      setDraft(next);
      if (waiting.current) clearTimeout(waiting.current.timer);
      const save = () => {
        waiting.current = null;
        void engine.setCallAppearance(next);
      };
      waiting.current = { save, timer: setTimeout(save, SAVE_AFTER_MS) };
    },
  ];
}

let endPreview: (() => void) | null = null;
/** Call before the call's own camera opens: a phone gives its camera to one picture at a time. */
export const stopFilterPreview = () => endPreview?.();

/** My camera for me alone, while it is off for everyone else. */
function PrivatePreview() {
  const [track, setTrack] = useState<LocalVideoTrack | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const alive = useRef(true);
  const mine = useRef<LocalVideoTrack | null>(null);
  const stop = () => {
    mine.current?.stop();
    mine.current = null;
    setTrack(null);
  };
  useEffect(() => {
    alive.current = true;
    endPreview = stop;
    return () => {
      alive.current = false;
      endPreview = null;
      mine.current?.stop();
    };
  }, []);
  const start = async () => {
    try {
      const t = await createLocalVideoTrack({
        facingMode: 'user',
        resolution: { width: 1280, height: 720, frameRate: 30 },
      });
      if (!alive.current) return t.stop();
      mine.current = t;
      setCameraProcessor(t, true);
      setTrack(t);
      setNote(null);
    } catch {
      setNote('Allow the camera for SampConnect in your phone’s settings, then try again.');
    }
  };
  if (!track)
    return (
      <Pressable
        onPress={() => void start()}
        accessibilityRole="button"
        style={styles.try}
        testID="filter-preview-start"
      >
        <Ionicons name="videocam-outline" size={18} color={WHITE} />
        <Text variant="meta" style={{ color: WHITE, flexShrink: 1 }}>
          {note ?? 'Try them on: only you see it'}
        </Text>
      </Pressable>
    );
  return (
    <View style={styles.preview} testID="filter-preview">
      <CallVideo video={localPicture(track)} mirror />
      <Text variant="meta" style={styles.onlyYou}>
        Only you see this
      </Text>
      <Pressable
        onPress={stop}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Stop the preview"
        style={styles.stop}
      >
        <Ionicons name="close" size={16} color={WHITE} />
      </Pressable>
    </View>
  );
}

/**
 * Everything for my camera in one low sheet: face filters, colours, beauty and backgrounds. Each
 * kind is one row, so the video above stays in view.
 */
export function FilterSheet({
  where,
  camOn,
  note,
  onClose,
}: {
  /** In Vibe Live the background is for this broadcast only, and company rules don't apply. */
  where: 'call' | 'live';
  camOn: boolean;
  /** Something is in the way of filters here (Jitsi). `undefined`: ask this app build. */
  note?: string | null;
  onClose: () => void;
}) {
  const { engine } = useWorkspace();
  const state = useCallBackground();
  const { worn, saver, liveBackground } = useWorn();
  const [look, setLook] = useLook(state);
  const favourites = state?.filterFavourites ?? [];
  const [picked, setTab] = useState<Tab | null>(null);
  const tab = picked ?? (favourites.length ? 'favourites' : 'glasses');
  const [undo, setUndo] = useState<(() => void) | null>(null);

  const live = where === 'live';
  const locked = !live && !!state?.policy.enforceLogo;
  const background = live ? liveBackground : (state?.effective ?? { kind: 'none' });
  const choose = (c: CallBackgroundChoice) =>
    live ? setLiveBackground(c) : void engine.setCallBackground(c);
  const plainLook = isNeutralAppearance(look);
  const plainBackground = locked || background.kind === 'none';
  const any = wearsFilters(worn) || !plainLook || !plainBackground;
  const removeAll = () => {
    wearFilters({});
    if (!plainLook) setLook(DEFAULT_CALL_APPEARANCE);
    if (!plainBackground) choose({ kind: 'none' });
    setUndo(() => () => {
      wearFilters(worn);
      if (!plainLook) setLook(look);
      if (!plainBackground) choose(background);
      setUndo(null);
    });
  };

  const unavailable =
    note !== undefined
      ? note
      : cameraEffectsAvailable()
        ? null
        : 'This version of the app sends your camera as it is. Update SampConnect to use filters on this phone.';
  const faceTab = tab !== 'looks' && tab !== 'sliders' && tab !== 'background';
  const list =
    tab === 'favourites'
      ? favourites.flatMap((id) => FACE_FILTERS.filter((f) => f.id === id))
      : FACE_FILTERS.filter((f) => f.slot === tab);
  const star = (f: FaceFilter) =>
    void engine.setFilterFavourites(
      favourites.includes(f.id)
        ? favourites.filter((id) => id !== f.id)
        : [f.id, ...favourites].slice(0, FILTER_FAVOURITES_MAX),
    );

  return (
    <View style={styles.panel} accessibilityLabel="Filters" testID="filter-sheet">
      <View style={styles.row}>
        <Text variant="label" style={{ color: WHITE, flex: 1 }}>
          Filters
        </Text>
        <Pill
          icon="battery-half"
          title="Save battery"
          on={saver}
          onPress={() => setFilterSaver(!saver)}
        />
        {undo && !any ? (
          <Pill icon="arrow-undo" title="Undo" onPress={undo} />
        ) : (
          <Pill
            icon="close-circle-outline"
            title="Remove all"
            disabled={!any}
            onPress={removeAll}
          />
        )}
        <Pressable
          onPress={onClose}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Close filters"
        >
          <Ionicons name="close" size={22} color={MUTED} />
        </Pressable>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.strip}
        style={styles.fixed}
      >
        {TABS.map((t) => (
          <Pill
            key={t.id}
            title={t.name}
            on={tab === t.id}
            tab
            onPress={() => setTab(t.id)}
            testID={`filters-tab-${t.id}`}
          />
        ))}
      </ScrollView>
      {unavailable ? (
        <Text variant="meta" style={{ color: '#FCD58A' }} testID="filters-note">
          {unavailable}
        </Text>
      ) : !live && note === undefined && !camOn ? (
        <PrivatePreview />
      ) : null}
      {faceTab ? (
        list.length ? (
          <FlatList
            key={tab}
            horizontal
            data={list}
            keyExtractor={(f) => f.id}
            showsHorizontalScrollIndicator={false}
            style={styles.fixed}
            contentContainerStyle={styles.strip}
            extraData={[worn, favourites]}
            renderItem={({ item: f }) => (
              <FilterTile
                filter={f}
                on={worn[f.slot] === f.id}
                starred={favourites.includes(f.id)}
                onStar={() => star(f)}
              />
            )}
          />
        ) : (
          <Text variant="meta" style={styles.empty}>
            Tap the star on a filter and it is here on all your devices.
          </Text>
        )
      ) : tab === 'looks' ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.fixed}
          contentContainerStyle={styles.strip}
        >
          {CALL_LOOK_FILTERS.map((f) => (
            <Pill
              key={f.id}
              title={f.name}
              on={look.filter === f.id}
              onPress={() => setLook({ ...look, filter: f.id })}
              testID={`filter-look-${f.id}`}
            />
          ))}
        </ScrollView>
      ) : tab === 'sliders' ? (
        <ScrollView
          style={styles.sliders}
          contentContainerStyle={{ gap: space.sm, paddingHorizontal: 10 }}
        >
          {SLIDERS.map((s) => (
            <View key={s.key}>
              <View style={[styles.row, { justifyContent: 'space-between' }]}>
                <Text variant="meta" style={{ color: WHITE }}>
                  {s.label}
                </Text>
                <Text variant="meta" style={{ color: MUTED }}>
                  {look[s.key]}
                </Text>
              </View>
              <Slider
                value={look[s.key]}
                min={s.min}
                max={100}
                step={5}
                centered={s.min < 0}
                label={s.label}
                valueText={String(look[s.key])}
                onChange={(v) => setLook({ ...look, [s.key]: v })}
              />
            </View>
          ))}
        </ScrollView>
      ) : locked ? (
        <Text variant="meta" style={styles.empty}>
          Your organization uses its own background in every call.
        </Text>
      ) : state ? (
        <Backgrounds state={state} value={background} onPick={choose} />
      ) : null}
      {faceTab && !unavailable && wearsFilters(worn) ? (
        <Text variant="meta" style={{ color: MUTED }}>
          Turn towards the camera, with some light on your face. Tap again to take one off.
        </Text>
      ) : null}
    </View>
  );
}

function Pill({
  title,
  icon,
  on = false,
  tab,
  disabled,
  onPress,
  testID,
}: {
  title: string;
  icon?: keyof typeof Ionicons.glyphMap;
  on?: boolean;
  tab?: boolean;
  disabled?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const color = on ? '#0B1220' : WHITE;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={tab ? 'tab' : 'button'}
      accessibilityState={{ selected: on, disabled: !!disabled }}
      testID={testID}
      style={[styles.pill, on && { backgroundColor: WHITE }, disabled && { opacity: 0.4 }]}
    >
      {icon ? <Ionicons name={icon} size={14} color={color} /> : null}
      <Text variant="meta" style={{ color }}>
        {title}
      </Text>
    </Pressable>
  );
}

function FilterTile({
  filter,
  on,
  starred,
  onStar,
}: {
  filter: FaceFilter;
  on: boolean;
  starred: boolean;
  onStar: () => void;
}) {
  return (
    <View>
      <Pressable
        onPress={() => tapFilter(filter.id)}
        accessibilityRole="button"
        accessibilityLabel={filter.name}
        accessibilityState={{ selected: on }}
        testID={`filter-${filter.id}`}
        style={[styles.tile, on && { borderColor: '#F5B83D' }]}
      >
        <Image source={FILTER_BUTTONS[filter.id]} style={styles.picture} />
        <Text variant="meta" numberOfLines={1} style={styles.name}>
          {filter.name}
        </Text>
      </Pressable>
      <Pressable
        onPress={onStar}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={
          starred ? `Take ${filter.name} out of favourites` : `Add ${filter.name} to favourites`
        }
        testID={`filter-star-${filter.id}`}
        style={styles.star}
      >
        <Ionicons
          name={starred ? 'star' : 'star-outline'}
          size={15}
          color={starred ? '#F5B83D' : 'rgba(255,255,255,0.8)'}
        />
      </Pressable>
    </View>
  );
}

function Backgrounds({
  state,
  value,
  onPick,
}: {
  state: CallBackgroundState;
  value: CallBackgroundChoice;
  onPick: (c: CallBackgroundChoice) => void;
}) {
  const choices: { choice: CallBackgroundChoice; name: string }[] = [
    ...(['none', 'blur', 'logo'] as const).map((kind) => ({
      choice: { kind },
      name: callBackgroundLabel({ kind }),
    })),
    ...state.uploads.map((u) => ({
      choice: { kind: 'upload' as const, imageId: u.imageId },
      name: u.name,
    })),
    ...PRESET_GROUPS.flatMap((g) =>
      g.presets.map((p) => ({ choice: { kind: 'preset' as const, presetId: p.id }, name: p.name })),
    ),
  ];
  return (
    <FlatList
      horizontal
      data={choices}
      keyExtractor={(c) => JSON.stringify(c.choice)}
      showsHorizontalScrollIndicator={false}
      style={styles.fixed}
      contentContainerStyle={styles.strip}
      extraData={value}
      renderItem={({ item }) => {
        const on = sameChoice(item.choice, value);
        return (
          <Pressable
            onPress={() => onPick(item.choice)}
            accessibilityRole="button"
            accessibilityLabel={item.name}
            accessibilityState={{ selected: on }}
            style={[styles.tile, { width: 112 }, on && { borderColor: '#F5B83D' }]}
          >
            <CallBackgroundPreview choice={item.choice} state={state} style={{ width: 104 }} />
            <Text variant="meta" numberOfLines={1} style={styles.name}>
              {item.name}
            </Text>
          </Pressable>
        );
      }}
    />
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
    backgroundColor: 'rgba(13,20,36,0.96)',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  // A row in a column would otherwise take all the height there is.
  fixed: { flexGrow: 0, marginHorizontal: -space.md },
  strip: { gap: 6, paddingHorizontal: space.md, alignItems: 'center' },
  pill: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  tile: {
    width: 80,
    alignItems: 'center',
    gap: 3,
    padding: 3,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  picture: { width: 70, height: 70, borderRadius: radius.md, backgroundColor: '#33425F' },
  name: { color: WHITE, fontSize: 11, lineHeight: 15, maxWidth: '100%' },
  star: { position: 'absolute', top: 3, right: 3, padding: 4 },
  empty: { color: MUTED, textAlign: 'center', paddingVertical: space.lg },
  sliders: { maxHeight: 150 },
  try: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,255,255,0.3)',
  },
  preview: {
    alignSelf: 'center',
    width: 150,
    height: 190,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
  onlyYou: {
    position: 'absolute',
    left: 4,
    right: 4,
    bottom: 4,
    textAlign: 'center',
    fontSize: 11,
    lineHeight: 16,
    color: WHITE,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  stop: {
    position: 'absolute',
    top: 4,
    right: 4,
    padding: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
});
