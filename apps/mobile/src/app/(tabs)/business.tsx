import { Ionicons } from '@expo/vector-icons';
import {
  CRM_FILTER_LABELS,
  CRM_LIST_FILTERS,
  businessModule,
  LIFECYCLE_LABELS,
  dealMoney,
  dealTotals,
  type CrmActivity,
  type CrmContactList,
  type CrmFollowUps,
  type CrmListFilter,
  type PipelineView,
} from '@sampledge/contracts';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import {
  Card,
  IconButton,
  Pill,
  PillRow,
  businessStyles as bs,
  shortWhen,
} from '../../components/BusinessBits';
import { ConnectivityBanner } from '../../components/Connectivity';
import { CrmReports } from '../../components/CrmReports';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useBusinessAct, useBusinessMe, useBusinessPath } from '../../state/useBusiness';
import { alpha, radius, space, type as typeScale } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { BackToConnect } from '../../ui/AppHeader';
import { withSection } from '../../ui/section';
import { EmptyIcon } from '../../components/AnimatedLogo';

/** The other Business sections, by name: one row that scrolls, however many there are. */
const SECTIONS = [
  { module: 'bookings', label: 'Bookings', path: '/business/bookings' },
  { module: 'orders', label: 'Orders', path: '/business/orders' },
  { module: 'catalog', label: 'Catalogue & Shop', path: '/business/catalog' },
  { module: 'broadcasts', label: 'Broadcasts', path: '/business/broadcasts' },
  { module: 'campaigns', label: 'Campaigns', path: '/business/campaigns' },
  { module: 'automation', label: 'Automation', path: '/business/automation' },
  { module: 'chatbot', label: 'Chatbot', path: '/business/chatbot' },
  { module: 'webchat', label: 'Website Chat', path: '/business/webchat' },
  { module: 'analytics', label: 'Analytics & Reports', path: '/business/reports' },
  { module: 'loyalty', label: 'Loyalty & Feedback', path: '/business/loyalty' },
  { module: 'integrations', label: 'Integrations', path: '/business/integrations' },
  { module: 'support', label: 'Tickets & Help', path: '/business/support-desk' },
  { module: 'profile', label: 'Business profile', path: '/business/profile' },
] as const;

type Tab = 'pipeline' | 'contacts' | 'follow_ups' | 'reports';

/**
 * Business → CRM on the phone (docs/business.md): the pipeline by stage, leads and contacts,
 * and follow-ups due. Live from every device; read-only copies stay on the phone offline.
 */
