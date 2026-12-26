import { Ionicons } from '@expo/vector-icons';
import {
  PLAIN_ZONE_TONE,
  ZONE_BACKGROUND_INFO,
  ZONE_COLLECTIONS,
  ZONE_COLOR_GROUPS,
  ZONE_DIRECTIONS,
  ZONE_IDS,
  ZONE_LABELS,
  applyZones,
  plainZoneStyle,
  removeZoneRule,
  zoneScopeName,
  zoneSetAt,
  type FullZoneSet,
  type Trinity,
  type ZoneColorKey,
  type ZoneId,
  type ZoneMode,
  type ZoneScope,
  type ZoneSet,
  type ZoneStyle,
} from '@sampledge/contracts';
import { ZONE_LIBRARY, ZONE_TONES, ZONE_TONE_GROUPS, zoneThemeDef } from '@sampledge/design-tokens';
import { useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button as BaseButton } from '../../components/Button';
import { ColorRow } from '../../components/ChatThemeBits';
import { Glass } from '../../components/Glass';
import { OptionSheet } from '../../components/MessageLifecycle';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { ZonePhonePreview, ZoneThumb } from '../../components/ZoneBits';
import { confirmThen } from '../../lib/confirm';
import { useMenuSide } from '../../state/menuSide';
import { useAppearanceChoice } from '../../state/useAppearanceChoice';
import {
  useEffectiveTrinity,
  useZoneResolver,
  useZoneThemes,
  type ZoneLook,
} from '../../state/useZoneThemes';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

type Draft = Record<ZoneId, ZoneStyle | null>;
type Tab = 'gallery' | 'design' | 'places';
const NOTHING: Draft = { nav: null, list: null, main: null };
const MODES: [ZoneMode, string][] = [
  ['theme', 'As designed'],
  ['light', 'Light'],
  ['dark', 'Dark'],
  ['system', 'Phone'],
];
/** Sections a look can be limited to, with the names of the web's menu. */
const SECTIONS: [string, string][] = [
  ['messages', 'Messages'],
  ['calls', 'Calls'],
  ['meetings', 'Calendar & Meetings'],
  ['tasks', 'Tasks'],
  ['approvals', 'Approvals'],
  ['knowledge', 'Knowledge Hub'],
  ['vault', 'Vault'],
  ['contacts', 'Contacts'],
  ['home', 'Home'],
  ['feed', 'Feed'],
  ['people', 'People'],
  ['communities', 'Communities'],
  ['games', 'Games'],
  ['notifications', 'Notifications'],
  ['profile', 'Profile'],
  ['business-inbox', 'Business Inbox'],
  ['crm', 'CRM'],
];
const sectionName = (id: string) =>
  SECTIONS.find(([m]) => m === id)?.[1] ?? id.charAt(0).toUpperCase() + id.slice(1);
const SCOPES: ZoneScope[] = [
  'all',
  'side:work',
  'side:social',
  'side:business',
  'layout:three',
  'layout:two',
  ...SECTIONS.map(([m]) => `module:${m}`),
];
const FILTERS: [string, string][] = [
  ['featured', 'Featured'],
  ['combos', 'Three-zone combinations'],
  ['mine', 'My Themes'],
  ['favourites', 'Favourites'],
  ['recent', 'Recently used'],
  ['org', 'Organization'],
  ...ZONE_COLLECTIONS.filter((c) => c.id !== 'combos').map((c): [string, string] => [c.id, c.name]),
];
const EMPTY: Record<string, string> = {
  mine: 'Themes you save appear here. Design your panels, then tap Save.',
  favourites: 'Tap the heart on a theme to keep it here.',
  recent: 'Themes you apply appear here.',
  org: 'Your organization hasn’t added themes yet.',
};
const COLORS = Object.values(ZONE_TONES)
  .flatMap((t) => [t.bg, t.accent])
  .map((c) => c.slice(0, 7).toUpperCase())
  .filter((c, i, all) => all.indexOf(c) === i)
  .slice(0, 28);

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const refOf = (d: Draft) => {
  const s = d.nav?.source;
  return s && ZONE_IDS.every((z) => d[z]?.source === s) ? s : null;
};

