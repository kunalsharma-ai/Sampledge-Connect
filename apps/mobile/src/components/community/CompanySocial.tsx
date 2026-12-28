import { Ionicons } from '@expo/vector-icons';
import {
  SOCIAL_HISTORY,
  SOCIAL_PLATFORM_BY_ID,
  socialPostTime,
  type CompanySocialSettings,
  type HubHome,
  type SocialListTab,
  type SocialOverview,
  type SocialPlatformId,
  type SocialPostView,
} from '@sampledge/contracts';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Switch,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  SocialSpaceProvider,
  useSocialApi,
  useSocialLive,
  useSocialOverview,
} from '../../lib/socialPublishing';
import { useDirectory } from '../../state/hooks';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { Button } from '../Button';
import { Chips } from '../Chips';
import { PeoplePicker } from '../PeoplePicker';
import { Accounts, Analytics, POST_STATUS, PostCard, Posts } from '../publishing/SocialTabs';
import { PlatformMark } from '../SocialMark';
import { Text } from '../Text';
import { HubCard, PillTabs, openPost, tryTo } from './HubBits';

type Tab = 'posts' | 'calendar' | 'accounts' | 'analytics' | 'people';

/**
 * Teams & Channels → Social media (docs/company-social.md): the Publishing screens, working with
 * the company's accounts, plus approval, one calendar for everyone's posts and who may publish.
 */
export function CompanySocial(props: { departments: HubHome['departments'] }) {
  return (
    <SocialSpaceProvider value="company">
      <Body {...props} />
    </SocialSpaceProvider>
  );
}

function Body({ departments }: { departments: HubHome['departments'] }) {
  const c = useTheme().theme.colors;
  const params = useLocalSearchParams<{ tab?: Tab; post?: string; list?: SocialListTab }>();
  const { data, error, reload } = useSocialOverview();
  const [tab, setTab] = useState<Tab>(params.tab ?? 'posts');
  const [open, setOpen] = useState<string | null>(params.post || null);
  const [pulling, setPulling] = useState(false);
  useEffect(() => {
    if (params.tab) setTab(params.tab);
  }, [params.tab]);
  useEffect(() => {
    if (params.post) setOpen(params.post);
  }, [params.post]);
  const co = data?.company;
  if (!data || !co)
    return error ? (
      <EmptyState icon="cloud-offline" title="Couldn’t open it" body={error}>
        <Button title="Try again" onPress={() => void reload()} />
      </EmptyState>
    ) : (
      <ActivityIndicator color={c.accent} style={{ marginTop: space.xxl }} />
    );
  const need = data.counts.failed + data.counts.needsAction + (co.manager ? co.waiting : 0);
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingBottom: 110, gap: space.sm }}
      refreshControl={
        <RefreshControl
          refreshing={pulling}
          tintColor={c.accent}
          onRefresh={() => {
            setPulling(true);
            void reload().finally(() => setPulling(false));
          }}
        />
      }
    >
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.md, gap: space.md }}>
        <Text variant="label" tone="muted">
          The company’s own accounts on Instagram, LinkedIn, X and more, run from one place.
        </Text>
        <Button
          icon="create-outline"
          title="New company post"
          onPress={() => router.push('/channels/social-write')}
        />
      </View>
      <PillTabs<Tab>
        label="Social media"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'posts', label: 'Posts', icon: 'grid-outline', count: need },
          { key: 'calendar', label: 'Calendar', icon: 'calendar-outline' },
          { key: 'accounts', label: `Accounts (${data.accounts.length})`, icon: 'key-outline' },
          { key: 'analytics', label: 'Analytics', icon: 'bar-chart-outline' },
          ...(co.manager
            ? [{ key: 'people' as const, label: 'Who publishes', icon: 'people-outline' as const }]
            : []),
        ]}
      />
      <View style={{ paddingHorizontal: space.lg, gap: space.md }}>
        {tab === 'posts' ? (
          <Posts
            key={params.list ?? 'all'}
            start={params.list}
            waiting={co.waiting}
            onOpenHubPost={(id) => openPost(id)}
          />
        ) : tab === 'calendar' ? (
          <SocialCalendarList onOpen={setOpen} />
        ) : tab === 'accounts' ? (
          <>
            <Accounts accounts={data.accounts} overview={data} reload={reload} />
            {co.manager ? <History /> : null}
          </>
        ) : tab === 'analytics' ? (
          <Analytics />
        ) : (
          <Publishers data={data} departments={departments} onSaved={reload} />
        )}
      </View>
      {open ? (
        <OnePost
          id={open}
          onClose={() => {
            setOpen(null);
            if (params.post) router.setParams({ post: undefined });
          }}
        />
      ) : null}
    </ScrollView>
  );
}

