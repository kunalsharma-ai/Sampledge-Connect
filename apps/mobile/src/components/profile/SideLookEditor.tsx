import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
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
  companyHost,
  modeColors,
  type ModeLook,
  type MyRichProfile,
} from '@sampledge/contracts';
import { useWorkspace } from '../../state/AppProvider';
import { alpha, radius, space, type as typeScale } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Avatar } from '../Avatar';
import { Button } from '../Button';
import { Text } from '../Text';
import { ProfileCover } from './ProfileCover';
import { openAddress } from '../../lib/openAddress';

/** The two links; stored where each always was, so nothing is lost. */
const SIDES = ['social', 'career'] as const;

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
 * The profile's look and links on the phone (same as the web's ProfileLook): live preview,
 * ready-made looks, palettes, accent, cards, corners and background. docs/identity.md.
 */
export function SideLookEditor({
  me,
  offline,
  onDone,
  onError,
}: {
  me: MyRichProfile;
  offline: boolean;
  onDone: (text: string) => void;
  onError: (e: unknown) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const saved = me.modes?.look?.social ?? me.modes?.look?.career ?? DEFAULT_MODE_LOOKS.social;
  const savedLinks = SIDES.map((m) => ({
    url: me.modes?.link?.[m]?.url ?? '',
    label: me.modes?.link?.[m]?.label ?? '',
  }));
  const [look, setLook] = useState<ModeLook>(saved);
  const [links, setLinks] = useState(savedLinks);
  const setLink = (n: number, v: Partial<(typeof links)[number]>) =>
    setLinks((all) => all.map((l, i) => (i === n ? { ...l, ...v } : l)));
  const [busy, setBusy] = useState<string | null>(null);
  const colors = modeColors(look);
  const dirty =
    JSON.stringify(look) !== JSON.stringify(saved) ||
    links.some(
      (l, i) => l.url.trim() !== savedLinks[i]!.url || l.label.trim() !== savedLinks[i]!.label,
    );
  const input = [
    typeScale.body,
    styles.input,
    { color: c.text, backgroundColor: c.surfaceSunken, borderColor: c.border },
  ];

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
            look: { social: look },
            link: Object.fromEntries(
              SIDES.map((m, i) => {
                const url = links[i]!.url.trim();
                return [m, url ? { url, label: links[i]!.label.trim() || null } : null];
              }),
            ),
          },
        }),
      'Your profile look is saved',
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
      testID="profile-look"
    >
      {/* Live preview */}
      <View>
        <ProfileCover
          uri={me.bannerUrl}
          framing={me.bannerFraming}
          seed={me.displayName}
          testID="profile-look-cover"
        >
          <LinearGradient
            colors={['transparent', 'rgba(0,0,0,0.55)']}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.previewRow}>
            <Avatar name={me.displayName} uri={me.avatarUrl} size={44} />
            <View style={{ gap: 3 }}>
              <Text variant="bodyStrong" style={{ color: '#fff' }}>
                {me.displayName}
              </Text>
              {links[0]!.url.trim() ? (
                <LinearGradient
                  colors={colors.colors}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.linkPill}
                >
                  <Ionicons name="link" size={12} color={colors.ink} />
                  <Text variant="meta" style={{ color: colors.ink, fontWeight: '700' }}>
                    {links[0]!.label.trim() || companyHost(links[0]!.url) || links[0]!.url}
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
        <Text variant="heading">Links on your profile</Text>
        {links.map((l, i) => (
          <View key={SIDES[i]} style={{ gap: 6 }}>
            <TextInput
              value={l.url}
              onChangeText={(url) => setLink(i, { url })}
              autoCapitalize="none"
              keyboardType="url"
              maxLength={300}
              placeholder={i ? 'https://your-portfolio.com' : 'https://linktr.ee/you'}
              placeholderTextColor={c.textSubtle}
              accessibilityLabel={`Link ${i + 1}`}
              style={input}
              testID={`profile-link-${i + 1}`}
            />
            <TextInput
              value={l.label}
              onChangeText={(label) => setLink(i, { label })}
              maxLength={40}
              placeholder={i ? 'Button text: Portfolio' : 'Button text: My links'}
              placeholderTextColor={c.textSubtle}
              accessibilityLabel={`Button text ${i + 1}`}
              style={input}
            />
            {l.url.trim() ? (
              <Pressable onPress={() => void openAddress(l.url.trim())}>
                <Text variant="meta" tone="accent">
                  Test the link
                </Text>
              </Pressable>
            ) : null}
          </View>
        ))}

        <Text variant="label" tone="muted">
          Ready-made looks
        </Text>
        <View style={styles.wrap}>
          {MODE_LOOK_PRESETS.map((x) => {
            const on = JSON.stringify(x.look) === JSON.stringify(look);
            return (
              <Pressable
                key={x.id}
                onPress={() => setLook(x.look)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                testID={`look-preset-${x.id}`}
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
              setLinks(savedLinks);
            }}
          />
          <Button
            title="Save"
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