function BusinessHome() {
  const me = useBusinessMe();
  const crm = me.modules.includes('crm');
  const [tab, setTab] = useState<Tab>('pipeline');
  const [why, setWhy] = useState(false);
  const notGiven = me.more?.notGiven ?? [];
  const notOn = me.more?.notOn ?? [];
  const missing = notGiven.length + notOn.length;
  const links = SECTIONS.filter((x) => me.modules.includes(x.module));

  return (
    <Screen>
      <View style={bs.header}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexShrink: 1 }}>
          <BackToConnect />
          <Text variant="title" numberOfLines={1} style={{ flexShrink: 1 }}>
            {crm ? 'CRM' : 'Business'}
          </Text>
        </View>
        {crm ? (
          <IconButton
            icon="add"
            filled
            label={tab === 'pipeline' ? 'New deal' : 'New contact'}
            onPress={() =>
              router.push(tab === 'pipeline' ? '/business/deal/new' : '/business/contact/new')
            }
          />
        ) : null}
      </View>
      <ConnectivityBanner />
      {links.length || missing ? (
        <PillRow label="Business sections" links>
          {links.map((l) => (
            <Pill
              key={l.path}
              label={me.levels[l.module] === 'view' ? `${l.label} (look only)` : l.label}
              link
              on={false}
              onPress={() => router.push(l.path)}
            />
          ))}
          {missing ? (
            <Pressable
              onPress={() => setWhy(!why)}
              accessibilityRole="button"
              accessibilityState={{ expanded: why }}
              accessibilityLabel={`${missing} more Business sections, not in your menu`}
              style={{ justifyContent: 'center', paddingHorizontal: space.sm, minHeight: 36 }}
            >
              <Text variant="label" tone="accent">
                {why ? 'Hide' : `${missing} more`}
              </Text>
            </Pressable>
          ) : null}
        </PillRow>
      ) : null}
      {why && missing ? (
        <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>
          <Card title="Not in your menu">
            {notGiven.length ? (
              <Text variant="meta" tone="muted">
                {notGiven.map((k) => businessModule(k).label).join(', ')}.{' '}
                {me.canManage
                  ? 'Your workspace has them. Add them to yourself in Business access.'
                  : 'Your workspace has them. Ask your workspace owner to give them to you.'}
              </Text>
            ) : null}
            {notOn.length ? (
              <Text variant="meta" tone="muted" style={{ marginTop: space.sm }}>
                {notOn.map((k) => businessModule(k).label).join(', ')}. Not on for this workspace. A
                SampConnect Console Admin turns them on in the workspace’s Features & limits →
                Business.
              </Text>
            ) : null}
            {me.canManage && notGiven.length ? (
              <View style={{ marginTop: space.sm, alignSelf: 'flex-start' }}>
                <Pill
                  label="Open Business access"
                  link
                  on
                  onPress={() => router.push('/settings/business-access')}
                />
              </View>
            ) : null}
          </Card>
        </View>
      ) : null}
      {!me.loaded ? null : !crm ? (
        <View style={bs.empty}>
          <EmptyIcon icon="briefcase-outline" />
          <Text tone="muted" style={{ textAlign: 'center' }}>
            Your workspace owner hasn’t given you the CRM. Your other sections are above.
          </Text>
        </View>
      ) : (
        <>
          <PillRow label="CRM view">
            <Pill label="Pipeline" on={tab === 'pipeline'} onPress={() => setTab('pipeline')} />
            <Pill
              label="Leads & contacts"
              on={tab === 'contacts'}
              onPress={() => setTab('contacts')}
            />
            <Pill
              label="Follow-ups"
              on={tab === 'follow_ups'}
              onPress={() => setTab('follow_ups')}
            />
            <Pill label="Reports" on={tab === 'reports'} onPress={() => setTab('reports')} />
          </PillRow>
          {tab === 'pipeline' ? (
            <Pipeline />
          ) : tab === 'contacts' ? (
            <Contacts />
          ) : tab === 'reports' ? (
            <CrmReports />
          ) : (
            <FollowUps />
          )}
        </>
      )}
    </Screen>
  );
}

