import { Ionicons } from '@expo/vector-icons';
import {
  ADMIN_ACCESS_PRESETS,
  ADMIN_PERMISSION_GROUPS,
  ORG_ROLES,
  ORG_ROLE_INFO,
  PEOPLE_PERMISSIONS,
  type MemberGroup,
  type RoleAssignment,
  type TenantPermission,
} from '@sampledge/contracts';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { useWorkspaceAccess } from '../state/useWorkspaceAccess';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Chips } from './Chips';
import { Text } from './Text';

export type RoleDraft = Required<RoleAssignment>;
export const MEMBER_DRAFT: RoleDraft = { role: 'member', permissions: [], groupIds: null };
/** Only an admin carries powers. */
export const cleanRole = (v: RoleDraft): RoleDraft =>
  v.role === 'admin' ? v : { ...MEMBER_DRAFT, role: v.role };
export const roleIncomplete = (v: RoleDraft) => v.role === 'admin' && v.groupIds?.length === 0;

/**
 * Console Admin, admin (with their powers and teams) or member, as on the web. You can only give
 * what you have yourself; the server checks it again (docs/hierarchy.md).
 */
export function RoleFields({
  value,
  onChange,
  groups,
}: {
  value: RoleDraft;
  onChange: (v: RoleDraft) => void;
  groups: MemberGroup[];
}) {
  const c = useTheme().theme.colors;
  const access = useWorkspaceAccess();
  const isFull = access?.orgRole === 'super_admin';
  const mine = (p: TenantPermission) => isFull || !!access?.permissions.includes(p);
  const perms = value.permissions;
  const set = (list: TenantPermission[]) =>
    onChange({
      ...value,
      permissions: list,
      // Creating admins is for everyone or not at all, never for some teams.
      groupIds: list.includes('admins.delegate') ? null : value.groupIds,
    });
  return (
    <View style={{ gap: space.sm }}>
      {ORG_ROLES.map((r) => {
        const disabled = r === 'super_admin' && !isFull;
        const selected = value.role === r;
        return (
          <Pressable
            key={r}
            disabled={disabled}
            onPress={() => onChange({ ...value, role: r })}
            accessibilityRole="radio"
            accessibilityState={{ selected, disabled }}
            testID={`pick-${r}`}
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
              <Text variant="label">{ORG_ROLE_INFO[r].label}</Text>
              <Text variant="meta" tone="muted">
                {ORG_ROLE_INFO[r].hint}
              </Text>
            </View>
          </Pressable>
        );
      })}
      {value.role === 'admin' ? (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {ADMIN_ACCESS_PRESETS.filter((p) => p.permissions.every(mine)).map((p) => (
              <Pressable
                key={p.id}
                onPress={() => set([...p.permissions])}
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
            const own = g.permissions.filter(mine);
            const some = g.permissions.filter((p) => perms.includes(p)).length;
            const on = own.length > 0 && own.every((p) => perms.includes(p));
            return (
              <View key={g.id} style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text variant="label">
                    {g.label}
                    {some && !on ? ` (${some} of ${g.permissions.length})` : ''}
                  </Text>
                  <Text variant="meta" tone="muted">
                    {own.length ? g.description : 'You don’t have this power yourself.'}
                  </Text>
                </View>
                <Switch
                  value={on}
                  disabled={!own.length}
                  onValueChange={(v) =>
                    set(
                      v
                        ? [...new Set([...perms, ...own])]
                        : perms.filter((p) => !g.permissions.includes(p)),
                    )
                  }
                  accessibilityLabel={g.label}
                />
              </View>
            );
          })}
          {groups.length &&
          perms.some((p) => PEOPLE_PERMISSIONS.includes(p)) &&
          !perms.includes('admins.delegate') ? (
            <View style={{ gap: 6 }}>
              <Text variant="label">Who they manage</Text>
              <Chips
                label="Who they manage"
                options={[
                  { key: 'all', label: 'Everyone' },
                  { key: 'teams', label: 'Chosen teams' },
                ]}
                selected={[value.groupIds ? 'teams' : 'all']}
                onToggle={(k) =>
                  onChange({ ...value, groupIds: k === 'all' ? null : (value.groupIds ?? []) })
                }
              />
              {value.groupIds ? (
                <Chips
                  multi
                  label="Teams"
                  options={groups.map((g) => ({ key: g.id, label: g.name }))}
                  selected={value.groupIds}
                  onToggle={(id) =>
                    onChange({
                      ...value,
                      groupIds: value.groupIds!.includes(id)
                        ? value.groupIds!.filter((x) => x !== id)
                        : [...value.groupIds!, id],
                    })
                  }
                />
              ) : null}
            </View>
          ) : null}
          {!perms.length ? (
            <Text variant="meta" tone="subtle">
              With nothing switched on, this admin only does day-to-day moderation.
            </Text>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 6 },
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
