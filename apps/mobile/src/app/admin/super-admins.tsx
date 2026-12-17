import { Ionicons } from '@expo/vector-icons';
import {
  ADMIN_ACCESS_PRESETS,
  ADMIN_PERMISSION_GROUPS,
  DELEGABLE_PERMISSIONS,
  limitText,
  type AdminAccessLevel,
  type SuperAdminRow,
  type SuperAdminsOverview,
  type TenantPermission,
} from '@sampledge/contracts';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { PersonAvatar } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { Glass } from '../../components/Glass';
import { OwnerOnly } from '../../components/OwnerOnly';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useApp, useWorkspace } from '../../state/AppProvider';
import type { DirectoryUser } from '../../sync/transport';
import { alpha, radius, space, type as typeScale } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Super admins: the owner (primary super admin) and the members they gave full or custom admin
 * access, within the limit SampConnect set for this workspace. Same rules as the web; the server
 * refuses anything beyond your own powers (docs/workspace-admins.md).
 */
function SuperAdminsScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const { engineState } = useApp();
  const { promote } = useLocalSearchParams<{ promote?: string }>();
  const [data, setData] = useState<SuperAdminsOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [members, setMembers] = useState<DirectoryUser[]>([]);
  const [editing, setEditing] = useState<{
    userId: string;
    name: string;
    row?: SuperAdminRow;
  } | null>(null);
  const [picking, setPicking] = useState(false);

  const load = useCallback(() => {
    engine
      .adminLoad<SuperAdminsOverview>('/v1/admin/super-admins')
      .then((d) => {
        if (d) setData(d);
        setError(null);
      })
      .catch((e: unknown) => setError(msg(e)));
    engine
      .listMembers()
      .then(setMembers)
      .catch(() => undefined);
  }, [engine]);
  useEffect(load, [load, engineState?.lastSyncAt]);
  useEffect(
    () => engine.events.on('tenant', (e) => (e.area === 'access' ? load() : undefined)),
    [engine, load],
  );
  useEffect(() => {
    if (!promote || !members.length) return;
    const m = members.find((x) => x.userId === promote);
    if (m) setEditing({ userId: m.userId, name: m.displayName });
  }, [promote, members]);

  const act = async (fn: () => Promise<SuperAdminsOverview>, done: string) => {
    try {
      setData(await fn());
      Alert.alert(done);
    } catch (e) {
      Alert.alert('That didn’t work', msg(e));
    }
  };
  const confirm = (title: string, body: string, go: () => void) => {
    if (Platform.OS === 'web') return go();
    Alert.alert(title, body, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Continue', style: 'destructive', onPress: go },
    ]);
  };

  if (!data)
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: 'Super admins' }} />
        {error ? (
          <Text tone="danger" style={{ padding: space.lg }}>
            {error}
          </Text>
        ) : (
          <ActivityIndicator color={c.accent} style={{ marginTop: space.xl }} />
        )}
      </Screen>
    );

  const used = data.usage.superAdmins;
  const max = data.limits.maxSuperAdmins;
  const candidates = members.filter(
    (m) =>
      m.status === 'active' &&
      m.role !== 'owner' &&
      m.role !== 'guest' &&
      !data.admins.some((a) => a.userId === m.userId),
  );

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Super admins' }} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 120 }}>
        <Glass style={{ padding: space.lg, gap: space.sm, borderRadius: radius.xl }}>
          <Text variant="heading">Share the work of running your workspace</Text>
          <Text variant="meta" tone="muted">
            Give trusted members full access, or only the parts they need. Nobody can give more
            power than they have.
          </Text>
          <View style={{ gap: 6, marginTop: space.xs }} testID="super-admin-meter">
            <View style={styles.between}>
              <Text variant="label">Super admins</Text>
              <Text variant="label" tone="muted">
                {limitText(used, max)}
              </Text>
            </View>
            {max ? (
              <View style={[styles.track, { backgroundColor: c.surfaceSunken }]}>
                <View
                  style={{
                    width: `${Math.min(100, (used / max) * 100)}%`,
                    height: '100%',
                    borderRadius: 4,
                    backgroundColor: used >= max ? c.warning : c.accent,
                  }}
                />
              </View>
            ) : null}
          </View>
          {data.blockedReason ? (
            <View style={[styles.note, { backgroundColor: alpha(c.warning, 0.12) }]}>
              <Text variant="meta" style={{ color: c.warning }}>
                {data.blockedReason}
              </Text>
            </View>
          ) : null}
          {data.myPermissions.includes('admins.delegate') ? (
            <Button
              title="Add a super admin"
              icon="person-add-outline"
              disabled={!data.canPromote}
              onPress={() => setPicking(true)}
            />
          ) : null}
        </Glass>

        <View style={{ gap: space.sm }}>
          {data.admins.map((a) => (
            <Glass
              key={a.userId}
              style={{ padding: space.md, gap: space.sm, borderRadius: radius.lg }}
            >
              <View style={styles.row}>
                <PersonAvatar userId={a.userId} name={a.displayName} size={40} />
                <View style={{ flex: 1 }}>
                  <Text variant="heading" numberOfLines={1}>
                    {a.displayName}
                  </Text>
                  <Text variant="meta" tone="muted" numberOfLines={1}>
                    {a.primary
                      ? 'Primary super admin · everything'
                      : a.level === 'full'
                        ? 'Full access'
                        : `Custom: ${groupNames(a.permissions)}`}
                  </Text>
                </View>
                <View
                  style={[
                    styles.pill,
                    { backgroundColor: alpha(a.primary ? c.accent : c.success, 0.14) },
                  ]}
                >
                  <Text variant="meta" style={{ color: a.primary ? c.accent : c.success }}>
                    {a.primary ? 'Primary' : 'Super admin'}
                  </Text>
                </View>
              </View>
              {a.editable && !a.primary ? (
                <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
                  <Button
                    title="Change access"
                    kind="quiet"
                    icon="options-outline"
                    onPress={() => setEditing({ userId: a.userId, name: a.displayName, row: a })}
                  />
                  {data.isPrimary && a.level === 'full' ? (
                    <Button
                      title="Make primary"
                      kind="quiet"
                      icon="star-outline"
                      onPress={() =>
                        confirm(
                          `Make ${a.displayName} the primary super admin?`,
                          'They become the workspace owner. You stay a super admin with full access.',
                          () =>
                            void act(
                              () =>
                                engine.adminAct<SuperAdminsOverview>(
                                  'POST',
                                  `/v1/admin/super-admins/${encodeURIComponent(a.userId)}/primary`,
                                ),
                              `${a.displayName} is now the primary super admin`,
                            ),
                        )
                      }
                    />
                  ) : null}
                  <Button
                    title="Remove"
                    kind="danger"
                    icon="remove-circle-outline"
                    onPress={() =>
                      confirm(
                        `Remove ${a.displayName} as super admin?`,
                        'They lose admin access on every device straight away and become a member.',
                        () =>
                          void act(
                            () =>
                              engine.adminAct<SuperAdminsOverview>(
                                'DELETE',
                                `/v1/admin/super-admins/${encodeURIComponent(a.userId)}`,
                              ),
                            `${a.displayName} is a member again`,
                          ),
                      )
                    }
                  />
                </View>
              ) : null}
            </Glass>
          ))}
        </View>
      </ScrollView>

      <PickMember
        open={picking}
        people={candidates}
        onClose={() => setPicking(false)}
        onPick={(m) => {
          setPicking(false);
          setEditing({ userId: m.userId, name: m.displayName });
        }}
      />
      {editing ? (
        <AccessSheet
          name={editing.name}
          row={editing.row}
          mine={data.myPermissions}
          canFull={
            data.limits.allowFullDelegation !== false &&
            (data.isPrimary || data.myPermissions.length >= DELEGABLE_PERMISSIONS.length)
          }
          onClose={() => setEditing(null)}
          onSave={(level, permissions) =>
            act(
              () =>
                engine.adminAct<SuperAdminsOverview>(
                  'PUT',
                  `/v1/admin/super-admins/${encodeURIComponent(editing.userId)}`,
                  { level, permissions },
                ),
              editing.row
                ? `${editing.name}’s access changed`
                : `${editing.name} is now a super admin`,
            ).then(() => setEditing(null))
          }
        />
      ) : null}
    </Screen>
  );
}