/**
 * Trinity Theme Studio on the phone (docs/trinity-themes.md): the same themes, saved looks and
 * places as the web's. Nothing changes until Apply.
 */
export default function TrinityScreen() {
  const { baseTheme, theme, org } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const lib = useZoneThemes();
  const resolve = useZoneResolver();
  const { appearance, choose } = useAppearanceChoice();
  const shown = useEffectiveTrinity();
  const side = useMenuSide();
  const mine = appearance.trinity ?? null;
  const applied = useMemo<Draft>(
    () => zoneSetAt(shown, { module: side === 'business' ? 'business-inbox' : 'messages', side }),
    [shown, side],
  );
  const [edited, setEdited] = useState<Draft | null>(null);
  const draft = edited ?? applied;
  const [tab, setTab] = useState<Tab>('gallery');
  const [zone, setZone] = useState<ZoneId>('nav');
  const [filter, setFilter] = useState('featured');
  const [q, setQ] = useState('');
  const [scope, setScope] = useState<ZoneScope>('all');
  const [picking, setPicking] = useState(false);
  const [chosen, setChosen] = useState<Record<ZoneId, boolean>>({
    nav: true,
    list: true,
    main: true,
  });
  const [name, setName] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const locked = !!org?.enforceTheme;
  const off = locked || !lib.policy.enabled || lib.policy.personal === 'locked';
  const canDesign = lib.policy.personal === 'full';
  const lookOf = (s: ZoneStyle | null): ZoneLook | null => (s ? resolve(s) : null);
  const looks = { nav: lookOf(draft.nav), list: lookOf(draft.list), main: lookOf(draft.main) };
  const ref = refOf(draft);
  const current = ref ? lib.byRef(ref) : null;
  const unchanged = !!current && same(draft, current.zones);
  const setTrinity = (t: Trinity | null) =>
    choose({ trinity: t && (t.rules.length || t.chatTheme) ? t : null });

  /** Panels without a look of their own are saved as the app theme's colours. */
  const full = (source: string | null): FullZoneSet => {
    const own = (z: ZoneId): ZoneStyle => ({
      ...(draft[z] ?? {
        ...plainZoneStyle('arctic-white'),
        colors: {
          background: baseTheme.colors[z === 'main' ? 'background' : 'surface'].slice(0, 7),
          accent: baseTheme.colors.accent.slice(0, 7),
        },
      }),
      source,
    });
    return { nav: own('nav'), list: own('list'), main: own('main') };
  };
  const apply = () => {
    const zones: ZoneSet = {};
    for (const z of ZONE_IDS) if (chosen[z]) zones[z] = draft[z];
    if (!Object.keys(zones).length) return;
    setTrinity(applyZones(mine, scope, zones));
    if (ref) lib.used(ref);
    setEdited(null);
    setNote(`Applied. ${zoneScopeName(scope, sectionName)}, on all your devices.`);
  };
  const saveNew = () => {
    const n = name?.trim().slice(0, 40);
    if (!n) return;
    const id = lib.save(n, full(null));
    setEdited(full(`my:${id}`));
    setName(null);
    setNote(`“${n}” is in My Themes.`);
  };
  const save = () => {
    if (!ref?.startsWith('my:') || !current) return setName(current ? `My ${current.name}` : '');
    lib.save(current.name, full(null), ref.slice(3));
    // Where it is already in use, it changes too.
    if (mine?.rules.some((r) => ZONE_IDS.some((z) => r.zones[z]?.source === ref)))
      setTrinity({
        ...mine,
        rules: mine.rules.map((r) => ({
          ...r,
          zones: Object.fromEntries(
            Object.entries(r.zones).map(([z, s]) => [
              z,
              s?.source === ref ? draft[z as ZoneId] : s,
            ]),
          ),
        })),
      });
    setNote(`“${current.name}” saved.`);
  };
  const original = (z: ZoneId) => {
    const s = draft[z]?.source;
    return (s && lib.byRef(s)?.zones[z]) || null;
  };

  if (off)
    return (
      <Screen edges={['bottom']}>
        <View style={styles.off} testID="trinity-off">
          <Ionicons name="lock-closed-outline" size={30} color={c.textMuted} />
          <Text variant="heading" style={{ textAlign: 'center' }}>
            {lib.policy.enabled
              ? 'Your organization chose the look'
              : 'Panel themes are turned off'}
          </Text>
          <Text tone="muted" style={{ textAlign: 'center' }}>
            {lib.policy.enabled
              ? 'Everyone here uses the same colours. An administrator can change that.'
              : 'An administrator can turn them on.'}
          </Text>
        </View>
      </Screen>
    );

  const allowed = lib.policy.collections;
  const library = ZONE_LIBRARY.filter((t) => !allowed || allowed.includes(t.collection));
  const describe = (r: string) =>
    r.startsWith('my:')
      ? 'Made by you'
      : r.startsWith('org:')
        ? 'From your organization'
        : (zoneThemeDef(r)?.description ?? '');
  const mineRefs = lib.mine.map((t) => `my:${t.id}`).reverse();
  const orgRefs = lib.org.map((t) => `org:${t.id}`);
  const usable = (r: string) =>
    r.includes(':') ? !!lib.byRef(r) : library.some((t) => t.id === r);
  const needle = q.trim().toLowerCase();
  const refs = needle
    ? [...mineRefs, ...orgRefs, ...library.map((t) => t.id)].filter((r) =>
        `${lib.byRef(r)?.name} ${describe(r)}`.toLowerCase().includes(needle),
      )
    : filter === 'mine'
      ? mineRefs
      : filter === 'org'
        ? orgRefs
        : filter === 'favourites'
          ? lib.favourites.filter(usable)
          : filter === 'recent'
            ? lib.recent.filter(usable)
            : filter === 'featured'
              ? ['', ...library.filter((t) => t.featured).map((t) => t.id)]
              : library.filter((t) => t.collection === filter).map((t) => t.id);
  const plain = same(draft, NOTHING);

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.md }}>
      <View style={{ flexDirection: 'row', gap: space.sm }} accessibilityRole="radiogroup">
        {ZONE_IDS.map((z) => (
          <ZonePhonePreview
            key={z}
            zone={z}
            look={looks[z]}
            base={baseTheme}
            active={tab === 'design' && zone === z}
            onPress={() => {
              setZone(z);
              if (canDesign) setTab('design');
            }}
          />
        ))}
      </View>
      <Text variant="bodyStrong" testID="draft-name" style={{ textAlign: 'center' }}>
        {current
          ? unchanged
            ? current.name
            : `${current.name}, changed`
          : plain
            ? 'SampConnect’s own look'
            : 'Your own design'}
      </Text>
      <Chips
        label="Studio"
        value={tab}
        options={[
          ['gallery', 'Themes'],
          ...(canDesign ? ([['design', 'Design']] as [string, string][]) : []),
          ['places', 'Where used'],
        ]}
        onChange={(t) => setTab(t as Tab)}
        testID="trinity-tab"
      />
      {tab === 'gallery' ? (
        <>
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Find a theme by name or colour"
            placeholderTextColor={c.textMuted}
            accessibilityLabel="Find a theme"
            testID="trinity-search"
            style={[
              styles.input,
              { color: c.text, borderColor: c.border, backgroundColor: c.surfaceSunken },
            ]}
          />
          {needle ? null : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <Chips
                label="Theme collection"
                value={filter}
                options={FILTERS.filter(
                  ([id]) =>
                    !allowed ||
                    !ZONE_COLLECTIONS.some((x) => x.id === id) ||
                    allowed.includes(id as never),
                )}
                onChange={setFilter}
                testID="trinity-filter"
              />
            </ScrollView>
          )}
        </>
      ) : tab === 'design' ? (
        <Designer
          key={zone}
          zone={zone}
          style={draft[zone]}
          look={looks[zone]}
          saved={lib.colors}
          onChange={(s) => setEdited({ ...draft, [zone]: s })}
          onReset={() => setEdited({ ...draft, [zone]: original(zone) })}
        />
      ) : (
        <Places trinity={mine} onChange={setTrinity} />
      )}
    </View>
  );

  return (
    <Screen edges={[]}>
      <FlatList
        data={tab === 'gallery' ? refs : []}
        keyExtractor={(r) => r || 'default'}
        numColumns={2}
        columnWrapperStyle={{ gap: space.md }}
        contentContainerStyle={{ padding: space.lg, gap: space.md }}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={6}
        ListHeaderComponent={header}
        ListEmptyComponent={
          tab !== 'gallery' ? undefined : (
            <Text tone="muted" style={{ textAlign: 'center', paddingVertical: space.lg }}>
              {needle ? 'No theme matches that. Try a colour, like “emerald”.' : EMPTY[filter]}
            </Text>
          )
        }
        renderItem={({ item: r }) => {
          const t = r ? lib.byRef(r) : null;
          const zones: Draft = t?.zones ?? NOTHING;
          const on = r ? ref === r && unchanged : plain;
          return (
            <View style={{ width: '48%' }}>
              <Pressable
                onPress={() => {
                  setEdited({ ...zones });
                  setNote(null);
                }}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                aria-checked={on}
                accessibilityLabel={t?.name ?? 'SampConnect Default'}
                testID={`theme-${r || 'default'}`}
                style={{ gap: 6 }}
              >
                <View style={[styles.ring, { borderColor: on ? c.accent : 'transparent' }]}>
                  <ZoneThumb
                    base={baseTheme}
                    looks={{
                      nav: lookOf(zones.nav),
                      list: lookOf(zones.list),
                      main: lookOf(zones.main),
                    }}
                  />
                </View>
                <Text variant="label" numberOfLines={1}>
                  {t?.name ?? 'SampConnect Default'}
                </Text>
                <Text variant="meta" tone="muted" numberOfLines={2}>
                  {r ? describe(r) : 'The app’s own look and your colour palette'}
                </Text>
              </Pressable>
              {r ? (
                <View style={styles.cardActions}>
                  <Round
                    icon={lib.favourites.includes(r) ? 'heart' : 'heart-outline'}
                    label={
                      lib.favourites.includes(r)
                        ? `Remove ${t?.name} from favourites`
                        : `Add ${t?.name} to favourites`
                    }
                    onPress={() => lib.toggleFavourite(r)}
                  />
                  {r.startsWith('my:') ? (
                    <Round
                      icon="trash-outline"
                      label={`Delete ${t?.name}`}
                      onPress={() =>
                        confirmThen(
                          `Delete “${t?.name}”?`,
                          'Panels that use it keep their colours.',
                          'Delete',
                          () => lib.remove(r.slice(3)),
                        )
                      }
                    />
                  ) : null}
                </View>
              ) : null}
            </View>
          );
        }}
      />
      {tab === 'places' ? null : (
        <View
          style={[
            styles.footer,
            {
              backgroundColor: c.surface,
              borderTopColor: c.border,
              paddingBottom: Math.max(insets.bottom, space.sm),
            },
          ]}
        >
          {note ? (
            <Text
              variant="meta"
              tone="muted"
              testID="trinity-note"
              accessibilityLiveRegion="polite"
            >
              {note}
            </Text>
          ) : null}
          {name !== null ? (
            <View style={styles.row}>
              <TextInput
                autoFocus
                value={name}
                onChangeText={setName}
                maxLength={40}
                placeholder="A name, like “Focus Mode”"
                placeholderTextColor={c.textMuted}
                accessibilityLabel="Theme name"
                testID="trinity-name"
                onSubmitEditing={saveNew}
                style={[
                  styles.input,
                  {
                    flex: 1,
                    color: c.text,
                    borderColor: c.border,
                    backgroundColor: c.surfaceSunken,
                  },
                ]}
              />
              <Button title="Save" onPress={saveNew} disabled={!name.trim()} />
            </View>
          ) : null}
          <View style={styles.row}>
            <Pressable
              onPress={() => setPicking(true)}
              accessibilityRole="button"
              testID="trinity-scope"
              style={{ flex: 1 }}
            >
              <Text variant="meta" tone="muted">
                Use it in
              </Text>
              <Text variant="label" numberOfLines={1}>
                {zoneScopeName(scope, sectionName)} ▾
              </Text>
            </Pressable>
            {ZONE_IDS.map((z) => (
              <Pressable
                key={z}
                onPress={() => setChosen({ ...chosen, [z]: !chosen[z] })}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: chosen[z] }}
                aria-checked={chosen[z]}
                accessibilityLabel={`Change the ${ZONE_LABELS[z].name.toLowerCase()}`}
                testID={`trinity-zone-${z}`}
                hitSlop={4}
                style={{ alignItems: 'center' }}
              >
                <Ionicons
                  name={chosen[z] ? 'checkbox' : 'square-outline'}
                  size={20}
                  color={chosen[z] ? c.accent : c.textMuted}
                />
                <Text variant="meta" tone="muted">
                  {ZONE_LABELS[z].name.split(' ')[0]}
                </Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.row}>
            {canDesign ? (
              <Button title="Save" kind="quiet" onPress={save} testID="trinity-save" />
            ) : null}
            {edited ? (
              <Button
                title="Cancel"
                kind="quiet"
                onPress={() => {
                  setEdited(null);
                  setNote(null);
                }}
                testID="trinity-cancel"
              />
            ) : mine ? (
              <Button
                title="Default"
                kind="quiet"
                onPress={() => {
                  setTrinity(null);
                  setNote('SampConnect’s own look is back. Your saved themes are kept.');
                }}
                testID="trinity-default"
              />
            ) : null}
            <View style={{ flex: 1 }}>
              <Button
                title="Apply theme"
                onPress={apply}
                disabled={!ZONE_IDS.some((z) => chosen[z])}
                testID="trinity-apply"
              />
            </View>
          </View>
        </View>
      )}
      <OptionSheet
        visible={picking}
        title="Use it in"
        onClose={() => setPicking(false)}
        options={SCOPES.map((s) => ({
          key: s,
          icon:
            s === 'all'
              ? 'apps-outline'
              : s.startsWith('module:')
                ? 'albums-outline'
                : 'layers-outline',
          label: zoneScopeName(s, sectionName),
          checked: s === scope,
          testID: `scope-${s}`,
          onPress: () => {
            setScope(s);
            setPicking(false);
          },
        }))}
      />
    </Screen>
  );
}

