import { Ionicons } from '@expo/vector-icons';
import {
  ACCOUNT_STATE_INFO,
  DIRECTORY_SORTS,
  DIRECTORY_SORT_LABELS,
  DIRECTORY_VIEWS,
  DIRECTORY_VIEW_LABELS,
  ORG_ROLE_INFO,
  directoryRows,
  inDirectoryView,
  type AccountAction,
  type DirectorySort,
  type DirectoryView,
  type ManagedAccount,
  type ManagedAccounts,
  type MemberGroup,
  type OrgRole,
} from '@sampledge/contracts';
import { router, Stack, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { withVoiceShortcut } from '../../components/voice/VoiceShortcut';
import { PersonAvatar } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { Chips } from '../../components/Chips';
import { Glass } from '../../components/Glass';
import { OwnerOnly } from '../../components/OwnerOnly';
import { RoleFields, cleanRole, roleIncomplete, type RoleDraft } from '../../components/RoleFields';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { OpenInvitations } from '../../components/Invitations';
import { capacityText } from '../../lib/admin';
import { useApp, useWorkspace } from '../../state/AppProvider';
import { useTenantRole } from '../../state/hooks';
import { alpha, radius, space, type as typeScale } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';
import { LogoLoader } from '../../components/AnimatedLogo';

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const person = (id: string) => `/v1/admin/people/${encodeURIComponent(id)}`;

/**
 * Administration → Users: the same user directory as the web (docs/hierarchy.md). Everyone in the
 * organization with their role and state; what you can change follows your own role, and the
 * server checks it again.
 */
function UsersScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine, selfId } = useWorkspace();
  const [data, setData] = useState<ManagedAccounts | null>(null);
  const [groups, setGroups] = useState<MemberGroup[]>([]);
  const [q, setQ] = useState('');
  const [view, setView] = useState<DirectoryView>('all');
  const [sort, setSort] = useState<DirectorySort>('name');
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const isPrimary = useTenantRole() === 'owner';

  const load = useCallback(() => {
    engine
      .adminLoad<ManagedAccounts>('/v1/admin/people')
      .then((d) => {
        if (!d) return;
        setData(d);
        setError(null);
        if (d.can.assignRoles)
          engine
            .adminLoad<MemberGroup[]>('/v1/admin/groups')
            .then((g) => g && setGroups(g))
            .catch(() => undefined);
      })
      .catch((e: unknown) => setError(msg(e)));
  }, [engine]);
  // Reload when you come back to the list, after each sync, and when anyone changes a role.
  useFocusEffect(load);
  const lastSyncAt = useApp().engineState?.lastSyncAt;
  useEffect(load, [load, lastSyncAt]);
  useEffect(
    () => engine.events.on('tenant', (e) => (e.area === 'access' ? load() : undefined)),
    [engine, load],
  );

  const rows = useMemo(
    () => (data ? directoryRows(data.accounts, view, q, sort) : []),
    [data, view, q, sort],
  );
  const open = data?.accounts.find((a) => a.userId === openId) ?? null;
  const full = data?.capacity.available === 0;

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen
        options={{
          title: 'Users',
          headerRight: withVoiceShortcut(
            data?.can.add
              ? () => (
                  <Pressable
                    onPress={() => router.push('/admin/add-member')}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Add user"
                    style={{ paddingHorizontal: space.sm }}
                  >
                    <Ionicons name="person-add-outline" size={22} color={c.accent} />
                  </Pressable>
                )
              : undefined,
          ),
        }}
      />
      <View style={{ padding: space.lg, paddingBottom: space.sm, gap: space.sm }}>
        {data ? (
          <View style={{ gap: 6 }} testID="user-capacity">
            <Text variant="meta" tone="muted">
              {capacityText(data.capacity)}
            </Text>
            {data.capacity.max ? (
              <View style={[styles.track, { backgroundColor: c.surfaceSunken }]}>
                <View
                  style={{
                    width: `${Math.min(100, (data.capacity.used / data.capacity.max) * 100)}%`,
                    height: '100%',
                    backgroundColor: full ? c.danger : c.accent,
                  }}
                />
              </View>
            ) : null}
          </View>
        ) : null}
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Search name, email, team or title"
          placeholderTextColor={c.textSubtle}
          autoCapitalize="none"
          accessibilityLabel="Search users"
          style={[
            typeScale.body,
            styles.input,
            { color: c.text, backgroundColor: c.surfaceSunken, borderColor: c.border },
          ]}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Chips
            label="Show"
            options={DIRECTORY_VIEWS.map((v) => ({
              key: v,
              label: `${DIRECTORY_VIEW_LABELS[v]}${data ? ` ${data.accounts.filter((a) => inDirectoryView(a, v)).length}` : ''}`,
            }))}
            selected={[view]}
            onToggle={setView}
          />
        </ScrollView>
        <Pressable
          onPress={() =>
            setSort(DIRECTORY_SORTS[(DIRECTORY_SORTS.indexOf(sort) + 1) % DIRECTORY_SORTS.length]!)
          }
          accessibilityRole="button"
          accessibilityLabel={`Sorted by ${DIRECTORY_SORT_LABELS[sort]}. Tap to change`}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' }}
        >
          <Ionicons name="swap-vertical-outline" size={16} color={c.accent} />
          <Text variant="meta" tone="accent">
            Sort: {DIRECTORY_SORT_LABELS[sort]}
          </Text>
        </Pressable>
        {error ? (
          <Text variant="meta" tone="danger">
            {error}
          </Text>
        ) : null}
      </View>
      <FlatList
        data={rows}
        keyExtractor={(u) => u.userId}
        onRefresh={load}
        refreshing={false}
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 80, gap: space.sm }}
        renderItem={({ item: u }) => {
          const role = u.primary ? 'Primary Super Admin' : ORG_ROLE_INFO[u.role].label;
          const tone =
            u.role === 'super_admin' ? c.accent : u.role === 'admin' ? c.success : c.textMuted;
          return (
            <Pressable
              onPress={() => setOpenId(u.userId)}
              accessibilityRole="button"
              accessibilityLabel={`${u.displayName}, ${role}, ${ACCOUNT_STATE_INFO[u.state].label}`}
              testID={`user-${u.userId}`}
            >
              <Glass style={styles.row}>
                <PersonAvatar userId={u.userId} name={u.displayName} size={40} />
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong" numberOfLines={1}>
                    {u.displayName}
                    {u.userId === selfId ? ' (you)' : ''}
                  </Text>
                  <Text variant="meta" tone="muted" numberOfLines={1}>
                    {u.email}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <View style={[styles.role, { backgroundColor: alpha(tone, 0.14) }]}>
                    <Text variant="meta" style={{ color: tone }}>
                      {u.primary ? 'Primary' : role}
                    </Text>
                  </View>
                  {u.state !== 'active' ? (
                    <Text variant="meta" tone="subtle">
                      {ACCOUNT_STATE_INFO[u.state].label}
                    </Text>
                  ) : null}
                </View>
              </Glass>
            </Pressable>
          );
        }}
        ListHeaderComponent={
          view === 'all' && !q ? (
            <OpenInvitations version={data} canManage={!!data?.can.add} />
          ) : undefined
        }
        ListEmptyComponent={
          data ? (
            <Text tone="muted" style={{ textAlign: 'center', marginTop: space.xl }}>
              {q ? 'Nobody matches that.' : 'Nobody here.'}
            </Text>
          ) : !error ? (
            <LogoLoader color={c.accent} style={{ marginTop: space.xl }} />
          ) : undefined
        }
      />
      {open && data ? (
        <UserSheet
          key={open.userId}
          user={open}
          self={open.userId === selfId}
          can={data.can}
          groups={groups}
          canMakePrimary={isPrimary && open.role === 'super_admin' && !open.primary}
          onClose={() => setOpenId(null)}
          onChanged={load}
        />
      ) : null}
    </Screen>
  );
}

