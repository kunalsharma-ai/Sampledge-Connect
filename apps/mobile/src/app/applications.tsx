import { Ionicons } from '@expo/vector-icons';
import { SampAppLogo } from '../components/SampAppLogo';
import {
  sampAppKey,
  usesOfficialLogo,
  APP_AUTH_LABELS,
  APP_STATUS_LABELS,
  sortApps,
  type AppLaunch,
  type AppStatus,
  type ApplicationCard,
  type MyApplications,
} from '@sampledge/contracts';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Button } from '../components/Button';
import { Glass } from '../components/Glass';
import { Screen } from '../components/Screen';
import { Text } from '../components/Text';
import { useWorkspace } from '../state/AppProvider';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { withSection } from '../ui/section';

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Raster logos only: SVG paths on the server show the monogram tile instead. */
const rasterLogo = (logo: string | null) =>
  logo && /^(data:image\/(png|jpe?g|webp)|https:\/\/.+\.(png|jpe?g|webp)(\?.*)?$)/i.test(logo)
    ? logo
    : null;

const GRADIENTS = ['#16A34A', '#2563EB', '#9333EA', '#DB2777', '#EA580C', '#0891B2', '#CA8A04'];
/** SampForce → SF, Talk2Tax → TT; otherwise the first two letters. */
const monogram = (name: string) => {
  const caps = name.replace(/[^A-Z]/g, '');
  return (caps.length >= 2 ? caps.slice(0, 2) : name.slice(0, 2)).toUpperCase();
};
const tileColor = (name: string) =>
  GRADIENTS[[...name].reduce((n, ch) => n + ch.charCodeAt(0), 0) % GRADIENTS.length];

/**
 * My Applications (Work side): the workspace's apps this person may open, with one-tap sign-in
 * through SampConnect. Opening asks the server for a short-lived hand-off link (never a token),
 * which the phone's browser exchanges for a sign-in valid only for that one app.
 */
function ApplicationsScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [data, setData] = useState<MyApplications | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'all' | 'favourites' | 'recent' | string>('all');
  const [opening, setOpening] = useState<string | null>(null);

  const load = useCallback(() => {
    engine
      .adminLoad<MyApplications>('/v1/apps')
      .then((d) => {
        if (d) setData(d);
        setError(null);
      })
      .catch((e: unknown) => setError(msg(e)));
  }, [engine]);
  useEffect(load, [load]);
  useEffect(
    () =>
      engine.events.on('tenant', (e) =>
        e.area === 'apps' || e.area === 'access' ? load() : undefined,
      ),
    [engine, load],
  );

  const tones: Record<AppStatus, string> = {
    connected: c.success,
    not_connected: c.textSubtle,
    config_required: c.warning,
    pending: c.warning,
    no_account: c.textSubtle,
    auth_required: c.textMuted,
    error: c.danger,
    disabled: c.textSubtle,
    maintenance: c.warning,
  };

  const apps = useMemo(() => {
    if (!data) return [];
    let list = sortApps(data.apps, data.order);
    const q = query.trim().toLowerCase();
    if (q)
      list = list.filter((a) =>
        [a.name, a.description, a.domain ?? ''].some((s) => s.toLowerCase().includes(q)),
      );
    if (view === 'favourites') list = list.filter((a) => a.favourite);
    else if (view === 'recent')
      list = list
        .filter((a) => a.lastOpenedAt)
        .sort((a, b) => (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? ''));
    else if (view !== 'all') list = list.filter((a) => a.categoryId === view);
    return list;
  }, [data, query, view]);

  const open = async (app: ApplicationCard, told = false): Promise<void> => {
    setOpening(app.id);
    try {
      const res = await engine.adminAct<AppLaunch>(
        'POST',
        `/v1/apps/${encodeURIComponent(app.id)}/launch`,
        { handoff: true },
      );
      if (!res) return;
      const say = [res.note, res.hint].filter(Boolean).join('\n\n');
      if (say && !told) {
        // Launch addresses last a minute; after a longer read, ask for a fresh one.
        const at = Date.now();
        Alert.alert(app.name, say, [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Open',
            onPress: () =>
              void (Date.now() - at > 40_000 ? open(app, true) : Linking.openURL(res.url)),
          },
        ]);
      } else {
        await Linking.openURL(res.url);
      }
      load();
    } catch (e) {
      Alert.alert(`Couldn’t open ${app.name}`, msg(e));
    } finally {
      setOpening(null);
    }
  };

  const favourite = async (app: ApplicationCard) => {
    try {
      await engine.adminAct('PUT', '/v1/apps/prefs', {
        favourite: { appId: app.id, on: !app.favourite },
      });
      load();
    } catch (e) {
      Alert.alert('Couldn’t save', msg(e));
    }
  };

  const signOutAll = () =>
    Alert.alert(
      'Sign out of all apps?',
      'Every app you opened through SampConnect will ask you to sign in again.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign out',
          style: 'destructive',
          onPress: () =>
            void engine
              .adminAct('POST', '/v1/apps/sign-out')
              .then(load)
              .catch((e: unknown) => Alert.alert('Couldn’t sign out', msg(e))),
        },
      ],
    );

  const connected = data?.apps.filter((a) => a.status === 'connected').length ?? 0;
  const chips: [string, string][] = [
    ['all', 'All'],
    ['favourites', 'Favourites'],
    ['recent', 'Recently opened'],
    ...(data?.categories ?? []).map((cat): [string, string] => [cat.id, cat.name]),
  ];

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'My Applications' }} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 120 }}>
        <Text tone="muted">
          Your workspace’s apps. Open one and SampConnect signs you in, no second password.
        </Text>
        {data ? (
          <Text variant="meta" tone="muted">
            {data.apps.length} apps · {connected} connected
          </Text>
        ) : null}
        <View style={[styles.search, { borderColor: c.border }]}>
          <Ionicons name="search-outline" size={16} color={c.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search apps"
            placeholderTextColor={c.textSubtle}
            style={{ flex: 1, color: c.text, paddingVertical: 8 }}
          />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.row}>
            {chips.map(([key, label]) => {
              const on = view === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => setView(key)}
                  style={[styles.chip, { backgroundColor: on ? c.accent : alpha(c.accent, 0.08) }]}
                >
                  <Text variant="meta" style={{ color: on ? c.onAccent : c.text }}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
        {error ? <Text tone="danger">{error}</Text> : null}
        {!data && !error ? <ActivityIndicator color={c.accent} /> : null}
        {data && !apps.length ? (
          <Glass style={styles.card}>
            <Text tone="muted">
              {data.apps.length
                ? 'No apps match.'
                : 'No apps yet. Your admin adds them in Settings → My Applications.'}
            </Text>
          </Glass>
        ) : null}
        {apps.map((app, i) => {
          const tone = tones[app.status];
          const logo = rasterLogo(app.logo);
          return (
            <Glass key={app.id} style={styles.card}>
              <View style={styles.row}>
                {sampAppKey(app.name) && usesOfficialLogo(app.logo) ? (
                  <SampAppLogo app={app.name} size={44} tile decorative delay={i * 60} />
                ) : logo ? (
                  <Image source={{ uri: logo }} style={styles.tile} />
                ) : (
                  <View style={[styles.tile, { backgroundColor: tileColor(app.name) }]}>
                    <Text variant="label" style={{ color: '#fff' }}>
                      {monogram(app.name)}
                    </Text>
                  </View>
                )}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text variant="heading" numberOfLines={1}>
                    {app.name}
                  </Text>
                  <Text variant="meta" tone="muted" numberOfLines={1}>
                    {app.domain ?? 'No address yet'} ·{' '}
                    {app.oneClick ? 'One-click sign-in' : APP_AUTH_LABELS[app.authType].label}
                    {app.provider && !app.oneClick ? ` · ${app.provider}` : ''}
                  </Text>
                </View>
                <Pressable
                  onPress={() => void favourite(app)}
                  hitSlop={8}
                  accessibilityLabel={
                    app.favourite ? 'Remove from favourites' : 'Add to favourites'
                  }
                >
                  <Ionicons
                    name={app.favourite ? 'star' : 'star-outline'}
                    size={20}
                    color={app.favourite ? '#EAB308' : c.textMuted}
                  />
                </Pressable>
              </View>
              {app.description ? (
                <Text variant="meta" numberOfLines={2}>
                  {app.description}
                </Text>
              ) : null}
              <View style={styles.row}>
                <View style={[styles.pill, { backgroundColor: alpha(tone, 0.14) }]}>
                  <Text variant="meta" style={{ color: tone }}>
                    {APP_STATUS_LABELS[app.status]}
                  </Text>
                </View>
                <Text variant="meta" tone="muted" style={{ flex: 1 }} numberOfLines={2}>
                  {app.statusText}
                </Text>
              </View>
              <View style={styles.row}>
                <Text variant="meta" tone="muted" style={{ flex: 1 }}>
                  {app.lastOpenedAt
                    ? `Opened ${new Date(app.lastOpenedAt).toLocaleString()}`
                    : 'Not opened yet'}
                </Text>
                {app.authType !== 'self' ? (
                  <Button
                    title="Open"
                    icon="open-outline"
                    busy={opening === app.id}
                    disabled={!app.openable}
                    onPress={() => void open(app)}
                  />
                ) : null}
              </View>
            </Glass>
          );
        })}
        {data?.apps.length ? (
          <Button
            title="Sign out of all apps"
            kind="quiet"
            icon="log-out-outline"
            onPress={signOutAll}
          />
        ) : null}
        {data?.canManage ? (
          <Text variant="meta" tone="muted">
            Add apps, set up sign-in and choose who sees each one in Settings → My Applications on
            the web.
          </Text>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: space.lg, gap: space.sm, borderRadius: radius.xl },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  tile: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingHorizontal: space.md,
  },
});

export default withSection('settings', ApplicationsScreen);
