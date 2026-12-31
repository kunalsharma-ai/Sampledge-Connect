import { Ionicons } from '@expo/vector-icons';
import {
  APPEARANCE_PRESETS,
  appFont,
  appIconById,
  chatDisplayOf,
  type Appearance,
} from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { ColorRow } from '../../components/ChatThemeBits';
import { Glass } from '../../components/Glass';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useTenantRole } from '../../state/hooks';
import { useAppearanceChoice } from '../../state/useAppearanceChoice';
import { useChatTheme } from '../../state/useChatTheme';
import { LookSurface } from '../../components/ChatThemeBits';
import {
  alpha,
  customTheme,
  PALETTE_IDS,
  PALETTES,
  paletteThemeId,
  radius,
  space,
  THEMES,
  type Theme,
} from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { useAppIcon } from '../../lib/appIcon';
import { AppIconImage } from '../../components/AppIconImage';
import { AppMock, ThemeTile } from '../../components/AppearanceTile';

type Mode = 'light' | 'dark' | 'system' | 'auto';
const MODES: { id: Mode; label: string; icon: keyof typeof Ionicons.glyphMap; hint: string }[] = [
  { id: 'light', label: 'Light', icon: 'sunny-outline', hint: 'Always light' },
  { id: 'dark', label: 'Dark', icon: 'moon-outline', hint: 'Always dark' },
  { id: 'system', label: 'System', icon: 'phone-portrait-outline', hint: 'Follows this phone' },
  { id: 'auto', label: 'Automatic', icon: 'time-outline', hint: 'By the clock' },
];
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const SWATCHES = [
  '#2563EB',
  '#3B82F6',
  '#0EA5E9',
  '#14B8A6',
  '#10B981',
  '#22C55E',
  '#84CC16',
  '#EAB308',
  '#F59E0B',
  '#F97316',
  '#EF4444',
  '#E11D48',
  '#EC4899',
  '#D946EF',
  '#A855F7',
  '#8B5CF6',
  '#6366F1',
  '#64748B',
  '#0F172A',
  '#B8860B',
] as const;

/**
 * Settings → Appearance & Personalisation: chat themes, app look (light/dark/automatic, theme
 * gallery, colour schemes, your own colours, text size, bubbles, corners, motion) and the app
 * icon. Saved to your account and applied at once on every device, in both your work and
 * personal accounts.
 */
