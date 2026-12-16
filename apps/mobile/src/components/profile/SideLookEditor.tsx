import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, TextInput, View } from 'react-native';
import {
  DEFAULT_MODE_LOOKS,
  MODE_CARD_LABELS,
  MODE_CARD_STYLES,
  MODE_LOOK_PRESETS,
  MODE_PALETTES,
  MODE_PALETTE_IDS,
  MODE_PATTERNS,
  MODE_PATTERN_LABELS,
  MODE_SHAPES,
  MODE_SHAPE_LABELS,
  PROFILE_MODE_INFO,
  companyHost,
  modeColors,
  type ModeLook,
  type MyRichProfile,
  type ProfileMode,
} from '@sampledge/contracts';
import { prepareCoverFile } from '../../lib/bannerImage';
import { useWorkspace } from '../../state/AppProvider';
import { alpha, radius, space, type as typeScale } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Avatar } from '../Avatar';
import { Button } from '../Button';
import { Text } from '../Text';
import { ProfileCover } from './ProfileCover';

/** Accent colours you can pick instead of the palette's own (phones have no colour wheel). */
const ACCENTS = [
  '#4f46e5',
  '#0284c7',
  '#0d9488',
  '#15803d',
  '#ca8a04',
  '#ea580c',
  '#e11d48',
  '#db2777',
  '#9333ea',
  '#475569',
];

/**
 * One side's own cover, link and look on the phone (same as the web's SideLook): live preview,
 * ready-made looks, palettes, accent, cards, corners and background. docs/identity.md.
 */