function Page({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const c = useTheme().theme.colors;
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.background }}>
        <View
          style={{ flexDirection: 'row', alignItems: 'center', padding: space.lg, gap: space.md }}
        >
          <Text variant="heading" style={{ flex: 1 }}>
            {title}
          </Text>
          <Pressable
            onPress={onClose}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Close"
          >
            <Ionicons name="close" size={24} color={c.text} />
          </Pressable>
        </View>
        {children}
      </SafeAreaView>
    </Modal>
  );
}

/** One post, opened from a notification or the calendar. */
function OnePost({ id, onClose }: { id: string; onClose: () => void }) {
  const api = useSocialApi();
  const load = useCallback(() => api.get(id), [api, id]);
  const { data, error } = useSocialLive(load, ['posts']);
  const c = useTheme().theme.colors;
  return (
    <Page title="Company post" onClose={onClose}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 40 }}>
        {error ? (
          <EmptyState
            icon="document-text"
            title="This post isn’t here"
            body="It was removed, or it went back to its author as a draft."
          />
        ) : data ? (
          <PostCard
            post={data}
            onOpenHubPost={(p) => {
              onClose();
              openPost(p);
            }}
            onLeave={onClose}
          />
        ) : (
          <ActivityIndicator color={c.accent} />
        )}
      </ScrollView>
    </Page>
  );
}

// ─── calendar ───────────────────────────────────────────────────────────────