function Pipeline() {
  const { theme } = useTheme();
  const c = theme.colors;
  const [mine, setMine] = useState(false);
  const p = useBusinessPath<PipelineView>(`/v1/business/crm/pipeline${mine ? '?owner=me' : ''}`, [
    'pipeline',
    'deals',
  ]);
  const [stageId, setStageId] = useState<string | null>(null);
  const stages = p.data?.stages ?? [];
  const current = stages.find((s) => s.id === stageId) ?? stages[0];
  const deals = (p.data?.deals ?? []).filter((d) => d.stageId === current?.id);
  return (
    <ScrollView
      contentContainerStyle={[bs.body, { paddingTop: 0 }]}
      refreshControl={
        <RefreshControl refreshing={false} onRefresh={p.reload} tintColor={c.accent} />
      }
    >
      {p.data ? (
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Stat label="Open pipeline" value={dealTotals(p.data.openTotal)} />
          <Stat label="Won this month" value={dealTotals(p.data.wonThisMonth)} />
        </View>
      ) : null}
      <View style={{ alignSelf: 'flex-start' }}>
        <Pill label="Only my deals" on={mine} onPress={() => setMine(!mine)} />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ gap: space.sm, alignItems: 'center' }}
      >
        {stages.map((s) => (
          <Pill
            key={s.id}
            label={s.name}
            count={s.count}
            color={s.color}
            on={s.id === current?.id}
            onPress={() => setStageId(s.id)}
          />
        ))}
      </ScrollView>
      {p.error && !p.data ? (
        <Text tone="danger">{p.error}</Text>
      ) : p.loading ? (
        <Text tone="muted">Loading pipeline…</Text>
      ) : deals.length === 0 ? (
        <View style={bs.empty}>
          <EmptyIcon icon="albums-outline" size={32} />
          <Text tone="muted" style={{ textAlign: 'center' }}>
            No deals in {current?.name ?? 'this stage'}. Tap + to add one.
          </Text>
        </View>
      ) : (
        deals.map((d) => (
          <Pressable
            key={d.id}
            onPress={() => router.push(`/business/deal/${d.id}`)}
            accessibilityRole="button"
            accessibilityLabel={`${d.title}, ${dealMoney(d.value, d.currency)}`}
            style={{
              borderRadius: radius.lg,
              borderWidth: 1,
              borderColor: c.border,
              borderLeftWidth: 4,
              borderLeftColor: current?.color ?? c.accent,
              backgroundColor: c.surface,
              padding: space.md,
              gap: 4,
            }}
          >
            <Text variant="bodyStrong">{d.title}</Text>
            <Text variant="label" tone="accent">
              {dealMoney(d.value, d.currency)}
            </Text>
            <Text variant="meta" tone="muted">
              {[d.contactName ?? d.companyName, d.owner?.displayName].filter(Boolean).join(' · ') ||
                'No contact yet'}
            </Text>
            {d.nextFollowUpAt ? (
              <Text variant="meta" tone="subtle">
                Follow-up {shortWhen(d.nextFollowUpAt)}
              </Text>
            ) : null}
          </Pressable>
        ))
      )}
    </ScrollView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View
      style={{
        flex: 1,
        borderRadius: radius.lg,
        padding: space.md,
        backgroundColor: alpha('#0F766E', 0.1),
        borderWidth: 1,
        borderColor: alpha('#0F766E', 0.25),
      }}
    >
      <Text variant="meta" tone="muted">
        {label}
      </Text>
      <Text variant="heading" style={{ color: c.text }} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}

function Contacts() {
  const { theme } = useTheme();
  const c = theme.colors;
  const [filter, setFilter] = useState<CrmListFilter>('all');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const path = useMemo(() => {
    const s = new URLSearchParams({ filter, limit: '100' });
    if (query.trim()) s.set('q', query.trim());
    return `/v1/business/crm/contacts?${s.toString()}`;
  }, [filter, query]);
  const list = useBusinessPath<CrmContactList>(path, ['contacts', 'deals', 'activities']);
  return (
    <ScrollView
      contentContainerStyle={[bs.body, { paddingTop: 0 }]}
      refreshControl={
        <RefreshControl refreshing={false} onRefresh={list.reload} tintColor={c.accent} />
      }
      keyboardShouldPersistTaps="handled"
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.sm,
          paddingHorizontal: space.md,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: c.border,
          backgroundColor: c.surfaceRaised,
        }}
      >
        <Ionicons name="search" size={16} color={c.textSubtle} />
        <TextInput
          value={q}
          onChangeText={setQ}
          onSubmitEditing={() => setQuery(q)}
          onBlur={() => setQuery(q)}
          placeholder="Search name, email, phone or tag"
          placeholderTextColor={c.textSubtle}
          returnKeyType="search"
          accessibilityLabel="Search contacts"
          style={[typeScale.body, { flex: 1, color: c.text, paddingVertical: 8 }]}
        />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ gap: space.sm, alignItems: 'center' }}
      >
        {CRM_LIST_FILTERS.map((f) => (
          <Pill
            key={f}
            label={CRM_FILTER_LABELS[f]}
            count={list.data?.counts[f]}
            on={f === filter}
            onPress={() => setFilter(f)}
          />
        ))}
      </ScrollView>
      {list.data?.counts.all ? (
        <View style={{ alignSelf: 'flex-start' }}>
          <Pill
            label="Find duplicates"
            on={false}
            onPress={() => router.push('/business/duplicates')}
          />
        </View>
      ) : null}
      {list.error && !list.data ? (
        <Text tone="danger">{list.error}</Text>
      ) : list.loading ? (
        <Text tone="muted">Loading contacts…</Text>
      ) : !list.data?.items.length ? (
        <View style={bs.empty}>
          <EmptyIcon icon="people-outline" size={32} />
          <Text tone="muted" style={{ textAlign: 'center' }}>
            {query ? 'Nobody matches.' : 'No contacts here yet. Tap + to add a lead.'}
          </Text>
        </View>
      ) : (
        <Card>
          {list.data.items.map((x) => (
            <Pressable
              key={x.id}
              onPress={() => router.push(`/business/contact/${x.id}`)}
              accessibilityRole="button"
              accessibilityLabel={`${x.name}, ${LIFECYCLE_LABELS[x.lifecycle]}, score ${x.score.value}`}
              style={bs.rowItem}
            >
              <View
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 19,
                  backgroundColor: alpha('#0F766E', 0.15),
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons
                  name={x.kind === 'company' ? 'business-outline' : 'person-outline'}
                  size={18}
                  color="#0F766E"
                />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {x.name}
                </Text>
                <Text variant="meta" tone="muted" numberOfLines={1}>
                  {[LIFECYCLE_LABELS[x.lifecycle], x.companyName, x.owner?.displayName]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
              <Text variant="label" tone={x.score.value >= 60 ? 'accent' : 'subtle'}>
                {x.score.value}
              </Text>
            </Pressable>
          ))}
        </Card>
      )}
    </ScrollView>
  );
}