function groupNames(perms: TenantPermission[]): string {
  const names = ADMIN_PERMISSION_GROUPS.filter((g) =>
    g.permissions.some((p) => perms.includes(p)),
  ).map((g) => g.label.split(' ')[0]);
  return names.join(', ') || 'nothing yet';
}

function PickMember({
  open,
  people,
  onClose,
  onPick,
}: {
  open: boolean;
  people: DirectoryUser[];
  onClose: () => void;
  onPick: (m: DirectoryUser) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return people.filter(
      (p) => !t || p.displayName.toLowerCase().includes(t) || p.email.toLowerCase().includes(t),
    );
  }, [people, q]);
  if (!open) return null;
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: alpha('#000000', 0.45) }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}>
          <Text variant="heading">Choose a member</Text>
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search by name or email"
            placeholderTextColor={c.textSubtle}
            autoCapitalize="none"
            accessibilityLabel="Search members"
            style={[
              typeScale.body,
              styles.input,
              { color: c.text, backgroundColor: c.surfaceSunken, borderColor: c.border },
            ]}
          />
          <ScrollView style={{ maxHeight: 360 }}>
            {list.length ? (
              list.map((m) => (
                <Pressable
                  key={m.userId}
                  onPress={() => onPick(m)}
                  accessibilityRole="button"
                  style={[styles.row, { paddingVertical: space.sm }]}
                >
                  <PersonAvatar userId={m.userId} name={m.displayName} size={32} />
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1}>{m.displayName}</Text>
                    <Text variant="meta" tone="muted" numberOfLines={1}>
                      {m.email}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
                </Pressable>
              ))
            ) : (
              <Text tone="muted">Nobody else can be promoted right now.</Text>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** Full or custom access; custom toggles are limited to powers you have yourself. */
function AccessSheet({
  name,
  row,
  mine,
  canFull,
  onClose,
  onSave,
}: {
  name: string;
  row?: SuperAdminRow;
  mine: TenantPermission[];
  canFull: boolean;
  onClose: () => void;
  onSave: (level: AdminAccessLevel, permissions: TenantPermission[]) => Promise<void>;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [level, setLevel] = useState<AdminAccessLevel>(row?.level ?? (canFull ? 'full' : 'custom'));
  const [perms, setPerms] = useState<TenantPermission[]>(
    row?.level === 'custom' ? row.permissions : [],
  );
  const [busy, setBusy] = useState(false);
  const toggleGroup = (ps: TenantPermission[], on: boolean) =>
    setPerms((cur) =>
      on
        ? [...new Set([...cur, ...ps.filter((p) => mine.includes(p))])]
        : cur.filter((p) => !ps.includes(p)),
    );
  const ok = level === 'full' ? canFull : perms.length > 0;
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: alpha('#000000', 0.45) }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View
          style={[styles.sheet, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
          testID="admin-access-sheet"
        >
          <Text variant="heading">
            {row ? `Change ${name}’s access` : `Make ${name} a super admin`}
          </Text>
          <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ gap: space.sm }}>
            {(['full', 'custom'] as const).map((l) => {
              const disabled = l === 'full' && !canFull;
              const selected = level === l;
              return (
                <Pressable
                  key={l}
                  disabled={disabled}
                  onPress={() => setLevel(l)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected, disabled }}
                  style={[
                    styles.option,
                    {
                      borderColor: selected ? c.accent : c.border,
                      backgroundColor: selected ? alpha(c.accent, 0.08) : 'transparent',
                      opacity: disabled ? 0.5 : 1,
                    },
                  ]}
                >
                  <Ionicons
                    name={selected ? 'radio-button-on' : 'radio-button-off'}
                    size={20}
                    color={selected ? c.accent : c.textSubtle}
                  />
                  <View style={{ flex: 1 }}>
                    <Text variant="label">{l === 'full' ? 'Full access' : 'Custom access'}</Text>
                    <Text variant="meta" tone="muted">
                      {l === 'full'
                        ? 'Everything you can manage, now and later.'
                        : 'Only the areas you switch on below.'}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
            {level === 'custom' ? (
              <>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {ADMIN_ACCESS_PRESETS.map((p) => (
                    <Pressable
                      key={p.id}
                      onPress={() => setPerms(p.permissions.filter((x) => mine.includes(x)))}
                      style={[styles.chip, { borderColor: c.border }]}
                      accessibilityRole="button"
                    >
                      <Text variant="meta" tone="accent">
                        {p.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {ADMIN_PERMISSION_GROUPS.map((g) => {
                  const mineHere = g.permissions.filter((p) => mine.includes(p));
                  const on = mineHere.length > 0 && mineHere.every((p) => perms.includes(p));
                  return (
                    <View key={g.id} style={[styles.row, { paddingVertical: 6 }]}>
                      <View style={{ flex: 1 }}>
                        <Text variant="label">{g.label}</Text>
                        <Text variant="meta" tone="muted">
                          {mineHere.length ? g.description : 'You don’t have this power yourself.'}
                        </Text>
                      </View>
                      <Switch
                        value={on}
                        disabled={!mineHere.length}
                        onValueChange={(v) => toggleGroup(g.permissions, v)}
                        accessibilityLabel={g.label}
                      />
                    </View>
                  );
                })}
              </>
            ) : null}
          </ScrollView>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button title="Cancel" kind="quiet" onPress={onClose} style={{ flex: 1 }} />
            <Button
              title={row ? 'Save' : 'Make super admin'}
              busy={busy}
              disabled={!ok}
              style={{ flex: 1 }}
              onPress={() => {
                setBusy(true);
                void onSave(level, level === 'full' ? [] : perms).finally(() => setBusy(false));
              }}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  between: { flexDirection: 'row', justifyContent: 'space-between' },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  note: { padding: space.md, borderRadius: radius.md },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.lg,
    paddingBottom: space.xl,
    gap: space.md,
  },
  input: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, height: 44 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderWidth: 1.5,
    borderRadius: radius.lg,
    padding: space.md,
  },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
});

function SuperAdmins() {
  return (
    <OwnerOnly needs={['admins.delegate', 'members.manage']}>
      <SuperAdminsScreen />
    </OwnerOnly>
  );
}

export default withSection('admin', SuperAdmins);
