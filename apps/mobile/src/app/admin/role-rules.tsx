import {
  ORG_ROLE_INFO,
  TENANT_PERMISSIONS,
  TENANT_PERMISSION_INFO,
  isOwnerOnlyPermission,
  type RolePermissions,
  type TenantPermission,
} from '@sampledge/contracts';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { Button } from '../../components/Button';
import { Chips } from '../../components/Chips';
import { Section, netErrorText } from '../../components/NetworkBits';
import { OwnerOnly } from '../../components/OwnerOnly';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useWorkspace } from '../../state/AppProvider';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

const PATH = '/v1/admin/role-permissions';
const RULES = TENANT_PERMISSIONS.filter((p) => !isOwnerOnlyPermission(p));
const GROUPS = [...new Set(RULES.map((p) => TENANT_PERMISSION_INFO[p].group))];
type Rules = Pick<RolePermissions, 'admin' | 'member'>;

/** What admins and members may do day to day, chosen by the organization's super admins. */
function RoleRulesScreen() {
  const c = useTheme().theme.colors;
  const { engine } = useWorkspace();
  const [saved, setSaved] = useState<RolePermissions | null>(null);
  const [draft, setDraft] = useState<Rules | null>(null);
  const [role, setRole] = useState<'admin' | 'member'>('member');
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const show = useCallback((r: RolePermissions) => {
    setSaved(r);
    setDraft({ admin: r.admin, member: r.member });
  }, []);
  useEffect(() => {
    engine
      .adminLoad<RolePermissions>(PATH)
      .then((r) => r && show(r))
      .catch((e: unknown) => setNote({ ok: false, text: netErrorText(e) }));
  }, [engine, show]);

  if (!draft || !saved)
    return (
      <Screen edges={['bottom']}>
        <View style={{ padding: space.xl, alignItems: 'center' }}>
          {note ? <Text tone="muted">{note.text}</Text> : <ActivityIndicator color={c.accent} />}
        </View>
      </Screen>
    );
  const toggle = (p: TenantPermission, on: boolean) =>
    setDraft({
      ...draft,
      [role]: on ? [...draft[role], p] : draft[role].filter((x) => x !== p),
    });
  const save = async (rules: Rules | null) => {
    setBusy(true);
    setNote(null);
    try {
      show(await engine.adminAct<RolePermissions>('PUT', PATH, { rules }));
      setNote({ ok: true, text: 'Saved. It applies to everyone now.' });
    } catch (e) {
      setNote({ ok: false, text: netErrorText(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'What each role can do' }} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 100 }}>
        <Text variant="meta" tone="muted">
          Day-to-day rules for this organization. Super admins can always do everything. Powers like
          managing users are given to each admin in Users.
        </Text>
        <Chips
          label="Role"
          options={(['admin', 'member'] as const).map((r) => ({
            key: r,
            label: ORG_ROLE_INFO[r].label,
          }))}
          selected={[role]}
          onToggle={setRole}
        />
        {GROUPS.map((g) => (
          <Section key={g} title={g}>
            {RULES.filter((p) => TENANT_PERMISSION_INFO[p].group === g).map((p, i) => (
              <View
                key={p}
                style={[
                  styles.row,
                  i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
                ]}
              >
                <Text variant="body" style={{ flex: 1 }}>
                  {TENANT_PERMISSION_INFO[p].label}
                </Text>
                <Switch
                  value={draft[role].includes(p)}
                  disabled={busy}
                  onValueChange={(v) => toggle(p, v)}
                  accessibilityLabel={`${ORG_ROLE_INFO[role].label}: ${TENANT_PERMISSION_INFO[p].label}`}
                />
              </View>
            ))}
          </Section>
        ))}
        {note ? (
          <Text
            variant="meta"
            style={{ color: note.ok ? c.success : c.danger }}
            accessibilityLiveRegion="polite"
          >
            {note.text}
          </Text>
        ) : null}
        <Button title="Save" busy={busy} onPress={() => void save(draft)} />
        {saved.customized ? (
          <Button
            title="Back to standard"
            kind="quiet"
            disabled={busy}
            onPress={() => void save(null)}
          />
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: 10,
  },
});

function RoleRules() {
  return (
    <OwnerOnly superAdmins>
      <RoleRulesScreen />
    </OwnerOnly>
  );
}

export default withSection('admin', RoleRules);