function FollowUps() {
  const { theme } = useTheme();
  const c = theme.colors;
  const act = useBusinessAct();
  const f = useBusinessPath<CrmFollowUps & { names: Record<string, string> }>(
    '/v1/business/crm/follow-ups',
    ['activities', 'contacts', 'deals'],
  );
  const done = (a: CrmActivity) =>
    act('PUT', `/v1/business/crm/activities/${a.id}/done`, { done: true })
      .then(f.reload)
      .catch((e: Error) => Alert.alert('Couldn’t update', e.message));
  const group = (title: string, items: CrmActivity[], danger?: boolean) =>
    items.length ? (
      <Card title={`${title} · ${items.length}`} key={title}>
        {items.map((a) => (
          <View key={a.id} style={bs.rowItem}>
            <Pressable
              onPress={() => void done(a)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: false }}
              accessibilityLabel={`Mark done: ${a.text}`}
              hitSlop={8}
            >
              <Ionicons name="ellipse-outline" size={22} color={danger ? c.danger : c.accent} />
            </Pressable>
            <Pressable
              style={{ flex: 1 }}
              onPress={() =>
                a.contactId
                  ? router.push(`/business/contact/${a.contactId}`)
                  : a.dealId
                    ? router.push(`/business/deal/${a.dealId}`)
                    : undefined
              }
            >
              <Text variant="body" numberOfLines={2}>
                {a.text}
              </Text>
              <Text variant="meta" tone={danger ? 'danger' : 'muted'}>
                {[
                  a.dueAt ? shortWhen(a.dueAt) : null,
                  f.data?.names[a.dealId ?? ''] ?? f.data?.names[a.contactId ?? ''],
                  a.assignee?.displayName,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </Pressable>
          </View>
        ))}
      </Card>
    ) : null;
  const total = f.data ? f.data.overdue.length + f.data.today.length + f.data.upcoming.length : 0;
  return (
    <ScrollView
      contentContainerStyle={[bs.body, { paddingTop: 0 }]}
      refreshControl={
        <RefreshControl refreshing={false} onRefresh={f.reload} tintColor={c.accent} />
      }
    >
      {f.error && !f.data ? (
        <Text tone="danger">{f.error}</Text>
      ) : f.loading ? (
        <Text tone="muted">Loading follow-ups…</Text>
      ) : !total ? (
        <View style={bs.empty}>
          <EmptyIcon icon="checkmark-done-outline" size={32} />
          <Text tone="muted" style={{ textAlign: 'center' }}>
            No follow-ups due. Add one from a contact or a deal.
          </Text>
        </View>
      ) : (
        <>
          {group('Overdue', f.data!.overdue, true)}
          {group('Today', f.data!.today)}
          {group('Upcoming', f.data!.upcoming)}
        </>
      )}
    </ScrollView>
  );
}

export default withSection('projects', BusinessHome);
