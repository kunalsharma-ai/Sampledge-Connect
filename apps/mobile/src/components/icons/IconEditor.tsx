import { Ionicons } from '@expo/vector-icons';
import {
  ICON_ANIMATIONS,
  ICON_CONTAINERS,
  ICON_STYLES,
  changeIconLook,
  isMenuIcon,
  resolveIcon,
  restoreIcons,
  usesIconPack,
  type IconColors,
  type IconEntry,
  type IconLook,
  type IconPrefs,
  type IconStateId,
} from '@sampledge/contracts';
import {
  fitParts,
  formatColor,
  parseColor,
  type ColorTextFormat,
  type DrawPart,
} from '@sampledge/design-tokens';
import type { LibraryIcon } from '@sampledge/design-tokens/icon-library';
import { useT } from '@sampledge/i18n/react';
import { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  IconSourcesContext,
  IconsLiveContext,
  ensureGlyphs,
  loadIconLibrary,
  useIconSources,
  useIconStore,
  type Glyph,
} from '../../state/icons';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { IconView, themeIconBase } from '../../ui/IconView';
import { Button } from '../Button';
import { Chips } from '../Chips';
import { Screen } from '../Screen';
import { Text } from '../Text';
import { EntryIcon } from './EntryIcon';

type Part = 'icon' | 'style' | 'colors' | 'background' | 'motion';
interface Drawing extends Glyph {
  ref: string;
  name: string;
  words: string;
  cats: string[];
  animated: boolean;
}
interface Library {
  drawings: Drawing[];
  categories: readonly { id: string; label: string }[];
}
let kept: Library | null = null;

/** The whole library, read once when somebody first opens the editor. */
function useLibrary(): Library | null {
  const [lib, setLib] = useState(kept);
  useEffect(() => {
    if (kept) return;
    let live = true;
    void loadIconLibrary().then((m) => {
      kept = {
        categories: m.ICON_CATEGORIES,
        drawings: [
          ...m.ICON_ART.map((a) => ({
            ref: `art:${a.id}`,
            name: a.name,
            words: a.words,
            cats: a.cats,
            parts: a.parts as DrawPart[],
            motion: a.phone,
            animated: true,
          })),
          ...m.iconLibrary().map((i) => ({
            ref: `lib:${i.name}`,
            name: i.label,
            words: i.words,
            cats: i.categories,
            parts: i.parts,
            animated: false,
          })),
        ],
      };
      if (live) setLib(kept);
    });
    return () => {
      live = false;
    };
  }, []);
  return lib;
}

const STATES: { key: IconStateId | 'normal'; label: string }[] = [
  { key: 'normal', label: 'Normal' },
  { key: 'selected', label: 'Selected' },
  { key: 'notification', label: 'Something new' },
  { key: 'hover', label: 'Pointed at' },
  { key: 'active', label: 'Pressed' },
  { key: 'disabled', label: 'Off' },
];
const COLORS: [keyof IconColors, string][] = [
  ['primary', 'Main colour'],
  ['secondary', 'Second colour'],
  ['accent', 'Accent'],
  ['container', 'Background'],
  ['background', 'Background, second tone'],
  ['border', 'Border'],
  ['glow', 'Glow and shadow'],
];
const SWATCHES = [
  '#FFFFFF',
  '#111827',
  '#2563EB',
  '#7C3AED',
  '#DB2777',
  '#DC2626',
  '#EA580C',
  '#EAB308',
  '#16A34A',
  '#0891B2',
];

