import { Ionicons } from '@expo/vector-icons';
import {
  COVER_ASPECT,
  COVER_FIT_LABELS,
  DEFAULT_COVER_FRAMING,
  MAX_COVER_ZOOM,
  MIN_COVER_ZOOM,
  panCover,
  type CoverFit,
  type CoverFraming,
} from '@sampledge/contracts';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { FramedImage } from '../../components/profile/ProfileCover';
import { Screen } from '../../components/Screen';
import { Slider } from '../../components/Slider';
import { Text } from '../../components/Text';
import { useWorkspace } from '../../state/AppProvider';
import { useRichProfile } from '../../state/hooks';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

/**
 * Frame your cover, the same as on the web: drag to choose what stays in view, zoom, and fill
 * the width or show the whole picture. Opened with a new picture (uri, width, height) or with
 * none to reframe the current cover.
 */
export default function CoverFramer() {
  const params = useLocalSearchParams<{
    uri?: string;
    width?: string;
    height?: string;
    /** A CareerSpace or SocialSphere cover (docs/identity.md) instead of the main one. */
    mode?: 'career' | 'social';
  }>();
  const { engine, selfId } = useWorkspace();
  const me = useRichProfile(selfId);
  const { theme } = useTheme();
  const c = theme.colors;
  const fresh = !!params.uri;
  const src = fresh ? params.uri! : (me?.bannerUrl ?? null);
  const size = fresh
    ? { width: Number(params.width) || 1500, height: Number(params.height) || 500 }
    : me?.bannerFraming
      ? { width: me.bannerFraming.width, height: me.bannerFraming.height }
      : null;
  const [f, setF] = useState<CoverFraming | null>(null);
  const framing: CoverFraming =
    f ??
    (!fresh && me?.bannerFraming
      ? {
          x: me.bannerFraming.x,
          y: me.bannerFraming.y,
          zoom: me.bannerFraming.zoom,
          fit: me.bannerFraming.fit,
        }
      : DEFAULT_COVER_FRAMING);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const boxW = useRef(1);
  const start = useRef<CoverFraming>(framing);
  const live = useRef(framing);
  live.current = framing;
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          start.current = live.current;
        },
        onPanResponderMove: (_e, g) => {
          if (!size) return;
          setF(panCover(start.current, size, g.dx / boxW.current, g.dy / boxW.current));
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [size?.width, size?.height],
  );

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      if (fresh && params.mode) await engine.setModeBanner(params.mode, params.uri!, framing);
      else if (fresh && size) await engine.setCover(params.uri!, size, framing);
      else await engine.frameCover(framing);
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={['bottom']}>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg }}>
        <Text tone="muted">
          Drag the picture to choose what shows. Everyone sees exactly this, on phones and
          computers, and can tap your cover to see the whole picture.
        </Text>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          {(['cover', 'contain'] as CoverFit[]).map((fit) => {
            const on = framing.fit === fit;
            return (
              <Pressable
                key={fit}
                onPress={() => setF({ ...framing, fit, zoom: 1 })}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                aria-checked={on}
                style={[
                  styles.fit,
                  {
                    borderColor: on ? c.accent : c.border,
                    backgroundColor: on ? alpha(c.accent, 0.12) : c.surface,
                  },
                ]}
              >
                <Ionicons
                  name={fit === 'cover' ? 'expand' : 'contract'}
                  size={18}
                  color={c.accent}
                />
                <Text variant="label">{COVER_FIT_LABELS[fit].label}</Text>
                <Text variant="meta" tone="muted">
                  {COVER_FIT_LABELS[fit].hint}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <View
          style={[styles.stage, { aspectRatio: COVER_ASPECT, borderColor: c.border }]}
          onLayout={(e) => (boxW.current = e.nativeEvent.layout.width || 1)}
          {...pan.panHandlers}
          accessibilityLabel="Cover preview. Drag to move."
          testID="cover-stage"
        >
          {src && size ? <FramedImage uri={src} framing={framing} size={size} /> : null}
          <View style={styles.hint} pointerEvents="none">
            <Ionicons name="move" size={13} color="#fff" />
            <Text variant="meta" style={{ color: '#fff' }}>
              Drag to reposition
            </Text>
          </View>
        </View>
        <View style={{ gap: 4 }}>
          <Text variant="label" tone="muted">
            Zoom · {Math.round(framing.zoom * 100)}%
          </Text>
          <Slider
            value={framing.zoom}
            min={MIN_COVER_ZOOM}
            max={MAX_COVER_ZOOM}
            step={0.05}
            onChange={(zoom) => setF({ ...framing, zoom })}
            label="Zoom"
            valueText={`${Math.round(framing.zoom * 100)}%`}
          />
        </View>
        {error ? (
          <Text variant="meta" tone="danger">
            {error}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button
            title="Reset"
            kind="quiet"
            icon="refresh"
            onPress={() => setF(DEFAULT_COVER_FRAMING)}
          />
          <Button
            title="Save cover"
            icon="checkmark"
            busy={busy}
            disabled={!src}
            onPress={() => void save()}
            style={{ flex: 1 }}
          />
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  fit: { flex: 1, gap: 4, padding: space.md, borderRadius: radius.lg, borderWidth: 1 },
  stage: {
    width: '100%',
    overflow: 'hidden',
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    backgroundColor: '#000',
  },
  hint: {
    position: 'absolute',
    left: 8,
    top: 8,
    flexDirection: 'row',
    gap: 4,
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
});
