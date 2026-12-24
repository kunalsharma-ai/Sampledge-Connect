import type { MemberGroup } from '@sampledge/contracts';
import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Button } from '../../components/Button';
import {
  MEMBER_DRAFT,
  RoleFields,
  cleanRole,
  roleIncomplete,
  type RoleDraft,
} from '../../components/RoleFields';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { temporaryPasswordProblem } from '../../lib/admin';
import { useWorkspace } from '../../state/AppProvider';
import { useTenantRole } from '../../state/hooks';
import { canAdmin, useWorkspaceAccess } from '../../state/useWorkspaceAccess';
import { radius, space, type as typeScale } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { OwnerOnly } from '../../components/OwnerOnly';
import { withSection } from '../../ui/section';

/**
 * Adds a user with a temporary password to share with them. Super admins pick any role here; an
 * admin who can't give roles adds members. Everyone takes one user place, whatever the role.
 */
function AddMemberScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<RoleDraft>(MEMBER_DRAFT);
  const [groups, setGroups] = useState<MemberGroup[]>([]);
  const access = useWorkspaceAccess();
  const canAssign = canAdmin(access, useTenantRole(), ['admins.delegate']);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const blocked = engine.serverActionBlocker();
  useEffect(() => {
    if (canAssign)
      engine
        .adminLoad<MemberGroup[]>('/v1/admin/groups')
        .then((g) => g && setGroups(g))
        .catch(() => undefined);
  }, [engine, canAssign]);
  const input = [
    typeScale.body,
    styles.input,
    { color: c.text, backgroundColor: c.surfaceSunken, borderColor: c.border },
  ];

  const save = async () => {
    if (!name.trim()) return setError('Enter their name.');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter a valid email address.');
    const pw = temporaryPasswordProblem(password);
    if (pw) return setError(`Temporary password: ${pw}`);
    setBusy(true);
    setError(null);
    try {
      await engine.inviteMember({
        displayName: name.trim(),
        email: email.trim(),
        ...cleanRole(role),
        temporaryPassword: password,
      });
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const field = (
    label: string,
    value: string,
    set: (v: string) => void,
    extra: Partial<React.ComponentProps<typeof TextInput>> = {},
  ) => (
    <View style={{ gap: 6 }}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <TextInput
        value={value}
        onChangeText={(t) => {
          set(t);
          setError(null);
        }}
        placeholderTextColor={c.textSubtle}
        accessibilityLabel={label}
        style={input}
        {...extra}
      />
    </View>
  );

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Add user' }} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 100 }}
          keyboardShouldPersistTaps="handled"
        >
          {field('Name', name, setName, { placeholder: 'Ana Costa', autoCapitalize: 'words' })}
          {field('Work email', email, setEmail, {
            placeholder: 'ana@company.com',
            autoCapitalize: 'none',
            keyboardType: 'email-address',
          })}
          <View style={{ gap: 6 }}>
            <Text variant="label" tone="muted">
              Role
            </Text>
            {canAssign ? (
              <RoleFields value={role} onChange={setRole} groups={groups} />
            ) : (
              <Text variant="meta" tone="muted">
                They join as a member. A super admin can give them another role later.
              </Text>
            )}
          </View>
          {field('Temporary password', password, setPassword, {
            placeholder: 'At least 12 characters',
            autoCapitalize: 'none',
            secureTextEntry: true,
          })}
          <Text variant="meta" tone="muted">
            Share it with them privately. They can change it after signing in.
          </Text>
          {error || blocked ? (
            <Text variant="meta" tone="danger" accessibilityLiveRegion="polite">
              {error ?? `${blocked}`}
            </Text>
          ) : null}
          <Button
            title="Add user"
            icon="person-add-outline"
            busy={busy}
            disabled={!!blocked || roleIncomplete(role)}
            onPress={() => void save()}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: {
    paddingHorizontal: space.md,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
});

/** Super admins and admins who may add people. */
function AddMember() {
  return (
    <OwnerOnly needs={['members.invite']} teams>
      <AddMemberScreen />
    </OwnerOnly>
  );
}

export default withSection('admin', AddMember);