/** One value in steps: works with a thumb and with a screen reader. */
function Stepper({
  label,
  value,
  min,
  max,
  step,
  shown,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  shown: string;
  onChange: (n: number) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const to = (n: number) => onChange(Math.min(max, Math.max(min, Math.round(n * 100) / 100)));
  const button = (icon: 'remove' | 'add', n: number, off: boolean) => (
    <Pressable
      onPress={() => to(n)}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={`${label} ${icon === 'add' ? '+' : '-'}`}
      style={[styles.step, { borderColor: c.border, opacity: off ? 0.4 : 1 }]}
    >
      <Ionicons name={icon} size={18} color={c.text} />
    </Pressable>
  );
  return (
    <View style={styles.stepper}>
      <Text variant="label" style={{ flex: 1 }}>
        {label}
      </Text>
      {button('remove', value - step, value <= min)}
      <Text variant="meta" style={{ width: 48, textAlign: 'center' }}>
        {shown}
      </Text>
      {button('add', value + step, value >= max)}
    </View>
  );
}

function ColorField({
  label,
  value,
  format,
  onChange,
}: {
  label: string;
  value: string | null | undefined;
  format: ColorTextFormat;
  onChange: (hex: string | null) => void;
}) {
  const t = useT();
  const { theme } = useTheme();
  const c = theme.colors;
  const shown = value ? formatColor(value, format) : '';
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  const wrong = !!text.trim() && !parseColor(text);
  return (
    <View style={{ gap: 6 }}>
      <View style={styles.stepper}>
        <Text variant="label" style={{ flex: 1 }}>
          {label}
        </Text>
        <TextInput
          value={text}
          onChangeText={setText}
          onEndEditing={() => {
            const hex = parseColor(text);
            if (hex) onChange(hex);
            else setText(shown);
          }}
          placeholder={t('Automatic')}
          placeholderTextColor={c.textSubtle}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={`${label} (${format.toUpperCase()})`}
          style={[
            styles.input,
            {
              color: c.text,
              borderColor: wrong ? c.danger : c.border,
              backgroundColor: c.surfaceSunken,
            },
          ]}
        />
      </View>
      <View style={styles.swatches}>
        <Pressable
          onPress={() => onChange(null)}
          accessibilityRole="button"
          accessibilityLabel={`${t('Automatic')}: ${label}`}
          style={[styles.swatch, { borderColor: value ? c.border : c.accent }]}
        >
          <Ionicons name="color-wand-outline" size={14} color={c.textMuted} />
        </Pressable>
        {SWATCHES.map((s) => (
          <Pressable
            key={s}
            onPress={() => onChange(s)}
            accessibilityRole="radio"
            accessibilityState={{ checked: value === s }}
            accessibilityLabel={`${label} ${s}`}
            style={[
              styles.swatch,
              { backgroundColor: s, borderColor: value === s ? c.accent : c.border },
              value === s && { borderWidth: 3 },
            ]}
          />
        ))}
      </View>
    </View>
  );
}

/**
 * "Customize icon" on the phone (docs/iconverse.md): the same choices as on the web, saved to the
 * same account. Nothing changes until Done, and nothing is saved until Apply on the screen below.
 */
export function IconEditor({
  entry,
  prefs: given,
  favourites,
  onFavourite,
  onDone,
  onClose,
}: {
  entry: IconEntry;
  prefs: IconPrefs;
  favourites: readonly string[];
  onFavourite: (ref: string) => void;
  onDone: (p: IconPrefs) => void;
  onClose: () => void;
}) {
  const t = useT();
  const { theme } = useTheme();
  const c = theme.colors;
  const { width } = useWindowDimensions();
  const sources = useIconSources();
  const { state: server } = useIconStore();
  const policy = server?.policy;
  const lib = useLibrary();
  const [prefs, setPrefs] = useState(given);
  const [part, setPart] = useState<Part>('icon');
  const [shown, setShown] = useState<IconStateId | 'normal'>('normal');
  const [format, setFormat] = useState<ColorTextFormat>('hex');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const small = !isMenuIcon(entry);
  const mine = useMemo(() => ({ ...sources, mine: prefs }), [sources, prefs]);
  // Its colours may come from the theme (`matched`): the small previews keep that.
  const look: IconLook = resolveIcon(entry.id, mine) ?? {};
  const patch = (p: IconLook) => {
    if (p.icon) void ensureGlyphs([p.icon]);
    setPrefs((x) => changeIconLook(x, [entry.id], p));
  };
  const state = shown === 'normal' ? null : shown;
  const colors: IconColors = (state ? look.states?.[state] : look.colors) ?? {};
  const cols = Math.max(4, Math.floor((width - space.lg * 2) / 76));
  const base = useMemo(() => themeIconBase(theme), [theme]);

  const found = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const uploads: Drawing[] = (server?.uploads ?? []).map((u) => ({
      ref: `my:${u.id}`,
      name: u.name,
      words: '',
      cats: ['mine'],
      parts: fitParts(u.parts as DrawPart[], u.viewBox),
      animated: false,
    }));
    return [...uploads, ...(lib?.drawings ?? [])].filter(
      (d) =>
        (cat === 'all' ||
          (cat === 'animated'
            ? d.animated
            : cat === 'favourites'
              ? favourites.includes(d.ref)
              : d.cats.includes(cat))) &&
        words.every((w) => `${d.name} ${d.words} ${d.cats.join(' ')}`.toLowerCase().includes(w)),
    );
  }, [lib, q, cat, favourites, server?.uploads]);

  const tile = (key: string, label: string, on: boolean, l: IconLook, onPress: () => void) => (
    <Pressable
      key={key}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      testID={`icon-choice-${key}`}
      style={[
        styles.choice,
        {
          borderColor: on ? c.accent : c.border,
          backgroundColor: on ? alpha(c.accent, 0.12) : c.surface,
        },
      ]}
    >
      <EntryIcon entry={entry} size={small ? 26 : 40} look={{ ...look, ...l }} />
      <Text variant="meta" numberOfLines={2} style={{ textAlign: 'center' }}>
        {label}
      </Text>
    </Pressable>
  );
  const header = (
    <View style={{ gap: space.md, paddingBottom: space.md }}>
      <View style={[styles.preview, { backgroundColor: c.surfaceSunken, borderColor: c.border }]}>
        <IconsLiveContext value={true}>
          <EntryIcon entry={entry} size={small ? 44 : 76} state={state} />
          <EntryIcon entry={entry} size={small ? 24 : 34} state={state} />
          {small ? null : <EntryIcon entry={entry} size={26} state={state} />}
        </IconsLiveContext>
      </View>
      <Chips
        label={t('What to change')}
        options={(
          [
            ['icon', 'Icon'],
            ['style', 'Style'],
            ['colors', 'Colours'],
            ...(small ? [] : [['background', 'Background']]),
            ...(policy && !policy.animations ? [] : [['motion', 'Movement']]),
          ] as [Part, string][]
        ).map(([key, label]) => ({ key, label: t(label) }))}
        selected={[part]}
        onToggle={setPart}
      />
    </View>
  );
  const styleList = ICON_STYLES.filter((s) => !policy?.styles || policy.styles.includes(s.id));

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <Screen edges={['top', 'bottom']}>
        <IconSourcesContext value={mine}>
          <View style={[styles.bar, { borderBottomColor: c.border }]}>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t('Cancel')}
              hitSlop={10}
            >
              <Ionicons name="close" size={24} color={c.text} />
            </Pressable>
            <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
              {t('Customize icon')}: {t(entry.label)}
            </Text>
            <Button title={t('Done')} onPress={() => onDone(prefs)} />
          </View>
          {part === 'icon' ? (
            <FlatList
              key={cols}
              data={found}
              numColumns={cols}
              keyExtractor={(d) => d.ref}
              initialNumToRender={40}
              windowSize={5}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ padding: space.lg, paddingBottom: 60 }}
              ListHeaderComponent={
                <View>
                  {header}
                  <TextInput
                    value={q}
                    onChangeText={setQ}
                    placeholder={t('Search icons')}
                    placeholderTextColor={c.textSubtle}
                    accessibilityLabel={t('Search icons')}
                    testID="icon-search"
                    style={[
                      styles.search,
                      { color: c.text, borderColor: c.border, backgroundColor: c.surfaceSunken },
                    ]}
                  />
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={{ marginVertical: space.sm }}
                  >
                    <Chips
                      label={t('Topic')}
                      options={[
                        { key: 'all', label: t('All') },
                        { key: 'animated', label: t('Animated') },
                        { key: 'favourites', label: t('Favourites') },
                        ...(server?.uploads.length ? [{ key: 'mine', label: t('Uploaded') }] : []),
                        ...(lib?.categories ?? []).map((x) => ({ key: x.id, label: t(x.label) })),
                      ]}
                      selected={[cat]}
                      onToggle={setCat}
                    />
                  </ScrollView>
                  <Text variant="meta" tone="subtle" style={{ marginBottom: space.sm }}>
                    {lib
                      ? `${t('{count} icons', { count: found.length })} · ${t('Hold an icon to keep it in Favourites')}`
                      : t('Loading icons…')}
                  </Text>
                </View>
              }
              renderItem={({ item }) => {
                const on = (look.icon ?? `lib:${entry.glyph}`) === item.ref;
                return (
                  <Pressable
                    onPress={() =>
                      patch({
                        icon: item.ref,
                        ...(item.animated &&
                        !small &&
                        !look.animation &&
                        policy?.animations !== false
                          ? { animation: 'signature', trigger: 'always' }
                          : {}),
                      })
                    }
                    onLongPress={() => onFavourite(item.ref)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={item.name}
                    testID={`icon-${item.ref}`}
                    style={[
                      styles.drawing,
                      {
                        width: `${100 / cols}%`,
                        borderColor: on ? c.accent : 'transparent',
                        backgroundColor: on ? alpha(c.accent, 0.12) : 'transparent',
                      },
                    ]}
                  >
                    <IconView
                      look={{ style: look.style ?? 'outline' }}
                      glyph={item}
                      base={base}
                      size={28}
                      inline
                    />
                    <Text variant="meta" tone="muted" numberOfLines={1} style={{ fontSize: 10 }}>
                      {item.name}
                    </Text>
                    {favourites.includes(item.ref) ? (
                      <View style={styles.heart}>
                        <Ionicons name="heart" size={11} color={c.danger} />
                      </View>
                    ) : null}
                  </Pressable>
                );
              }}
            />
          ) : (
            <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: 60 }}>
              {header}
              {part === 'style' ? (
                <View style={{ gap: space.md }}>
                  <View style={styles.choices}>
                    {styleList.map((s) =>
                      tile(
                        s.id,
                        t(s.label),
                        (look.style ?? 'outline') === s.id,
                        { style: s.id },
                        () => patch({ style: s.id }),
                      ),
                    )}
                  </View>
                  <Stepper
                    label={t('Size')}
                    value={look.size ?? 1}
                    min={0.6}
                    max={1.3}
                    step={0.1}
                    shown={`${Math.round((look.size ?? 1) * 100)}%`}
                    onChange={(size) => patch({ size })}
                  />
                  <Stepper
                    label={t('Line thickness')}
                    value={look.stroke ?? 2}
                    min={0.75}
                    max={3.5}
                    step={0.25}
                    shown={String(look.stroke ?? 2)}
                    onChange={(stroke) => patch({ stroke })}
                  />
                  <Stepper
                    label={t('Solid or see-through')}
                    value={look.opacity ?? 1}
                    min={0.2}
                    max={1}
                    step={0.1}
                    shown={`${Math.round((look.opacity ?? 1) * 100)}%`}
                    onChange={(opacity) => patch({ opacity })}
                  />
                </View>
              ) : part === 'colors' ? (
                <View style={{ gap: space.lg }}>
                  <Chips
                    label={t('State')}
                    options={STATES.filter((s) => !small || s.key !== 'notification').map((s) => ({
                      ...s,
                      label: t(s.label),
                    }))}
                    selected={[shown]}
                    onToggle={setShown}
                  />
                  <Chips
                    label={t('How colours are written')}
                    options={(['hex', 'rgb', 'hsl'] as const).map((key) => ({
                      key,
                      label: key.toUpperCase(),
                    }))}
                    selected={[format]}
                    onToggle={setFormat}
                  />
                  {COLORS.filter(
                    ([k]) =>
                      (!small || ['primary', 'secondary', 'accent'].includes(k)) &&
                      (!state || ['primary', 'secondary', 'container'].includes(k)),
                  ).map(([k, label]) => (
                    <ColorField
                      key={k}
                      label={t(label)}
                      value={colors[k]}
                      format={format}
                      onChange={(v) =>
                        patch(state ? { states: { [state]: { [k]: v } } } : { colors: { [k]: v } })
                      }
                    />
                  ))}
                  <Stepper
                    label={t('Gradient direction')}
                    value={look.angle ?? 0}
                    min={0}
                    max={360}
                    step={45}
                    shown={`${look.angle ?? 0}°`}
                    onChange={(angle) => patch({ angle })}
                  />
                </View>
              ) : part === 'background' ? (
                <View style={{ gap: space.md }}>
                  <View style={styles.choices}>
                    {ICON_CONTAINERS.map((x) =>
                      tile(
                        x.id,
                        t(x.label),
                        (look.container ?? 'none') === x.id,
                        { container: x.id, radius: x.id === 'square' ? 10 : 28 },
                        () => patch({ container: x.id, radius: x.id === 'square' ? 10 : 28 }),
                      ),
                    )}
                  </View>
                  <Stepper
                    label={t('Rounded corners')}
                    value={look.radius ?? 28}
                    min={0}
                    max={50}
                    step={5}
                    shown={`${look.radius ?? 28}%`}
                    onChange={(r) => patch({ radius: r })}
                  />
                  <Stepper
                    label={t('Shadow')}
                    value={look.shadow ?? 0.35}
                    min={0}
                    max={1}
                    step={0.1}
                    shown={`${Math.round((look.shadow ?? 0.35) * 100)}%`}
                    onChange={(shadow) => patch({ shadow })}
                  />
                </View>
              ) : (
                <IconsLiveContext value={true}>
                  <View style={{ gap: space.md }}>
                    <View style={styles.choices}>
                      {ICON_ANIMATIONS.map((a) =>
                        tile(
                          a.id,
                          t(a.label),
                          (look.animation ?? 'none') === a.id,
                          { animation: a.id, trigger: 'always' },
                          () => patch({ animation: a.id }),
                        ),
                      )}
                    </View>
                    <Chips
                      label={t('When it moves')}
                      options={[
                        { key: 'always' as const, label: t('Always') },
                        { key: 'hover' as const, label: t('When pointed at') },
                        { key: 'selected' as const, label: t('When selected') },
                      ]}
                      selected={[look.trigger ?? 'always']}
                      onToggle={(trigger) => patch({ trigger })}
                    />
                    <Stepper
                      label={t('Speed')}
                      value={look.speed ?? 1}
                      min={0.25}
                      max={3}
                      step={0.25}
                      shown={`${look.speed ?? 1}×`}
                      onChange={(speed) => patch({ speed })}
                    />
                    <Stepper
                      label={t('Strength')}
                      value={look.intensity ?? 1}
                      min={0.2}
                      max={2}
                      step={0.2}
                      shown={`${look.intensity ?? 1}×`}
                      onChange={(intensity) => patch({ intensity })}
                    />
                    <Text variant="meta" tone="subtle">
                      {t(
                        'On the phone the whole icon moves. Finer movements, such as lines being drawn, play on the web.',
                      )}
                    </Text>
                  </View>
                </IconsLiveContext>
              )}
            </ScrollView>
          )}
          <View style={[styles.foot, { borderTopColor: c.border }]}>
            <Button
              kind="quiet"
              icon="refresh"
              title={t('Restore default icon')}
              onPress={() => setPrefs((p) => restoreIcons(p, [entry.id], 'original'))}
            />
            {!small && usesIconPack(prefs) && prefs.items?.[entry.id] ? (
              <Button
                kind="quiet"
                title={t('Follow the theme pack')}
                onPress={() => setPrefs((p) => restoreIcons(p, [entry.id], 'pack'))}
              />
            ) : null}
          </View>
        </IconSourcesContext>
      </Screen>
    </Modal>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  foot: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
    padding: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  preview: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xl,
    minHeight: 116,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  search: {
    height: 42,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space.md,
  },
  drawing: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 2,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  heart: { position: 'absolute', top: 5, end: 8 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  choice: {
    width: 98,
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 40 },
  step: {
    width: 40,
    height: 36,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    width: 170,
    height: 38,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: space.sm,
    fontSize: 13,
  },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  swatch: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