export function SideLookEditor({
  mode,
  me,
  offline,
  onDone,
  onError,
}: {
  mode: ProfileMode;
  me: MyRichProfile;
  offline: boolean;
  onDone: (text: string) => void;
  onError: (e: unknown) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const info = PROFILE_MODE_INFO[mode];
  const saved = me.modes?.look?.[mode] ?? DEFAULT_MODE_LOOKS[mode];
  const savedLink = me.modes?.link?.[mode] ?? null;
  const [look, setLook] = useState<ModeLook>(saved);
  const [url, setUrl] = useState(savedLink?.url ?? '');
  const [label, setLabel] = useState(savedLink?.label ?? '');
  const [busy, setBusy] = useState<string | null>(null);
  const colors = modeColors(look);
  const ownBanner = me.identity?.banners?.[mode] ?? null;
  const dirty =
    JSON.stringify(look) !== JSON.stringify(saved) ||
    url.trim() !== (savedLink?.url ?? '') ||
    label.trim() !== (savedLink?.label ?? '');
  const input = [
    typeScale.body,
    styles.input,
    { color: c.text, backgroundColor: c.surfaceSunken, borderColor: c.border },
  ];

  const pickCover = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    const a = r.canceled ? null : r.assets[0];
    if (!a) return;
    const f = await prepareCoverFile(a.uri, a.width, a.height);
    router.push({
      pathname: '/profile/cover',
      params: { uri: f.uri, width: String(f.width), height: String(f.height), mode },
    });
  };
  const run = async (key: string, fn: () => Promise<void>, text: string) => {
    setBusy(key);
    try {
      await fn();
      onDone(text);
    } catch (e) {
      onError(e);
    } finally {
      setBusy(null);
    }
  };
  const save = () =>
    void run(
      'save',
      () =>
        engine.updateRichProfile({
          modes: {
            look: { [mode]: look },
            link: { [mode]: url.trim() ? { url: url.trim(), label: label.trim() || null } : null },
          },
        }),
      `${info.name} look saved`,
    );

  const chips = <K extends string>(
    title: string,
    options: readonly K[],
    labels: Record<K, string>,
    value: K,
    set: (v: K) => void,
  ) => (
    <View style={{ gap: 6 }}>
      <Text variant="label" tone="muted">
        {title}
      </Text>
      <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel={title}>
        {options.map((o) => {
          const on = o === value;
          return (
            <Pressable
              key={o}
              onPress={() => set(o)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              style={[
                styles.chip,
                {
                  borderColor: on ? colors.accent : c.border,
                  backgroundColor: on ? alpha(colors.accent, 0.16) : 'transparent',
                },
              ]}
            >
              <Text variant="meta" style={{ color: on ? c.text : c.textMuted }}>
                {labels[o]}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  return (
    <View
      style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}
      testID={`side-look-${mode}`}
    >
      {/* Live preview */}
      <View>
        <ProfileCover
          uri={ownBanner?.url ?? me.bannerUrl}
          framing={ownBanner?.framing ?? me.bannerFraming}
          seed={me.displayName + mode}
          testID={`side-look-cover-${mode}`}
        >
          <LinearGradient
            colors={['transparent', 'rgba(0,0,0,0.55)']}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.previewRow}>
            <Avatar
              name={me.displayName}
              uri={me.identity?.photos[mode] ?? me.avatarUrl}
              size={44}
            />
            <View style={{ gap: 3 }}>
              <Text variant="bodyStrong" style={{ color: '#fff' }}>
                {info.name}
              </Text>
              {url.trim() ? (
                <LinearGradient
                  colors={colors.colors}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.linkPill}
                >
                  <Ionicons name="link" size={12} color={colors.ink} />
                  <Text variant="meta" style={{ color: colors.ink, fontWeight: '700' }}>
                    {label.trim() || companyHost(url) || url}
                  </Text>
                </LinearGradient>
              ) : null}
            </View>
          </View>
        </ProfileCover>
        <LinearGradient
          colors={colors.colors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={{ height: 4 }}
        />
      </View>

      <View style={{ padding: space.lg, gap: space.md }}>
        <Text variant="heading">{info.name}</Text>
        <Text variant="meta" tone="muted">
          {ownBanner ? 'This side has its own cover.' : 'This side uses your main cover.'}
        </Text>
        <View style={styles.wrap}>
          <Button
            title={ownBanner ? 'Change cover' : 'Add a cover for this side'}
            kind="quiet"
            icon="image-outline"
            disabled={offline || !!busy}
            onPress={() => void pickCover().catch(onError)}
          />
          {ownBanner ? (
            <Button
              title="Use main cover"
              kind="quiet"
              icon="refresh-outline"
              busy={busy === 'cover'}
              disabled={offline}
              onPress={() =>
                void run(
                  'cover',
                  () => engine.setModeBanner(mode, null),
                  `${info.name} uses your main cover`,
                )
              }
            />
          ) : null}
        </View>

        <Text variant="label" tone="muted">
          Link on {info.name}
        </Text>
        <TextInput
          value={url}
          onChangeText={setUrl}
          autoCapitalize="none"
          keyboardType="url"
          maxLength={300}
          placeholder={mode === 'career' ? 'https://your-portfolio.com' : 'https://linktr.ee/you'}
          placeholderTextColor={c.textSubtle}
          accessibilityLabel={`Link on ${info.name}`}
          style={input}
          testID={`mode-link-${mode}`}
        />
        <TextInput
          value={label}
          onChangeText={setLabel}
          maxLength={40}
          placeholder={mode === 'career' ? 'Button text: Portfolio' : 'Button text: My links'}
          placeholderTextColor={c.textSubtle}
          accessibilityLabel="Button text"
          style={input}
        />
        {url.trim() ? (
          <Pressable onPress={() => void Linking.openURL(url.trim())}>
            <Text variant="meta" tone="accent">
              Test the link
            </Text>
          </Pressable>
        ) : null}

        <Text variant="label" tone="muted">
          Ready-made looks
        </Text>
        <View style={styles.wrap}>
          {[
            ...MODE_LOOK_PRESETS.filter((x) => x.for === mode),
            ...MODE_LOOK_PRESETS.filter((x) => x.for !== mode),
          ].map((x) => {
            const on = JSON.stringify(x.look) === JSON.stringify(look);
            return (
              <Pressable
                key={x.id}
                onPress={() => setLook(x.look)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                testID={`look-preset-${mode}-${x.id}`}
                style={[styles.preset, { borderColor: on ? colors.accent : c.border }]}
              >
                <LinearGradient
                  colors={modeColors(x.look).colors}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.dot}
                />
                <Text variant="meta">{x.name}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text variant="label" tone="muted">
          Colours
        </Text>
        <View style={styles.wrap}>
          {MODE_PALETTE_IDS.map((id) => {
            const on = look.palette === id;
            return (
              <Pressable
                key={id}
                onPress={() => setLook((l) => ({ ...l, palette: id, accent: null }))}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={MODE_PALETTES[id].name}
                style={[styles.swatchRing, { borderColor: on ? c.text : 'transparent' }]}
              >
                <LinearGradient
                  colors={MODE_PALETTES[id].colors}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.swatch}
                />
              </Pressable>
            );
          })}
        </View>
        <Text variant="label" tone="muted">
          Accent
        </Text>
        <View style={styles.wrap}>
          <Pressable
            onPress={() => setLook((l) => ({ ...l, accent: null }))}
            style={[styles.chip, { borderColor: look.accent ? c.border : colors.accent }]}
          >
            <Text variant="meta">Palette colour</Text>
          </Pressable>
          {ACCENTS.map((a) => (
            <Pressable
              key={a}
              onPress={() => setLook((l) => ({ ...l, accent: a }))}
              accessibilityRole="radio"
              accessibilityState={{ checked: look.accent === a }}
              accessibilityLabel={`Accent ${a}`}
              style={[
                styles.swatchRing,
                { borderColor: look.accent === a ? c.text : 'transparent' },
              ]}
            >
              <View style={[styles.swatch, { backgroundColor: a, width: 24, height: 24 }]} />
            </Pressable>
          ))}
        </View>
        {chips('Cards', MODE_CARD_STYLES, MODE_CARD_LABELS, look.cards, (cards) =>
          setLook((l) => ({ ...l, cards })),
        )}
        {chips('Corners', MODE_SHAPES, MODE_SHAPE_LABELS, look.shape, (shape) =>
          setLook((l) => ({ ...l, shape })),
        )}
        {chips('Background', MODE_PATTERNS, MODE_PATTERN_LABELS, look.pattern, (pattern) =>
          setLook((l) => ({ ...l, pattern })),
        )}
        <View style={[styles.wrap, { justifyContent: 'flex-end' }]}>
          <Button
            title="Undo"
            kind="quiet"
            disabled={!dirty}
            onPress={() => {
              setLook(saved);
              setUrl(savedLink?.url ?? '');
              setLabel(savedLink?.label ?? '');
            }}
          />
          <Button
            title={`Save ${info.name} look`}
            icon="checkmark"
            busy={busy === 'save'}
            disabled={!dirty}
            onPress={save}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  previewRow: {
    position: 'absolute',
    left: space.md,
    bottom: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  linkPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  input: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  preset: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 4,
    paddingLeft: 4,
    paddingRight: 10,
  },
  dot: { width: 22, height: 22, borderRadius: 11 },
  swatchRing: { padding: 2, borderRadius: 999, borderWidth: 2 },
  swatch: { width: 30, height: 30, borderRadius: 999 },
});