export default function AppearanceScreen() {
  const t = useT();
  const { theme, org, orgThemeActive } = useTheme();
  const c = theme.colors;
  const { appearance, choose } = useAppearanceChoice();
  const role = useTenantRole();
  const locked = !!org?.enforceTheme;
  const chat = useChatTheme();
  const icon = useAppIcon();
  const [preset, setPreset] = useState<string | null>(null);
  const mode: Mode = appearance.schedule ? 'auto' : appearance.mode;
  const shown = theme.dark ? 'dark' : 'light';
  const [light, setLight] = useState(appearance.schedule?.light ?? '07:00');
  const [dark, setDark] = useState(appearance.schedule?.dark ?? '19:00');
  const custom = appearance.custom ?? { primary: '#5B8CFF', secondary: '#8B5CF6' };
  const pickMode = (m: Mode) =>
    m === 'auto'
      ? choose({ schedule: { light, dark }, mode: 'system' })
      : choose({
          schedule: null,
          mode: m,
          ...(appearance.palette === 'brand' ? { palette: 'sapphire' as const } : {}),
        });
  const selectedPreset = APPEARANCE_PRESETS.find((p) => p.id === (preset ?? appearance.presetId));

  return (
    <Screen edges={['bottom']}>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 80 }}>
        <Text tone="muted">
          Saved to your account and applied straight away on all your devices.
        </Text>
        <View style={{ gap: space.sm }}>
          <EntryRow
            title="Trinity Theme Studio"
            detail="A look of its own for the menu, your lists and the open chat or page"
            onPress={() => router.push('/settings/trinity' as Href)}
            testID="open-trinity"
            left={
              <View style={[styles.entryThumb, { backgroundColor: c.surfaceSunken }]}>
                <Ionicons name="color-palette-outline" size={20} color={c.accent} />
              </View>
            }
          />
          <EntryRow
            title="Chat themes"
            detail="Library, colours, gradients, emoji, your pictures, per-chat themes"
            onPress={() => router.push('/settings/chat-theme')}
            testID="open-chat-themes"
            left={
              chat.look ? (
                <LookSurface look={chat.look} style={styles.entryThumb}>
                  <View style={[styles.entryBubble, { backgroundColor: chat.look.bubbleOwn }]} />
                </LookSurface>
              ) : (
                <View style={[styles.entryThumb, { backgroundColor: c.surfaceSunken }]}>
                  <Ionicons name="chatbubbles-outline" size={20} color={c.accent} />
                </View>
              )
            }
          />
          <EntryRow
            title={t('Iconverse Studio')}
            detail={t('Change every icon: drawing, style, colours and movement, or a whole pack')}
            onPress={() => router.push('/settings/icons' as Href)}
            testID="open-icon-studio"
            left={
              <View style={[styles.entryThumb, { backgroundColor: c.surfaceSunken }]}>
                <Ionicons name="shapes-outline" size={20} color={c.accent} />
              </View>
            }
          />
          <EntryRow
            title="App icon"
            detail={`${appIconById(icon.current)?.name ?? 'Original'} · ${icon.supported ? 'tap to change' : 'see what this device allows'}`}
            onPress={() => router.push('/settings/app-icon')}
            testID="open-app-icon"
            left={<AppIconImage id={icon.current} size={48} />}
          />
          <EntryRow
            title="Occasion themes & greeting"
            detail="Festive looks that start by themselves, and the hello when the app opens"
            onPress={() => router.push('/settings/occasions' as Href)}
            testID="open-occasions"
            left={
              <View style={[styles.entryThumb, { backgroundColor: c.surfaceSunken }]}>
                <Ionicons name="sparkles-outline" size={20} color={c.accent} />
              </View>
            }
          />
        </View>

        {org ? <OrgCard /> : null}
        {locked ? (
          <Text variant="meta" tone="muted">
            {org?.organizationName} sets the colours for everyone. Text size, bubbles and motion are
            still yours.
          </Text>
        ) : null}

        <Section title="Light, dark & automatic">
          <View style={styles.grid4}>
            {MODES.map((m) => {
              const on = mode === m.id;
              return (
                <Pressable
                  key={m.id}
                  onPress={() => pickMode(m.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  aria-checked={on}
                  testID={`mode-${m.id}`}
                  style={[
                    styles.modeCard,
                    {
                      borderColor: on ? c.accent : c.border,
                      backgroundColor: on ? alpha(c.accent, 0.12) : 'transparent',
                    },
                  ]}
                >
                  <Ionicons name={m.icon} size={20} color={on ? c.accent : c.textMuted} />
                  <Text variant="label">{m.label}</Text>
                  <Text variant="meta" tone="subtle" numberOfLines={1}>
                    {m.hint}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {mode === 'auto' ? (
            <View style={styles.row}>
              {(
                [
                  ['Light from', light, setLight, 'light'],
                  ['Dark from', dark, setDark, 'dark'],
                ] as const
              ).map(([label, value, set, key]) => (
                <View key={key} style={{ flex: 1, gap: 4 }}>
                  <Text variant="meta" tone="muted">
                    {label}
                  </Text>
                  <TextInput
                    value={value}
                    onChangeText={(v) => {
                      set(v);
                      if (CLOCK.test(v))
                        choose({ schedule: { light, dark, [key]: v }, mode: 'system' });
                    }}
                    maxLength={5}
                    keyboardType="numbers-and-punctuation"
                    accessibilityLabel={`${label} (HH:MM)`}
                    style={[
                      styles.input,
                      {
                        color: c.text,
                        borderColor: CLOCK.test(value) ? c.border : c.danger,
                        backgroundColor: c.surfaceSunken,
                      },
                    ]}
                  />
                </View>
              ))}
            </View>
          ) : null}
        </Section>

        <Section title="Theme gallery" hint="Ready-made looks. Tap one to preview, then apply.">
          {selectedPreset ? (
            <Glass style={{ padding: space.md, gap: space.sm }}>
              <AppMock
                t={THEMES[paletteThemeId(selectedPreset.palette, selectedPreset.mode)]}
                big
              />
              <Text variant="bodyStrong">{selectedPreset.name}</Text>
              <Text variant="meta" tone="muted">
                {selectedPreset.description} · {selectedPreset.mode === 'dark' ? 'Dark' : 'Light'}
              </Text>
              <Pressable
                onPress={() =>
                  choose({
                    palette: selectedPreset.palette,
                    mode: selectedPreset.mode,
                    schedule: null,
                    custom: null,
                    bubbleStyle: selectedPreset.bubbleStyle,
                    presetId: selectedPreset.id,
                  })
                }
                disabled={locked}
                accessibilityRole="button"
                testID="apply-preset"
                style={[styles.apply, { backgroundColor: c.accent, opacity: locked ? 0.5 : 1 }]}
              >
                <Text variant="label" style={{ color: c.onAccent }}>
                  {appearance.presetId === selectedPreset.id
                    ? 'In use'
                    : `Apply ${selectedPreset.name}`}
                </Text>
              </Pressable>
            </Glass>
          ) : null}
          <View style={styles.grid}>
            {APPEARANCE_PRESETS.map((p) => (
              <ThemeTile
                key={p.id}
                t={THEMES[paletteThemeId(p.palette, p.mode)]}
                label={p.name}
                detail={p.mode === 'dark' ? 'Dark' : 'Light'}
                active={(preset ?? appearance.presetId) === p.id}
                onPress={() => setPreset(p.id)}
                testID={`preset-${p.id}`}
              />
            ))}
          </View>
        </Section>

        <Section
          title="Colour schemes"
          hint={`${PALETTE_IDS.length} palettes, each in light and dark.`}
        >
          <View style={styles.grid}>
            {PALETTE_IDS.map((p) => (
              <ThemeTile
                key={p}
                t={THEMES[paletteThemeId(p, shown)]}
                label={PALETTES[p].name}
                active={appearance.palette === p && !orgThemeActive}
                disabled={locked}
                onPress={() =>
                  choose({
                    palette: p,
                    mode:
                      appearance.palette === 'brand' || appearance.palette === 'custom'
                        ? shown
                        : appearance.mode,
                    custom: null,
                    presetId: null,
                  })
                }
                testID={`scheme-${p}`}
              />
            ))}
            {org ? (
              <ThemeTile
                t={customTheme({ primary: org.primary, secondary: org.secondary, dark: org.dark })}
                label={org.organizationName}
                active={appearance.palette === 'brand'}
                disabled={locked}
                onPress={() =>
                  choose({ palette: 'brand', mode: org.dark ? 'dark' : 'light', presetId: null })
                }
              />
            ) : null}
          </View>
        </Section>

        <Section
          title="Your own colours"
          hint="Pick a primary and a secondary colour. Contrast is kept readable automatically."
        >
          <Glass style={{ padding: space.md, gap: space.md }}>
            <AppMock t={customTheme({ ...custom, dark: shown === 'dark' })} big />
            <ColorRow
              label="Primary"
              value={custom.primary}
              swatches={SWATCHES}
              onChange={(v) =>
                !locked &&
                choose({
                  palette: 'custom',
                  custom: { ...custom, primary: v },
                  presetId: null,
                  mode: appearance.mode,
                })
              }
              testID="custom-primary"
            />
            <ColorRow
              label="Secondary"
              value={custom.secondary}
              swatches={SWATCHES}
              onChange={(v) =>
                !locked &&
                choose({
                  palette: 'custom',
                  custom: { ...custom, secondary: v },
                  presetId: null,
                  mode: appearance.mode,
                })
              }
            />
            {appearance.palette === 'custom' ? (
              <Text variant="meta" tone="accent">
                Your colours are in use.
              </Text>
            ) : null}
          </Glass>
        </Section>

        <Section title="Font">
          <Pressable
            onPress={() => router.push('/settings/font' as Href)}
            accessibilityRole="button"
            accessibilityLabel={`Font: ${appFont(appearance.font).name}`}
            testID="open-fonts"
            style={styles.fontRow}
          >
            <Text style={{ flex: 1 }}>{appFont(appearance.font).name}</Text>
            <Text variant="label" tone="accent">
              {t('Choose a font')}
            </Text>
          </Pressable>
        </Section>
        <Section title="Text size">
          <Segmented
            value={appearance.fontSize ?? 'medium'}
            options={[
              ['small', 'Small'],
              ['medium', 'Medium'],
              ['large', 'Large'],
              ['xlarge', 'Extra large'],
            ]}
            onChange={(v) => choose({ fontSize: v as Appearance['fontSize'] })}
            testID="font"
          />
        </Section>
        <Section title="Message bubbles">
          <Segmented
            value={appearance.bubbleStyle ?? 'classic'}
            options={[
              ['classic', 'Classic'],
              ['rounded', 'Rounded'],
              ['soft', 'Soft shadow'],
              ['square', 'Square'],
            ]}
            onChange={(v) => choose({ bubbleStyle: v as Appearance['bubbleStyle'] })}
            testID="bubbles"
          />
          <BubbleSample />
        </Section>
        <Section title="Corners">
          <Segmented
            value={appearance.corners ?? 'standard'}
            options={[
              ['sharp', 'Sharp'],
              ['standard', 'Standard'],
              ['round', 'Round'],
            ]}
            onChange={(v) => choose({ corners: v as Appearance['corners'] })}
          />
        </Section>
        <Section title="Interface density" hint="Compact fits more on screen (on bigger screens).">
          <Segmented
            value={appearance.density ?? 'comfortable'}
            options={[
              ['comfortable', 'Comfortable'],
              ['compact', 'Compact'],
            ]}
            onChange={(v) => choose({ density: v as Appearance['density'] })}
          />
        </Section>
        <Section
          title={t('Contrast')}
          hint={t('Stronger text and outlines, in the theme you already use.')}
        >
          <Segmented
            value={appearance.contrast ?? 'system'}
            options={[
              ['system', t('Like this phone')],
              ['more', t('High')],
              ['standard', t('Standard')],
            ]}
            onChange={(v) => choose({ contrast: v as Appearance['contrast'] })}
            testID="contrast"
          />
        </Section>
        <Section
          title={t('Times, dates & numbers')}
          hint={t('Automatic follows your language and this phone.')}
        >
          <Text variant="label">{t('Clock')}</Text>
          <Segmented
            value={appearance.clock ?? 'auto'}
            options={[
              ['auto', t('Automatic')],
              ['12h', t('12-hour')],
              ['24h', t('24-hour')],
            ]}
            onChange={(v) => choose({ clock: v === 'auto' ? null : (v as Appearance['clock']) })}
            testID="clock"
          />
          <Text variant="label">{t('Date order')}</Text>
          <Segmented
            value={appearance.dateOrder ?? 'auto'}
            options={[
              ['auto', t('Automatic')],
              ['dmy', '31/12/2026'],
              ['mdy', '12/31/2026'],
              ['ymd', '2026-12-31'],
            ]}
            onChange={(v) =>
              choose({ dateOrder: v === 'auto' ? null : (v as Appearance['dateOrder']) })
            }
            testID="date-order"
            wrap
          />
          <Text variant="label">{t('Numbers')}</Text>
          <Segmented
            value={appearance.numbers ?? 'auto'}
            options={[
              ['auto', t('Automatic')],
              ['comma', '1,234,567.89'],
              ['indian', '12,34,567.89'],
              ['dot', '1.234.567,89'],
              ['space', '1 234 567,89'],
            ]}
            onChange={(v) =>
              choose({ numbers: v === 'auto' ? null : (v as Appearance['numbers']) })
            }
            testID="numbers"
            wrap
          />
          <Text variant="meta" tone="muted" testID="region-sample">
            {t('Now: {sample}', {
              sample: `${new Date().toLocaleString()} · ${(1234567.89).toLocaleString()}`,
            })}
          </Text>
        </Section>
        <Section title="Animations">
          <Segmented
            value={appearance.motion ?? 'system'}
            options={[
              ['system', 'Like this phone'],
              ['full', 'On'],
              ['reduced', 'Reduced'],
            ]}
            onChange={(v) => choose({ motion: v as Appearance['motion'] })}
            testID="motion"
          />
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text variant="label">Background effects</Text>
              <Text variant="meta" tone="muted">
                Moving chat themes and soft glows.
              </Text>
            </View>
            <Switch
              value={appearance.effects !== false}
              onValueChange={(on) => choose({ effects: on })}
              accessibilityLabel="Background effects"
              trackColor={{ true: c.accent, false: c.border }}
            />
          </View>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text variant="label">Section colours</Text>
              <Text variant="meta" tone="muted">
                Every section in its own colours and icons. Off uses your palette everywhere.
              </Text>
            </View>
            <Switch
              value={appearance.sectionColors !== false}
              onValueChange={(on) => choose({ sectionColors: on })}
              accessibilityLabel="Section colours"
              testID="section-colors"
              trackColor={{ true: c.accent, false: c.border }}
            />
          </View>
        </Section>
        <Section
          title="Chat display"
          hint="Code snippets and message languages. The same on the web and desktop app."
        >
          {(
            [
              [
                'wrapText',
                'Wrap text',
                'Long lines in code snippets wrap. Off: they scroll sideways.',
              ],
              [
                'autoDetectCode',
                'Auto-detect snippet language',
                'A snippet takes the language it looks like until you pick one.',
              ],
            ] as const
          ).map(([key, label, hint]) => {
            const d = chatDisplayOf(appearance.chat);
            return (
              <View key={key} style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text variant="label">{label}</Text>
                  <Text variant="meta" tone="muted">
                    {hint}
                  </Text>
                </View>
                <Switch
                  value={d[key]}
                  onValueChange={(on) => choose({ chat: { ...d, [key]: on } })}
                  accessibilityLabel={label}
                  testID={`chat-${key}`}
                  trackColor={{ true: c.accent, false: c.border }}
                />
              </View>
            );
          })}
        </Section>
        <Pressable
          onPress={() =>
            choose({
              palette: 'sapphire',
              mode: 'system',
              schedule: null,
              custom: null,
              density: null,
              fontSize: null,
              font: null,
              bubbleStyle: null,
              corners: null,
              motion: null,
              sidebar: null,
              effects: null,
              sectionColors: null,
              chat: null,
              presetId: null,
            })
          }
          accessibilityRole="button"
          testID="reset-appearance"
          style={styles.reset}
        >
          <Ionicons name="refresh" size={16} color={c.textMuted} />
          <Text variant="label" tone="muted">
            Reset app appearance to default
          </Text>
        </Pressable>
        {role === 'owner' && org ? (
          <Pressable onPress={() => router.push('/admin/branding')} accessibilityRole="link">
            <Text variant="label" tone="accent">
              Edit organization branding
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <View style={{ gap: space.sm }}>
      <Text variant="overline" tone="subtle">
        {title}
      </Text>
      {hint ? (
        <Text variant="meta" tone="muted">
          {hint}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

function EntryRow({
  title,
  detail,
  left,
  onPress,
  testID,
}: {
  title: string;
  detail: string;
  left: React.ReactNode;
  onPress: () => void;
  testID?: string;
}) {
  const { theme } = useTheme();
  return (
    <Glass>
      <Pressable onPress={onPress} accessibilityRole="button" testID={testID} style={styles.entry}>
        {left}
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">{title}</Text>
          <Text variant="meta" tone="muted" numberOfLines={2}>
            {detail}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={theme.colors.textSubtle} />
      </Pressable>
    </Glass>
  );
}

function OrgCard() {
  const { theme, org, orgThemeActive } = useTheme();
  if (!org) return null;
  return (
    <Glass style={{ padding: space.md }}>
      <View style={styles.entry}>
        {org.logo ? (
          <Image
            source={{ uri: org.logo }}
            style={styles.logo}
            resizeMode="contain"
            accessibilityLabel={`${org.displayName} logo`}
          />
        ) : (
          <Ionicons name="business-outline" size={22} color={theme.colors.accent} />
        )}
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">{org.displayName}</Text>
          <Text variant="meta" tone="muted">
            {org.enforceTheme
              ? `${org.organizationName} sets the theme for everyone.`
              : orgThemeActive
                ? `You are on the ${org.organizationName} theme.`
                : `${org.organizationName} has its own theme. Pick it under Colour schemes.`}
          </Text>
        </View>
      </View>
    </Glass>
  );
}

function Segmented({
  value,
  options,
  onChange,
  testID,
  wrap = false,
}: {
  value: string;
  options: [string, string][];
  onChange: (v: string) => void;
  testID?: string;
  /** For labels too long to share one line. */
  wrap?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View
      style={[
        styles.seg,
        wrap && styles.segWrap,
        { borderColor: c.border, backgroundColor: c.surfaceSunken },
      ]}
    >
      {options.map(([k, label]) => {
        const on = value === k;
        return (
          <Pressable
            key={k}
            onPress={() => onChange(k)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            aria-checked={on}
            testID={testID ? `${testID}-${k}` : undefined}
            style={[
              styles.segItem,
              wrap && styles.segItemWrap,
              on && { backgroundColor: c.accent },
            ]}
          >
            <Text variant="label" numberOfLines={1} style={{ color: on ? c.onAccent : c.text }}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Two bubbles in the chosen style (the real chat uses the same shapes). */
function BubbleSample() {
  const { theme, prefs } = useTheme();
  const c = theme.colors;
  const base = prefs.corners === 'sharp' ? 10 : prefs.corners === 'round' ? 22 : 18;
  const r = prefs.bubbleStyle === 'square' ? 4 : prefs.bubbleStyle === 'rounded' ? base + 4 : base;
  const tail = prefs.bubbleStyle === 'classic' || !prefs.bubbleStyle ? 6 : r;
  return (
    <View style={{ gap: 6, padding: space.sm }}>
      <View
        style={[
          styles.sample,
          { backgroundColor: c.bubbleOther, borderRadius: r, borderBottomLeftRadius: tail },
        ]}
      >
        <Text>Hi there 👋</Text>
      </View>
      <View
        style={[
          styles.sample,
          {
            backgroundColor: c.bubbleOwn,
            borderRadius: r,
            borderBottomRightRadius: tail,
            alignSelf: 'flex-end',
          },
        ]}
      >
        <Text style={{ color: c.bubbleOwnText }}>Hello! Looks great</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  entry: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  entryThumb: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  entryBubble: { position: 'absolute', right: 6, bottom: 8, width: 22, height: 8, borderRadius: 4 },
  logo: { width: 36, height: 36, borderRadius: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  grid4: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  modeCard: { width: '48%', borderWidth: 1, borderRadius: radius.lg, padding: space.md, gap: 4 },
  row: { flexDirection: 'row', gap: space.md },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
  },
  input: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: space.md,
    paddingVertical: 8,
    fontSize: 15,
  },
  apply: { borderRadius: radius.pill, paddingVertical: 12, alignItems: 'center' },
  seg: {
    flexDirection: 'row',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.pill,
    padding: 3,
  },
  segWrap: { flexWrap: 'wrap', borderRadius: 23 },
  segItemWrap: { flexGrow: 0, flexShrink: 0, flexBasis: '33.33%' },
  segItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: radius.pill,
  },
  sample: { paddingHorizontal: 12, paddingVertical: 8, maxWidth: '70%' },
  fontRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  reset: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: space.sm },
});
