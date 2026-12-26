import { Ionicons } from '@expo/vector-icons';
import {
  ICON_FAVOURITES_MAX,
  ICON_PACKS,
  ICON_REGISTRY,
  ORIGINAL_PACK,
  applyIconPack,
  changedIconsInScope,
  iconEntry,
  isMenuIcon,
  ownIconColorCount,
  type IconEntry,
  type IconMatch,
  type IconPackScope,
  type IconPrefs,
} from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { randomUUID } from 'expo-crypto';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { Button } from '../../components/Button';
import { Chips } from '../../components/Chips';
import { EntryIcon } from '../../components/icons/EntryIcon';
import { IconEditor } from '../../components/icons/IconEditor';
import { Glass } from '../../components/Glass';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useWorkspace } from '../../state/AppProvider';
import {
  IconSourcesContext,
  IconsLiveContext,
  ensureGlyphs,
  useIconSources,
  useIconStore,
} from '../../state/icons';
import { useAppearanceChoice } from '../../state/useAppearanceChoice';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

type Tab = 'work' | 'connect' | 'business' | 'modules' | 'actions' | 'status' | 'packs' | 'saved';
const LISTS: Partial<Record<Tab, IconEntry[]>> = {
  work: ICON_REGISTRY.filter((e) => e.side === 'work'),
  connect: ICON_REGISTRY.filter((e) => e.side === 'connect'),
  business: ICON_REGISTRY.filter((e) => e.side === 'business'),
  modules: ICON_REGISTRY.filter((e) => isMenuIcon(e) && e.side === 'both'),
  // Only the symbols the phone app has.
  actions: ICON_REGISTRY.filter((e) => (e.kind === 'action' || e.kind === 'symbol') && e.ion),
  status: ICON_REGISTRY.filter((e) => e.kind === 'status' && e.ion),
};
const SAMPLE = ['nav.messages', 'nav.calls', 'nav.meetings', 'nav.tasks', 'nav.home']
  .map((id) => iconEntry(id))
  .filter((e): e is IconEntry => !!e);
const bare = ({ favourites: _f, ...rest }: IconPrefs) => JSON.stringify(rest);

/** A row of icons as another choice would draw them. */
function Sample({ prefs, size = 32 }: { prefs: IconPrefs; size?: number }) {
  const sources = useIconSources();
  const value = useMemo(() => ({ ...sources, mine: prefs, defaults: null }), [sources, prefs]);
  return (
    <IconSourcesContext value={value}>
      <View style={styles.sample}>
        {SAMPLE.map((e) => (
          <EntryIcon key={e.id} entry={e} size={size} />
        ))}
      </View>
    </IconSourcesContext>
  );
}
const PACK_PREFS = new Map(ICON_PACKS.map((p) => [p.id, { pack: p.id }]));

/**
 * Settings → Iconverse Studio on the phone (docs/iconverse.md): every icon with its own drawing,
 * style, colours and movement, whole theme packs and saved collections, the same on every device.
 */