type Panel = null | 'role' | 'password' | 'erase';

function UserSheet({
  user: u,
  self,
  can,
  groups,
  canMakePrimary,
  onClose,
  onChanged,
}: {
  user: ManagedAccount;
  self: boolean;
  can: ManagedAccounts['can'];
  groups: MemberGroup[];
  canMakePrimary: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [typed, setTyped] = useState('');
  const [draft, setDraft] = useState<RoleDraft>({
    role: u.role === 'guest' ? 'member' : (u.role as OrgRole),
    permissions: [...u.powers],
    groupIds: u.manages ? [...u.manages] : null,
  });
  const off = u.state === 'archived' || u.state === 'deactivated';
  const held = u.state === 'suspended' || u.state === 'locked';

  const run = async (key: string, step: () => Promise<unknown>, done: string) => {
    setBusy(key);
    setNote(null);
    try {
      await step();
      setNote({ text: done, ok: true });
      setPanel(null);
      setTyped('');
      onChanged();
      return true;
    } catch (e) {
      setNote({ text: msg(e), ok: false });
      return false;
    } finally {
      setBusy(null);
    }
  };
  const act = (key: string, body: AccountAction, done: string) =>
    void run(key, () => engine.adminAct('POST', `${person(u.userId)}/actions`, body), done);
  const confirm = (title: string, body: string, go: () => void) => {
    if (Platform.OS === 'web') return go();
    Alert.alert(title, body, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Continue', style: 'destructive', onPress: go },
    ]);
  };
  const input = [
    styles.pwInput,
    { color: c.text, backgroundColor: c.surfaceSunken, borderColor: c.border },
  ];

  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: alpha('#000000', 0.45) }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View
          style={[styles.sheet, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
          testID="user-sheet"
        >
          <View style={styles.row}>
            <PersonAvatar userId={u.userId} name={u.displayName} size={44} />
            <View style={{ flex: 1 }}>
              <Text variant="heading" numberOfLines={1}>
                {u.displayName}
              </Text>
              <Text variant="meta" tone="muted" numberOfLines={2}>
                {u.primary ? 'Primary Super Admin' : ORG_ROLE_INFO[u.role].label} ·{' '}
                {ACCOUNT_STATE_INFO[u.state].label}
                {u.groups.length ? ` · ${u.groups.map((g) => g.name).join(', ')}` : ''}
              </Text>
            </View>
          </View>
          <ScrollView
            style={{ maxHeight: 460 }}
            contentContainerStyle={{ gap: space.sm }}
            keyboardShouldPersistTaps="handled"
          >
            {u.archived ? (
              <Text variant="meta" tone="muted">
                Archived {new Date(u.archived.at).toLocaleDateString()}
                {u.archived.byName ? ` by ${u.archived.byName}` : ''}
                {u.archived.reason ? `: ${u.archived.reason}` : ''}. Everything is kept.
              </Text>
            ) : null}
            {!u.manageable ? (
              <Text variant="meta" tone="muted">
                {self
                  ? 'You can’t change your own role or account here.'
                  : (u.blockedReason ?? 'You can’t change this person.')}
              </Text>
            ) : panel === 'role' ? (
              <>
                <RoleFields value={draft} onChange={setDraft} groups={groups} />
                <View style={styles.buttons}>
                  <Button
                    title="Back"
                    kind="quiet"
                    onPress={() => setPanel(null)}
                    style={{ flex: 1 }}
                  />
                  <Button
                    title="Save role"
                    busy={busy === 'role'}
                    disabled={!!busy || roleIncomplete(draft)}
                    style={{ flex: 1 }}
                    onPress={() =>
                      act(
                        'role',
                        { action: 'set_role', assign: cleanRole(draft) },
                        `Saved: ${ORG_ROLE_INFO[draft.role].label.toLowerCase()}.`,
                      )
                    }
                  />
                </View>
              </>
            ) : panel === 'password' ? (
              <>
                <Text variant="label" tone="muted">
                  Temporary password (12+ characters)
                </Text>
                <TextInput
                  value={typed}
                  onChangeText={setTyped}
                  autoCapitalize="none"
                  autoCorrect={false}
                  accessibilityLabel="Temporary password"
                  placeholderTextColor={c.textSubtle}
                  placeholder="Give this to them"
                  style={input}
                />
                <Text variant="meta" tone="subtle">
                  They are signed out everywhere and choose their own password at their next
                  sign-in.
                </Text>
                <View style={styles.buttons}>
                  <Button
                    title="Back"
                    kind="quiet"
                    onPress={() => setPanel(null)}
                    style={{ flex: 1 }}
                  />
                  <Button
                    title="Reset"
                    kind="danger"
                    busy={busy === 'pw'}
                    disabled={!!busy || typed.length < 12}
                    style={{ flex: 1 }}
                    onPress={() =>
                      void run(
                        'pw',
                        () => engine.resetMemberPassword(u.userId, typed),
                        'They must choose a new password at their next sign-in.',
                      )
                    }
                  />
                </View>
              </>
            ) : panel === 'erase' ? (
              <>
                <Text variant="meta" tone="danger">
                  Erases their personal details for good. Messages stay, shown as “Deleted user”.
                  This can’t be undone.
                </Text>
                <TextInput
                  value={typed}
                  onChangeText={setTyped}
                  autoCorrect={false}
                  accessibilityLabel={`Type ${u.displayName} to confirm`}
                  placeholderTextColor={c.textSubtle}
                  placeholder={`Type ${u.displayName}`}
                  style={input}
                />
                <View style={styles.buttons}>
                  <Button
                    title="Back"
                    kind="quiet"
                    onPress={() => setPanel(null)}
                    style={{ flex: 1 }}
                  />
                  <Button
                    title="Delete for good"
                    kind="danger"
                    busy={busy === 'erase'}
                    disabled={
                      !!busy || typed.trim().toLowerCase() !== u.displayName.trim().toLowerCase()
                    }
                    style={{ flex: 1 }}
                    onPress={() =>
                      void run(
                        'erase',
                        () => engine.adminAct('DELETE', person(u.userId), { confirm: typed }),
                        'Deleted for good.',
                      ).then((ok) => ok && onClose())
                    }
                  />
                </View>
              </>
            ) : (
              <>
                {held || off ? (
                  <Button
                    title={
                      u.state === 'archived'
                        ? 'Restore'
                        : u.state === 'locked'
                          ? 'Unlock'
                          : u.state === 'suspended'
                            ? 'Lift suspension'
                            : 'Reactivate'
                    }
                    icon="arrow-undo-outline"
                    busy={busy === 'on'}
                    disabled={!!busy}
                    onPress={() =>
                      act('on', { action: 'reactivate' }, `${u.displayName} can sign in again.`)
                    }
                  />
                ) : null}
                {can.assignRoles && !off ? (
                  <Button
                    title="Change role"
                    kind="quiet"
                    icon="shield-checkmark-outline"
                    onPress={() => setPanel('role')}
                  />
                ) : null}
                {canMakePrimary && !off ? (
                  <Button
                    title="Make primary Super Admin"
                    kind="quiet"
                    icon="star-outline"
                    busy={busy === 'primary'}
                    disabled={!!busy}
                    onPress={() =>
                      confirm(
                        `Make ${u.displayName} the primary Super Admin?`,
                        'They own the organization from now on. You stay a Super Admin.',
                        () =>
                          void run(
                            'primary',
                            () =>
                              engine.adminAct(
                                'POST',
                                `/v1/admin/super-admins/${encodeURIComponent(u.userId)}/primary`,
                              ),
                            `${u.displayName} is now the primary Super Admin.`,
                          ),
                      )
                    }
                  />
                ) : null}
                {!off ? (
                  <>
                    <Button
                      title="Reset password"
                      kind="quiet"
                      icon="lock-open-outline"
                      onPress={() => setPanel('password')}
                    />
                    <Button
                      title="Reset two-step verification"
                      kind="quiet"
                      icon="key-outline"
                      busy={busy === 'mfa'}
                      disabled={!!busy}
                      onPress={() =>
                        confirm(
                          'Reset two-step verification?',
                          `${u.displayName} sets it up again at their next sign-in.`,
                          () =>
                            void run(
                              'mfa',
                              () => engine.resetMemberMfa(u.userId),
                              'They will set up two-step verification again.',
                            ),
                        )
                      }
                    />
                    <Button
                      title="Sign out everywhere"
                      kind="quiet"
                      icon="log-out-outline"
                      busy={busy === 'out'}
                      disabled={!!busy}
                      onPress={() =>
                        act('out', { action: 'sign_out' }, 'Signed out of every device.')
                      }
                    />
                  </>
                ) : null}
                {can.deleteForGood && !off ? (
                  <Button
                    title="Delete chats (keep account)"
                    kind="quiet"
                    icon="chatbubbles-outline"
                    disabled={!!busy}
                    onPress={() => {
                      onClose();
                      router.push({
                        pathname: '/admin/member-chats',
                        params: { userId: u.userId, name: u.displayName },
                      } as never);
                    }}
                  />
                ) : null}
                {!off && !u.primary ? (
                  <Button
                    title="Deactivate"
                    kind="quiet"
                    icon="person-remove-outline"
                    busy={busy === 'off'}
                    disabled={!!busy}
                    onPress={() =>
                      confirm(
                        `Deactivate ${u.displayName}?`,
                        'They are signed out everywhere and can’t sign in. Everything is kept and their place is free.',
                        () =>
                          act(
                            'off',
                            { action: 'deactivate' },
                            `${u.displayName} is inactive and signed out everywhere.`,
                          ),
                      )
                    }
                  />
                ) : null}
                {u.state !== 'archived' && !u.primary ? (
                  <Button
                    title="Delete"
                    kind="danger"
                    icon="archive-outline"
                    busy={busy === 'archive'}
                    disabled={!!busy}
                    onPress={() =>
                      confirm(
                        `Delete ${u.displayName}?`,
                        'They move to Archived: signed out, with their role, teams, messages and history kept. You can restore them.',
                        () =>
                          act(
                            'archive',
                            { action: 'archive' },
                            `${u.displayName} was moved to Archived.`,
                          ),
                      )
                    }
                  />
                ) : null}
                {u.state === 'archived' && can.deleteForGood ? (
                  <Button
                    title="Delete permanently…"
                    kind="danger"
                    icon="trash-outline"
                    onPress={() => setPanel('erase')}
                  />
                ) : null}
              </>
            )}
            {!panel && (u.manageable || self) ? (
              <Button
                title="Activity"
                kind="quiet"
                icon="list-outline"
                onPress={() => {
                  onClose();
                  router.push({
                    pathname: '/admin/person-activity',
                    params: { userId: u.userId, name: u.displayName },
                  } as unknown as Href);
                }}
              />
            ) : null}
          </ScrollView>
          {note ? (
            <Text
              variant="meta"
              tone={note.ok ? 'muted' : 'danger'}
              accessibilityLiveRegion="polite"
            >
              {note.text}
            </Text>
          ) : null}
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            style={[styles.cancel, { backgroundColor: c.surfaceSunken }]}
          >
            <Text variant="bodyStrong" tone="muted">
              Done
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  pwInput: {
    height: 42,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space.md,
    fontSize: 15,
  },
  input: {
    paddingHorizontal: space.md,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  buttons: { flexDirection: 'row', gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm },
  role: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill },
  backdrop: { flex: 1, justifyContent: 'flex-end', padding: space.md },
  sheet: {
    padding: space.lg,
    gap: space.md,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  cancel: { height: 46, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
});

/** Super admins and admins who manage people (everyone, or their own teams). */
function Users() {
  return (
    <OwnerOnly needs={['members.manage', 'members.invite']} teams>
      <UsersScreen />
    </OwnerOnly>
  );
}

export default withSection('admin', Users);