/** One panel: starting colour, light or dark, background and every single colour. */
function Designer({
  zone,
  style,
  look,
  saved,
  onChange,
  onReset,
}: {
  zone: ZoneId;
  style: ZoneStyle | null;
  look: ZoneLook | null;
  saved: string[];
  onChange: (s: ZoneStyle | null) => void;
  onReset: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [open, setOpen] = useState<ZoneColorKey | null>(null);
  const swatches = [...saved, ...COLORS.filter((x) => !saved.includes(x))].slice(0, 32);
  const bg = { style: 'solid' as const, angle: 160, opacity: 1, ...style?.background };
  const setBg = (patch: Partial<typeof bg>) =>
    style && onChange({ ...style, background: { ...bg, ...patch } });
  const stops = ZONE_BACKGROUND_INFO.find((b) => b.id === bg.style)?.colors ?? 0;
  const stopAt = (i: number) =>
    (
      bg.colors?.[i] ??
      look?.look.background.stops[i] ??
      look?.look.background.stops[0] ??
      '#FFFFFF'
    )
      .slice(0, 7)
      .toUpperCase();
  const setColor = (key: ZoneColorKey, value: string | null) => {
    if (!style) return;
    const colors = { ...style.colors };
    if (value) colors[key] = value;
    else delete colors[key];
    onChange({ ...style, colors: Object.keys(colors).length ? colors : undefined });
  };
  return (
    <View style={{ gap: space.lg }} testID="zone-designer">
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">{ZONE_LABELS[zone].identity}</Text>
          <Text variant="meta" tone="muted">
            {ZONE_LABELS[zone].hint}. The other two panels stay as they are.
          </Text>
        </View>
        <Button title="Reset" kind="quiet" onPress={onReset} testID="zone-reset" />
      </View>
      <Block title="Colour">
        <Chips
          label="Follow the app"
          value={style ? '' : 'app'}
          options={[['app', 'Same as my app theme']]}
          onChange={() => onChange(null)}
          testID="tone"
        />
        {ZONE_TONE_GROUPS.map((g) => (
          <View key={g.name} style={{ gap: 6 }}>
            <Text variant="meta" tone="muted">
              {g.name}
            </Text>
            <View style={styles.wrap}>
              {g.tones.map((id) => {
                const t = ZONE_TONES[id];
                const on = style?.tone === id;
                return (
                  <Pressable
                    key={id}
                    onPress={() =>
                      onChange({
                        ...(style ?? plainZoneStyle(id)),
                        tone: id,
                        source: null,
                        colors: undefined,
                      })
                    }
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    aria-checked={on}
                    accessibilityLabel={t.name}
                    testID={`tone-${id}`}
                    style={[
                      styles.tone,
                      { backgroundColor: t.bg, borderColor: on ? c.accent : alpha(c.text, 0.25) },
                      on && { borderWidth: 3 },
                    ]}
                  >
                    <View style={[styles.toneDot, { backgroundColor: t.accent }]} />
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
      </Block>
      {style && look ? (
        <>
          <Block title="Light or dark">
            <Chips
              label="Light or dark"
              value={style.mode}
              options={MODES}
              onChange={(m) => onChange({ ...style, mode: m as ZoneMode })}
              testID="zone-mode"
            />
          </Block>
          <Block title="Background">
            <Chips
              label="Background"
              value={bg.style}
              options={ZONE_BACKGROUND_INFO.map((b) => [b.id, b.name])}
              onChange={(b) => setBg({ style: b as typeof bg.style })}
              testID="zone-bg"
            />
            {Array.from({ length: stops }, (_, i) => (
              <ColorRow
                key={i}
                label={`Gradient colour ${i + 1}`}
                value={stopAt(i)}
                swatches={swatches}
                onChange={(hex) =>
                  setBg({
                    colors: Array.from({ length: stops }, (_, n) => (n === i ? hex : stopAt(n))),
                  })
                }
              />
            ))}
            {stops && bg.style !== 'mesh' ? (
              <Chips
                label="Direction"
                value={String(bg.angle)}
                options={ZONE_DIRECTIONS.map(([deg, arrow]) => [String(deg), arrow])}
                onChange={(d) => setBg({ angle: Number(d) })}
                testID="zone-angle"
              />
            ) : null}
            <Text variant="meta" tone="muted">
              How solid
            </Text>
            <Chips
              label="How solid"
              value={String(bg.opacity)}
              options={[
                ['1', '100%'],
                ['0.85', '85%'],
                ['0.7', '70%'],
                ['0.5', '50%'],
                ['0.3', '30%'],
              ]}
              onChange={(o) => setBg({ opacity: Number(o) })}
              testID="zone-opacity"
            />
          </Block>
          {look.look.adjusted.length ? (
            <Text variant="meta" tone="muted" testID="zone-adjusted">
              Some of your colours were moved a little so they stay easy to read.
            </Text>
          ) : null}
          {ZONE_COLOR_GROUPS.map((g) => (
            <Block key={g.name} title={g.name}>
              {g.keys.map(([key, label]) => {
                const own = style.colors?.[key];
                const value = (own ?? look.look.colors[key]).slice(0, 7).toUpperCase();
                return (
                  <View key={key} style={{ gap: 6 }}>
                    <Pressable
                      onPress={() => setOpen(open === key ? null : key)}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: open === key }}
                      testID={`zone-color-${key}`}
                      style={styles.row}
                    >
                      <View
                        style={[
                          styles.dot,
                          { backgroundColor: value, borderColor: alpha(c.text, 0.25) },
                        ]}
                      />
                      <Text style={{ flex: 1 }}>{label}</Text>
                      <Text variant="meta" tone="muted">
                        {own ? value : 'Automatic'}
                      </Text>
                      <Ionicons
                        name={open === key ? 'chevron-up' : 'chevron-down'}
                        size={16}
                        color={c.textMuted}
                      />
                    </Pressable>
                    {open === key ? (
                      <>
                        <ColorRow
                          label={label}
                          value={value}
                          swatches={swatches}
                          onChange={(hex) => setColor(key, hex)}
                        />
                        {own ? (
                          <Button
                            title="Back to automatic"
                            kind="quiet"
                            onPress={() => setColor(key, null)}
                          />
                        ) : null}
                      </>
                    ) : null}
                  </View>
                );
              })}
            </Block>
          ))}
        </>
      ) : (
        <Button
          title="Give this panel its own look"
          kind="quiet"
          onPress={() => onChange(plainZoneStyle(PLAIN_ZONE_TONE[zone]))}
          testID="zone-start"
        />
      )}
    </View>
  );
}

/** Where looks are in use, newest first, and whether chats keep the chat theme. */
function Places({
  trinity,
  onChange,
}: {
  trinity: Trinity | null;
  onChange: (t: Trinity | null) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const lib = useZoneThemes();
  const rules = [...(trinity?.rules ?? [])].reverse();
  return (
    <View style={{ gap: space.md }} testID="trinity-places">
      {rules.length ? null : (
        <Text tone="muted">Nothing yet. Pick a theme, choose where to use it, then apply it.</Text>
      )}
      {rules.map((r) => (
        <Glass key={r.scope} style={{ padding: space.md }}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">{zoneScopeName(r.scope, sectionName)}</Text>
              <Text variant="meta" tone="muted">
                {ZONE_IDS.filter((z) => r.zones[z] !== undefined)
                  .map((z) => {
                    const s = r.zones[z];
                    return `${ZONE_LABELS[z].name}: ${s ? ((s.source && lib.byRef(s.source)?.name) ?? 'Your design') : 'App look'}`;
                  })
                  .join('\n')}
              </Text>
            </View>
            <Round
              icon="close"
              label={`Remove from ${zoneScopeName(r.scope, sectionName)}`}
              onPress={() => {
                const next = removeZoneRule(trinity!, r.scope);
                onChange(next.rules.length || next.chatTheme ? next : null);
              }}
            />
          </View>
        </Glass>
      ))}
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Text variant="label">Keep my theme for all chats</Text>
          <Text variant="meta" tone="muted">
            Off: the right panel’s colours draw your chats too. A theme you gave one chat always
            stays.
          </Text>
        </View>
        <Switch
          value={trinity?.chatTheme === true}
          onValueChange={(on) =>
            onChange({ rules: trinity?.rules ?? [], ...(on ? { chatTheme: true } : {}) })
          }
          accessibilityLabel="Keep my theme for all chats"
          trackColor={{ true: c.accent, false: c.border }}
        />
      </View>
    </View>
  );
}

/** The app's button with a name tests can find. */
function Button({ testID, ...rest }: ComponentProps<typeof BaseButton> & { testID?: string }) {
  return (
    <View testID={testID}>
      <BaseButton {...rest} />
    </View>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: space.sm }}>
      <Text variant="overline" tone="muted">
        {title}
      </Text>
      {children}
    </View>
  );
}

function Chips({
  label,
  value,
  options,
  onChange,
  testID,
}: {
  label: string;
  value: string;
  options: readonly (readonly [string, string])[];
  onChange: (v: string) => void;
  testID: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map(([id, text]) => {
        const on = id === value;
        return (
          <Pressable
            key={id}
            onPress={() => onChange(id)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            aria-checked={on}
            testID={`${testID}-${id}`}
            style={[
              styles.chip,
              {
                borderColor: on ? c.accent : c.border,
                backgroundColor: on ? c.accent : c.surface,
              },
            ]}
          >
            <Text variant="label" style={{ color: on ? c.onAccent : c.text }}>
              {text}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Round({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={[
        styles.round,
        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
      ]}
    >
      <Ionicons name={icon} size={15} color={theme.colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  off: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm, padding: 32 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  input: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 9,
    fontSize: 15,
  },
  chip: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 13, paddingVertical: 7 },
  ring: { borderWidth: 2, borderRadius: radius.md + 4, padding: 2 },
  cardActions: { position: 'absolute', top: 9, right: 9, flexDirection: 'row', gap: 5 },
  round: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tone: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, overflow: 'hidden' },
  toneDot: { position: 'absolute', right: 0, bottom: 0, width: 15, height: 15 },
  dot: { width: 24, height: 24, borderRadius: 12, borderWidth: 1 },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    gap: space.sm,
  },
});
