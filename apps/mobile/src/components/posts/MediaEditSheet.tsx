import { Ionicons } from '@expo/vector-icons';
import {
  durationLabel,
  MEDIA_FILTERS,
  MEDIA_FILTER_LABEL,
  MIN_TRIM_MS,
  NO_LOOK,
  mediaLookMatrix,
  type MediaLook,
  type MediaTrim,
  type PostFormat,
} from '@sampledge/contracts';
import { FlipType, ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Chips } from '../Chips';
import { Slider } from '../Slider';
import { Text } from '../Text';
import { LookImage } from './LookImage';

export interface EditableItem {
  uri: string;
  mimeType: string;
  width?: number;
  height?: number;
  durationMs?: number;
  look: MediaLook | null;
  trim: MediaTrim | null;
  /** Crop and rotate make a new file: only for files not uploaded yet. */
  canCrop: boolean;
}

export interface MediaEditResult {
  /** A new picture (crop, rotate, flip) to upload instead. */
  uri?: string;
  width?: number;
  height?: number;
  look: MediaLook | null;
  trim: MediaTrim | null;
}

const RATIOS = [
  { key: 'original', label: 'Original', r: null },
  { key: '1:1', label: '1:1', r: 1 },
  { key: '4:5', label: '4:5', r: 4 / 5 },
  { key: '9:16', label: '9:16', r: 9 / 16 },
  { key: '16:9', label: '16:9', r: 16 / 9 },
] as const;
type RatioKey = (typeof RATIOS)[number]['key'];

const ADJUST = [
  { key: 'brightness', label: 'Brightness' },
  { key: 'contrast', label: 'Contrast' },
  { key: 'saturation', label: 'Saturation' },
  { key: 'warmth', label: 'Warmth' },
] as const;

const secs = (ms: number) => `${(Math.max(0, ms) / 1000).toFixed(1)} s`;

/**
 * The phone's media editor for the Create Post studio: crop to a shape, rotate and flip
 * photos (a new picture is made on the phone before upload); filters and colour adjustments
 * (kept with the post, the same colour matrix as the web); and the part of a video that plays.
 */
export function MediaEditSheet({
  item,
  format,
  maxSeconds = null,
  onClose,
  onApply,
}: {
  item: EditableItem | null;
  format: PostFormat;
  /** Longest played length for this format (admin rules); null = no limit. */
  maxSeconds?: number | null;
  onClose: () => void;
  onApply: (r: MediaEditResult) => void;
}) {
  return (
    <Modal visible={!!item} animationType="slide" onRequestClose={onClose}>
      {item ? (
        <Editor
          item={item}
          format={format}
          maxSeconds={maxSeconds}
          onClose={onClose}
          onApply={onApply}
        />
      ) : null}
    </Modal>
  );
}

