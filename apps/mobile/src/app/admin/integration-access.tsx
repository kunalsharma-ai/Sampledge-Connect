import { Ionicons } from '@expo/vector-icons';
import { SampAppLogo } from '../../components/SampAppLogo';
import {
  sampAppKey,
  HUB_STATUS_LABELS,
  INTEGRATION_ACCESS_MODES,
  type CalendarApiKeyIssued,
  type HubStatus,
  type IntegrationAccessMode,
  type IntegrationActivity,
  type IntegrationHub,
  type IntegrationHubCard,
  type SaveIntegrationAccessRequest,
} from '@sampledge/contracts';
import * as Clipboard from 'expo-clipboard';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { PersonAvatar } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { Glass } from '../../components/Glass';
import { OwnerOnly } from '../../components/OwnerOnly';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useWorkspace } from '../../state/AppProvider';
import type { DirectoryUser } from '../../sync/transport';
import { alpha, radius, space, type as typeScale } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';
import { LogoLoader } from '../../components/AnimatedLogo';

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

const MODE_TEXT: Record<IntegrationAccessMode, { label: string; hint: string }> = {
  everyone: { label: 'Everyone', hint: 'Every member (not guests).' },
  selected: { label: 'Chosen people and groups', hint: 'Only the people and groups you pick.' },
  admins: { label: 'Admins only', hint: 'The owner, Super Admins and admins.' },
};

export function useStatusColor(status: HubStatus): string {
  const c = useTheme().theme.colors;
  return status === 'connected'
    ? c.success
    : status === 'failed'
      ? c.danger
      : status === 'pending'
        ? c.warning
        : status === 'locked'
          ? c.textSubtle
          : c.accent;
}

export function HubStatusPill({ status }: { status: HubStatus }) {
  const color = useStatusColor(status);
  return (
    <View style={[styles.pill, { backgroundColor: alpha(color, 0.14) }]}>
      <Text variant="meta" style={{ color }}>
        {HUB_STATUS_LABELS[status]}
      </Text>
    </View>
  );
}

/**
 * One integration on the phone: its status, who may use it (everyone, chosen people or groups,
 * admins only), which features, SampForce workspace key, and its activity log. Saving applies on
 * every device at once; people who lose access lose their personal SampForce keys too.
 */
function IntegrationAccessScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [hub, setHub] = useState<IntegrationHub | null>(null);
  const [members, setMembers] = useState<DirectoryUser[]>([]);
  const [activity, setActivity] = useState<IntegrationActivity[]>([]);
  const [draft, setDraft] = useState<SaveIntegrationAccessRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [q, setQ] = useState('');
  const [issued, setIssued] = useState<CalendarApiKeyIssued | null>(null);

  const card: IntegrationHubCard | undefined = hub?.cards.find((x) => x.entry.id === id);
  const load = useCallback(() => {
    engine
      .adminLoad<IntegrationHub>('/v1/admin/integration-hub')
      .then((h) => h && setHub(h))
      .catch((e: unknown) => setError(msg(e)));
    engine
      .adminLoad<IntegrationActivity[]>(
        `/v1/admin/integration-hub/${encodeURIComponent(id)}/activity`,
      )
      .then((a) => a && setActivity(a))
      .catch(() => undefined);
    engine
      .listMembers()
      .then(setMembers)
      .catch(() => undefined);
  }, [engine, id]);
  useEffect(load, [load]);
  useEffect(
    () =>
      engine.events.on('tenant', (e) =>
        (e.area === 'access' || e.area === 'integrations') && !draft ? load() : undefined,
      ),
    [engine, load, draft],
  );

  const rule = card?.access;
  const d: SaveIntegrationAccessRequest | null =
    draft ??
    (rule
      ? {
          enabled: rule.enabled,
          mode: rule.mode,
          userIds: rule.userIds,
          groupIds: rule.groupIds,
          excludedUserIds: rule.excludedUserIds ?? [],
          disabledFeatures: rule.disabledFeatures,
        }
      : null);
  const people = useMemo(() => {
    const t = q.trim().toLowerCase();
    return members.filter(
      (m) =>
        m.status === 'active' &&
        m.role !== 'guest' &&
        (!t || m.displayName.toLowerCase().includes(t) || m.email.toLowerCase().includes(t)),
    );
  }, [members, q]);

  if (!card || !d)
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: 'Integration' }} />
        {error ? (
          <Text tone="danger" style={{ padding: space.lg }}>
            {error}
          </Text>
        ) : (
          <LogoLoader color={c.accent} style={{ marginTop: space.xl }} />
        )}
      </Screen>
    );

  const set = (p: Partial<SaveIntegrationAccessRequest>) => setDraft({ ...d, ...p });
  const toggle = (list: string[] | undefined, v: string) =>
    (list ?? []).includes(v) ? (list ?? []).filter((x) => x !== v) : [...(list ?? []), v];
  const save = async () => {
    setSaving(true);
    try {
      const h = await engine.adminAct<IntegrationHub>(
        'PUT',
        `/v1/admin/integration-hub/${encodeURIComponent(id)}/access`,
        d,
      );
      setHub(h);
      setDraft(null);
      Alert.alert('Saved', 'Access changed on every device.');
    } catch (e) {
      Alert.alert('Couldn’t save', msg(e));
    } finally {
      setSaving(false);
    }
  };
  const createKey = async () => {
    try {
      setIssued(
        await engine.adminAct<CalendarApiKeyIssued>('POST', '/v1/admin/calendar/keys', {
          name: 'SampForce (phone)',
        }),
      );
    } catch (e) {
      Alert.alert('Couldn’t create the key', msg(e));
    }
  };

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: card.entry.name }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 140 }}
        keyboardShouldPersistTaps="handled"
      >
        <Glass style={{ padding: space.lg, gap: space.sm, borderRadius: radius.xl }}>
          <View style={styles.row}>
            {sampAppKey(card.entry.name) ? (
              <SampAppLogo app={card.entry.name} size={44} tile decorative />
            ) : (
              <View style={[styles.tile, { backgroundColor: card.entry.brand.color }]}>
                <Text variant="heading" style={{ color: '#fff' }}>
                  {card.entry.brand.mark}
                </Text>
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text variant="heading">{card.entry.name}</Text>
              <Text variant="meta" tone="muted">
                {card.entry.tagline}
              </Text>
            </View>
            <HubStatusPill status={card.status} />
          </View>
          <Text variant="meta" tone="muted">
            {card.statusText}
          </Text>
          {card.entry.whatItDoes.map((w) => (
            <View key={w} style={styles.row}>
              <Ionicons name="checkmark-circle" size={16} color={c.success} />
              <Text variant="meta" style={{ flex: 1 }}>
                {w}
              </Text>
            </View>
          ))}
        </Glass>

        {card.entry.id === 'sampforce.calendar' ? (
          <Glass style={{ padding: space.lg, gap: space.sm, borderRadius: radius.xl }}>
            <SampAppLogo app="sampforce" variant="logo" size={44} delay={120} />
            <Text variant="heading">Connect SampForce</Text>
            <Text variant="meta" tone="muted">
              1. Create a key here. 2. Paste the address and key into SampForce. 3. Paste
              SampForce’s webhook address and secret in the SampForce settings below the hub (or on
              the web, which guides each step).
            </Text>
            {issued ? (
              <View style={{ gap: space.sm }}>
                <CopyLine label="SampConnect address" value={issued.apiBaseUrl} />
                <CopyLine label="Key (shown only now)" value={issued.key} />
                {issued.check ? (
                  <Text variant="meta" style={{ color: issued.check.ok ? c.success : c.warning }}>
                    {issued.check.message}
                  </Text>
                ) : null}
              </View>
            ) : (
              <Button
                title="Create a SampForce key"
                icon="key-outline"
                onPress={() => void createKey()}
              />
            )}
          </Glass>
        ) : null}

        {card.entry.assignable ? (
          <Glass style={{ padding: space.lg, gap: space.md, borderRadius: radius.xl }}>
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text variant="heading">Who can use it</Text>
                <Text variant="meta" tone="muted">
                  {card.assignedCount === null
                    ? 'Everyone in the workspace'
                    : `${card.assignedCount} ${card.assignedCount === 1 ? 'person' : 'people'}`}
                  {card.personalConnections
                    ? ` · ${card.personalConnections} connected their own account`
                    : ''}
                </Text>
              </View>
              <Switch
                value={d.enabled}
                onValueChange={(v) => set({ enabled: v })}
                accessibilityLabel={`${card.entry.name} on`}
              />
            </View>
            {INTEGRATION_ACCESS_MODES.map((m) => {
              const selected = d.mode === m;
              return (
                <Pressable
                  key={m}
                  onPress={() => set({ mode: m })}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  style={[
                    styles.option,
                    {
                      borderColor: selected ? c.accent : c.border,
                      backgroundColor: selected ? alpha(c.accent, 0.08) : 'transparent',
                    },
                  ]}
                >
                  <Ionicons
                    name={selected ? 'radio-button-on' : 'radio-button-off'}
                    size={20}
                    color={selected ? c.accent : c.textSubtle}
                  />
                  <View style={{ flex: 1 }}>
                    <Text variant="label">{MODE_TEXT[m].label}</Text>
                    <Text variant="meta" tone="muted">
                      {MODE_TEXT[m].hint}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
            {d.mode === 'selected' ? (
              <View style={{ gap: space.sm }}>
                {hub?.groups.length ? (
                  <>
                    <Text variant="label" tone="muted">
                      Groups
                    </Text>
                    {hub.groups.map((g) => (
                      <View key={g.id} style={styles.row}>
                        <View style={[styles.dot, { backgroundColor: g.color }]} />
                        <Text style={{ flex: 1 }}>
                          {g.name}{' '}
                          <Text variant="meta" tone="muted">
                            · {g.memberIds.length}
                          </Text>
                        </Text>
                        <Switch
                          value={(d.groupIds ?? []).includes(g.id)}
                          onValueChange={() => set({ groupIds: toggle(d.groupIds, g.id) })}
                          accessibilityLabel={`Group ${g.name}`}
                        />
                      </View>
                    ))}
                  </>
                ) : null}
                <Text variant="label" tone="muted">
                  People
                </Text>
                <TextInput
                  value={q}
                  onChangeText={setQ}
                  placeholder="Search people"
                  placeholderTextColor={c.textSubtle}
                  autoCapitalize="none"
                  accessibilityLabel="Search people"
                  style={[
                    typeScale.body,
                    styles.input,
                    { color: c.text, backgroundColor: c.surfaceSunken, borderColor: c.border },
                  ]}
                />
                {people.slice(0, 50).map((m) => (
                  <View key={m.userId} style={styles.row}>
                    <PersonAvatar userId={m.userId} name={m.displayName} size={30} />
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1}>{m.displayName}</Text>
                      <Text variant="meta" tone="muted" numberOfLines={1}>
                        {m.email}
                      </Text>
                    </View>
                    <Switch
                      value={(d.userIds ?? []).includes(m.userId)}
                      disabled={(d.excludedUserIds ?? []).includes(m.userId)}
                      onValueChange={() => set({ userIds: toggle(d.userIds, m.userId) })}
                      accessibilityLabel={`Give ${m.displayName} access`}
                    />
                  </View>
                ))}
              </View>
            ) : null}
            <View style={{ gap: space.sm }}>
              <Text variant="label" tone="muted">
                Blocked people
              </Text>
              <Text variant="meta" tone="muted">
                Blocked people never get {card.entry.name}, even when a group or everyone would let
                them in.
              </Text>
              {people
                .filter((m) => m.role !== 'owner')
                .slice(0, 50)
                .map((m) => (
                  <View key={`b-${m.userId}`} style={styles.row}>
                    <PersonAvatar userId={m.userId} name={m.displayName} size={30} />
                    <Text style={{ flex: 1 }} numberOfLines={1}>
                      {m.displayName}
                    </Text>
                    <Switch
                      value={(d.excludedUserIds ?? []).includes(m.userId)}
                      onValueChange={() => {
                        const on = !(d.excludedUserIds ?? []).includes(m.userId);
                        set({
                          excludedUserIds: toggle(d.excludedUserIds, m.userId),
                          userIds: on ? (d.userIds ?? []).filter((x) => x !== m.userId) : d.userIds,
                        });
                      }}
                      accessibilityLabel={`Block ${m.displayName}`}
                    />
                  </View>
                ))}
            </View>
            {card.entry.features.length ? (
              <View style={{ gap: space.sm }}>
                <Text variant="label" tone="muted">
                  Features
                </Text>
                {card.entry.features.map((f) => (
                  <View key={f.key} style={styles.row}>
                    <View style={{ flex: 1 }}>
                      <Text>{f.label}</Text>
                      <Text variant="meta" tone="muted">
                        {f.description}
                      </Text>
                    </View>
                    <Switch
                      value={!(d.disabledFeatures ?? []).includes(f.key)}
                      onValueChange={() =>
                        set({ disabledFeatures: toggle(d.disabledFeatures, f.key) })
                      }
                      accessibilityLabel={f.label}
                    />
                  </View>
                ))}
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              {draft ? (
                <Button
                  title="Undo"
                  kind="quiet"
                  onPress={() => setDraft(null)}
                  style={{ flex: 1 }}
                />
              ) : null}
              <Button
                title="Save access"
                busy={saving}
                disabled={!draft}
                onPress={() => void save()}
                style={{ flex: 1 }}
              />
            </View>
          </Glass>
        ) : (
          <Text variant="meta" tone="muted">
            {card.entry.name} is server plumbing: it works for everyone once connected.
          </Text>
        )}

        <View style={{ gap: space.sm }}>
          <Text variant="overline" tone="subtle" style={{ marginLeft: space.xs }}>
            Activity
          </Text>
          <Glass style={{ padding: space.md, gap: space.sm, borderRadius: radius.lg }}>
            {activity.length ? (
              activity.slice(0, 30).map((a) => (
                <View key={a.id}>
                  <Text variant="label">{a.label}</Text>
                  <Text variant="meta" tone="muted">
                    {[a.actorName, new Date(a.at).toLocaleString(), a.detail]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
              ))
            ) : (
              <Text variant="meta" tone="muted">
                Nothing yet.
              </Text>
            )}
          </Glass>
        </View>
      </ScrollView>
    </Screen>
  );
}

export function CopyLine({ label, value }: { label: string; value: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [copied, setCopied] = useState(false);
  return (
    <View style={{ gap: 4 }}>
      <Text variant="meta" tone="subtle">
        {label}
      </Text>
      <Pressable
        onPress={() => {
          void Clipboard.setStringAsync(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
        accessibilityRole="button"
        accessibilityLabel={`Copy ${label}`}
        style={[styles.copy, { backgroundColor: c.surfaceSunken, borderColor: c.border }]}
      >
        <Text variant="meta" numberOfLines={1} style={{ flex: 1, fontFamily: 'monospace' }}>
          {value}
        </Text>
        <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={16} color={c.accent} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  tile: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderWidth: 1.5,
    borderRadius: radius.lg,
    padding: space.md,
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  input: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, height: 42 },
  copy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 10,
  },
});

function IntegrationAccess() {
  return (
    <OwnerOnly needs={['integrations.manage', 'connectors.manage']}>
      <IntegrationAccessScreen />
    </OwnerOnly>
  );
}

export default withSection('admin', IntegrationAccess);