/** Every company post that goes out or went out in a month: where, by whom and how it went. */
function SocialCalendarList({ onOpen }: { onOpen: (id: string) => void }) {
  const c = useTheme().theme.colors;
  const api = useSocialApi();
  const [month, setMonth] = useState(() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), 1);
  });
  const [platform, setPlatform] = useState<SocialPlatformId | 'all'>('all');
  const load = useCallback(
    () => api.calendar(month, new Date(month.getFullYear(), month.getMonth() + 1, 1)),
    [api, month],
  );
  const { data, error } = useSocialLive(load, ['posts']);
  const go = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  const used = [
    ...new Set((data?.items ?? []).flatMap((p) => p.deliveries.map((d) => d.platform))),
  ];
  const days = useMemo(() => {
    const m = new Map<string, SocialPostView[]>();
    for (const p of data?.items ?? []) {
      const at = socialPostTime(p);
      if (!at || new Date(at).getMonth() !== month.getMonth()) continue;
      if (platform !== 'all' && !p.deliveries.some((d) => d.platform === platform)) continue;
      const day = new Date(at).toDateString();
      m.set(day, [...(m.get(day) ?? []), p]);
    }
    return [...m].sort(([a], [b]) => Date.parse(a) - Date.parse(b));
  }, [data, month, platform]);
  const arrow = (by: 1 | -1) => (
    <Pressable
      onPress={() => go(by)}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={by < 0 ? 'Previous month' : 'Next month'}
    >
      <Ionicons name={by < 0 ? 'chevron-back' : 'chevron-forward'} size={22} color={c.text} />
    </Pressable>
  );
  return (
    <View style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        {arrow(-1)}
        <Text variant="heading">
          {month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
        </Text>
        {arrow(1)}
      </View>
      {used.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Chips<SocialPlatformId | 'all'>
            options={[
              { key: 'all', label: 'Every platform' },
              ...used.map((p) => ({ key: p, label: SOCIAL_PLATFORM_BY_ID[p].name })),
            ]}
            selected={[platform]}
            onToggle={setPlatform}
            label="Platform"
          />
        </ScrollView>
      ) : null}
      {error && !data ? <Text tone="danger">{error}</Text> : null}
      {data && !days.length ? (
        <Text tone="muted">No company posts planned or published this month.</Text>
      ) : null}
      {days.map(([day, posts]) => (
        <View key={day} style={{ gap: space.sm }}>
          <Text variant="label">
            {new Date(day).toLocaleDateString(undefined, {
              weekday: 'long',
              day: 'numeric',
              month: 'short',
            })}
          </Text>
          {posts.map((p) => (
            <Pressable key={p.id} onPress={() => onOpen(p.id)} accessibilityRole="button">
              <HubCard
                style={{
                  gap: 2,
                  borderLeftWidth: 4,
                  borderLeftColor: POST_STATUS[p.status].tone,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text variant="label" style={{ flex: 1 }}>
                    {new Date(socialPostTime(p)!).toLocaleTimeString(undefined, {
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </Text>
                  {[...new Set(p.deliveries.map((d) => d.platform))].slice(0, 5).map((x) => (
                    <PlatformMark key={x} id={x} size={20} />
                  ))}
                </View>
                <Text numberOfLines={2}>{p.title || p.caption || 'Post'}</Text>
                <Text variant="meta" tone="muted">
                  {p.company?.author.name} · {POST_STATUS[p.status].label}
                </Text>
              </HubCard>
            </Pressable>
          ))}
        </View>
      ))}
    </View>
  );
}

// ─── for the people who run it ──────────────────────────────────────────────

function History() {
  const api = useSocialApi();
  const [open, setOpen] = useState(false);
  const load = useCallback(() => api.history(), [api]);
  const { data } = useSocialLive(load, ['accounts']);
  if (!data?.items.length) return null;
  return (
    <HubCard style={{ gap: space.sm }}>
      <Pressable
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <Text variant="label">Connection history {open ? '▴' : '▾'}</Text>
      </Pressable>
      {open
        ? data.items.map((h) => (
            <View key={h.id} style={{ flexDirection: 'row', gap: space.sm }}>
              <PlatformMark id={h.platform} size={22} />
              <Text variant="label" style={{ flex: 1 }}>
                {h.byName
                  ? `${h.byName} ${SOCIAL_HISTORY[h.action]} ${h.account}`
                  : `${h.account} ${SOCIAL_HISTORY[h.action]}`}
                <Text variant="meta" tone="muted">
                  {' · '}
                  {new Date(h.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
                </Text>
              </Text>
            </View>
          ))
        : null}
    </HubCard>
  );
}

function Publishers({
  data,
  departments,
  onSaved,
}: {
  data: SocialOverview;
  departments: HubHome['departments'];
  onSaved: () => Promise<void>;
}) {
  const c = useTheme().theme.colors;
  const api = useSocialApi();
  const people = useDirectory();
  const [s, setS] = useState<CompanySocialSettings>(data.company!.settings!);
  const [choosing, setChoosing] = useState(false);
  const [state, setState] = useState<'idle' | 'busy' | 'saved'>('idle');
  const edit = (p: Partial<CompanySocialSettings>) => {
    setS({ ...s, ...p });
    setState('idle');
  };
  const names = s.publisherIds.flatMap(
    (id) => people.find((p) => p.userId === id)?.displayName ?? [],
  );
  return (
    <HubCard style={{ gap: space.md }}>
      <Text variant="label" tone="muted">
        The people who run this hub always may publish, connect accounts and approve posts. Choose
        who else writes for the company.
      </Text>
      <View style={{ gap: 4 }}>
        <Text variant="label">People</Text>
        <Text>{names.length ? names.join(', ') : 'Nobody else yet'}</Text>
        <Button
          kind="quiet"
          icon="person-add-outline"
          title="Choose people"
          onPress={() => setChoosing(true)}
        />
      </View>
      {departments.length ? (
        <View style={{ gap: 4 }}>
          <Text variant="label">Teams</Text>
          <Chips
            options={departments.map((d) => ({ key: d.departmentId, label: d.name }))}
            selected={s.groupIds}
            onToggle={(id) =>
              edit({
                groupIds: s.groupIds.includes(id)
                  ? s.groupIds.filter((g) => g !== id)
                  : [...s.groupIds, id],
              })
            }
            label="Teams"
          />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={{ flex: 1 }}>
          <Text variant="label">Approve posts first</Text>
          <Text variant="meta" tone="muted">
            What they write waits until someone who runs this hub has read it.
          </Text>
        </View>
        <Switch
          value={s.approval}
          onValueChange={(approval) => edit({ approval })}
          trackColor={{ true: c.accent }}
          accessibilityLabel="Approve posts first"
        />
      </View>
      <Button
        title={state === 'saved' ? 'Saved' : 'Save'}
        busy={state === 'busy'}
        disabled={state === 'saved'}
        onPress={async () => {
          setState('busy');
          const ok = await tryTo(api.saveSettings(s), 'Couldn’t save that');
          setState(ok ? 'saved' : 'idle');
          if (ok) void onSaved();
        }}
      />
      {choosing ? (
        <Page title="Who publishes" onClose={() => setChoosing(false)}>
          <View style={{ flex: 1, paddingHorizontal: space.lg }}>
            <PeoplePicker
              people={people}
              selected={s.publisherIds}
              onChange={(publisherIds) => edit({ publisherIds })}
            />
          </View>
          <View style={{ padding: space.lg }}>
            <Button title="Done" onPress={() => setChoosing(false)} />
          </View>
        </Page>
      ) : null}
    </HubCard>
  );
}