export default function IconsScreen() {
  const t = useT();
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const { appearance, choose } = useAppearanceChoice();
  const { state } = useIconStore();
  const live = useIconSources();
  const saved = useMemo<IconPrefs>(() => appearance.icons ?? {}, [appearance.icons]);
  const [prefs, setPrefs] = useState<IconPrefs>(saved);
  const [tab, setTab] = useState<Tab>('work');
  const [scope, setScope] = useState<'app' | 'work' | 'connect' | 'business'>('app');
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  const [editing, setEditing] = useState<IconEntry | null>(() => (edit && iconEntry(edit)) || null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const before = useRef(saved);
  useEffect(() => {
    const old = before.current;
    before.current = saved;
    setPrefs((p) => (bare(p) === bare(old) ? saved : p));
  }, [saved]);
  useEffect(() => {
    // Every drawing these previews can need.
    void ensureGlyphs([
      ...ICON_REGISTRY.map((e) => `lib:${e.glyph}`),
      ...ICON_REGISTRY.flatMap((e) => (e.art ? [`art:${e.art}`] : [])),
      ...[prefs, ...(state?.collections ?? []).map((x) => x.prefs)].flatMap((p) =>
        Object.values(p.items ?? {}).flatMap((l) => (l.icon ? [l.icon] : [])),
      ),
    ]);
  }, [prefs, state]);

  const sources = useMemo(() => ({ ...live, mine: prefs }), [live, prefs]);
  const dirty = bare(prefs) !== bare(saved);
  const favourites = saved.favourites ?? [];
  const matched = !!prefs.match && prefs.match !== 'off';
  const allowed = state?.policy.packs;

  const favourite = (ref: string) => {
    const next = favourites.includes(ref)
      ? favourites.filter((x) => x !== ref)
      : [ref, ...favourites].slice(0, ICON_FAVOURITES_MAX);
    choose({ icons: { ...saved, favourites: next } });
  };
  const match = (m: IconMatch) => setPrefs((p) => ({ ...p, match: m }));
  const toggleMatch = (on: boolean) => {
    if (!on || !ownIconColorCount(prefs)) return match(on ? 'theme' : 'off');
    Alert.alert(
      t('Some icons have colours you chose ({count})', { count: ownIconColorCount(prefs) }),
      t('Should those follow the theme too?'),
      [
        { text: t('Cancel'), style: 'cancel' },
        { text: t('Change every icon'), onPress: () => match('all') },
        { text: t('Keep my colours'), onPress: () => match('theme') },
      ],
    );
  };
  const usePack = (id: string) => {
    const at: IconPackScope = scope;
    const apply = (own: 'keep' | 'replace') =>
      setPrefs((p) => applyIconPack(p, id, at, ICON_REGISTRY, own));
    const mine = changedIconsInScope(prefs, at, ICON_REGISTRY).length;
    if (!mine) return apply('keep');
    Alert.alert(
      t('Some of these icons were changed by you ({count})', { count: mine }),
      t('Keep your own icons, or use the pack for all of them?'),
      [
        { text: t('Cancel'), style: 'cancel' },
        { text: t('Replace them'), onPress: () => apply('replace') },
        { text: t('Keep mine'), onPress: () => apply('keep') },
      ],
    );
  };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      Alert.alert(t('That didn’t work'), e instanceof Error ? e.message : '');
    } finally {
      setBusy(false);
    }
  };
  const list = LISTS[tab];

  if (state && !state.can.customize)
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: t('Iconverse Studio') }} />
        <View style={{ padding: space.lg, gap: space.sm }}>
          <Text variant="bodyStrong">{t('Your workspace sets the icons for everyone')}</Text>
          <Text tone="muted">
            {t('Ask a workspace admin if you would like to choose your own.')}
          </Text>
        </View>
      </Screen>
    );

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: t('Iconverse Studio') }} />
      <IconSourcesContext value={sources}>
        <ScrollView
          contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 110 }}
          testID="icon-studio"
        >
          <Glass style={{ padding: space.md, gap: space.sm }}>
            <Text variant="label" tone="muted">
              {t('Live preview')}
            </Text>
            <IconsLiveContext value={true}>
              <View style={styles.bar}>
                {SAMPLE.map((e, i) => (
                  <View key={e.id} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                    <EntryIcon entry={e} size={34} state={i ? null : 'selected'} />
                    <Text variant="meta" numberOfLines={1} style={{ fontSize: 10 }}>
                      {t(e.label)}
                    </Text>
                  </View>
                ))}
              </View>
            </IconsLiveContext>
          </Glass>
          <View style={styles.match}>
            <View style={{ flex: 1 }}>
              <Text variant="label">{t('Automatically match icons with selected theme')}</Text>
              <Text variant="meta" tone="subtle">
                {prefs.match === 'all'
                  ? t('Every icon takes the theme’s colours. Your own colours are kept for later.')
                  : matched
                    ? t('Icons take the theme’s colours. Icons you coloured yourself keep theirs.')
                    : t('Your icon colours stay the same when the theme changes.')}
              </Text>
            </View>
            <Switch
              value={matched}
              onValueChange={toggleMatch}
              accessibilityLabel={t('Automatically match icons with selected theme')}
              testID="icon-match"
            />
          </View>
          <Chips
            label={t('Iconverse Studio')}
            options={(
              [
                ['work', 'Work'],
                ['connect', 'Connect'],
                ['business', 'Business'],
                ['modules', 'Modules and submodules'],
                ['actions', 'Actions and functions'],
                ['status', 'Notifications and status'],
                ['packs', 'Theme packs'],
                ['saved', 'My saved collections'],
              ] as [Tab, string][]
            ).map(([key, label]) => ({ key, label: t(label) }))}
            selected={[tab]}
            onToggle={setTab}
          />
          {list ? (
            <View style={styles.grid}>
              {list.map((e) => (
                <Pressable
                  key={e.id}
                  onPress={() => setEditing(e)}
                  accessibilityRole="button"
                  accessibilityLabel={`${t('Customize icon')}: ${t(e.label)}`}
                  testID={`entry-${e.id}`}
                  style={[styles.entry, { borderColor: c.border, backgroundColor: c.surface }]}
                >
                  <EntryIcon entry={e} size={isMenuIcon(e) ? 38 : 24} />
                  <Text variant="meta" numberOfLines={2} style={{ textAlign: 'center' }}>
                    {t(e.label)}
                  </Text>
                  {prefs.items?.[e.id] ? (
                    <View style={[styles.dot, { backgroundColor: c.accent }]} />
                  ) : null}
                </Pressable>
              ))}
            </View>
          ) : tab === 'packs' ? (
            <>
              <Chips
                label={t('Use a pack for')}
                options={[
                  { key: 'app' as const, label: t('Whole app') },
                  { key: 'work' as const, label: t('Work') },
                  { key: 'connect' as const, label: t('Connect') },
                  { key: 'business' as const, label: t('Business') },
                ]}
                selected={[scope]}
                onToggle={setScope}
              />
              {[
                {
                  id: ORIGINAL_PACK,
                  name: t('SampConnect original'),
                  description: t('The icons SampConnect comes with.'),
                },
                ...ICON_PACKS.filter((p) => !allowed || allowed.includes(p.id)),
              ].map((p) => {
                const on = scope === 'app' ? prefs.pack === p.id : prefs.sides?.[scope] === p.id;
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => usePack(p.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    testID={`pack-${p.id}`}
                    style={[
                      styles.pack,
                      { borderColor: on ? c.accent : c.border, backgroundColor: c.surface },
                    ]}
                  >
                    <View style={styles.row}>
                      <View style={{ flex: 1 }}>
                        <Text variant="label">{p.name}</Text>
                        <Text variant="meta" tone="subtle">
                          {t(p.description)}
                        </Text>
                      </View>
                      {on ? <Ionicons name="checkmark-circle" size={20} color={c.accent} /> : null}
                    </View>
                    <Sample prefs={PACK_PREFS.get(p.id) ?? { pack: ORIGINAL_PACK }} />
                  </Pressable>
                );
              })}
            </>
          ) : (
            <>
              <View style={styles.row}>
                <TextInput
                  value={name}
                  onChangeText={setName}
                  maxLength={60}
                  placeholder={t('Name')}
                  placeholderTextColor={c.textSubtle}
                  accessibilityLabel={t('Name')}
                  testID="collection-name"
                  style={[
                    styles.input,
                    { color: c.text, borderColor: c.border, backgroundColor: c.surfaceSunken },
                  ]}
                />
                <Button
                  title={t('Save')}
                  busy={busy}
                  disabled={!name.trim()}
                  onPress={() =>
                    void run(async () => {
                      const { favourites: _f, ...rest } = prefs;
                      const id = randomUUID().replace(/-/g, '').slice(0, 24);
                      await engine.saveIconCollection(id, {
                        name: name.trim(),
                        prefs: rest,
                        shared: false,
                      });
                      setName('');
                    })
                  }
                />
              </View>
              <Text variant="meta" tone="subtle">
                {t('Keep these icons to use again later.')}
              </Text>
              {(state?.collections ?? []).map((x) => (
                <View
                  key={x.id}
                  style={[styles.pack, { borderColor: c.border, backgroundColor: c.surface }]}
                >
                  <Text variant="label">{x.name}</Text>
                  <Sample prefs={x.prefs} />
                  <View style={styles.row}>
                    <Button title={t('Use')} onPress={() => setPrefs({ ...x.prefs, favourites })} />
                    {x.mine ? (
                      <Button
                        kind="danger"
                        title={t('Delete')}
                        busy={busy}
                        onPress={() => void run(() => engine.deleteIconCollection(x.id))}
                      />
                    ) : null}
                  </View>
                </View>
              ))}
            </>
          )}
        </ScrollView>
        <View style={[styles.foot, { borderTopColor: c.border, backgroundColor: c.surface }]}>
          <Button
            title={t('Apply')}
            disabled={!dirty}
            onPress={() => choose({ icons: { ...prefs, favourites } })}
          />
          <Button
            kind="quiet"
            title={t('Cancel')}
            disabled={!dirty}
            onPress={() => setPrefs(saved)}
          />
          <Button
            kind="quiet"
            icon="refresh"
            title={t('Reset all')}
            onPress={() => setPrefs({ favourites })}
          />
        </View>
        {editing ? (
          <IconEditor
            entry={editing}
            prefs={prefs}
            favourites={favourites}
            onFavourite={favourite}
            onClose={() => setEditing(null)}
            onDone={(p) => {
              setPrefs(p);
              setEditing(null);
            }}
          />
        ) : null}
      </IconSourcesContext>
    </Screen>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row' },
  sample: { flexDirection: 'row', gap: space.md },
  match: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  entry: {
    width: '31%',
    flexGrow: 1,
    minHeight: 96,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 8,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  dot: { position: 'absolute', top: 7, end: 7, width: 8, height: 8, borderRadius: 4 },
  pack: { gap: space.md, padding: space.md, borderRadius: radius.lg, borderWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  input: {
    flex: 1,
    height: 42,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: space.md,
  },
  foot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
