import { Ionicons } from '@expo/vector-icons';
import type { FeatureAccess, FeatureRules, WorkspaceEntitlementsView } from '@sampledge/contracts';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { Glass } from '../../components/Glass';
import { OwnerOnly } from '../../components/OwnerOnly';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useWorkspace } from '../../state/AppProvider';
import type { DirectoryUser } from '../../sync/transport';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

type Subject = { kind: 'roles' | 'groups' | 'members'; id: string; name: string };
/** 'inherit' = no rule: follows the level above (role, then groups). */
type Choice = 'inherit' | 'on' | 'off';

const ROLES: Subject[] = [
  { kind: 'roles', id: 'admin', name: 'Admins' },
  { kind: 'roles', id: 'member', name: 'Members' },
  { kind: 'roles', id: 'guest', name: 'Guests' },
];
const SUBJECT_OF = { roles: 'role', groups: 'group', members: 'member' } as const;

/**
 * Share features on the phone (same rules as the web Plan & features → Share tab): pick admins,
 * members, guests, a group or one person, then set each feature to follow the level above, allowed
 * or off. The server checks everything again: never above what SampConnect allocated, never a
 * feature the sharer doesn't have, never their own row, never someone with powers above theirs.
 */
function FeatureSharingScreen() {
  const c = useTheme().theme.colors;
  const { engine } = useWorkspace();
  const [view, setView] = useState<WorkspaceEntitlementsView | null>(null);
  const [members, setMembers] = useState<DirectoryUser[]>([]);
  const [subject, setSubject] = useState<Subject>(ROLES[1]!);
  const [draft, setDraft] = useState<FeatureRules | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    engine
      .adminLoad<WorkspaceEntitlementsView>('/v1/admin/entitlements')
      .then((v) => v && setView(v))
      .catch((e: unknown) => setError(msg(e)));
    engine
      .listMembers()
      .then(setMembers)
      .catch(() => undefined);
  }, [engine]);
  useEffect(load, [load]);
  useEffect(
    () => engine.events.on('entitlements', () => (!draft ? load() : undefined)),
    [engine, load, draft],
  );

  const people = useMemo(
    () =>
      members.filter(
        (m) => m.status === 'active' && m.role !== 'owner' && m.userId !== view?.selfId,
      ),
    [members, view?.selfId],
  );
  const subjects: Subject[] = [
    ...ROLES,
    ...(view?.groups ?? []).map((g) => ({ kind: 'groups' as const, id: g.groupId, name: g.name })),
    ...people.map((p) => ({ kind: 'members' as const, id: p.userId, name: p.displayName })),
  ];
  const saved =
    view?.restrictions.find(
      (r) =>
        r.by === 'workspace' &&
        r.subject === SUBJECT_OF[subject.kind] &&
        r.subjectId === subject.id,
    )?.rules ?? {};
  const rules = draft ?? saved;
  const features = (view?.features ?? []).filter((f) => f.audiences.includes('workspace'));

  if (!view)
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: 'Share features' }} />
        {error ? (
          <Text tone="danger" style={{ padding: space.lg }}>
            {error}
          </Text>
        ) : (
          <ActivityIndicator color={c.accent} style={{ marginTop: space.xl }} />
        )}
      </Screen>
    );

  const pick = (s: Subject) => {
    if (draft) {
      Alert.alert('Unsaved changes', 'Save or discard the changes first.');
      return;
    }
    setSubject(s);
  };
  const choose = (key: string, v: Choice) => {
    const next = { ...rules };
    if (v === 'inherit') delete next[key];
    else
      next[key] = { access: v, limits: next[key]?.limits ?? [], allow: next[key]?.allow ?? null };
    setDraft(next);
  };
  const save = async () => {
    setSaving(true);
    try {
      const v = await engine.adminAct<WorkspaceEntitlementsView>(
        'PUT',
        `/v1/admin/entitlements/${subject.kind}/${encodeURIComponent(subject.id)}`,
        { rules: draft ?? {} },
      );
      setView(v);
      setDraft(null);
      Alert.alert('Saved', `${subject.name}: features changed on every device.`);
    } catch (e) {
      Alert.alert('Couldn’t save', msg(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Share features' }} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 140 }}>
        <Text variant="meta" tone="muted">
          Choose who, then what they get. You can only share what SampConnect gave this workspace
          {view.yours ? ' and what you have yourself' : ''}. A rule for one person beats their
          groups and role.
        </Text>
        {!view.canEdit ? (
          <Text tone="danger">
            You can look, but only the owner or an admin with Share features can change this.
          </Text>
        ) : null}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: space.sm }}
        >
          {subjects.map((s) => {
            const on = s.kind === subject.kind && s.id === subject.id;
            return (
              <Pressable
                key={`${s.kind}:${s.id}`}
                onPress={() => pick(s)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={[
                  styles.chip,
                  {
                    borderColor: on ? c.accent : c.border,
                    backgroundColor: on ? alpha(c.accent, 0.12) : 'transparent',
                  },
                ]}
              >
                <Ionicons
                  name={
                    s.kind === 'roles'
                      ? 'people-outline'
                      : s.kind === 'groups'
                        ? 'albums-outline'
                        : 'person-outline'
                  }
                  size={14}
                  color={on ? c.accent : c.textSubtle}
                />
                <Text variant="meta" style={{ color: on ? c.accent : c.text }}>
                  {s.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <Glass style={{ padding: space.md, gap: space.sm, borderRadius: radius.xl }}>
          {features.map((f) => {
            const ceiling: FeatureAccess = view.effective[f.key]?.access ?? 'on';
            const mine = view.yours ? (view.yours[f.key] ?? 'off') : 'on';
            const lock =
              ceiling !== 'on'
                ? ceiling === 'locked'
                  ? 'Locked by SampConnect'
                  : 'Not allocated'
                : mine !== 'on'
                  ? 'You don’t have this'
                  : null;
            const current: Choice = rules[f.key]
              ? rules[f.key]!.access === 'on'
                ? 'on'
                : 'off'
              : 'inherit';
            return (
              <View key={f.key} style={[styles.feature, { borderColor: c.border }]}>
                <View style={{ flex: 1 }}>
                  <Text>{f.label}</Text>
                  {lock ? (
                    <Text variant="meta" tone="muted">
                      {lock}
                    </Text>
                  ) : null}
                </View>
                <View style={styles.choices}>
                  {(['inherit', 'on', 'off'] as const).map((v) => {
                    const sel = current === v;
                    // Allowed is only possible for features you may share; Off is always possible.
                    const disabled = !view.canEdit || (v === 'on' && !!lock);
                    return (
                      <Pressable
                        key={v}
                        disabled={disabled}
                        onPress={() => choose(f.key, v)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: sel, disabled }}
                        style={[
                          styles.choice,
                          {
                            borderColor: sel ? c.accent : c.border,
                            backgroundColor: sel ? alpha(c.accent, 0.14) : 'transparent',
                            opacity: disabled ? 0.4 : 1,
                          },
                        ]}
                      >
                        <Text variant="meta" style={{ color: sel ? c.accent : c.text }}>
                          {v === 'inherit' ? 'As above' : v === 'on' ? 'Allowed' : 'Off'}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            );
          })}
        </Glass>

        {draft ? (
          <View style={{ flexDirection: 'row', gap: space.md }}>
            <Button title="Discard" kind="quiet" onPress={() => setDraft(null)} />
            <Button title={`Save for ${subject.name}`} busy={saving} onPress={save} />
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1.5,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  feature: {
    gap: space.sm,
    paddingVertical: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  choices: { flexDirection: 'row', gap: 6 },
  choice: { borderWidth: 1.5, borderRadius: radius.md, paddingHorizontal: 10, paddingVertical: 6 },
});

function FeatureSharing() {
  return (
    <OwnerOnly needs={['tenant.manage', 'features.share']}>
      <FeatureSharingScreen />
    </OwnerOnly>
  );
}

export default withSection('admin', FeatureSharing);