function Editor({
  item,
  format,
  maxSeconds,
  onClose,
  onApply,
}: {
  item: EditableItem;
  format: PostFormat;
  maxSeconds: number | null;
  onClose: () => void;
  onApply: (r: MediaEditResult) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const video = item.mimeType.startsWith('video/');
  const [tab, setTab] = useState<'crop' | 'filters' | 'adjust' | 'trim'>(
    video ? 'trim' : item.canCrop ? 'crop' : 'filters',
  );
  const [look, setLook] = useState<MediaLook>(item.look ?? NO_LOOK);
  const [pic, setPic] = useState({ uri: item.uri, width: item.width, height: item.height });
  const [changed, setChanged] = useState(false);
  const [ratio, setRatio] = useState<RatioKey>('original');
  const [busy, setBusy] = useState(false);
  const duration = item.durationMs ?? 0;
  const [start, setStart] = useState(item.trim?.startMs ?? 0);
  const [end, setEnd] = useState(item.trim?.endMs ?? duration);

  const transform = async (fn: (ctx: ReturnType<typeof ImageManipulator.manipulate>) => void) => {
    setBusy(true);
    try {
      const ctx = ImageManipulator.manipulate(pic.uri);
      fn(ctx);
      const img = await ctx.renderAsync();
      const r = await img.saveAsync({ compress: 0.9, format: SaveFormat.JPEG });
      setPic({ uri: r.uri, width: r.width, height: r.height });
      setChanged(true);
    } finally {
      setBusy(false);
    }
  };
  const cropTo = (key: RatioKey) => {
    setRatio(key);
    const r = RATIOS.find((x) => x.key === key)?.r;
    const w = pic.width ?? 0;
    const h = pic.height ?? 0;
    if (!r || !w || !h) return;
    let cw = w;
    let ch = w / r;
    if (ch > h) {
      ch = h;
      cw = h * r;
    }
    void transform((ctx) =>
      ctx.crop({
        originX: Math.round((w - cw) / 2),
        originY: Math.round((h - ch) / 2),
        width: Math.round(cw),
        height: Math.round(ch),
      }),
    );
  };

  const played = end - start;
  const reelTooLong = maxSeconds !== null && played > (maxSeconds + 1) * 1000;
  const trim: MediaTrim | null =
    video && duration && (start > 0 || end < duration)
      ? { startMs: Math.round(start), endMs: Math.round(end) }
      : null;

  const tabs = [
    ...(!video && item.canCrop ? [{ key: 'crop' as const, label: 'Crop' }] : []),
    ...(video && duration ? [{ key: 'trim' as const, label: 'Trim' }] : []),
    { key: 'filters' as const, label: 'Filters' },
    { key: 'adjust' as const, label: 'Adjust' },
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.background }}>
      <View style={[styles.top, { borderBottomColor: c.border }]}>
        <Pressable onPress={onClose} accessibilityRole="button" hitSlop={10}>
          <Text tone="muted">Cancel</Text>
        </Pressable>
        <Text variant="title">{video ? 'Edit video' : 'Edit photo'}</Text>
        <Pressable
          onPress={() =>
            onApply({
              ...(changed ? { uri: pic.uri, width: pic.width, height: pic.height } : {}),
              look: mediaLookMatrix(look) ? look : null,
              trim,
            })
          }
          disabled={busy || reelTooLong}
          accessibilityRole="button"
          hitSlop={10}
        >
          <Text variant="label" style={{ color: reelTooLong ? c.textSubtle : c.accent }}>
            Done
          </Text>
        </Pressable>
      </View>

      <View style={styles.stage}>
        {video ? (
          <TrimmedPreview uri={item.uri} start={start} end={end} />
        ) : (
          <LookImage
            uri={pic.uri}
            look={look}
            contain
            style={{ width: '100%', height: '100%' }}
            accessibilityLabel="Photo preview"
          />
        )}
      </View>

      <View style={{ padding: space.lg, gap: space.md }}>
        <Chips label="Editor" options={tabs} selected={[tab]} onToggle={(k) => setTab(k)} />
        {tab === 'crop' ? (
          <View style={{ gap: space.md }}>
            <Chips
              label="Shape"
              options={RATIOS.map((r) => ({ key: r.key, label: r.label }))}
              selected={[ratio]}
              onToggle={cropTo}
            />
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Button
                title="Left"
                icon="arrow-undo"
                kind="quiet"
                disabled={busy}
                onPress={() => void transform((ctx) => ctx.rotate(-90))}
              />
              <Button
                title="Right"
                icon="arrow-redo"
                kind="quiet"
                disabled={busy}
                onPress={() => void transform((ctx) => ctx.rotate(90))}
              />
              <Button
                title="Flip"
                icon="swap-horizontal"
                kind="quiet"
                disabled={busy}
                onPress={() => void transform((ctx) => ctx.flip(FlipType.Horizontal))}
              />
            </View>
            {changed ? (
              <Button
                title="Start over"
                kind="quiet"
                onPress={() => {
                  setPic({ uri: item.uri, width: item.width, height: item.height });
                  setChanged(false);
                  setRatio('original');
                }}
              />
            ) : null}
          </View>
        ) : null}
        {tab === 'filters' ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              {MEDIA_FILTERS.map((f) => {
                const on = look.filter === f;
                return (
                  <Pressable
                    key={f}
                    onPress={() => setLook({ ...look, filter: f })}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    style={{ alignItems: 'center', gap: 4 }}
                  >
                    {video ? (
                      <View
                        style={[
                          styles.swatch,
                          {
                            borderColor: on ? c.accent : c.border,
                            backgroundColor: c.surfaceRaised,
                          },
                        ]}
                      >
                        <Ionicons name="color-filter-outline" size={22} color={c.textMuted} />
                      </View>
                    ) : (
                      <LookImage
                        uri={pic.uri}
                        look={{ ...NO_LOOK, filter: f }}
                        style={[styles.swatch, { borderColor: on ? c.accent : c.border }]}
                      />
                    )}
                    <Text variant="meta" tone={on ? undefined : 'muted'}>
                      {MEDIA_FILTER_LABEL[f]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        ) : null}
        {tab === 'adjust' ? (
          <View style={{ gap: space.md }}>
            {ADJUST.map((a) => (
              <View key={a.key} style={{ gap: 4 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text variant="label">{a.label}</Text>
                  <Text variant="meta" tone="subtle">
                    {Math.round(look[a.key] * 100)}
                  </Text>
                </View>
                <Slider
                  value={look[a.key]}
                  min={-1}
                  max={1}
                  step={0.05}
                  centered
                  label={a.label}
                  valueText={String(Math.round(look[a.key] * 100))}
                  onChange={(v) => setLook({ ...look, [a.key]: v })}
                />
              </View>
            ))}
          </View>
        ) : null}
        {tab === 'trim' && video ? (
          <View style={{ gap: space.md }}>
            <Text variant="label">Starts at {secs(start)}</Text>
            <Slider
              value={start}
              min={0}
              max={duration}
              step={100}
              label="Start"
              valueText={secs(start)}
              onChange={(v) => setStart(Math.min(v, end - MIN_TRIM_MS))}
            />
            <Text variant="label">Ends at {secs(end)}</Text>
            <Slider
              value={end}
              min={0}
              max={duration}
              step={100}
              label="End"
              valueText={secs(end)}
              onChange={(v) => setEnd(Math.max(v, start + MIN_TRIM_MS))}
            />
            <Text variant="meta" tone={reelTooLong ? 'danger' : 'subtle'}>
              Plays {secs(played)}
              {reelTooLong
                ? `. ${format === 'reel' ? 'Reels' : 'Videos'} are up to ${durationLabel(maxSeconds!)}.`
                : ''}
            </Text>
            <View
              style={[
                styles.hint,
                { backgroundColor: alpha(c.accent, 0.08), borderColor: c.border },
              ]}
            >
              <Text variant="meta" tone="muted">
                Choose a cover picture in the studio. Colour edits on video show on the web; the
                phone plays videos in their own colours.
              </Text>
            </View>
          </View>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

function TrimmedPreview({ uri, start, end }: { uri: string; start: number; end: number }) {
  const player = useVideoPlayer({ uri }, (p) => {
    p.loop = false;
    p.timeUpdateEventInterval = 0.25;
    p.muted = true;
  });
  useEffect(() => {
    player.currentTime = start / 1000;
  }, [player, start]);
  useEffect(() => {
    const sub = player.addListener('timeUpdate', (e: { currentTime: number }) => {
      if (e.currentTime >= end / 1000) player.currentTime = start / 1000;
    });
    return () => sub.remove();
  }, [player, start, end]);
  return (
    <VideoView
      player={player}
      style={{ width: '100%', height: '100%' }}
      contentFit="contain"
      nativeControls
    />
  );
}

const styles = StyleSheet.create({
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  stage: { flex: 1, backgroundColor: '#000', minHeight: 260 },
  swatch: { width: 64, height: 64, borderRadius: radius.md, borderWidth: 2, overflow: 'hidden' },
  hint: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: space.md },
});
