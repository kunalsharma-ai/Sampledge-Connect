import { Ionicons } from '@expo/vector-icons';
import {
  SOCIAL_HISTORY,
  type CompanySocialSettings,
  type HubHome,
  type SocialListTab,
  type SocialOverview,
} from '@sampledge/contracts';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Switch, View } from 'react-native';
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
import { Page } from '../publishing/SocialBits';
import { OnePost, SocialCalendar } from '../publishing/SocialCalendar';
import { SocialLibraryList } from '../publishing/SocialLibrary';
import { Accounts, Analytics, Posts } from '../publishing/SocialTabs';
import { PlatformMark } from '../SocialMark';
import { Text } from '../Text';
import { HubCard, PillTabs, openPost, tryTo } from './HubBits';
import { LogoLoader } from '../AnimatedLogo';

type Tab = 'posts' | 'calendar' | 'library' | 'accounts' | 'analytics' | 'people';

/**
 * Community Hub → Social media (docs/company-social.md): the Publishing screens, working with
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
      <LogoLoader color={c.accent} style={{ marginTop: space.xxl }} />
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
          { key: 'library', label: 'Library', icon: 'albums-outline' },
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
          <SocialCalendar onOpen={setOpen} />
        ) : tab === 'library' ? (
          <SocialLibraryList
            onUse={(i) =>
              router.push({ pathname: '/channels/social-write', params: { item: i.id } })
            }
          />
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
          onOpenHubPost={(id) => openPost(id)}
          onClose={() => {
            setOpen(null);
            if (params.post) router.setParams({ post: undefined });
          }}
        />
      ) : null}
    </ScrollView>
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
