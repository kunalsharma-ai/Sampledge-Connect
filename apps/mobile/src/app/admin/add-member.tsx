import type { InvitationResult } from '@sampledge/contracts';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Button } from '../../components/Button';
import { Chips } from '../../components/Chips';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { InvitationOutcome } from '../../components/Invitations';
import { ROLE_LABEL } from '../../lib/admin';
import { useWorkspace } from '../../state/AppProvider';
import { TransportError } from '../../sync/transport';
import { radius, space, type as typeScale } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { OwnerOnly } from '../../components/OwnerOnly';
import { withSection } from '../../ui/section';

/**
 * Adds a member, who gets an activation link by email (docs/email.md). The plan's seat limit applies to
 * members and admins (guests don't use a seat); the server says when it is reached.
 */
function AddMemberScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'member' | 'admin' | 'guest'>('member');
  const [result, setResult] = useState<InvitationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const blocked = engine.serverActionBlocker();
  const input = [
    typeScale.body,
    styles.input,
    { color: c.text, backgroundColor: c.surfaceSunken, borderColor: c.border },
  ];

  const save = async () => {
    if (!name.trim()) return setError('Enter their name.');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter a valid email address.');
    setBusy(true);
    setError(null);
    try {
      const r = await engine.inviteMember({
        displayName: name.trim(),
        email: email.trim(),
        role,
      });
      setResult(r.invite);
      setBusy(false);
    } catch (e) {
      setError(
        e instanceof TransportError && e.code === 'CONFLICT'
          ? `${e.message}${/seat|limit|plan/i.test(e.message) ? ' Upgrade the plan on the web, or add them as a guest.' : ''}`
          : e instanceof Error
            ? e.message
            : String(e),
      );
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

  if (result)
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: 'Add member' }} />
        <View style={{ padding: space.lg, gap: space.lg }}>
          <InvitationOutcome result={result} />
          <Button title="Done" onPress={() => router.back()} />
          <Button
            title="Add another"
            kind="quiet"
            onPress={() => {
              setName('');
              setEmail('');
              setResult(null);
            }}
          />
        </View>
      </Screen>
    );

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Add member' }} />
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
            <Chips
              label="Role"
              options={(['member', 'admin', 'guest'] as const).map((r) => ({
                key: r,
                label: ROLE_LABEL[r],
              }))}
              selected={[role]}
              onToggle={setRole}
            />
            <Text variant="meta" tone="muted">
              {role === 'guest'
                ? 'Guests only see conversations they are added to and don’t use a seat.'
                : role === 'admin'
                  ? 'Admins manage members, devices and integrations.'
                  : 'Members join #general and can start conversations.'}
            </Text>
          </View>
          <Text variant="meta" tone="muted">
            They get an email with a link to activate the account and choose their own password.
          </Text>
          {error || blocked ? (
            <Text variant="meta" tone="danger" accessibilityLiveRegion="polite">
              {error ?? `${blocked}`}
            </Text>
          ) : null}
          <Button
            title="Send invitation"
            icon="mail-outline"
            busy={busy}
            disabled={!!blocked}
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

/** Owner only: members and admins can't open it by a link either. */
function AddMember() {
  return (
    <OwnerOnly needs={['members.invite']}>
      <AddMemberScreen />
    </OwnerOnly>
  );
}

export default withSection('admin', AddMember);
